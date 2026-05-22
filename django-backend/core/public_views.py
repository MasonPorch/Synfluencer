"""
Public (non-auth) endpoint groups ported from main.py.

This file is intentionally separate from views.py (which holds auth)
so each Phase 2 group lives in one obvious place. URLs wire it up
via core/urls.py.

Groups in this file:
  · region        — /api/region
  · contact       — /api/contact
  · contest       — /api/contests/enter
  · event_drops   — /api/event-drops + /event/{code} HTML page
  · waitlist      — /api/waitlist + /api/waitlist/stats
  · legal         — /legal/{slug} server-rendered pages

Brand verification, direct offers, and gigs come in a separate
file (gigs_views.py) — those need the per-route security envelope
that bloats this file otherwise.
"""
from django.db import IntegrityError
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .email import send_email, schedule, notify_targets
from .security import client_ip, rate_limit, ValidationError, data_dict
from . import models as M


# ════════════════════════════════════════════════════════════════
# REGION
# ════════════════════════════════════════════════════════════════
def infer_region(request) -> str:
    """Best-effort region inference. Order:
       Cloudflare → Vercel → custom → Accept-Language fallback.
       Returns a 2-letter ISO code or empty string."""
    for h in ("HTTP_CF_IPCOUNTRY", "HTTP_X_VERCEL_IP_COUNTRY", "HTTP_X_COUNTRY_CODE"):
        v = (request.META.get(h, "") or "").strip().upper()
        if len(v) == 2 and v.isalpha():
            return v
    al = request.META.get("HTTP_ACCEPT_LANGUAGE", "")
    if al:
        primary = al.split(",")[0].strip()
        if "-" in primary:
            tail = primary.split("-", 1)[1].split(";")[0].strip().upper()
            if len(tail) == 2 and tail.isalpha():
                return tail
    return ""


@api_view(["GET"])
@permission_classes([AllowAny])
def region(request):
    return Response({"region": infer_region(request)})


# ════════════════════════════════════════════════════════════════
# CONTACT
# ════════════════════════════════════════════════════════════════
@api_view(["POST"])
@permission_classes([AllowAny])
def contact(request):
    """Generic contact-form / media-inquiry intake. Fires email to
    NOTIFY_EMAIL, no DB row (CRM has its own endpoints)."""
    rate_limit("contact", client_ip(request), max_hits=10, window_s=3600)
    data = data_dict(request)
    name = (data.get("name") or "").strip()
    email = (data.get("email") or "").strip()
    subject = (data.get("subject") or "").strip() or "Contact form"
    message = (data.get("message") or "").strip()
    if not name or not email or "@" not in email or not message:
        raise ValidationError("name, valid email, and message are required")

    ip = client_ip(request)
    ua = (request.META.get("HTTP_USER_AGENT") or "")[:500]

    def _fire():
        targets = notify_targets()
        if not targets:
            return
        text = (
            f"New contact form submission\n\n"
            f"From:    {name} <{email}>\n"
            f"Subject: {subject}\n\n"
            f"Message:\n{message}\n\n"
            f"IP: {ip}\nUA: {ua[:120]}\n"
        )
        # HTML-escape every user-controlled field. Admin reads this
        # email in webmail; without escaping, a malicious contact-
        # form submission could pop script in the reviewer's inbox.
        from html import escape as _esc
        html = (
            f"<div style=\"font-family:Inter,sans-serif;background:#050505;color:#f5f5f5;"
            f"padding:24px;border-radius:12px;\">"
            f"<h2 style=\"font-family:'Playfair Display',serif;font-style:italic;"
            f"color:#ff0033;margin:0 0 18px;\">{_esc(subject)}</h2>"
            f"<p style=\"font-size:13px;color:rgba(245,245,245,.7);margin:0 0 14px;\">"
            f"From <strong style=\"color:#fff;\">{_esc(name)}</strong> "
            f"&lt;<a href=\"mailto:{_esc(email)}\" style=\"color:#ff5570;\">{_esc(email)}</a>&gt;</p>"
            f"<div style=\"font-size:14px;line-height:1.65;white-space:pre-wrap;\">"
            f"{_esc(message)}</div>"
            f"<p style=\"margin-top:24px;font-size:11px;color:rgba(245,245,245,.4);\">"
            f"IP: {_esc(ip)} · UA: {_esc(ua[:90])}</p></div>"
        )
        for t in targets:
            send_email(to=t, subject=f"[Contact] {subject} — {email}",
                       html_body=html, text_body=text)

    schedule(_fire)
    return Response({"ok": True}, status=status.HTTP_202_ACCEPTED)


