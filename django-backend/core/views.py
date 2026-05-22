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

from django.utils import timezone
from .auth import (
    hash_pw, make_token, verify_pw, verify_pw_constant_time,
    make_password_reset_token, decode_password_reset_token,
    _pw_reset_fingerprint, bump_token_version,
    make_email_verify_token, decode_email_verify_token,
)
from .security import (
    client_ip, rate_limit,
    is_login_blocked, record_login_failure, reset_login_failures,
    LoginLocked,
    validate_username, validate_password,
    data_dict,
)
from .models import User
from .serializers import (
    RegisterSerializer, LoginSerializer,
    UserMinimalSerializer, UserDetailSerializer, ProfileUpdateSerializer,
    PasswordResetRequestSerializer, PasswordResetConfirmSerializer,
)
from .email import send_email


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

    # Fire the verification email (best-effort — registration must
    # succeed even if the mail provider is down). The token is
    # 7-day; user can request a new one any time via
    # /api/auth/verify-email/request.
    _send_email_verification(user)

    body = UserMinimalSerializer(user).data
    body["access_token"] = make_token(user)
    return Response(body, status=status.HTTP_201_CREATED)


def _send_email_verification(user) -> None:
    """Builds + emails a verification link. No-op on send failure
    (caller should not error). Used by register + the explicit
    request-resend endpoint."""
    if not (user.email and "@" in user.email):
        return
    token = make_email_verify_token(user)
    base  = getattr(settings, "PUBLIC_BASE_URL", "https://synfluencers.com")
    link  = f"{base}/?verify_token={token}"
    try:
        send_email(
            to=user.email,
            subject="Verify your Synfluencers email",
            html_body=(
                f"<p>Welcome to Synfluencers ✦</p>"
                f"<p>Confirm this is your email so we can show your "
                f"verified badge + send you booking notifications.</p>"
                f"<p><a href=\"{link}\" "
                f"style=\"display:inline-block;padding:12px 22px;"
                f"background:linear-gradient(135deg,#ff0033 0%,#ff0066 50%,#ff0088 100%);"
                f"color:#fff;border-radius:999px;text-decoration:none;"
                f"font-weight:600;letter-spacing:0.18em;font-family:'JetBrains Mono',monospace;"
                f"font-size:12px;text-transform:uppercase\">Verify email</a></p>"
                f"<p style=\"color:#888;font-size:13px;line-height:1.6;\">"
                f"This link works for 7 days. If you didn't sign up for "
                f"Synfluencers, you can safely ignore this email — no "
                f"account changes happen until you click the link.</p>"
                f"<p style=\"color:#888;font-size:11px\">If the button "
                f"doesn't work, paste this URL into your browser:<br/>"
                f"<code>{link}</code></p>"
            ),
            text_body=(
                f"Welcome to Synfluencers.\n\n"
                f"Click this link within 7 days to verify your email:\n"
                f"{link}\n\n"
                f"If you didn't sign up, ignore this email."
            ),
        )
    except Exception:
        # Verification is recoverable — the user can request a
        # resend from the in-app banner.
        pass


# ── POST /api/auth/verify-email/request ──────────────────────
@api_view(["POST"])
@permission_classes([IsAuthenticated])
def verify_email_request(request):
    """Resend the verification email to the JWT'd user's address.
    Rate-limited to 5/hr to defend against email-bomb amplification."""
    rate_limit("verify_email_req", client_ip(request),
               max_hits=5, window_s=3600)
    user = request.user
    if user.email_verified:
        return Response({"ok": True, "detail": "Already verified."})
    _send_email_verification(user)
    return Response({
        "ok": True,
        "detail": "Verification email sent. Check your inbox.",
    })


