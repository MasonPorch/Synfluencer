"""
Geocode proxy — /api/geocode/search + /api/geocode/reverse.

Nominatim's usage policy explicitly forbids browser-side direct
calls in production:
  https://operations.osmfoundation.org/policies/nominatim/
Key requirements:
  • Identifying User-Agent (we can't set this from the browser —
    it's a forbidden header that browsers ignore on fetch())
  • Rate-limit to ~1 req/s aggregate per server
  • Caching to avoid repeat lookups

The frontend used to fetch nominatim.openstreetmap.org directly
from every user's browser, leaking each visitor's IP to OSM and
violating the per-server-identification rule. This module proxies
those lookups through Django with:
  • User-Agent: "Synfluencers/1.0 (geocode@synfluencers.com)"
  • Per-IP rate limit: 30 req / 5 min (way more than a real user
    needs; tight enough that bot-floods can't blow our budget)
  • Best-effort 6-hour in-memory cache keyed on the raw query
"""
from __future__ import annotations
import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request

from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .security import client_ip, rate_limit


_UA = os.environ.get(
    "NOMINATIM_USER_AGENT",
    "Synfluencers/1.0 (geocode@synfluencers.com)",
).strip()
_BASE = "https://nominatim.openstreetmap.org"
_TIMEOUT = 8       # seconds — nominatim is fast but flaky on bad days
_CACHE_TTL = 6 * 60 * 60   # 6h

# In-memory cache: { (endpoint, paramKey) : (expiry_ts, json_blob) }
# Bounded to ~500 entries via LRU-ish pruning; per-process, so each
# gunicorn worker holds its own. Good enough for a starter — swap to
# Redis if traffic grows.
_cache: dict = {}
_MAX_CACHE = 500


def _cache_get(key):
    entry = _cache.get(key)
    if not entry:
        return None
    expiry, blob = entry
    if expiry < time.time():
        _cache.pop(key, None)
        return None
    return blob


def _cache_put(key, blob):
    if len(_cache) > _MAX_CACHE:
        # Cheap eviction: drop the oldest 20% when over cap
        for k in list(_cache.keys())[: _MAX_CACHE // 5]:
            _cache.pop(k, None)
    _cache[key] = (time.time() + _CACHE_TTL, blob)


def _fetch_nominatim(path: str, params: dict):
    url = f"{_BASE}{path}?{urllib.parse.urlencode(params)}"
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": _UA,
            "Accept":     "application/json",
            "Accept-Language": "en",
        },
    )
    with urllib.request.urlopen(req, timeout=_TIMEOUT) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return []


@api_view(["GET"])
@permission_classes([AllowAny])
def geocode_search(request):
    """/api/geocode/search?q=<text>  →  [{lat, lon, display_name}]"""
    q = (request.query_params.get("q") or "").strip()[:200]
    if not q:
        return Response([])
    rate_limit("geocode", client_ip(request), max_hits=30, window_s=300)
    key = ("search", q.lower())
    cached = _cache_get(key)
    if cached is not None:
        return Response(cached)
    try:
        data = _fetch_nominatim("/search", {
            "format":         "jsonv2",
            "q":              q,
            "limit":          "1",
            "addressdetails": "0",
        })
    except (urllib.error.URLError, OSError) as e:
        return Response(
            {"detail": f"Geocode upstream failed: {e}"},
            status=status.HTTP_502_BAD_GATEWAY,
        )
    # Trim response — we only need {lat, lon, display_name} per row
    slim = [
        {
            "lat":          row.get("lat"),
            "lon":          row.get("lon"),
            "display_name": row.get("display_name", "")[:200],
        }
        for row in (data if isinstance(data, list) else [])
        if "lat" in row and "lon" in row
    ]
    _cache_put(key, slim)
    return Response(slim)


@api_view(["GET"])
@permission_classes([AllowAny])
def geocode_reverse(request):
    """/api/geocode/reverse?lat=...&lon=...  →  {display_name}"""
    try:
        lat = float(request.query_params.get("lat") or 0)
        lon = float(request.query_params.get("lon") or 0)
    except ValueError:
        return Response({"detail": "lat/lon must be numeric"},
                        status=status.HTTP_400_BAD_REQUEST)
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        return Response({"detail": "lat/lon out of range"},
                        status=status.HTTP_400_BAD_REQUEST)
    rate_limit("geocode", client_ip(request), max_hits=30, window_s=300)
    # Round to 3 decimal places (~110m precision) for cache-friendliness
    key = ("reverse", round(lat, 3), round(lon, 3))
    cached = _cache_get(key)
    if cached is not None:
        return Response(cached)
    try:
        data = _fetch_nominatim("/reverse", {
            "format": "jsonv2",
            "lat":    f"{lat:.6f}",
            "lon":    f"{lon:.6f}",
            "zoom":   "10",
        })
    except (urllib.error.URLError, OSError) as e:
        return Response(
            {"detail": f"Geocode upstream failed: {e}"},
            status=status.HTTP_502_BAD_GATEWAY,
        )
    out = {"display_name": (data.get("display_name") or "")[:200] if isinstance(data, dict) else ""}
    _cache_put(key, out)
    return Response(out)