# ════════════════════════════════════════════════════════════════
# CONTEST ENTRIES (yacht-day giveaway etc.)
# ════════════════════════════════════════════════════════════════
@api_view(["POST"])
@permission_classes([AllowAny])
def contest_enter(request):
    """Sweepstakes intake. Server enforces 18+/T&Cs/photo-release
    booleans — UI checkboxes are not the trust boundary. Dedup on
    (email, contest_id) — re-submitting updates plus_ones/host."""
    rate_limit("contest", client_ip(request), max_hits=5, window_s=3600)
    d = data_dict(request)
    if not (d.get("ageConfirmed") and d.get("tcsAccepted") and d.get("photoRelease")):
        raise ValidationError("all attestations required (18+, T&Cs, photo release)")
    email = (d.get("email") or "").lower().strip()
    if not email or "@" not in email:
        raise ValidationError("valid email required")
    contest_id = (d.get("contestId") or "yacht-day")[:40]
    name = (d.get("name") or "")[:120]
    host = (d.get("preferredHost") or "")[:80]
    try:
        plus_ones = max(0, min(6, int(d.get("plusOnes") or 0)))
    except (TypeError, ValueError):
        plus_ones = 0

    ip = client_ip(request)
    ua = (request.META.get("HTTP_USER_AGENT") or "")[:500]
    region_code = infer_region(request)

    existing = M.ContestEntry.objects.filter(
        contest_id=contest_id, email=email
    ).order_by("-created_at").first()
    if existing:
        existing.name = name
        existing.preferred_host = host
        existing.plus_ones = plus_ones
        existing.region = region_code
        existing.save()
        return Response({"ok": True, "id": existing.id, "updated": True})

    row = M.ContestEntry.objects.create(
        contest_id=contest_id, name=name, email=email[:160],
        age_confirmed=True, tcs_accepted=True, photo_release=True,
        preferred_host=host, plus_ones=plus_ones,
        region=region_code, ip=ip, user_agent=ua,
    )

    # Background: confirmation email to entrant
    def _confirm():
        send_email(
            to=email,
            subject="You're entered — Synfluencers Yacht Day",
            html_body=(
                f"<div style=\"font-family:Inter,sans-serif;background:#050505;"
                f"color:#f5f5f5;padding:32px;border-radius:14px;\">"
                f"<p style=\"font-family:'JetBrains Mono',monospace;font-size:10px;"
                f"letter-spacing:.5em;color:#ff5570;margin:0 0 8px;\">YOU'RE ENTERED</p>"
                f"<h2 style=\"font-family:'Playfair Display',serif;font-style:italic;"
                f"color:#fff;margin:0 0 12px;\">Synfluencers Yacht Day</h2>"
                f"<p style=\"font-size:14px;line-height:1.6;\">"
                f"Thanks for entering, {name or 'Friend'}. We'll draw a winner at the end "
                f"of the entry window. If you win, you and your {plus_ones} +1s spend "
                f"the day on a chartered yacht with one of our cover creators"
                f"{' — preferred host: ' + host if host else ''}.</p>"
                f"<p style=\"font-size:12px;color:rgba(245,245,245,.55);margin-top:18px;\">"
                f"No purchase necessary · 18+ only · void where prohibited · "
                f"see full rules at /legal/sweepstakes</p></div>"
            ),
            text_body=(
                f"You're entered — Synfluencers Yacht Day.\n\n"
                f"Thanks for entering, {name or 'Friend'}. We'll draw a winner at "
                f"the end of the entry window. No purchase necessary · 18+ only · "
                f"void where prohibited.\n"
                f"Full rules: /legal/sweepstakes"
            ),
        )
    schedule(_confirm)
    return Response({"ok": True, "id": row.id, "updated": False},
                    status=status.HTTP_201_CREATED)


