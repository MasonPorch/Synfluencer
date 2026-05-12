"""
Email diagnostic — tries the Resend HTTPS API first (if RESEND_API_KEY is
set) and the SMTP path second (if SMTP_HOST + creds are set). Walks each
backend end-to-end with full debug output so the failure mode is obvious.

Run locally (uses your shell env):
    python smtp_diag.py you@example.com

Run with the exact env vars Railway has set on the live app:
    railway run python smtp_diag.py you@example.com

What it prints:
  1. What env vars are set (secrets masked)
  2. Resend HTTPS API:  request → response (status + provider error body)
  3. SMTP path:         DNS / TCP / EHLO / STARTTLS / AUTH / MAIL FROM /
                        RCPT TO / DATA  (full wire log via debuglevel=2)
  4. Verdict per backend — accepted / which step failed

If a backend prints "OK" but you still don't see the email, the problem
is downstream (spam folder, Resend dashboard shows bounce, domain not
fully verified). Check the provider's UI in that case.
"""
import os, sys, ssl, socket, smtplib, json
from email.message import EmailMessage

try:
    import urllib.request as _ur
    import urllib.error as _ue
except Exception:
    _ur = _ue = None

def mask(v: str, keep: int = 4) -> str:
    if not v: return "(unset)"
    if len(v) <= keep: return "*" * len(v)
    return v[:keep] + "*" * (len(v) - keep)

# Resend HTTPS API
RESEND_KEY = os.environ.get("RESEND_API_KEY", "")

# SMTP fallback
HOST      = os.environ.get("SMTP_HOST", "")
PORT      = int(os.environ.get("SMTP_PORT", "587"))
USER      = os.environ.get("SMTP_USER", "")
PASS      = os.environ.get("SMTP_PASS", "")

# Sender identity (shared)
FROM      = os.environ.get("SMTP_FROM", USER)
FROM_NAME = os.environ.get("SMTP_FROM_NAME", "Synfluencer")

to = sys.argv[1] if len(sys.argv) > 1 else FROM
if not to:
    print("usage: python smtp_diag.py recipient@example.com")
    sys.exit(2)

print("=" * 64)
print(" EMAIL DIAGNOSTIC")
print("=" * 64)
print(f"  RESEND_API_KEY = {mask(RESEND_KEY, 6)}    (len={len(RESEND_KEY)})")
print(f"  SMTP_HOST      = {HOST or '(unset)'}")
print(f"  SMTP_PORT      = {PORT}")
print(f"  SMTP_USER      = {USER or '(unset)'}")
print(f"  SMTP_PASS      = {mask(PASS)}    (len={len(PASS)})")
print(f"  SMTP_FROM      = {FROM or '(unset!)'}")
print(f"  SMTP_FROM_NAME = {FROM_NAME}")
print(f"  recipient      = {to}")
print("-" * 64)

if not FROM:
    print("FAIL: SMTP_FROM is required (verified sender address).")
    sys.exit(1)

# ──────────────────────────────────────────────────────────
# Resend HTTPS API
# ──────────────────────────────────────────────────────────
if RESEND_KEY and _ur:
    print("\n[Resend HTTPS API] POST https://api.resend.com/emails")
    print("-" * 64)
    body = json.dumps({
        "from": f"{FROM_NAME} <{FROM}>" if FROM_NAME else FROM,
        "to": [to],
        "subject": "Synfluencer email diagnostic ✦ (HTTPS)",
        "text": "If you can read this, the Resend HTTPS API path works.",
        "html": "<p style='font:14px Inter,sans-serif'>If you can read this, "
                "<b>the Resend HTTPS API path works end-to-end</b>.</p>",
    }).encode("utf-8")
    req = _ur.Request("https://api.resend.com/emails", data=body, method="POST")
    req.add_header("Authorization", f"Bearer {RESEND_KEY}")
    req.add_header("Content-Type", "application/json")
    try:
        with _ur.urlopen(req, timeout=15) as r:
            text = r.read().decode("utf-8", "replace")
            print(f"  status: {r.status}")
            print(f"  body:   {text}")
            print("\nOK: Resend HTTPS accepted the message.")
            print("If it never arrives, the problem is downstream — check the")
            print("Resend Emails tab (delivered? bounced? complaint?) and Gmail")
            print("Promotions/Spam folder.")
    except _ue.HTTPError as e:
        text = e.read().decode("utf-8", "replace") if hasattr(e, "read") else ""
        print(f"  HTTP {e.code}: {text[:500]}")
        if e.code == 403:
            print("\n→ 403 usually means the sending DOMAIN is not verified.")
            print("  Go to Resend → Domains, verify the domain in SMTP_FROM,")
            print("  then re-run this.")
        elif e.code == 401:
            print("\n→ 401 means the API key is wrong / revoked. Rotate it in")
            print("  Resend → API Keys and update RESEND_API_KEY.")
    except Exception as e:
        print(f"  network: {type(e).__name__}: {e}")