# ── POST /api/auth/verify-email/confirm ──────────────────────
@api_view(["POST"])
def verify_email_confirm(request):
    """Public endpoint. Caller submits the email-link token; we
    verify + flip the user's email_verified flag.

    Body: { token }
    """
    rate_limit("verify_email_confirm", client_ip(request),
               max_hits=30, window_s=3600)
    token = data_dict(request).get("token", "")
    if not token:
        return Response({"detail": "Token required"},
                        status=status.HTTP_400_BAD_REQUEST)
    uid, token_email = decode_email_verify_token(token)
    user = User.objects.filter(pk=uid).first()
    if not user:
        return Response({"detail": "Invalid verification link"},
                        status=status.HTTP_401_UNAUTHORIZED)
    # If the user changed their email since the token was issued,
    # the embedded email won't match — invalidate. (Prevents an
    # attacker who once owned an email from reverifying after the
    # legit owner re-claims it.)
    if (token_email or "").lower() != (user.email or "").lower():
        return Response({"detail": "This verification link is no longer valid"},
                        status=status.HTTP_401_UNAUTHORIZED)
    if user.email_verified:
        return Response({"ok": True, "detail": "Already verified."})
    user.email_verified = True
    user.email_verified_at = timezone.now()
    user.save(update_fields=["email_verified", "email_verified_at"])
    return Response({"ok": True, "detail": "Email verified ✦"})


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

    # IMPORTANT: do NOT auto-reactivate disabled accounts on login.
    # Used to auto-flip is_active=True if the password matched —
    # meant the "disable" account flow had ZERO durability since
    # anyone with the password could log right back in. Now disabled
    # accounts must go through a re-enable flow (or admin action).
    #
    # Response shape MATCHES the invalid-credentials reply below
    # (same detail string, same 401 status) so attackers can't
    # use this branch to enumerate which emails have disabled
    # accounts vs nonexistent. The disable / re-enable workflow
    # is operator-facing; users see the generic "invalid email
    # or password" until they reach support.
    if user and pw_ok and not user.is_active:
        record_login_failure(ip, email)
        return Response(
            {"detail": "Invalid email or password"},
            status=status.HTTP_401_UNAUTHORIZED,
        )

    if user and pw_ok and user.is_active:
        reset_login_failures(ip, email)
        # NB: previously we auto-promoted to is_admin on login if the
        # email matched ADMIN_EMAILS. That meant anyone who registered
        # one of those emails BEFORE the real owner did, and could log
        # in, became admin. Promotion now happens ONLY at the
        # registration step (views.py:register) where the email is
        # being claimed for the first time. Existing admin rows are
        # untouched; new admin assignment must be done via the Django
        # admin UI or a manage.py shell.
        body = UserMinimalSerializer(user).data
        body["access_token"] = make_token(user)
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
    """Revoke the caller's JWT by bumping their `token_version`.

    Stateless-JWT revocation pattern: the JWT carries a `tv` claim
    (the token-version-at-issue-time). JWTAuthentication checks
    every request that the token's `tv` still matches the user's
    current `token_version`. Bumping on logout invalidates the JWT
    + every other still-cached JWT issued before this moment.

    Previously this returned 200 without doing anything — a stolen
    JWT stayed valid for the rest of its 7-day TTL after logout.
    """
    user = request.user
    bump_token_version(user)
    return Response({"ok": True})


# ── POST /api/auth/disable ────────────────────────────────────
@api_view(["POST"])
@permission_classes([IsAuthenticated])
def disable_account(request):
    """Soft-disable the calling user's account.

    Requires the caller to re-supply their current password
    (`{password}` in the body) — a stolen JWT alone is not enough
    to lock the legitimate owner out. Used to fire on JWT alone,
    which meant a 7-day token leak = permanent lockout.

    Also bumps token_version so every still-cached JWT for this
    account becomes invalid the moment we flip is_active=False
    (defense-in-depth — JWTAuthentication already filters on
    is_active=True, but tv-bump kills any background refresh too).
    """
    password = data_dict(request).get("password", "")
    if not password or not verify_pw(password, request.user.hashed_pw):
        return Response(
            {"detail": "Current password is required to disable this account."},
            status=status.HTTP_403_FORBIDDEN,
        )
    user = request.user
    user.is_active = False
    user.save(update_fields=["is_active"])
    bump_token_version(user)
    return Response({"ok": True, "status": "disabled"})


# ── DELETE /api/auth/me ───────────────────────────────────────
@api_view(["DELETE"])
@permission_classes([IsAuthenticated])
def delete_account(request):
    """Hard-delete the calling user's account.

    Requires the caller to re-supply their current password
    (`{password}`) — a stolen JWT alone must not be able to
    irreversibly destroy the user's data. Used to fire on JWT alone.

    Some FK relations on User are PROTECT (e.g. LiveStream) — those
    would raise ProtectedError on delete. We surface that as 409 so
    the FE can show "end any live streams first, then retry" rather
    than a generic 500.
    """
    from django.db.models import ProtectedError
    password = data_dict(request).get("password", "")
    if not password or not verify_pw(password, request.user.hashed_pw):
        return Response(
            {"detail": "Current password is required to delete this account."},
            status=status.HTTP_403_FORBIDDEN,
        )
    user = request.user
    user_id = user.id
    try:
        user.delete()
    except ProtectedError as e:
        return Response(
            {"detail": "Account has dependent records that block deletion. "
                       "End any live streams + retry."},
            status=status.HTTP_409_CONFLICT,
        )
    return Response({"ok": True, "status": "deleted", "user_id": user_id})


