"""
Email delivery — Resend HTTPS API with SMTP fallback.

Mirrors the FastAPI side's send_email() exactly: same env vars,
same backend-pick logic, same call-time backend resolution (so
rotating env vars without a restart works).

Env vars (shared with FastAPI side — same names, same semantics):
    RESEND_API_KEY      preferred, HTTPS API
    SMTP_HOST           SMTP fallback
    SMTP_PORT           default 587 (STARTTLS); 465 for SMTPS
    SMTP_USER, SMTP_PASS
    SMTP_FROM           sender address
    SMTP_FROM_NAME      sender display name (default 'Synfluencer')
    NOTIFY_EMAIL        admin notification target (default = SMTP_FROM)

send_email() never raises — it logs and returns. Background-task
callers can fire-and-forget without try/except scaffolding.
"""
import logging
import os
import smtplib
import ssl
import threading
from email.message import EmailMessage

import urllib.request
import urllib.error
import json as _json


# ── Env vars (call _env() each time so live rotation works) ──
def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


def _backend() -> str:
    if _env("RESEND_API_KEY"):
        return "resend_http"
    if _env("SMTP_HOST") and _env("SMTP_USER") and _env("SMTP_PASS"):
        return "smtp"
    return "disabled"


def _from_address() -> str:
    smtp_from = _env("SMTP_FROM") or _env("SMTP_USER")
    if not smtp_from:
        return ""
    name = _env("SMTP_FROM_NAME", "Synfluencer")
    return f"{name} <{smtp_from}>" if name else smtp_from


# ── Logger — emits to stdout so Railway shows the per-send lines ──
log = logging.getLogger("synfluencer.email")
if not log.handlers:
    _h = logging.StreamHandler()
    _h.setFormatter(logging.Formatter("%(asctime)s [%(name)s] %(levelname)s: %(message)s"))
    log.addHandler(_h)
log.setLevel(logging.INFO)
log.propagate = False


# ── Resend HTTPS API ─────────────────────────────────────────────
def _send_via_resend(to: str, subject: str, html: str, text: str) -> dict:
    sender = _from_address()
    if not sender:
        return {"ok": False, "backend": "resend_http",
                "error": "SMTP_FROM (sender) not configured"}
    payload = {"from": sender, "to": [to], "subject": subject, "html": html}
    if text:
        payload["text"] = text
    data = _json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        "https://api.resend.com/emails",
        data=data,
        headers={
            "Authorization": f"Bearer {_env('RESEND_API_KEY')}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            body = resp.read().decode("utf-8", errors="replace")
            try:
                parsed = _json.loads(body)
            except Exception:
                parsed = {}
            return {"ok": True, "backend": "resend_http",
                    "status": resp.status,
                    "provider_id": parsed.get("id", "")}
    except urllib.error.HTTPError as e:
        try:
            body = _json.loads(e.read().decode("utf-8", errors="replace"))
            msg = body.get("message") or body.get("name") or str(e)
        except Exception:
            msg = str(e)
        return {"ok": False, "backend": "resend_http",
                "status": e.code, "error": msg}
    except (urllib.error.URLError, OSError) as e:
        return {"ok": False, "backend": "resend_http",
                "error": f"network: {type(e).__name__}: {e}"}
    except Exception as e:
        return {"ok": False, "backend": "resend_http",
                "error": f"{type(e).__name__}: {e}"}


# ── SMTP fallback ────────────────────────────────────────────────
def _send_via_smtp(to: str, subject: str, html: str, text: str) -> dict:
    host = _env("SMTP_HOST")
    sender = _from_address()
    if not host or not sender:
        return {"ok": False, "backend": "smtp",
                "error": "SMTP_HOST and/or SMTP_FROM not configured"}
    port = int(_env("SMTP_PORT", "587") or 587)
    user = _env("SMTP_USER")
    pw = _env("SMTP_PASS")
    msg = EmailMessage()
    msg["From"] = sender
    msg["To"] = to
    msg["Subject"] = subject
    if text:
        msg.set_content(text)
    if html:
        if text:
            msg.add_alternative(html, subtype="html")
        else:
            msg.set_content(html, subtype="html")
    try:
        if port == 465:
            ctx = ssl.create_default_context()
            s = smtplib.SMTP_SSL(host, port, timeout=15, context=ctx)
        else:
            s = smtplib.SMTP(host, port, timeout=15)
            s.ehlo()
            s.starttls(context=ssl.create_default_context())
            s.ehlo()
        if user and pw:
            s.login(user, pw)
        try:
            s.send_message(msg)
        finally:
            try: s.quit()
            except Exception: pass
        return {"ok": True, "backend": "smtp"}
    except Exception as e:
        return {"ok": False, "backend": "smtp",
                "error": f"{type(e).__name__}: {e}"}


# ── Public entry point ───────────────────────────────────────────
def send_email(*, to: str, subject: str, html_body: str = "",
               text_body: str = "") -> bool:
    """Send an email. Never raises. Returns True on confirmed delivery."""
    if not to:
        log.warning("send_email called with empty 'to' — skipping")
        return False
    backend = _backend()
    if backend == "disabled":
        log.warning("send_email skip to=%s reason=no_backend_configured "
                    "subject=%s", to, subject[:80])
        return False

    result = (_send_via_resend if backend == "resend_http" else _send_via_smtp)(
        to, subject, html_body, text_body
    )

    # If Resend fails AND SMTP is also configured, try SMTP as last resort.
    if not result["ok"] and backend == "resend_http" \
       and _env("SMTP_HOST") and _env("SMTP_USER") and _env("SMTP_PASS"):
        log.warning("send_email fallback to=%s resend_http_err=%s",
                    to, result.get("error", "?"))
        result = _send_via_smtp(to, subject, html_body, text_body)

    if result["ok"]:
        log.info("send_email ok to=%s backend=%s id=%s",
                 to, result["backend"], result.get("provider_id", ""))
        return True
    log.error("send_email FAIL to=%s backend=%s error=%s",
              to, result.get("backend", "?"), result.get("error", "?"))
    return False


# ── Fire-and-forget wrapper ──────────────────────────────────────
# FastAPI uses BackgroundTasks. Django doesn't have a built-in, but
# for fire-and-forget emails (no caller observing the result) a
# daemon thread is fine — the response returns immediately. Use
# Celery later if these grow into anything that needs durability.
def schedule(fn, *args, **kwargs):
    """Run fn(*args, **kwargs) in a daemon thread. Same semantics as
    FastAPI's background.add_task(fn, *args). Never raises."""
    def _runner():
        try:
            fn(*args, **kwargs)
        except Exception:
            log.exception("background task crashed: %s", fn.__name__)
    t = threading.Thread(target=_runner, daemon=True, name=f"bg-{fn.__name__}")
    t.start()
    return t


def notify_targets() -> list:
    """Parse NOTIFY_EMAIL into a list of recipient addresses."""
    raw = _env("NOTIFY_EMAIL")
    return [t.strip() for t in raw.split(",") if t.strip()]
