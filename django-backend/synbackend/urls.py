"""Top-level URL conf:
  /admin/             → Django admin (staff)
  /api/*              → JSON API
  /legal/{slug}       → server-rendered legal pages
  /event/{code}       → unlisted event-drop upload portal
"""
from django.contrib import admin
from django.urls import include, path
from django.http import JsonResponse
from core import public_views as pv


def health(_request):
    """Cheap liveness probe. Used by Railway's healthcheck."""
    return JsonResponse({"status": "ok"})


urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/health", health),
    path("api/", include("core.urls")),
    path("legal/<slug:slug>", pv.legal_page, name="legal_page"),
    path("event/<str:code>",  pv.event_drop_page, name="event_drop_page"),
]


