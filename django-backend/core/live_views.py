"""
Live streaming endpoints — Mux integration (HTTP-only).

Ports main.py /api/live/* except the WebSocket route
(/ws/live/{id}). WebSockets in Django need Channels + ASGI (Daphne
or uvicorn worker + a channel layer). Not enabled here yet — the
HTTP routes work standalone; real-time comments + viewer counts
need a later infrastructure pass.

Mux env vars (same as main.py):
  MUX_TOKEN_ID
  MUX_TOKEN_SECRET
  MUX_API_BASE   (default: https://api.mux.com)
"""
import base64
import json
import os
import urllib.error
import urllib.request

from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from . import models as M
from .formatters import fmt_stream, update_tier


def _env(name: str, default: str = "") -> str:
    return (os.environ.get(name, default) or "").strip()


def _mux_base() -> str:
    return _env("MUX_API_BASE", "https://api.mux.com")


def _mux_auth_header() -> str:
    """Basic-auth header value for Mux API calls."""
    tid = _env("MUX_TOKEN_ID")
    sec = _env("MUX_TOKEN_SECRET")
    if not tid or not sec:
        return ""
    creds = base64.b64encode(f"{tid}:{sec}".encode()).decode()
    return f"Basic {creds}"


def _mux_request(method: str, path: str, body: dict = None, timeout: int = 15):
    """Thin Mux HTTP client. Returns parsed JSON 'data' field, or
    raises a string-able error if the call fails."""
    auth = _mux_auth_header()
    if not auth:
        raise RuntimeError("Mux credentials not configured")
    url = f"{_mux_base()}{path}"
    data = json.dumps(body).encode() if body is not None else None
    headers = {"Authorization": auth, "Content-Type": "application/json"}
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            text = resp.read().decode("utf-8", errors="replace")
            parsed = json.loads(text) if text else {}
            return parsed.get("data", {})
    except urllib.error.HTTPError as e:
        body_text = e.read().decode("utf-8", errors="replace")[:200]
        raise RuntimeError(f"Mux {e.code}: {body_text}")
    except urllib.error.URLError as e:
        raise RuntimeError(f"Mux network error: {e.reason}")


# ════════════════════════════════════════════════════════════════
# POST /api/live/start
# ════════════════════════════════════════════════════════════════
@api_view(["POST"])
@permission_classes([IsAuthenticated])
def live_start(request):
    """Start a Mux live stream for the calling user. If they already
    have an active stream, returns that one (idempotent — matches
    main.py)."""
    u = request.user
    existing = M.LiveStream.objects.filter(owner=u, is_live=True).order_by("-created_at").first()
    if existing:
        # Caller is the owner by construction → ingest secrets are
        # safe to return.
        return Response(fmt_stream(existing, u, is_owner=True))

    title = (request.data.get("title") if isinstance(request.data, dict) else "") or ""
    title = title.strip() or f"{u.display_name or u.username}'s Live"

    try:
        mux = _mux_request("POST", "/video/v1/live-streams", body={
            "playback_policy": ["public"],
            "new_asset_settings": {"playback_policy": ["public"]},
            "latency_mode": "low",
            "reconnect_window": 60,
        })
    except RuntimeError as e:
        return Response({"detail": str(e)}, status=status.HTTP_502_BAD_GATEWAY)

    playback_id = ""
    if mux.get("playback_ids"):
        playback_id = mux["playback_ids"][0].get("id", "")

    stream = M.LiveStream.objects.create(
        owner=u,
        mux_stream_id=mux.get("id", ""),
        mux_playback_id=playback_id,
        stream_key=mux.get("stream_key", ""),
        rtmp_url="rtmps://global-live.mux.com:443/app",
        title=title[:200],
        is_live=True,
    )
    # Going live awards influence bonus (parity with main.py)
    u.influence_score = (u.influence_score or 0) + 100
    update_tier(u)
    u.save(update_fields=["influence_score", "tier"])

    return Response(fmt_stream(stream, u, is_owner=True), status=status.HTTP_201_CREATED)


# ════════════════════════════════════════════════════════════════
# POST /api/live/{id}/end
# ════════════════════════════════════════════════════════════════
@api_view(["POST"])
@permission_classes([IsAuthenticated])
def live_end(request, stream_id):
    stream = M.LiveStream.objects.filter(pk=stream_id, owner=request.user).first()
    if not stream:
        return Response({"detail": "Stream not found"}, status=status.HTTP_404_NOT_FOUND)
    # Tell Mux to complete; ignore errors (we still want to mark ended
    # locally even if Mux is unreachable)
    if stream.mux_stream_id:
        try:
            _mux_request("PUT", f"/video/v1/live-streams/{stream.mux_stream_id}/complete")
        except RuntimeError:
            pass
    stream.is_live = False
    stream.ended_at = timezone.now()
    stream.save(update_fields=["is_live", "ended_at"])
    return Response({"ended": True})


# ════════════════════════════════════════════════════════════════
# GET /api/live/active — public list
# ════════════════════════════════════════════════════════════════
@api_view(["GET"])
@permission_classes([AllowAny])
def live_active(request):
    streams = (
        M.LiveStream.objects
        .filter(is_live=True)
        .select_related("owner")
        .order_by("-created_at")
    )
    # Public list — `is_owner=False` so Mux ingest secrets stay out
    # of the response. (Previously this leaked stream_key for every
    # active stream — anyone could hijack the RTMP ingest.)
    viewer_id = getattr(request.user, "id", None)
    return Response([
        fmt_stream(s, s.owner, is_owner=(viewer_id == s.owner_id))
        for s in streams
    ])


# ════════════════════════════════════════════════════════════════
# GET /api/live/{id} — single stream info
# ════════════════════════════════════════════════════════════════
@api_view(["GET"])
@permission_classes([AllowAny])
def live_detail(request, stream_id):
    s = M.LiveStream.objects.select_related("owner").filter(pk=stream_id).first()
    if not s:
        return Response({"detail": "Stream not found"}, status=status.HTTP_404_NOT_FOUND)
    # Owner-only ingest secret. Anonymous + non-owner viewers see
    # everything except `stream_key` + `rtmp_url`.
    viewer_id = getattr(request.user, "id", None)
    return Response(fmt_stream(s, s.owner, is_owner=(viewer_id == s.owner_id)))
