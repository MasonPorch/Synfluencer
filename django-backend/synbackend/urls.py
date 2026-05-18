"""Top-level URL conf. The whole API lives under /api/."""
from django.urls import include, path
from django.http import JsonResponse


def health(_request):
    """Cheap liveness probe. Used by Railway's healthcheck."""
    return JsonResponse({"status": "ok"})


urlpatterns = [
    path("api/health", health),
    path("api/", include("core.urls")),
]
