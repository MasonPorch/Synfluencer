"""
Authentication compatible with the FastAPI side.

The token format MUST match main.py's make_token() / get_current_user()
exactly so a user authenticated against either backend can talk to the
other one. Both sides:
  - sign with HS256
  - use the SAME SECRET_KEY env var
  - payload: { "sub": str(user_id), "exp": <unix timestamp> }
  - read from `Authorization: Bearer <token>`

Password verification uses passlib with the SAME CryptContext
configuration (bcrypt, 12 rounds, 72-byte plaintext cap) so hashes
created by either backend verify on both.
"""
from datetime import datetime, timedelta, timezone

from django.conf import settings
from jose import jwt, JWTError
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


# ── JWT issuance + parsing (mirrors main.py:make_token) ───────
def make_token(user_id: int) -> str:
    """Sign a JWT for the given user. Matches main.py exactly."""
    exp = datetime.now(timezone.utc) + timedelta(minutes=settings.JWT_EXPIRE_MINUTES)
    return jwt.encode(
        {"sub": str(user_id), "exp": exp},
        settings.SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )


def decode_token(token: str) -> int:
    """Decode a JWT to its user_id. Raises AuthenticationFailed on
    any tampering / expiry / malformed payload."""
    if not token or len(token) > 4096:
        raise AuthenticationFailed("Invalid token")
    try:
        payload = jwt.decode(
            token, settings.SECRET_KEY, algorithms=[settings.JWT_ALGORITHM]
        )
        uid = int(payload.get("sub", "0"))
    except (JWTError, ValueError, TypeError, KeyError):
        raise AuthenticationFailed("Invalid token")
    if uid <= 0:
        raise AuthenticationFailed("Invalid token")
    return uid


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
