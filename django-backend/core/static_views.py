"""
Static-file + SPA-shell views — everything the FastAPI side serves
from disk that ISN'T behind /api/.

The SPA + its assets + service worker + manifest all live in the
REPO ROOT, one directory up from django-backend/. We resolve them
relative to BASE_DIR.parent. WhiteNoise covers Django's own
collectstatic output (admin assets etc.); these views cover the
hand-curated SPA files that aren't part of Django's static system.

Path validation on /assets/<rel:path> mirrors main.py exactly:
  · 2-segment max depth (one level of subfolder)
  · per-segment regex ^[A-Za-z0-9._-]{1,80}$
  · explicit '..' / '.' / '' rejection
"""
import os
import re
from pathlib import Path
from django.conf import settings
from django.http import FileResponse, Http404, HttpResponse
from django.views.decorators.cache import cache_control
from django.views.decorators.http import require_http_methods

# @_require_get_or_head only allows GET. We use the broader form to also allow
# HEAD — uptime monitors, smoke tests, and SSL probes all use HEAD,
# and serving 405 on those is just noise.
_require_get_or_head = require_http_methods(["GET", "HEAD"])


# SPA assets (synfluencer.html, .css, .js, assets/, etc.) live INSIDE
# django-backend/ so they're part of Railway's build context. Earlier
# they lived at the repo root, but Railway's "Root Directory =
# django-backend" setting meant they weren't copied into the image →
# `/` returned 404. Same code path on local dev (BASE_DIR is still
# the django-backend/ folder regardless of where you run from).
SPA_ROOT = Path(settings.BASE_DIR)

# Files that should be permitted at the repo root. Conservative
# allowlist — only well-known top-level entries. /assets/* has its
# own (stricter) handler below.
_TOP_LEVEL_ALLOWED = {
    "synfluencer.html", "synfluencer.css", "synfluencer.js",
    "service-worker.js", "manifest.json",
    "robots.txt", "sitemap.xml",
}

# Optional alternate HTML pages from the FastAPI side. We keep the
# routes but they're low-traffic and may not be relevant to current
# product — port only if the FE still references them.
_HTML_ALIASES = {
    "feed":    "feed.html",
    "portal":  "portal.html",
    "studio":  "studio.html",
    "command": "command.html",
    "profile": "profile.html",
}

_MIME = {
    "html": "text/html; charset=utf-8",
    "css":  "text/css; charset=utf-8",
    "js":   "application/javascript; charset=utf-8",
    "json": "application/json; charset=utf-8",
    "svg":  "image/svg+xml",
    "png":  "image/png",
    "jpg":  "image/jpeg", "jpeg": "image/jpeg",
    "webp": "image/webp",
    "gif":  "image/gif",
    "ico":  "image/x-icon",
    "mp4":  "video/mp4",
    "mov":  "video/quicktime",
    "webm": "video/webm",
    "ogg":  "video/ogg",
    # Audio — for the landing-page background-music toggle and
    # any future <audio> sources. Without explicit mime types,
    # FileResponse defaults to application/octet-stream, which
    # Safari + iOS Safari refuse to play.
    "mp3":  "audio/mpeg",
    "m4a":  "audio/mp4",
    "wav":  "audio/wav",
    "txt":  "text/plain; charset=utf-8",
    "xml":  "application/xml",
}


def _mime_for(path: str) -> str:
    ext = path.rsplit(".", 1)[-1].lower() if "." in path else ""
    return _MIME.get(ext, "application/octet-stream")


def _safe_serve(rel_path: str, *, cache_seconds: int = 300):
    """Serve a file from SPA_ROOT with strict path validation.
    rel_path is the relative path INSIDE django-backend/ — '..' is
    rejected unconditionally."""
    if not rel_path or ".." in rel_path:
        raise Http404("Not found")
    full = SPA_ROOT / rel_path
    if not full.exists() or not full.is_file():
        raise Http404("Not found")
    resp = FileResponse(open(full, "rb"), content_type=_mime_for(rel_path))
    if cache_seconds:
        resp["Cache-Control"] = f"public, max-age={cache_seconds}"
    return resp


# ════════════════════════════════════════════════════════════════
# THE SPA SHELL — Synfluencer.html at /
# ════════════════════════════════════════════════════════════════
@_require_get_or_head
def spa_index(request):
    """Serve synfluencer.html as the SPA root. Short cache because
    we ship visual + functional changes constantly; SW handles
    offline + actual cache management for installed PWAs."""
    return _safe_serve("synfluencer.html", cache_seconds=60)


# ════════════════════════════════════════════════════════════════
# SPA bundle files — CSS / JS / manifest / SW
# ════════════════════════════════════════════════════════════════
@_require_get_or_head
def spa_file(request, filename: str):
    """Top-level allowlist for hand-curated SPA files. Anything
    outside _TOP_LEVEL_ALLOWED returns 404 so we don't accidentally
    expose .py / .env / etc."""
    if filename not in _TOP_LEVEL_ALLOWED:
        raise Http404("Not found")
    # Service worker MUST NOT be cached — the whole point of the
    # network-first SW is fresh deploys land on first reload.
    cache = 0 if filename == "service-worker.js" else 300
    resp = _safe_serve(filename, cache_seconds=cache)
    if filename == "service-worker.js":
        resp["Cache-Control"] = "no-store, no-cache, must-revalidate"
        # Allow SW to control the whole origin (matches FastAPI behavior)
        resp["Service-Worker-Allowed"] = "/"
    return resp


# ════════════════════════════════════════════════════════════════
# Alternate HTML pages (low-traffic; kept for parity)
# ════════════════════════════════════════════════════════════════
@_require_get_or_head
def spa_alias(request, name: str):
    target = _HTML_ALIASES.get(name)
    if not target:
        raise Http404("Not found")
    return _safe_serve(target, cache_seconds=60)


# ════════════════════════════════════════════════════════════════
# /assets/* — same strict validator as main.py
# ════════════════════════════════════════════════════════════════
_ASSET_SEGMENT_RE = re.compile(r"^[A-Za-z0-9._-]{1,80}$")


@_require_get_or_head
def asset(request, rel: str):
    """Serve files from SPA_ROOT/assets/. Mirrors main.py's
    /assets/{rel:path} validator: max two segments, segment regex
    [A-Za-z0-9._-]{1,80}, no '.' / '..' / empty segments."""
    if not rel or len(rel) > 200:
        raise Http404("Not found")
    segments = rel.split("/")
    if len(segments) > 2:
        raise Http404("Not found")
    for seg in segments:
        if not _ASSET_SEGMENT_RE.fullmatch(seg) or seg in (".", "..", ""):
            raise Http404("Not found")
    full = SPA_ROOT / "assets" / rel
    if not full.exists() or not full.is_file():
        raise Http404("Not found")
    resp = FileResponse(open(full, "rb"), content_type=_mime_for(rel))
    resp["Cache-Control"] = "public, max-age=86400"
    return resp