elif RESEND_KEY:
    print("\n[Resend HTTPS API] skipped — urllib unavailable")
else:
    print("\n[Resend HTTPS API] skipped — RESEND_API_KEY not set")

# ──────────────────────────────────────────────────────────
# SMTP path
# ──────────────────────────────────────────────────────────
if not HOST:
    print("\n[SMTP] skipped — SMTP_HOST not set")
    sys.exit(0)
print("\n[SMTP] full transaction follows")
print("-" * 64)

# 1. DNS + TCP reachability
print(f"\n[1/3] Resolving {HOST}:{PORT} ...")
try:
    addr = socket.getaddrinfo(HOST, PORT, type=socket.SOCK_STREAM)[0]
    print(f"      resolved to {addr[4][0]}")
except Exception as e:
    print(f"      DNS FAILED: {e}")
    sys.exit(1)

print(f"[2/3] Opening TCP socket ...")
try:
    s = socket.create_connection((HOST, PORT), timeout=10)
    s.close()
    print("      TCP connect OK")
except Exception as e:
    print(f"      TCP FAILED: {e}")
    print("      (firewall? wrong port? Railway egress blocked?)")
    sys.exit(1)

# 2. Full SMTP transaction with set_debuglevel(2)
print(f"\n[3/3] Full SMTP transaction (wire debug below)")
print("-" * 60)
try:
    if PORT == 465:
        srv = smtplib.SMTP_SSL(HOST, PORT, timeout=15, context=ssl.create_default_context())
    else:
        srv = smtplib.SMTP(HOST, PORT, timeout=15)
    srv.set_debuglevel(2)   # prints the full wire conversation
    if PORT != 465:
        srv.ehlo()
        srv.starttls(context=ssl.create_default_context())
        srv.ehlo()
    if USER and PASS:
        srv.login(USER, PASS)

    msg = EmailMessage()
    msg["From"]    = f"{FROM_NAME} <{FROM}>"
    msg["To"]      = to
    msg["Subject"] = "Synfluencer SMTP diagnostic ✦"
    msg.set_content("If you can read this, SMTP works end-to-end.")
    msg.add_alternative(
        "<p style='font:14px Inter,sans-serif'>If you can read this, "
        "<b>SMTP works end-to-end</b>. The problem isn't your SMTP setup.</p>",
        subtype="html",
    )
    srv.send_message(msg)
    srv.quit()
    print("-" * 60)
    print(f"\nOK: server accepted the message for {to}.")
    print("If it never arrives, the problem is downstream:")
    print("  - check spam / promotions folder")
    print("  - check Resend 'Emails' tab for the delivery status")
    print("  - confirm sender domain is verified in Resend")
except smtplib.SMTPAuthenticationError as e:
    print(f"\nAUTH FAILED: {e}")
    print("  Wrong SMTP_USER / SMTP_PASS. For Resend, SMTP_USER must be 'resend'")
    print("  and SMTP_PASS must be the API key (starts with re_).")
    sys.exit(1)
except smtplib.SMTPSenderRefused as e:
    print(f"\nSENDER REFUSED: {e}")
    print("  The 'From' address isn't authorised. Verify the sending domain")
    print("  in Resend → Domains, or use a from-address on a verified domain.")
    sys.exit(1)
except smtplib.SMTPRecipientsRefused as e:
    print(f"\nRECIPIENT REFUSED: {e}")
    sys.exit(1)
except Exception as e:
    print(f"\nFAILED: {type(e).__name__}: {e}")
    sys.exit(1)
