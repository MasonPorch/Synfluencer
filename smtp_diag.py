"""
SMTP diagnostic — runs through the same code path send_email() uses in main.py,
but with full SMTP wire-level debug output so you can see exactly what the
server says back.

Run locally:
    python smtp_diag.py you@example.com

Run with the exact env vars Railway has set on the live app:
    railway run python smtp_diag.py you@example.com

It prints (in order):
  1. Which env vars are set (values masked)
  2. DNS / TCP reachability of SMTP_HOST:SMTP_PORT
  3. The full EHLO / STARTTLS / AUTH / MAIL FROM / RCPT TO / DATA conversation
  4. The final outcome — whether the server accepted the mail for delivery

If step 4 says "accepted" but you still don't get the email, the problem is
post-acceptance (spam folder, Resend bouncing it, domain not verified, etc).
Check the Resend "Emails" tab in that case.
"""
import os, sys, ssl, socket, smtplib
from email.message import EmailMessage

def mask(v: str, keep: int = 4) -> str:
    if not v: return "(unset)"
    if len(v) <= keep: return "*" * len(v)
    return v[:keep] + "*" * (len(v) - keep)

HOST      = os.environ.get("SMTP_HOST", "")
PORT      = int(os.environ.get("SMTP_PORT", "587"))
USER      = os.environ.get("SMTP_USER", "")
PASS      = os.environ.get("SMTP_PASS", "")
FROM      = os.environ.get("SMTP_FROM", USER)
FROM_NAME = os.environ.get("SMTP_FROM_NAME", "Synfluencer")

to = sys.argv[1] if len(sys.argv) > 1 else FROM
if not to:
    print("usage: python smtp_diag.py recipient@example.com")
    sys.exit(2)

print("=" * 60)
print(" SMTP DIAGNOSTIC")
print("=" * 60)
print(f"  SMTP_HOST      = {HOST or '(unset!)'}")
print(f"  SMTP_PORT      = {PORT}")
print(f"  SMTP_USER      = {USER or '(unset)'}")
print(f"  SMTP_PASS      = {mask(PASS)}    (len={len(PASS)})")
print(f"  SMTP_FROM      = {FROM or '(unset!)'}")
print(f"  SMTP_FROM_NAME = {FROM_NAME}")
print(f"  recipient      = {to}")
print("-" * 60)

if not HOST or not FROM:
    print("FAIL: SMTP_HOST and SMTP_FROM are required.")
    sys.exit(1)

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
