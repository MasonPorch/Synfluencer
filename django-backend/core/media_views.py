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
from .security import client_ip, rate_limit


IMG_MAX = 10 * 1024 * 1024     # 10 MB
VID_MAX = 100 * 1024 * 1024    # 100 MB


# Magic-byte sniffers — the client-supplied Content-Type header is
# trusted up to a point, but we also verify the file's actual bytes
# match the claimed type. Defends against a malicious .svg / .html
# labeled image/jpeg getting through the startswith("image/") gate
# and then being served back via Cloudinary or (worse) the base64
# data-URL avatar fallback.
_IMG_MAGIC = {
    b"\xff\xd8\xff":                 "image/jpeg",   # JPEG
    b"\x89PNG\r\n\x1a\n":            "image/png",    # PNG
    b"GIF87a":                       "image/gif",
    b"GIF89a":                       "image/gif",
    b"RIFF":                         "image/webp",   # WebP (also AVI/WAV — verified via "WEBP" at offset 8)
    b"\x00\x00\x00 ftypheic":        "image/heic",
    b"\x00\x00\x00 ftypheix":        "image/heic",
    b"\x00\x00\x00 ftypmif1":        "image/heif",
}
_VID_MAGIC = (
    b"\x00\x00\x00\x18ftyp",  # MP4 ftyp box
    b"\x00\x00\x00\x1cftyp",
    b"\x00\x00\x00\x20ftyp",
    b"\x00\x00\x00\x14ftyp",
    b"\x1aE\xdf\xa3",         # WebM / Matroska EBML header
)


def _sniff_image(b: bytes) -> bool:
    """Return True if b starts with a known image magic. WebP needs
    the secondary "WEBP" check at offset 8 because RIFF is also
    AVI / WAV."""
    if not b:
        return False
    if b.startswith(b"RIFF") and len(b) >= 12 and b[8:12] == b"WEBP":
        return True
    return any(b.startswith(m) for m in _IMG_MAGIC if m != b"RIFF")


def _sniff_video(b: bytes) -> bool:
    if not b:
        return False
    return any(b.startswith(m) for m in _VID_MAGIC)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@parser_classes([MultiPartParser, FormParser])
def upload_media(request):
    """POST /api/upload — multipart file → Cloudinary → {url, public_id, type}"""
    # Rate limit: 40 uploads / hr per user. Defends against
    # authenticated-attacker burning the Cloudinary bandwidth budget.
    rate_limit("upload", str(request.user.id), max_hits=40, window_s=3600)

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

    # Magic-byte verification — client-supplied Content-Type can be
    # spoofed (label a .svg with embedded JS as image/jpeg). Read the
    # first 32 bytes + verify they match the claimed type before
    # passing the bytes to Cloudinary.
    file_bytes = f.read()
    head = file_bytes[:32]
    if resource_type == "image" and not _sniff_image(head):
        return Response({"detail": "File doesn't look like a real image"},
                        status=status.HTTP_400_BAD_REQUEST)
    if resource_type == "video" and not _sniff_video(head):
        return Response({"detail": "File doesn't look like a real video"},
                        status=status.HTTP_400_BAD_REQUEST)

    try:
        result = cloud_upload(file_bytes, f.name or "upload", resource_type)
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
    # 20 avatar uploads / day / user — way more than anyone needs,
    # tight enough to make brute-force-fill-the-Cloudinary-bucket
    # impractical.
    rate_limit("upload-avatar", str(request.user.id), max_hits=20, window_s=86400)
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
    # Magic-byte verification — same threat as upload_media. Without
    # this, the base64-data-URL fallback below would happily embed
    # an SVG/HTML blob as `data:image/jpeg;base64,...` based on a
    # spoofed Content-Type; rendering it in an `<img>` could trigger
    # SVG-XSS in browsers that auto-detect.
    if not _sniff_image(file_bytes[:32]):
        return Response({"detail": "File doesn't look like a real image"},
                        status=status.HTTP_400_BAD_REQUEST)
    avatar_url = ""
    try:
        result = cloud_upload(file_bytes, f.name or "avatar", "image")
        avatar_url = result.get("url", "")
    except CloudinaryError:
        # Fallback: data URL inline. Force a safe MIME label rather
        # than echoing the client-supplied content_type (which could
        # be `text/html` masquerading as the broader image/* gate).
        # Sniffed-image bytes only — so labeling as jpeg is correct
        # for the common path (a real PNG mislabeled as jpeg in a
        # data URL still renders correctly because browsers sniff
        # the actual bytes too).
        b64 = base64.b64encode(file_bytes).decode("ascii")
        avatar_url = f"data:image/jpeg;base64,{b64}"

    request.user.avatar_url = avatar_url
    request.user.save(update_fields=["avatar_url"])
    return Response({"avatar_url": avatar_url})
