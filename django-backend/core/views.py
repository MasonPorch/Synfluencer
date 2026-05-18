"""
Auth endpoints — register, login, me, update-me.

Routes mounted at /api/auth/ in core/urls.py. Wire-compatible with
the FastAPI /api/register /api/login /api/me endpoints (same input
shape, same response shape) so the frontend can call EITHER backend
during cutover.
"""
from django.conf import settings
from django.db import IntegrityError
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .auth import (
    hash_pw, make_token, verify_pw_constant_time,
)
from .security import (
    client_ip, rate_limit,
    is_login_blocked, record_login_failure, reset_login_failures,
    LoginLocked,
    validate_username, validate_password,
)
from .models import User
from .serializers import (
    RegisterSerializer, LoginSerializer,
    UserMinimalSerializer, UserDetailSerializer, ProfileUpdateSerializer,
)


# ── POST /api/auth/register ───────────────────────────────────
@api_view(["POST"])
def register(request):
    """Open registration. Returns access_token + user payload."""
    rate_limit("register", client_ip(request), max_hits=8, window_s=3600)

    ser = RegisterSerializer(data=request.data)
    ser.is_valid(raise_exception=True)
    data = ser.validated_data

    email = data["email"].lower().strip()
    raw_username = (data.get("username") or email.split("@")[0]).strip()
    validate_username(raw_username)        # raises 400 on failure
    validate_password(data["password"])    # raises 400 on weak / banned

    # Uniqueness — explicit 409 so the FE can show specific errors.
    if User.objects.filter(email=email).exists():
        return Response(
            {"detail": "An account with that email already exists"},
            status=status.HTTP_409_CONFLICT,
        )
    if User.objects.filter(username=raw_username).exists():
        return Response(
            {"detail": "That username is taken"},
            status=status.HTTP_409_CONFLICT,
        )

    try:
        user = User.objects.create(
            email=email,
            username=raw_username,
            display_name=(data.get("display_name") or raw_username)[:120],
            hashed_pw=hash_pw(data["password"]),
            is_active=True,
            is_admin=email in settings.ADMIN_EMAILS,
            age=data.get("age") or 0,
            bio=(data.get("bio") or "")[:280],
            interests=(data.get("interests") or "")[:500],
        )
    except IntegrityError:
        # Race condition — someone else registered the same email/username
        # between our uniqueness check and this insert.
        return Response(
            {"detail": "An account with that email or username already exists"},
            status=status.HTTP_409_CONFLICT,
        )

    body = UserMinimalSerializer(user).data
    body["access_token"] = make_token(user.id)
    return Response(body, status=status.HTTP_201_CREATED)


# ── POST /api/auth/login ──────────────────────────────────────
@api_view(["POST"])
def login(request):
    """Email + password → access_token + user payload."""
    ip = client_ip(request)
    ser = LoginSerializer(data=request.data)
    ser.is_valid(raise_exception=True)
    email = ser.validated_data["email"].lower().strip()
    password = ser.validated_data["password"]

    # 1) brute-force lockout
    if is_login_blocked(ip, email):
        raise LoginLocked()
    # 2) generic per-IP rate limit on top of lockout
    rate_limit("login", ip, max_hits=20, window_s=300)

    user = User.objects.filter(email=email).first()
    # Constant-time bcrypt verify even on missing-user — defends
    # against email-enumeration via response timing.
    pw_ok = verify_pw_constant_time(password, user)

    if user and pw_ok and user.is_active:
        reset_login_failures(ip, email)
        # Bootstrap admin from settings.ADMIN_EMAILS
        if email in settings.ADMIN_EMAILS and not user.is_admin:
            user.is_admin = True
            user.save(update_fields=["is_admin"])
        body = UserMinimalSerializer(user).data
        body["access_token"] = make_token(user.id)
        return Response(body)

    record_login_failure(ip, email)
    return Response(
        {"detail": "Invalid email or password"},
        status=status.HTTP_401_UNAUTHORIZED,
    )


# ── GET /api/auth/me ──────────────────────────────────────────
@api_view(["GET", "PATCH"])
@permission_classes([IsAuthenticated])
def me(request):
    """GET → user payload. PATCH → partial update (returns refreshed payload)."""
    if request.method == "GET":
        return Response(UserDetailSerializer(request.user).data)

    # PATCH
    ser = ProfileUpdateSerializer(request.user, data=request.data, partial=True)
    ser.is_valid(raise_exception=True)
    user = ser.save()
    return Response(UserDetailSerializer(user).data)


# ── POST /api/auth/logout ─────────────────────────────────────
@api_view(["POST"])
@permission_classes([IsAuthenticated])
def logout(request):
    """Stateless JWT — the client just discards the token. We return
    200 to keep the FE flow symmetric with the lockout / login endpoints.
    A future enhancement could blacklist token IDs server-side; not
    needed for parity with the FastAPI side which is also stateless."""
    return Response({"ok": True})


# ── POST /api/auth/disable ────────────────────────────────────
@api_view(["POST"])
@permission_classes([IsAuthenticated])
def disable_account(request):
    """Soft-disable the calling user's account.

    Sets is_active=False. Their JWT becomes useless immediately
    (JWTAuthentication filters on is_active=True). Their data is
    preserved — a successful login re-flips is_active=True so the
    account can be reactivated by just signing back in.

    This matches the FastAPI side's expectation that is_active is
    the single source of truth for "can this account log in"."""
    user = request.user
    user.is_active = False
    user.save(update_fields=["is_active"])
    return Response({"ok": True, "status": "disabled"})


# ── DELETE /api/auth/me ───────────────────────────────────────
@api_view(["DELETE"])
@permission_classes([IsAuthenticated])
def delete_account(request):
    """Hard-delete the calling user's account.

    Drops the row from syn_users. SQLAlchemy cascade=all,delete-orphan
    on the FastAPI side cascades to posts/likes/sponsors/etc. On the
    Django side we rely on the same FK cascade once those models land
    in Phase 2; for now the User row is the only thing we own.

    Irreversible. Frontend should require typed-confirmation before
    calling this (the SPA does — "type DELETE to confirm")."""
    user = request.user
    user_id = user.id
    user.delete()
    return Response({"ok": True, "status": "deleted", "user_id": user_id})
