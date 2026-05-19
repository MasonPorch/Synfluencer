"""
JWT + bcrypt authentication.

Token format (unchanged from the FastAPI era — same key, same alg,
same claims — so JWTs issued before the lib swap still verify):
  - HS256 signed with settings.SECRET_KEY
  - payload: { "sub": str(user_id), "exp": <unix timestamp> }
  - read from `Authorization: Bearer <token>`

Library note: we use PyJWT (not python-jose). python-jose is
abandoned upstream and 3.3.0 has CVE-2024-33663 (algorithm
confusion) + CVE-2024-33664 (DoS via crafted JWE). PyJWT 2.10+
covers the same HS256 surface, is actively maintained, and the
JWT bytes it emits are bit-for-bit interchangeable with jose's
for symmetric algorithms — no token invalidation on the swap.

Password verification still uses passlib's bcrypt context with
12 rounds + the 72-byte plaintext cap.
"""
from datetime import datetime, timedelta, timezone

import jwt as pyjwt
from django.conf import settings
from passlib.context import CryptContext
from rest_framework.authentication import BaseAuthentication
from rest_framework.exceptions import AuthenticationFailed

from .models import User


# ── Password hashing (mirrors main.py:pwd_ctx) ────────────────
pwd_ctx = CryptContext(schemes=["bcrypt"], deprecated="auto", bcrypt__rounds=12)


def hash_pw(plain: str) -> str:
    """Bcrypt-hash a password. 72-byte cap per bcrypt spec."""
    return pwd_ctx.hash((plain or "")[:72])


def verify_pw(plain: str, hashed: str) -> bool:
    """Constant-time verify. Swallows malformed-hash errors."""
    try:
        return pwd_ctx.verify((plain or "")[:72], hashed or "")
    except Exception:
        return False


# Precomputed dummy hash so login attempts against a nonexistent
# email still take ~bcrypt-verify time. Prevents account-enumeration
# via response-timing analysis. Matches main.py:_DUMMY_PW_HASH.
import secrets as _secrets
_DUMMY_PW_HASH = pwd_ctx.hash(_secrets.token_urlsafe(32))


def verify_pw_constant_time(plain: str, user: "User | None") -> bool:
    """Always runs a bcrypt verify even when user is None."""
    return verify_pw(plain, user.hashed_pw if user else _DUMMY_PW_HASH)


# ── JWT issuance + parsing ─────────────────────────────────────
def make_token(user_id: int) -> str:
    """Sign a JWT for the given user."""
    exp = datetime.now(timezone.utc) + timedelta(minutes=settings.JWT_EXPIRE_MINUTES)
    return pyjwt.encode(
        {"sub": str(user_id), "exp": exp},
        settings.SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )


def decode_token(token: str) -> int:
    """Decode a JWT to its user_id. Raises AuthenticationFailed on
    any tampering / expiry / malformed payload. ONLY accepts auth
    tokens — refuses tokens with any `typ` claim set (those are for
    other flows like password reset)."""
    if not token or len(token) > 4096:
        raise AuthenticationFailed("Invalid token")
    try:
        payload = pyjwt.decode(
            token, settings.SECRET_KEY, algorithms=[settings.JWT_ALGORITHM]
        )
        # Reject typed tokens (password-reset, etc.) to prevent
        # cross-flow token reuse. Auth tokens have no `typ` claim.
        if payload.get("typ"):
            raise AuthenticationFailed("Invalid token")
        uid = int(payload.get("sub", "0"))
    except (pyjwt.PyJWTError, ValueError, TypeError, KeyError):
        raise AuthenticationFailed("Invalid token")
    if uid <= 0:
        raise AuthenticationFailed("Invalid token")
    return uid


# ── Password-reset tokens (typed, short-lived) ────────────────
# Distinct from auth JWTs via the "typ": "pw_reset" claim. 30-min
# TTL — enough for an email round-trip + the user actually clicking
# the link, short enough to limit damage if intercepted. We bind
# the current hashed_pw into the token so changing the password
# (or any password reset) invalidates every outstanding reset link.

PW_RESET_TYP = "pw_reset"
PW_RESET_TTL_MINUTES = 30


def _pw_reset_fingerprint(hashed_pw: str) -> str:
    """First 12 chars of the bcrypt hash. Enough entropy that no two
    users share one + small enough to keep the JWT compact. Embedding
    it in the token means a successful password change immediately
    invalidates every still-pending reset link for that user."""
    return (hashed_pw or "")[:12]


def make_password_reset_token(user) -> str:
    """Returns a signed token the FE attaches to the email link."""
    exp = datetime.now(timezone.utc) + timedelta(minutes=PW_RESET_TTL_MINUTES)
    return pyjwt.encode(
        {
            "sub": str(user.id),
            "typ": PW_RESET_TYP,
            "fp":  _pw_reset_fingerprint(user.hashed_pw),
            "exp": exp,
        },
        settings.SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )


def decode_password_reset_token(token: str):
    """Returns (user_id, fingerprint) on success. Raises
    AuthenticationFailed on tampering / expiry / wrong type. Callers
    must additionally verify the fingerprint still matches the user's
    current hashed_pw before letting the reset proceed."""
    if not token or len(token) > 4096:
        raise AuthenticationFailed("Invalid token")
    try:
        payload = pyjwt.decode(
            token, settings.SECRET_KEY, algorithms=[settings.JWT_ALGORITHM]
        )
    except pyjwt.PyJWTError:
        raise AuthenticationFailed("Invalid or expired reset link")
    if payload.get("typ") != PW_RESET_TYP:
        # Refuse tokens of the wrong type (e.g. someone tried to use
        # their auth JWT as a reset token).
        raise AuthenticationFailed("Invalid reset link")
    try:
        uid = int(payload.get("sub", "0"))
    except (ValueError, TypeError):
        raise AuthenticationFailed("Invalid reset link")
    if uid <= 0:
        raise AuthenticationFailed("Invalid reset link")
    fp = str(payload.get("fp", ""))
    return uid, fp


# ── DRF authentication class ──────────────────────────────────
class JWTAuthentication(BaseAuthentication):
    """Reads `Authorization: Bearer <jwt>` and resolves to a User row.

    Returns (user, None) on success. Returns None when no header is
    present (DRF treats that as anonymous — per-view permission
    classes decide what to do). Raises AuthenticationFailed only
    when a header IS present but is malformed / forged / expired.
    """

    keyword = "Bearer"

    def authenticate(self, request):
        auth_header = request.META.get("HTTP_AUTHORIZATION", "")
        if not auth_header.lower().startswith(self.keyword.lower() + " "):
            return None  # anonymous — let permission classes decide
        token = auth_header[len(self.keyword) + 1:].strip()
        uid = decode_token(token)
        try:
            user = User.objects.get(pk=uid, is_active=True)
        except User.DoesNotExist:
            raise AuthenticationFailed("Invalid token")
        return (user, None)

    def authenticate_header(self, request):
        return "Bearer"