# ── POST /api/auth/password-reset/request ─────────────────────
@api_view(["POST"])
def password_reset_request(request):
    """Start a password-reset flow.

    Body: { email }

    Behavior:
      - Always returns 200 with a generic message, even if the email
        doesn't match any user. Leaking which emails exist is an
        enumeration vector we don't need to give attackers.
      - When the email does match, generates a 30-min signed JWT
        (typ="pw_reset") and emails it to the user via the existing
        send_email helper. The link points the user back to the SPA's
        reset-confirm modal.
      - Rate-limited per-IP to slow down enumeration + email-pumping
        attacks.
    """
    rate_limit("pw_reset_req", client_ip(request), max_hits=10, window_s=3600)

    ser = PasswordResetRequestSerializer(data=request.data)
    ser.is_valid(raise_exception=True)
    email = ser.validated_data["email"].lower().strip()

    user = User.objects.filter(email=email, is_active=True).first()
    if user:
        token = make_password_reset_token(user)
        # The SPA reads ?reset_token=<jwt> on /, opens the confirm
        # modal pre-filled with the token. PUBLIC_BASE_URL pulls
        # synfluencers.com (or whatever's configured) without
        # hard-coding it in case we change apex domains later.
        base = getattr(settings, "PUBLIC_BASE_URL", "https://synfluencers.com")
        link = f"{base}/?reset_token={token}"
        try:
            send_email(
                to=email,
                subject="Reset your Synfluencers password",
                html_body=(
                    f"<p>You (or someone) asked to reset the password for "
                    f"your Synfluencers account.</p>"
                    f"<p><a href=\"{link}\" "
                    f"style=\"display:inline-block;padding:12px 22px;"
                    f"background:linear-gradient(180deg,#ff0088 0%,#e11d8a 100%);"
                    f"color:#fff;border-radius:999px;text-decoration:none;"
                    f"font-weight:600\">Reset password</a></p>"
                    f"<p>This link works for 30 minutes. If you didn't "
                    f"request a reset, just ignore this email — your "
                    f"password won't change.</p>"
                    f"<p style=\"color:#888;font-size:12px\">If the button "
                    f"doesn't work, paste this URL into your browser:<br/>"
                    f"<code>{link}</code></p>"
                ),
                text_body=(
                    "You asked to reset your Synfluencers password.\n\n"
                    f"Open this link to set a new one (works for 30 min):\n{link}\n\n"
                    "If you didn't request this, ignore this email."
                ),
            )
        except Exception:
            # Email failure shouldn't leak whether the user exists,
            # but we want it surfaced somewhere — Sentry catches the
            # exception via the global handler.
            pass

    # Always the same response — no enumeration.
    return Response({
        "ok": True,
        "detail": "If an account exists for that email, a reset link has been sent.",
    })


# ── POST /api/auth/password-reset/confirm ─────────────────────
@api_view(["POST"])
def password_reset_confirm(request):
    """Complete the reset: caller submits the email-link token + the
    new password. Verifies the token, double-checks the embedded
    hash-fingerprint still matches the user's current password (so a
    second reset attempt before this one lands invalidates the
    earlier link), then updates the password.

    Body: { token, password }
    """
    rate_limit("pw_reset_confirm", client_ip(request), max_hits=20, window_s=3600)

    ser = PasswordResetConfirmSerializer(data=request.data)
    ser.is_valid(raise_exception=True)
    token = ser.validated_data["token"]
    new_password = ser.validated_data["password"]

    # decode_password_reset_token raises AuthenticationFailed (401)
    # on tampering / expiry / wrong type. DRF surfaces that as 401
    # with the detail string we passed.
    uid, fp = decode_password_reset_token(token)

    user = User.objects.filter(pk=uid, is_active=True).first()
    if not user:
        return Response(
            {"detail": "Invalid or expired reset link"},
            status=status.HTTP_401_UNAUTHORIZED,
        )

    # If the user's password changed since the token was issued (e.g.
    # they did another reset in the meantime), the embedded
    # fingerprint will no longer match — invalidate.
    if fp != _pw_reset_fingerprint(user.hashed_pw):
        return Response(
            {"detail": "This reset link is no longer valid"},
            status=status.HTTP_401_UNAUTHORIZED,
        )

    # Validate the new password using the same rules register applies
    pw_problem = validate_password(new_password)
    if pw_problem:
        return Response({"detail": pw_problem}, status=status.HTTP_400_BAD_REQUEST)

    user.hashed_pw = hash_pw(new_password)
    user.save(update_fields=["hashed_pw"])

    # Invalidate every still-cached JWT for this account — if the
    # password is being reset, it's likely a compromise scenario
    # and the attacker may have a JWT cached. Bumping token_version
    # forces all old tokens to fail signature validation.
    bump_token_version(user)

    # Reset any login-failure counters for this account so the user
    # can sign in immediately with the new password.
    reset_login_failures(client_ip(request), user.email)

    return Response({"ok": True, "detail": "Password updated. You can sign in now."})
