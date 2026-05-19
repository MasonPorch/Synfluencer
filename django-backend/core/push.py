"""
Push notification dispatch — APNs (iOS) + FCM (Android).

Public surface:
    send_to_user(user, *, title, body, data=None, category=None)
    send_to_token(token_row, *, title, body, data=None, category=None)

When credentials aren't configured (no APNS_AUTH_KEY or
FCM_SERVER_KEY env vars), every send() is a logged no-op. This lets
the rest of the app trigger pushes optimistically without scattering
`if creds:` checks at every call site.

Wire format mirrors typical mobile-payload conventions:
    {
      "aps": {                              # iOS
        "alert": { "title": title, "body": body },
        "sound": "default",
        "category": category,
      },
      "data": { ... },                      # custom payload
    }

The actual APNs HTTP/2 client is intentionally NOT a dependency
of this module — the implementation lives below `_dispatch_apns`
and lazy-imports `httpx` on first use. If the user is shipping
production pushes we'll add `httpx + cryptography` to requirements;
until then this module compiles + runs as a no-op.
"""
from __future__ import annotations

import json
import logging
import os
import time
from typing import Any, Iterable

from .models import DeviceToken, User

log = logging.getLogger("synfluencer.push")
if not log.handlers:
    _h = logging.StreamHandler()
    _h.setFormatter(logging.Formatter(
        "%(asctime)s [%(name)s] %(levelname)s: %(message)s"
    ))
    log.addHandler(_h)
log.setLevel(logging.INFO)
log.propagate = False


# ── Env vars ──────────────────────────────────────────────────
def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


def _apns_configured() -> bool:
    """All four are required for APNs: a .p8 auth key body, its key
    ID, the Apple team ID, and the bundle id of the app."""
    return bool(
        _env("APNS_AUTH_KEY") and
        _env("APNS_KEY_ID") and
        _env("APNS_TEAM_ID") and
        _env("APNS_TOPIC")
    )


def _fcm_configured() -> bool:
    return bool(_env("FCM_SERVER_KEY"))


# ── Public API ────────────────────────────────────────────────

def send_to_user(
    user: User,
    *,
    title: str,
    body: str,
    data: dict | None = None,
    category: str | None = None,
) -> int:
    """Fan-out a push to every active device the user has registered.
    Returns the number of successful sends. Never raises."""
    tokens = DeviceToken.objects.filter(user=user, is_active=True)
    sent = 0
    for tok in tokens:
        ok = send_to_token(tok, title=title, body=body, data=data, category=category)
        if ok:
            sent += 1
    return sent


def send_to_token(
    token: DeviceToken,
    *,
    title: str,
    body: str,
    data: dict | None = None,
    category: str | None = None,
) -> bool:
    """Send a single push. Returns True on confirmed delivery,
    False on configured-but-failed or unconfigured-backend (logs)."""
    payload = _build_payload(title=title, body=body, data=data, category=category)
    if token.platform == "ios":
        return _dispatch_apns(token, payload)
    if token.platform == "android":
        return _dispatch_fcm(token, payload)
    log.warning("send_to_token unknown platform=%s tok_id=%s",
                token.platform, token.id)
    return False


# ── Payload construction ──────────────────────────────────────

def _build_payload(
    *,
    title: str,
    body: str,
    data: dict | None,
    category: str | None,
) -> dict:
    aps: dict[str, Any] = {
        "alert": {"title": title, "body": body},
        "sound": "default",
    }
    if category:
        aps["category"] = category
    out: dict[str, Any] = {"aps": aps}
    if data:
        out["data"] = data
    return out


# ── APNs (iOS) ────────────────────────────────────────────────

def _dispatch_apns(token: DeviceToken, payload: dict) -> bool:
    if not _apns_configured():
        log.info(
            "push skip apns tok_id=%s user_id=%s reason=no_apns_creds title=%r",
            token.id, token.user_id, payload.get("aps", {}).get("alert", {}).get("title", "")[:80]
        )
        return False
    # When this branch lands in prod, swap in httpx + jwt. Reference
    # implementation outlined here — kept in comments so we can wire
    # without re-deriving the JWT signing on the day APNs auth keys
    # arrive.
    #
    #   import httpx, jwt as pyjwt
    #   key   = _env("APNS_AUTH_KEY")          # .p8 file body
    #   kid   = _env("APNS_KEY_ID")
    #   team  = _env("APNS_TEAM_ID")
    #   topic = _env("APNS_TOPIC")             # bundle id
    #   now   = int(time.time())
    #   jwt_token = pyjwt.encode(
    #       {"iss": team, "iat": now},
    #       key,
    #       algorithm="ES256",
    #       headers={"alg": "ES256", "kid": kid},
    #   )
    #   host = ("api.push.apple.com" if token.apns_env == "production"
    #           else "api.sandbox.push.apple.com")
    #   url = f"https://{host}/3/device/{token.token}"
    #   r = httpx.post(url, json=payload, headers={
    #       "authorization": f"bearer {jwt_token}",
    #       "apns-topic": topic,
    #       "apns-push-type": "alert",
    #   }, timeout=10, http2=True)
    #   if r.status_code == 200:
    #       return True
    #   # 410 = device unregistered, mark inactive so we stop trying.
    #   if r.status_code == 410:
    #       DeviceToken.objects.filter(pk=token.id).update(is_active=False)
    #   return False
    log.warning(
        "push apns NOT SHIPPED tok_id=%s — drop the .p8 + env vars in "
        "Railway then uncomment the httpx call in core/push.py",
        token.id,
    )
    return False


# ── FCM (Android) ─────────────────────────────────────────────

def _dispatch_fcm(token: DeviceToken, payload: dict) -> bool:
    if not _fcm_configured():
        log.info(
            "push skip fcm tok_id=%s user_id=%s reason=no_fcm_creds",
            token.id, token.user_id
        )
        return False
    # Same deferred-implementation note as APNs — we'll swap in real
    # FCM HTTP v1 when Android lands. The legacy server-key API is
    # being deprecated by Google; aim for OAuth2 + service account.
    log.warning("push fcm NOT SHIPPED tok_id=%s", token.id)
    return False
