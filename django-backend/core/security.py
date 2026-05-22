"""
Security envelope — rate limiting + lockout + input validators.

Matches the FastAPI side's behavior:
  * rate_limit(scope, key, max_hits, window_s) — sliding window
  * login lockout — N failures in window → block for cooldown
  * validate_username + validate_password — same rules as main.py

In-process, in-memory storage is fine for now: a single Railway
service has a single process. If we ever scale horizontally we'd
swap these for Redis-backed equivalents (the API stays identical).
"""
import re
import time
import threading
from collections import deque, defaultdict
from typing import Optional

from rest_framework.exceptions import APIException, AuthenticationFailed
from rest_framework import status


# ── Rate limiter (sliding window) ─────────────────────────────
_rl_lock = threading.Lock()
_rl_hits: "dict[tuple[str, str], deque[float]]" = defaultdict(deque)


class RateLimited(APIException):
    status_code = status.HTTP_429_TOO_MANY_REQUESTS
    default_detail = "Too many requests."
    default_code = "throttled"


def rate_limit(scope: str, key: str, *, max_hits: int, window_s: int) -> None:
    """Raise RateLimited if `key` has exceeded `max_hits` in the last
    `window_s` seconds for `scope`. Otherwise records the hit."""
    if not key:
        return
    now = time.time()
    cutoff = now - window_s
    bucket_key = (scope, key)
    with _rl_lock:
        bucket = _rl_hits[bucket_key]
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= max_hits:
            raise RateLimited()
        bucket.append(now)


# ── Login lockout (per ip+email pair) ─────────────────────────
_LOCKOUT_SEC = 15 * 60
_LOCKOUT_THRESHOLD = 5
_lockout_lock = threading.Lock()
_login_fails: "dict[str, deque[float]]" = defaultdict(deque)
_lockout_until: "dict[str, float]" = {}


def _lockout_keys(ip: str, email: str) -> "list[str]":
    return [f"ip:{ip}", f"email:{email.lower()}" if email else None]


def is_login_blocked(ip: str, email: str) -> bool:
    now = time.time()
    with _lockout_lock:
        for k in _lockout_keys(ip, email):
            if k and _lockout_until.get(k, 0) > now:
                return True
    return False


def record_login_failure(ip: str, email: str) -> None:
    now = time.time()
    cutoff = now - _LOCKOUT_SEC
    with _lockout_lock:
        for k in _lockout_keys(ip, email):
            if not k:
                continue
            bucket = _login_fails[k]
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            bucket.append(now)
            if len(bucket) >= _LOCKOUT_THRESHOLD:
                _lockout_until[k] = now + _LOCKOUT_SEC


def reset_login_failures(ip: str, email: str) -> None:
    with _lockout_lock:
        for k in _lockout_keys(ip, email):
            if not k:
                continue
            _login_fails.pop(k, None)
            _lockout_until.pop(k, None)


class LoginLocked(APIException):
    status_code = status.HTTP_429_TOO_MANY_REQUESTS
    default_detail = "Too many failed attempts. Try again in a few minutes."
    default_code = "lockout"


# ── Client IP extraction ──────────────────────────────────────
def client_ip(request) -> str:
    fwd = request.META.get("HTTP_X_FORWARDED_FOR", "")
    if fwd:
        return fwd.split(",")[0].strip()[:64]
    return (request.META.get("REMOTE_ADDR") or "")[:64]


# ── Input validators (mirror main.py) ─────────────────────────
USERNAME_RE = re.compile(r"^[A-Za-z0-9_.\-]{2,30}$")
BAD_PWS = {
    "password", "12345678", "qwerty123", "synfluencer",
    "letmein123", "iloveyou", "welcome1", "abc12345",
}


class ValidationError(APIException):
    status_code = status.HTTP_400_BAD_REQUEST
    default_detail = "Invalid input"
    default_code = "invalid"

    def __init__(self, detail: str):
        super().__init__(detail=detail)


def validate_username(uname: str) -> None:
    """Same rules as main.py:validate_username. Raises 400 on failure."""
    if not uname or not USERNAME_RE.match(uname):
        raise ValidationError(
            "Username must be 2-30 chars (letters, numbers, _ . -)"
        )


def validate_password(pw: str) -> None:
    """Length + simple strength rule + banlist. Matches main.py."""
    if not pw or len(pw) < 8:
        raise ValidationError("Password must be at least 8 characters")
    if len(pw) > 200:
        raise ValidationError("Password too long")
    if pw.lower() in BAD_PWS:
        raise ValidationError("Password is too common — pick a different one")
    # Light entropy nudge: require at least two character classes.
    classes = sum([
        any(c.islower() for c in pw),
        any(c.isupper() for c in pw),
        any(c.isdigit() for c in pw),
        any(not c.isalnum() for c in pw),
    ])
    if classes < 2:
        raise ValidationError("Password needs a mix of letter types or symbols")


# ── Request-body normalization ────────────────────────────────
def data_dict(request) -> dict:
    """Return request.data as a dict, or {} for anything else.

    Was: every view did `d = request.data or {}` then `d.get(...)`.
    Problem: if a client POSTs a JSON array `[]` or a string `"x"`,
    `request.data or {}` keeps the truthy non-dict (because non-empty
    array is truthy and even an empty array isn't `None`), and the
    next `.get()` raises `AttributeError: 'list' object has no
    attribute 'get'`. DRF rendered that as a generic 500. Now any
    non-dict body silently becomes {} and the field validators
    (which the views run AFTER reading `d`) emit the proper 400.

    Use this everywhere instead of `request.data or {}`.
    """
    d = getattr(request, "data", None)
    return d if isinstance(d, dict) else {}
