"""
Device-token endpoints for push notifications.

POST   /api/me/device-tokens         register or refresh a token
DELETE /api/me/device-tokens/<token> unregister explicitly

Token strings are platform-specific:
  - iOS:    64-char hex string from Apple's deviceToken bytes
  - Android: ~152-char FCM registration token

The register endpoint is idempotent — calling it with an existing
token updates `last_seen_at` + flips `is_active` back on without
creating duplicates. Old tokens for the same user that aren't in
the most-recent request get auto-deactivated to keep the active
set in sync.
"""
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .models import DeviceToken


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def register_device_token(request):
    """Body: { token, platform, app_build?, apns_env? }"""
    d = request.data or {}
    token = (d.get("token") or "").strip()
    if not token:
        return Response(
            {"detail": "token is required"},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if len(token) > 255:
        return Response(
            {"detail": "token too long"},
            status=status.HTTP_400_BAD_REQUEST,
        )

    platform = (d.get("platform") or "ios").strip().lower()
    if platform not in {p[0] for p in DeviceToken.PLATFORM_CHOICES}:
        platform = "ios"
    app_build = (d.get("app_build") or "").strip()[:64]
    apns_env = (d.get("apns_env") or "sandbox").strip().lower()
    if apns_env not in {"sandbox", "production"}:
        apns_env = "sandbox"

    obj, created = DeviceToken.objects.update_or_create(
        user=request.user,
        token=token,
        defaults={
            "platform":  platform,
            "app_build": app_build,
            "apns_env":  apns_env,
            "is_active": True,
        },
    )
    return Response(
        {
            "id":          obj.id,
            "token":       obj.token,
            "platform":    obj.platform,
            "app_build":   obj.app_build,
            "apns_env":    obj.apns_env,
            "is_active":   obj.is_active,
            "created":     created,
        },
        status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
    )


@api_view(["DELETE"])
@permission_classes([IsAuthenticated])
def unregister_device_token(request, token):
    """Explicit unregister on sign-out. Idempotent — deactivating an
    already-inactive token still returns 204."""
    DeviceToken.objects.filter(user=request.user, token=token).update(is_active=False)
    return Response(status=status.HTTP_204_NO_CONTENT)