# ════════════════════════════════════════════════════════════════
# EVENT DROPS
# ════════════════════════════════════════════════════════════════
@api_view(["POST"])
@permission_classes([AllowAny])
def event_drop_create(request):
    """Unlisted endpoint — backs /event/{code}. Admin reviews
    submissions; nothing publishes automatically."""
    rate_limit("event-drop", client_ip(request), max_hits=30, window_s=3600)
    d = data_dict(request)
    code = (d.get("eventCode") or "").strip()
    if not code:
        raise ValidationError("eventCode required")
    ip = client_ip(request)
    row = M.EventDrop.objects.create(
        event_code=code[:40],
        submitter_name=(d.get("submitterName") or "")[:120],
        submitter_handle=(d.get("submitterHandle") or "").lstrip("@")[:80],
        submitter_email=(d.get("submitterEmail") or "")[:160],
        media_url=(d.get("mediaUrl") or "")[:2000],
        media_kind=(d.get("mediaKind") or "link")[:20],
        note=(d.get("note") or "")[:2000],
        approved=False,
        ip=ip,
    )
    return Response({"ok": True, "id": row.id},
                    status=status.HTTP_201_CREATED)


@api_view(["GET"])
@permission_classes([AllowAny])
def event_drop_page(request, code: str):
    """Self-contained content-drop portal. Unlisted (noindex). Single
    form posts to /api/event-drops. Works on a cheap phone at the venue."""
    safe = (code or "")[:40].replace("<", "").replace(">", "").replace('"', "")
    body = _EVENT_DROP_HTML.format(code=safe, code_upper=safe.upper(), code_quoted=repr(safe))
    return HttpResponse(body, content_type="text/html; charset=utf-8")


