"""
Media upload endpoints — /api/upload + /api/me/avatar.

Both proxy bytes to Cloudinary via core/cloudinary.upload(). Auth
required for both. Size caps mirror main.py exactly:
  · images: 10 MB
  · videos: 100 MB
  · avatars: 10 MB (image only)
"""
import base64
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes, parser_classes
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .cloudinary import upload as cloud_upload, CloudinaryError


IMG_MAX = 10 * 1024 * 1024     # 10 MB
VID_MAX = 100 * 1024 * 1024    # 100 MB


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@parser_classes([MultiPartParser, FormParser])
def upload_media(request):
    """POST /api/upload — multipart file → Cloudinary → {url, public_id, type}"""
    f = request.FILES.get("file")
    if not f:
        return Response({"detail": "No file uploaded"}, status=status.HTTP_400_BAD_REQUEST)

    content_type = (f.content_type or "").lower()
    if content_type.startswith("image/"):
        resource_type, cap = "image", IMG_MAX
    elif content_type.startswith("video/"):
        resource_type, cap = "video", VID_MAX
    else:
        return Response({"detail": "Only images and videos are allowed"},
                        status=status.HTTP_400_BAD_REQUEST)

    if f.size == 0:
        return Response({"detail": "Empty file"}, status=status.HTTP_400_BAD_REQUEST)
    if f.size > cap:
        return Response({"detail": f"File too large (max {cap // (1024 * 1024)}MB)"},
                        status=status.HTTP_400_BAD_REQUEST)

    try:
        result = cloud_upload(f.read(), f.name or "upload", resource_type)
    except CloudinaryError as e:
        return Response({"detail": str(e)}, status=status.HTTP_502_BAD_GATEWAY)
    return Response({
        "url":       result["url"],
        "public_id": result["public_id"],
        "type":      resource_type,
    })


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@parser_classes([MultiPartParser, FormParser])
def upload_avatar(request):
    """POST /api/me/avatar — image-only. Cloudinary if configured;
    base64 data-URL fallback so dev without Cloudinary still works."""
    f = request.FILES.get("file")
    if not f:
        return Response({"detail": "No file uploaded"}, status=status.HTTP_400_BAD_REQUEST)
    content_type = (f.content_type or "image/jpeg").lower()
    if not content_type.startswith("image/"):
        return Response({"detail": "Images only"}, status=status.HTTP_400_BAD_REQUEST)
    if f.size == 0:
        return Response({"detail": "Empty file"}, status=status.HTTP_400_BAD_REQUEST)
    if f.size > IMG_MAX:
        return Response({"detail": "Image too large (max 10MB)"},
                        status=status.HTTP_400_BAD_REQUEST)

    file_bytes = f.read()
    avatar_url = ""
    try:
        result = cloud_upload(file_bytes, f.name or "avatar", "image")
        avatar_url = result.get("url", "")
    except CloudinaryError:
        # Fallback: data URL inline. Same fallback main.py uses.
        b64 = base64.b64encode(file_bytes).decode("ascii")
        avatar_url = f"data:{content_type};base64,{b64}"

    request.user.avatar_url = avatar_url
    request.user.save(update_fields=["avatar_url"])
    return Response({"avatar_url": avatar_url})
