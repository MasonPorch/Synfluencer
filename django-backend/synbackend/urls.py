"""Top-level URL conf:
  /                    → SPA shell (synfluencer.html)
  /<spa-file>          → CSS / JS / manifest / service-worker
  /assets/<path>       → SPA static assets (logos, Elly + Zay folders)
  /admin/              → Django admin (staff)
  /api/*               → JSON API
  /legal/{slug}        → server-rendered legal pages
  /event/{code}        → unlisted event-drop upload portal
  /{feed|portal|...}   → alternate HTML pages from the FastAPI side
"""
from django.contrib import admin
from django.urls import include, path, re_path
from django.http import JsonResponse
from core import public_views as pv
from core import static_views as sv


def health(_request):
    """Cheap liveness probe. Used by Railway's healthcheck."""
    return JsonResponse({"status": "ok"})


# Brand-styled 404 — Django picks this up by name. Replaces the
# default debug-or-bare-server 404 with a runway-themed page from
# core.public_views.not_found.
handler404 = "core.public_views.not_found"


urlpatterns = [
    # ── SPA + static (FastAPI replacement) ──────────────
    path("",            sv.spa_index, name="spa_index"),
    path("assets/<path:rel>", sv.asset, name="asset"),

    # Top-level allowlisted files: CSS / JS / manifest / SW
    # + robots.txt + sitemap.xml. The handler enforces the
    # _TOP_LEVEL_ALLOWED set; the regex is a tight URL-layer
    # filter so we don't grab arbitrary garbage like /.env.
    re_path(r"^(?P<filename>[A-Za-z0-9._-]+\.(?:css|js|json|txt|xml))$",
            sv.spa_file, name="spa_file"),

    # Alternate HTML aliases — /feed, /portal, /studio, /command, /profile
    path("feed",    sv.spa_alias, {"name": "feed"}),
    path("portal",  sv.spa_alias, {"name": "portal"}),
    path("studio",  sv.spa_alias, {"name": "studio"}),
    path("command", sv.spa_alias, {"name": "command"}),
    path("profile", sv.spa_alias, {"name": "profile"}),

    # ── Admin + JSON API ────────────────────────────────
    path("admin/", admin.site.urls),
    path("api/health", health),
    path("api/", include("core.urls")),

    # ── HTML routes that aren't part of the SPA ─────────
    path("legal/<slug:slug>",  pv.legal_page,      name="legal_page"),
    path("event/<str:code>",   pv.event_drop_page, name="event_drop_page"),
]