_EVENT_DROP_HTML = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Drop content · {code}</title>
  <meta name="robots" content="noindex,nofollow" />
  <style>
    * {{ box-sizing: border-box; }}
    body {{ margin: 0; padding: 28px 18px; background: #050505; color: #f5f5f5;
           font-family: -apple-system, system-ui, Inter, sans-serif; min-height: 100vh; }}
    .wrap {{ max-width: 520px; margin: 0 auto; }}
    h1 {{ font-family: Georgia, 'Playfair Display', serif; font-style: italic;
          font-weight: 900; font-size: 32px; margin: 4px 0 6px; }}
    p.lead {{ color: rgba(245,245,245,.6); font-size: 14px; line-height: 1.6;
              margin: 0 0 24px; }}
    label {{ display: block; margin: 14px 0 6px; font-size: 11px; font-weight: 700;
             letter-spacing: .18em; text-transform: uppercase; color: rgba(255,0,51,.85); }}
    input, textarea, select {{ width: 100%; padding: 13px 14px; border-radius: 12px;
             background: rgba(20,20,20,.85); border: 1px solid rgba(255,255,255,.08);
             color: #f5f5f5; font-family: inherit; font-size: 14px; }}
    input:focus, textarea:focus, select:focus {{ outline: none;
             border-color: rgba(255,0,51,.5); }}
    textarea {{ resize: vertical; min-height: 80px; line-height: 1.55; }}
    button {{ width: 100%; margin-top: 22px; padding: 14px; border-radius: 999px;
             background: linear-gradient(135deg,#ff0033,#c2001f); color: white;
             border: 0; font-size: 12px; font-weight: 800; letter-spacing: .2em;
             text-transform: uppercase; cursor: pointer; }}
    .ok {{ display: none; padding: 18px; border-radius: 14px;
           background: rgba(34,197,94,.08); border: 1px solid rgba(34,197,94,.4);
           color: #22c55e; }}
    .ok.on {{ display: block; }}
    small {{ color: rgba(245,245,245,.4); font-size: 11px; }}
  </style>
</head>
<body>
  <div class="wrap">
    <p style="font-family:'JetBrains Mono',monospace;font-size:10px;letter-spacing:.5em;color:#ff5570;margin:0;">EVENT · {code_upper}</p>
    <h1>Drop your shots.</h1>
    <p class="lead">Send us a link to your photos or video from the event. We'll review and feature the best on Synfluencers.</p>
    <form id="dropForm">
      <label>Your name</label>
      <input type="text" name="submitterName" maxlength="120" placeholder="Jane Doe" required />
      <label>@handle on Synfluencers</label>
      <input type="text" name="submitterHandle" maxlength="80" placeholder="@yourhandle" />
      <label>Email</label>
      <input type="email" name="submitterEmail" maxlength="160" placeholder="you@example.com" />
      <label>Media link</label>
      <input type="url" name="mediaUrl" maxlength="2000" placeholder="https://..." required />
      <label>Kind</label>
      <select name="mediaKind">
        <option value="image">Image / album</option>
        <option value="video">Video</option>
        <option value="link">Other link</option>
      </select>
      <label>Note (optional)</label>
      <textarea name="note" maxlength="2000" placeholder="Who's in it? Permission to publish?"></textarea>
      <button type="submit">Submit</button>
      <small style="display:block;margin-top:14px;">By submitting you confirm everyone in the media has consented to its use on Synfluencers.</small>
    </form>
    <div id="ok" class="ok" style="margin-top:18px;">Got it — submission received. We'll review and reach out if it's a fit.</div>
  </div>
  <script>
    document.getElementById('dropForm').addEventListener('submit', async (e) => {{
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = {{
        eventCode: {code_quoted},
        submitterName:   fd.get('submitterName') || '',
        submitterHandle: fd.get('submitterHandle') || '',
        submitterEmail:  fd.get('submitterEmail') || '',
        mediaUrl:        fd.get('mediaUrl') || '',
        mediaKind:       fd.get('mediaKind') || 'link',
        note:            fd.get('note') || '',
      }};
      const btn = e.target.querySelector('button');
      btn.disabled = true; btn.textContent = 'Submitting…';
      const res = await fetch('/api/event-drops', {{
        method: 'POST',
        headers: {{ 'Content-Type': 'application/json' }},
        body: JSON.stringify(payload),
      }});
      if (res.ok) {{
        e.target.style.display = 'none';
        document.getElementById('ok').classList.add('on');
      }} else {{
        btn.disabled = false; btn.textContent = 'Submit';
        alert('Submission failed — try again');
      }}
    }});
  </script>
</body>
</html>"""


# ════════════════════════════════════════════════════════════════
# WAITLIST
# ════════════════════════════════════════════════════════════════
@api_view(["POST"])
@permission_classes([AllowAny])
def waitlist_signup(request):
    """Accept a waitlist signup. Idempotent: re-submitting the same
    email is a no-op (returns already_on_list=True). Confirmation +
    admin notification emails are queued background tasks."""
    rate_limit("waitlist", client_ip(request), max_hits=5, window_s=3600)
    d = data_dict(request)
    email = (d.get("email") or "").lower().strip()
    if not email or "@" not in email:
        raise ValidationError("valid email required")

    name = (d.get("name") or "").strip()[:120]
    handle = (d.get("handle") or "").strip().lstrip("@")[:120]
    interests = ",".join(d.get("interests") or [])[:500] \
                if isinstance(d.get("interests"), list) \
                else (d.get("interests") or "")[:500]
    source = (d.get("source") or "modal").lower()[:40]
    if source not in ("hero", "modal", "final", "login", "register"):
        source = "modal"

    ip = client_ip(request)
    ua = (request.META.get("HTTP_USER_AGENT") or "")[:500]
    ref = (request.META.get("HTTP_REFERER") or "")[:500]

    existing = M.WaitlistSignup.objects.filter(email=email).first()
    if existing:
        # Backfill missing fields, never overwrite populated ones
        changed = False
        if name and not existing.name:           existing.name = name; changed = True
        if handle and not existing.handle:       existing.handle = handle; changed = True
        if interests and not existing.interests: existing.interests = interests; changed = True
        if changed:
            existing.save()
        return Response({"ok": True, "already_on_list": True, "id": existing.id})

    try:
        signup = M.WaitlistSignup.objects.create(
            email=email, name=name, handle=handle, interests=interests,
            source=source, referrer=ref, user_agent=ua, ip=ip,
        )
    except IntegrityError:
        # Race condition — someone else inserted between our check + create
        existing = M.WaitlistSignup.objects.filter(email=email).first()
        return Response({"ok": True, "already_on_list": True,
                         "id": existing.id if existing else None})

    # Background emails
    def _confirm():
        send_email(
            to=email,
            subject="You're in — Synfluencers Founders Cohort",
            html_body=_waitlist_confirm_html(name),
            text_body=(
                f"Welcome to Synfluencers, {name or 'Creator'}.\n\n"
                f"You're on the Founders Cohort waitlist. We're letting creators "
                f"in a few thousand at a time — you'll get your founding key the "
                f"moment a slot opens.\n\n"
                f"Synfluencers — Syncing the careers and pioneers of our future.\n"
                f"— the Synfluencers team"
            ),
        )

    def _notify_admin():
        targets = notify_targets()
        for t in targets:
            send_email(
                to=t,
                subject=f"+1 waitlist · {email}",
                html_body=(
                    f"<p><strong>New Synfluencers waitlist signup</strong></p>"
                    f"<p>Email: {email}<br>Name: {name or '—'}<br>"
                    f"Handle: {handle or '—'}<br>Tags: {interests or '—'}<br>"
                    f"Source: {source}</p>"
                ),
                text_body=(
                    f"New Synfluencers waitlist signup\n"
                    f"Email:  {email}\nName:   {name}\nHandle: {handle}\n"
                    f"Tags:   {interests}\nSource: {source}\nRef:    {ref}\nIP:     {ip}\n"
                ),
            )

    schedule(_confirm)
    schedule(_notify_admin)
    return Response({"ok": True, "already_on_list": False, "id": signup.id},
                    status=status.HTTP_201_CREATED)


@api_view(["GET"])
@permission_classes([AllowAny])
def waitlist_stats(request):
    """Public counter for the landing-page hero strip."""
    return Response({"total": M.WaitlistSignup.objects.count()})


def _waitlist_confirm_html(name: str) -> str:
    n = name or "Creator"
    return (
        f"<div style=\"font-family:Inter,sans-serif;background:#050505;color:#f5f5f5;"
        f"padding:32px;border-radius:14px;\">"
        f"<p style=\"font-family:'JetBrains Mono',monospace;font-size:10px;"
        f"letter-spacing:.5em;color:#ff5570;margin:0 0 8px;\">YOU'RE IN</p>"
        f"<h2 style=\"font-family:'Playfair Display',serif;font-style:italic;"
        f"color:#fff;margin:0 0 12px;\">Welcome to Synfluencers</h2>"
        f"<p style=\"font-size:14px;line-height:1.65;\">"
        f"Welcome to the Founders Cohort, {n}. We're letting creators in a few "
        f"thousand at a time — you'll get your founding key the moment a slot opens.</p>"
        f"<p style=\"font-size:13px;color:rgba(245,245,245,.55);margin-top:24px;\">"
        f"— the Synfluencers team</p></div>"
    )


# ════════════════════════════════════════════════════════════════
# LEGAL PAGES (privacy / terms / cookies / sweepstakes / dmca)
# ════════════════════════════════════════════════════════════════
_LEGAL_PAGES = {
    "privacy": ("Privacy Policy",
        "<p>We collect the minimum data required to run Synfluencers: account info you provide, "
        "content you publish, basic device + IP telemetry for security, and analytics with your consent.</p>"
        "<p>We never sell your data. You can request export or deletion any time at "
        "<a href=\"mailto:privacy@synfluencer.app\">privacy@synfluencer.app</a>.</p>"
        "<p>Region-specific rights (GDPR, CCPA, LGPD) are honoured on request. See the Cookies page for "
        "details on what's stored locally and why.</p>"),
    "terms": ("Terms of Service",
        "<p>By using Synfluencers you agree to act lawfully, respect other users, and not misrepresent "
        "yourself or any brand. Brands must complete verification before posting gigs or sending direct offers.</p>"
        "<p>The agency operates as the Employer of Record on accepted bookings; payroll, taxes, and benefits "
        "flow through us.</p>"
        "<p>Content posted on Synfluencers remains yours; you grant us a non-exclusive licence to display and "
        "promote it. We may remove content that violates these terms.</p>"),
    "cookies": ("Cookie Policy",
        "<p>We use essential cookies for sign-in and security, and (with consent) analytics cookies to "
        "improve the product. localStorage is used to persist your draft posts, profile, and preferences "
        "on this device.</p>"
        "<p>You can revoke consent any time in Settings &rarr; Privacy &rarr; Cookie preferences.</p>"),
    "sweepstakes": ("Sweepstakes &amp; Giveaway Rules",
        "<p><strong>NO PURCHASE NECESSARY. A PURCHASE WILL NOT INCREASE YOUR CHANCES OF WINNING.</strong></p>"
        "<p>Eligibility: open to legal residents of eligible regions, 18 years of age or older at the time "
        "of entry, where not prohibited by law. Employees of Synfluencers and immediate family are not "
        "eligible.</p>"
        "<p>How to enter: complete the giveaway entry form at the time advertised. One entry per email "
        "address. Bot, scripted, or duplicate entries are void.</p>"
        "<p>Prize: one (1) Synfluencers Yacht Day experience for the winner plus up to six (6) guests. "
        "Includes chartered yacht, crew, catered lunch, beverages, professional photo/video team on board, "
        "and travel where applicable. Approximate retail value varies by region.</p>"
        "<p>Selection: winner drawn at random from eligible entries. Notification by email; alternate "
        "winner drawn if no response within 72 hours. Government ID verification required to redeem.</p>"
        "<p>Photo/video release: by accepting the prize, the winner and guests grant Synfluencers and the "
        "host creator the right to publish photos and video captured during the experience.</p>"
        "<p>Void where prohibited. Sponsor: Synfluencers. Contact: <a href=\"mailto:legal@synfluencer.app\">legal@synfluencer.app</a>.</p>"),
    "dmca":  ("DMCA &amp; Content Takedown",
        "<p>If you believe your copyright has been infringed by content posted on Synfluencers, "
        "you can file a takedown notice with our Designated Agent under the Digital Millennium "
        "Copyright Act (17 U.S.C. § 512).</p>"
        "<h3 style=\"font-family:'JetBrains Mono',monospace;font-size:12px;letter-spacing:.22em;"
        "text-transform:uppercase;color:#ff0033;margin:24px 0 8px;\">Designated Agent</h3>"
        "<p style=\"line-height:1.7;\"><strong>Email:</strong> "
        "<a href=\"mailto:dmca@synfluencers.com\">dmca@synfluencers.com</a><br/>"
        "<strong>Subject line:</strong> DMCA Takedown — &lt;brief description&gt;</p>"
        "<h3 style=\"font-family:'JetBrains Mono',monospace;font-size:12px;letter-spacing:.22em;"
        "text-transform:uppercase;color:#ff0033;margin:24px 0 8px;\">Required Content</h3>"
        "<p>A valid notice must include ALL of the following — incomplete notices will be returned "
        "for completion:</p>"
        "<ol style=\"padding-left:22px;line-height:1.8;\">"
        "<li>Identification of the copyrighted work claimed to have been infringed (title + a "
        "URL or registration number if available).</li>"
        "<li>The exact URL(s) on synfluencers.com where the infringing material is located.</li>"
        "<li>Your name, postal address, telephone number, and email.</li>"
        "<li>The statement: <em>\"I have a good-faith belief that use of the material in the "
        "manner complained of is not authorized by the copyright owner, its agent, or the law.\"</em></li>"
        "<li>The statement: <em>\"I swear, under penalty of perjury, that the information in this "
        "notice is accurate and that I am the copyright owner or am authorized to act on behalf "
        "of the owner.\"</em></li>"
        "<li>Your physical or electronic signature.</li>"
        "</ol>"
        "<h3 style=\"font-family:'JetBrains Mono',monospace;font-size:12px;letter-spacing:.22em;"
        "text-transform:uppercase;color:#ff0033;margin:24px 0 8px;\">Our Response Timeline</h3>"
        "<p>We aim to acknowledge valid notices within <strong>24 business hours</strong>. The "
        "uploading party is notified of the removal and given the opportunity to file a "
        "counter-notice if they believe the removal was in error.</p>"
        "<h3 style=\"font-family:'JetBrains Mono',monospace;font-size:12px;letter-spacing:.22em;"
        "text-transform:uppercase;color:#ff0033;margin:24px 0 8px;\">Counter-Notice</h3>"
        "<p>If your content was removed and you believe the takedown was in error, you may file a "
        "counter-notice including: identification of the removed material + its prior location, "
        "your contact information, a statement under penalty of perjury that you have a "
        "good-faith belief the removal was a mistake, and your consent to local-jurisdiction. "
        "We will restore the content within 10-14 business days unless we receive notice that "
        "the copyright owner has filed legal action.</p>"
        "<h3 style=\"font-family:'JetBrains Mono',monospace;font-size:12px;letter-spacing:.22em;"
        "text-transform:uppercase;color:#ff0033;margin:24px 0 8px;\">Repeat-Infringer Policy</h3>"
        "<p>Accounts with three substantiated DMCA strikes within any 12-month period are "
        "subject to permanent termination. We log all takedown notices for audit purposes.</p>"
        "<p style=\"color:rgba(245,245,245,.4);font-size:12px;margin-top:32px;\">"
        "Knowingly filing a false DMCA notice carries penalties of perjury. Don't.</p>"),
}


@api_view(["GET"])
@permission_classes([AllowAny])
def legal_page(request, slug: str):
    page = _LEGAL_PAGES.get((slug or "").lower())
    if not page:
        # Reuse the brand-styled 404 instead of the bare <h1>.
        return not_found(request, exception=None)
    title, body = page
    return HttpResponse(_legal_page_html(title, body),
                        content_type="text/html; charset=utf-8")


# ════════════════════════════════════════════════════════════════
# 404 handler — wired via synbackend/urls.py:handler404
# ════════════════════════════════════════════════════════════════
def not_found(request, exception=None):
    """Brand-styled 404 page. Replaces Django's default debug-or-
    bare-server-error response. Surfaced at every URL Django can't
    route — also re-used by legal_page() for unknown slugs."""
    return HttpResponse(_not_found_html(), status=404,
                        content_type="text/html; charset=utf-8")


def _not_found_html() -> str:
    return """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>404 — Page not found · Synfluencers</title>
  <meta name="robots" content="noindex,follow" />
  <link rel="icon" type="image/png" href="/assets/sinfluencer-favicon.png" />
  <style>
    * { box-sizing: border-box; }
    html, body { height: 100%; }
    body {
      margin: 0;
      background:
        radial-gradient(ellipse at center,
          rgba(255, 0, 51, 0.10) 0%,
          rgba(5, 5, 5, 0.4) 35%,
          #050505 75%),
        #050505;
      color: #f5f5f5;
      font-family: Inter, system-ui, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .wrap { max-width: 520px; text-align: center; }
    .logo {
      width: 96px; height: 96px;
      margin: 0 auto 22px;
      filter:
        drop-shadow(0 6px 22px rgba(255, 0, 51, 0.55))
        drop-shadow(0 0 36px rgba(255, 0, 136, 0.25));
    }
    .eyebrow {
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px; letter-spacing: 0.32em;
      text-transform: uppercase;
      color: #ff0033;
      margin: 0 0 14px;
    }
    h1 {
      font-family: Georgia, 'Playfair Display', serif;
      font-style: italic; font-weight: 900;
      font-size: clamp(34px, 6vw, 52px);
      margin: 0 0 14px;
      line-height: 1.05;
    }
    .sub {
      color: rgba(245, 245, 245, 0.7);
      font-size: 15px; line-height: 1.6;
      margin: 0 0 28px;
    }
    .cta {
      display: inline-flex; align-items: center; gap: 10px;
      padding: 14px 26px;
      background: linear-gradient(135deg, #ff0033 0%, #ff0066 50%, #ff0088 100%);
      color: #fff; text-decoration: none;
      border-radius: 999px;
      font-family: 'JetBrains Mono', monospace;
      font-size: 12px; letter-spacing: 0.22em; text-transform: uppercase;
      font-weight: 600;
      box-shadow:
        0 18px 40px -12px rgba(255, 0, 51, 0.6),
        0 0 60px -8px rgba(255, 0, 136, 0.4);
      transition: transform 0.18s ease;
    }
    .cta:hover { transform: translateY(-2px); }
    .alt-link {
      display: block;
      margin-top: 22px;
      color: rgba(245, 245, 245, 0.5);
      font-size: 12px;
      text-decoration: none;
    }
    .alt-link:hover { color: #ff5570; }
  </style>
</head>
<body>
  <div class="wrap">
    <img src="/assets/sinfluencer-logo.png" alt="Synfluencers" class="logo" />
    <p class="eyebrow">✦ 404 ✦</p>
    <h1>This page got off the runway.</h1>
    <p class="sub">
      The link you followed leads nowhere — moved, renamed, or
      never existed. The rest of Synfluencers is still very much
      here.
    </p>
    <a href="/" class="cta">Back to the landing</a>
    <a href="/#contact" class="alt-link">Or report a broken link →</a>
  </div>
</body>
</html>"""


def _legal_page_html(title: str, body: str) -> str:
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>{title} · Synfluencers</title>
  <meta name="robots" content="index,follow" />
  <style>
    * {{ box-sizing: border-box; }}
    body {{ margin: 0; padding: 40px 22px 80px; background: #050505; color: #f5f5f5;
           font-family: Inter, system-ui, sans-serif; line-height: 1.65; }}
    .wrap {{ max-width: 720px; margin: 0 auto; }}
    h1 {{ font-family: Georgia, 'Playfair Display', serif; font-style: italic;
          font-weight: 900; font-size: 38px; margin: 0 0 8px; }}
    .crumb {{ font-family: 'JetBrains Mono', monospace; font-size: 10px;
              letter-spacing: .5em; text-transform: uppercase; color: #ff5570;
              margin: 0 0 6px; }}
    .body {{ font-size: 15px; color: rgba(245,245,245,.75); margin-top: 22px; }}
    .body p {{ margin: 0 0 14px; }}
    .body strong {{ color: #fff; font-weight: 600; }}
    a {{ color: #ff5570; }}
    .back {{ display: inline-block; margin-top: 28px; padding: 9px 18px;
             border-radius: 999px; border: 1px solid rgba(255,255,255,.1);
             color: rgba(245,245,245,.6); text-decoration: none; font-size: 11px;
             font-weight: 600; letter-spacing: .14em; text-transform: uppercase; }}
    .back:hover {{ color: #fff; border-color: rgba(255,0,51,.4); }}
  </style>
</head>
<body>
  <div class="wrap">
    <p class="crumb">Legal · Synfluencers</p>
    <h1>{title}</h1>
    <div class="body">{body}</div>
    <a class="back" href="/">← Back to Synfluencers</a>
  </div>
</body>
</html>"""
