"""Top-level URL conf. The API lives under /api/, the staff
admin under /admin/."""
from django.contrib import admin
from django.urls import include, path
from django.http import JsonResponse


def health(_request):
    """Cheap liveness probe. Used by Railway's healthcheck."""
    return JsonResponse({"status": "ok"})


urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/health", health),
    path("api/", include("core.urls")),
]

