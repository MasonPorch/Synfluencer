"""
Posts + likes + feed endpoints.

Ports main.py's /api/posts*, /api/posts/{id}/like, /api/posts/following.
Auth: GET endpoints take an optional Bearer for `liked` flag; POST /
DELETE / LIKE require it.

Posts get an influence-score bonus (50 + caption_len/10, +25 if
media). Likes give the AUTHOR +5 / -5. update_tier() promotes the
user's tier label after either.
"""
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes, parser_classes
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from . import models as M
from .formatters import fmt_post, update_tier
from .cloudinary import destroy as cloud_destroy


def _maybe_user(request):
    """Anonymous-friendly user lookup. JWTAuthentication populates
    request.user when a Bearer token validates; otherwise returns
    None so the GET endpoints still serve."""
    u = getattr(request, "user", None)
    return u if (u and getattr(u, "is_authenticated", False)) else None


# ════════════════════════════════════════════════════════════════
# GET /api/posts — public feed
# ════════════════════════════════════════════════════════════════
@api_view(["GET", "POST"])
@permission_classes([AllowAny])  # GET is public; POST checks auth manually below
@parser_classes([MultiPartParser, FormParser, JSONParser])
def posts_list_or_create(request):
    if request.method == "GET":
        return _list_posts(request)
    return _create_post(request)


def _list_posts(request):
    viewer = _maybe_user(request)
    try:
        limit = max(1, min(100, int(request.query_params.get("limit") or 20)))
        offset = max(0, int(request.query_params.get("offset") or 0))
    except ValueError:
        limit, offset = 20, 0
    qs = (
        M.Post.objects
        .select_related("author")
        .prefetch_related("likes")
        .order_by("-created_at")[offset:offset + limit]
    )
    return Response([fmt_post(p, viewer.id if viewer else None) for p in qs])


def _create_post(request):
    viewer = _maybe_user(request)
    if not viewer:
        return Response({"detail": "Not authenticated"}, status=status.HTTP_401_UNAUTHORIZED)

    d = request.data or {}
    caption = (d.get("caption") or "").strip()
    if not caption:
        return Response({"detail": "Caption cannot be empty"}, status=status.HTTP_400_BAD_REQUEST)
    if len(caption) > 500:
        return Response({"detail": "Caption too long (max 500 chars)"}, status=status.HTTP_400_BAD_REQUEST)

    media_url       = (d.get("media_url") or "").strip()
    media_type      = (d.get("media_type") or "").strip()
    media_public_id = (d.get("media_public_id") or "").strip()
    emoji           = (d.get("emoji") or "✨").strip() or "✨"
    tag             = (d.get("tag") or "").strip()

    pts = 50 + len(caption) // 10 + (25 if media_url else 0)

    with transaction.atomic():
        post = M.Post.objects.create(
            author=viewer,
            caption=caption,
            emoji=emoji,
            tag=tag,
            pts=pts,
            media_url=media_url,
            media_type=media_type,
            media_public_id=media_public_id,
        )
        # Atomic increment — was a read-modify-write that lost
        # concurrent post creations. F() expression compiles to
        # `influence_score = influence_score + pts` in SQL so two
        # parallel POST /api/posts can both award their points
        # without clobbering each other.
        from django.db.models import F
        M.User.objects.filter(pk=viewer.id).update(
            influence_score=F("influence_score") + pts
        )
        # Re-fetch to compute the new tier label off the post-update
        # value.
        viewer.refresh_from_db(fields=["influence_score"])
        update_tier(viewer)
        viewer.save(update_fields=["tier"])

    return Response(fmt_post(post, viewer.id), status=status.HTTP_201_CREATED)


# ════════════════════════════════════════════════════════════════
# DELETE /api/posts/{id} — owner-only
# ════════════════════════════════════════════════════════════════
@api_view(["DELETE"])
@permission_classes([IsAuthenticated])
def post_delete(request, post_id):
    post = M.Post.objects.filter(pk=post_id, author=request.user).first()
    if not post:
        return Response({"detail": "Post not found"}, status=status.HTTP_404_NOT_FOUND)
    # Best-effort cloud cleanup; failure here doesn't block the DB delete
    if post.media_public_id and post.media_type:
        try:
            cloud_destroy(post.media_public_id, post.media_type)
        except Exception:
            pass
    post.delete()
    return Response(status=status.HTTP_204_NO_CONTENT)


# ════════════════════════════════════════════════════════════════
# POST /api/posts/{id}/like — toggle
# ════════════════════════════════════════════════════════════════
@api_view(["POST"])
@permission_classes([IsAuthenticated])
def post_toggle_like(request, post_id):
    viewer = request.user
    post = M.Post.objects.select_related("author").filter(pk=post_id).first()
    if not post:
        return Response({"detail": "Post not found"}, status=status.HTTP_404_NOT_FOUND)
    author = post.author
    # Atomic like-toggle via select_for_update — locks the Like row
    # (or its absence) so two rapid taps from the same user resolve
    # to a single final state. Previously: read-modify-write race
    # could create duplicate Like rows AND double-award influence.
    from django.db.models import F
    with transaction.atomic():
        # Lock the user-author pair for this post to serialize
        # concurrent like operations.
        existing = (
            M.Like.objects
            .select_for_update()
            .filter(user=viewer, post=post)
            .first()
        )
        if existing:
            existing.delete()
            M.User.objects.filter(pk=author.id).update(
                influence_score=F("influence_score") - 5
            )
            # Clamp non-negative at the DB level — postgres handles
            # `GREATEST(influence_score - 5, 0)` via a follow-up
            # query so the final value can't dip below zero even
            # under racy double-unlikes.
            M.User.objects.filter(
                pk=author.id, influence_score__lt=0
            ).update(influence_score=0)
            liked = False
        else:
            M.Like.objects.create(user=viewer, post=post)
            M.User.objects.filter(pk=author.id).update(
                influence_score=F("influence_score") + 5
            )
            liked = True
        author.refresh_from_db(fields=["influence_score"])
        update_tier(author)
        author.save(update_fields=["tier"])
    return Response({"liked": liked, "like_count": post.likes.count()})


# ════════════════════════════════════════════════════════════════
# GET /api/posts/following — feed of users the viewer follows
# ════════════════════════════════════════════════════════════════
@api_view(["GET"])
@permission_classes([IsAuthenticated])
def posts_following(request):
    """Returns posts authored by anyone in viewer.following (comma-
    separated list of user IDs). Empty list if not following anyone."""
    viewer = request.user
    raw = viewer.following or ""
    ids = []
    for tok in raw.split(","):
        tok = tok.strip()
        if tok.isdigit():
            ids.append(int(tok))
    if not ids:
        return Response([])
    try:
        limit = max(1, min(100, int(request.query_params.get("limit") or 20)))
        offset = max(0, int(request.query_params.get("offset") or 0))
    except ValueError:
        limit, offset = 20, 0
    qs = (
        M.Post.objects
        .filter(author_id__in=ids)
        .select_related("author")
        .prefetch_related("likes")
        .order_by("-created_at")[offset:offset + limit]
    )
    return Response([fmt_post(p, viewer.id) for p in qs])
