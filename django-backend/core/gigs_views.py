"""
Brand verification + Direct offers + Gigs marketplace endpoints.

These three groups carry the real "verified brands only" trust
boundary in the FastAPI app:
  · Brand verification is the source of truth for "is this brand real"
  · Direct offers + gigs both REJECT 403 unless the sender's email
    matches a BrandVerification row with status='verified'

The check is enforced at POST time inside the view, NOT at the
serializer or schema layer, so anyone forging a request gets
rejected at the door.

The /admin/verifications HTML dashboard from main.py is NOT
ported here — Django admin (BrandVerificationAdmin + the bulk
"approve / reject selected" actions in core/admin.py) replaces it.
The JSON admin endpoints below are still useful for any future
external tooling that wants raw data.
"""
import secrets as _secrets
from django.conf import settings
from django.db.models import Q
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.exceptions import PermissionDenied, NotFound

from .security import data_dict


def _verified_brand_for_request(request):
    """Returns the BrandVerification row tied to the authenticated
    user's email, or None.

    The auth-bypass fix: instead of trusting a `fromBrandEmail`
    in the request body (which was publicly enumerable via
    `/api/brand-verification/status`), we derive the actor's email
    from `request.user.email` — which can only be supplied by a
    valid JWT signed with our SECRET_KEY. Combined with
    `IsAuthenticated` on every brand-mutating endpoint, the only
    way to post-as / withdraw-as / delete-as a brand is to actually
    own that brand's account.
    """
    user = getattr(request, "user", None)
    if not user or not getattr(user, "is_authenticated", False):
        return None
    return _is_verified_brand(getattr(user, "email", ""))

from . import models as M
from .email import send_email, schedule, notify_targets
from .security import client_ip, rate_limit, ValidationError


# ════════════════════════════════════════════════════════════════
# ADMIN TOKEN GATE (matches main.py's _check_admin_token)
# ════════════════════════════════════════════════════════════════
import os


def check_admin_token(request):
    """Constant-time compare of ADMIN_TOKEN env var against
    ?token=... query param or X-Admin-Token header.

    Fail-CLOSED behavior: if ADMIN_TOKEN is unset/empty in
    production (DEBUG=False), reject all callers. Previously this
    fell open ("DON'T forget to set it in prod") — anyone could
    mass-approve brand verifications which then unlocked the full
    gig/offer attack surface. Now the only way admin endpoints
    accept a caller is with a configured token explicitly matching.

    In DEBUG=True (local dev), preserve the fall-open path so
    `python manage.py runserver` is still usable without setting
    the env var.
    """
    admin_token = os.environ.get("ADMIN_TOKEN", "").strip()
    if not admin_token:
        if settings.DEBUG:
            return   # dev convenience — never hits prod path
        raise PermissionDenied("admin endpoint not configured")
    provided = (request.query_params.get("token")
                or request.META.get("HTTP_X_ADMIN_TOKEN")
                or "")
    if not _secrets.compare_digest(provided, admin_token):
        raise PermissionDenied("unauthorized")


def _is_verified_brand(email: str):
    """Returns the BrandVerification row if email maps to a verified
    brand, else None. Single source of truth across the gig + offer
    POST routes."""
    e = (email or "").lower().strip()
    if not e:
        return None
    return M.BrandVerification.objects.filter(
        business_email=e, status="verified"
    ).first()


def _audit(actor_email, actor_ip, action, resource="", resource_id=0, detail=""):
    """Lazy audit-log helper. Same shape as main.py's _audit."""
    try:
        M.AuditLog.objects.create(
            actor_email=(actor_email or "")[:160],
            actor_ip=(actor_ip or "")[:64],
            action=action[:60],
            resource=resource[:60],
            resource_id=int(resource_id or 0),
            detail=(detail or "")[:4000],
        )
    except Exception:
        pass


# ════════════════════════════════════════════════════════════════
# BRAND VERIFICATION
# ════════════════════════════════════════════════════════════════
@api_view(["POST"])
@permission_classes([AllowAny])
def brand_verification_submit(request):
    """Brand verification intake. Persists submission, emails admin,
    returns 202. Re-submit on the same business_email overwrites the
    existing row (unless already verified — that short-circuits)."""
    rate_limit("brand-verify", client_ip(request), max_hits=3, window_s=3600)
    d = data_dict(request)

    business_email = (d.get("businessEmail") or "").lower().strip()
    legal_name = (d.get("legalName") or "").strip()
    if not business_email or "@" not in business_email or not legal_name:
        raise ValidationError("legalName + valid businessEmail required")

    ip = client_ip(request)
    ua = (request.META.get("HTTP_USER_AGENT") or "")[:500]

    fields = {
        "country":       (d.get("country") or "")[:60],
        "tax_id":        (d.get("taxId") or "")[:40],
        "website":       (d.get("website") or "")[:240],
        "contact_name":  (d.get("contactName") or "")[:80],
        "contact_title": (d.get("contactTitle") or "")[:80],
        "founded":       (d.get("founded") or "")[:8],
        "industry":      (d.get("industry") or "")[:60],
        "socials":       (d.get("socials") or "")[:240],
        "notes":         (d.get("notes") or ""),
        "submitted_ip":  ip,
        "submitted_ua":  ua,
    }

    existing = M.BrandVerification.objects.filter(
        business_email=business_email
    ).order_by("-created_at").first()

    if existing and existing.status == "verified":
        return Response({"ok": True, "status": "verified",
                         "id": existing.id, "already_verified": True})

    if existing:
        # Resubmit overwrites pending/rejected in place
        existing.legal_name = legal_name[:120]
        for k, v in fields.items():
            setattr(existing, k, v)
        existing.status = "pending"
        existing.review_notes = ""
        existing.reviewed_at = None
        existing.save()
        row_id = existing.id
    else:
        row = M.BrandVerification.objects.create(
            legal_name=legal_name[:120],
            business_email=business_email[:160],
            status="pending",
            **fields,
        )
        row_id = row.id

    # Background: notify admin
    schedule(_send_brand_verify_admin_email,
             legal_name, business_email, ip, ua, fields)

    _audit(business_email, ip, "brand_verify.submit",
           "brand_verification", row_id, legal_name[:200])
    return Response({"ok": True, "status": "pending", "id": row_id},
                    status=status.HTTP_202_ACCEPTED)


def _send_brand_verify_admin_email(legal_name, biz_email, ip, ua, fields):
    """Background — emails admin with full submission + review checklist."""
    targets = notify_targets()
    if not targets:
        return
    text = (
        f"Brand verification submitted — manual review required.\n\n"
        f"Legal entity   : {legal_name}\n"
        f"Country        : {fields['country']}\n"
        f"Tax ID / EIN   : {fields['tax_id']}\n"
        f"Website        : {fields['website']}\n"
        f"Business email : {biz_email}\n"
        f"Contact name   : {fields['contact_name']}\n"
        f"Contact role   : {fields['contact_title']}\n"
        f"Founded        : {fields['founded'] or '—'}\n"
        f"Industry       : {fields['industry'] or '—'}\n"
        f"Socials        : {fields['socials'] or '—'}\n"
        f"Notes          : {fields['notes'] or '—'}\n"
        f"\nSubmitter IP   : {ip}\n"
        f"User-agent     : {ua}\n"
        f"\nReview in Django admin → /admin/core/brandverification/\n"
    )
    html = (
        f"<div style=\"font-family:Inter,sans-serif;background:#050505;color:#f5f5f5;"
        f"padding:24px;border-radius:12px;\">"
        f"<h2 style=\"font-family:'Playfair Display',serif;font-style:italic;"
        f"color:#ff0033;margin:0 0 18px;\">Brand verification · review needed</h2>"
        f"<table style=\"border-collapse:collapse;font-size:13px;line-height:1.7;\">"
        f"<tr><td style=\"color:#ff5570;font-weight:600;padding-right:18px;\">Legal entity</td><td>{legal_name}</td></tr>"
        f"<tr><td style=\"color:#ff5570;font-weight:600;padding-right:18px;\">Website</td><td><a href=\"{fields['website']}\" style=\"color:#fff;\">{fields['website']}</a></td></tr>"
        f"<tr><td style=\"color:#ff5570;font-weight:600;padding-right:18px;\">Business email</td><td><a href=\"mailto:{biz_email}\" style=\"color:#fff;\">{biz_email}</a></td></tr>"
        f"<tr><td style=\"color:#ff5570;font-weight:600;padding-right:18px;\">Contact</td><td>{fields['contact_name']} — {fields['contact_title']}</td></tr>"
        f"</table></div>"
    )
    for t in targets:
        send_email(to=t, subject=f"[Brand Verify] {legal_name} ({biz_email})",
                   html_body=html, text_body=text)


@api_view(["GET"])
@permission_classes([AllowAny])
def brand_verification_status(request):
    """Public — browser polls with its business_email to learn whether
    admin has approved/rejected. Returns 'unknown' if no record."""
    key = (request.query_params.get("email") or "").lower().strip()
    if not key:
        return Response({"status": "unknown"})
    row = M.BrandVerification.objects.filter(
        business_email=key
    ).order_by("-created_at").first()
    if not row:
        return Response({"status": "unknown"})
    return Response({
        "status":       row.status,
        "legal_name":   row.legal_name,
        "website":      row.website,
        "review_notes": row.review_notes or "",
        "reviewed_at":  row.reviewed_at.isoformat() if row.reviewed_at else None,
    })


@api_view(["GET"])
@permission_classes([AllowAny])
def admin_list_brand_verifications(request):
    """Admin JSON list. ADMIN_TOKEN-gated. Use the Django admin
    dashboard at /admin/core/brandverification/ for the UI version."""
    check_admin_token(request)
    s = request.query_params.get("status", "")
    limit = min(500, max(1, int(request.query_params.get("limit") or 100)))
    offset = max(0, int(request.query_params.get("offset") or 0))
    qs = M.BrandVerification.objects.all()
    if s in ("pending", "verified", "rejected"):
        qs = qs.filter(status=s)
    total = qs.count()
    rows = qs.order_by("-created_at")[offset:offset + limit]
    return Response({
        "total": total, "limit": limit, "offset": offset,
        "items": [{
            "id": r.id, "legal_name": r.legal_name, "country": r.country,
            "tax_id": r.tax_id, "website": r.website,
            "business_email": r.business_email,
            "contact_name": r.contact_name, "contact_title": r.contact_title,
            "founded": r.founded, "industry": r.industry,
            "socials": r.socials, "notes": r.notes,
            "status": r.status, "review_notes": r.review_notes,
            "submitted_ip": r.submitted_ip,
            "created_at": r.created_at.isoformat() if r.created_at else None,
            "reviewed_at": r.reviewed_at.isoformat() if r.reviewed_at else None,
        } for r in rows],
    })


def _admin_brand_decision(request, vid, decision):
    check_admin_token(request)
    row = M.BrandVerification.objects.filter(pk=vid).first()
    if not row:
        raise NotFound("not found")
    notes = (data_dict(request).get("notes") or "")[:2000]
    row.status = decision
    row.review_notes = notes
    row.reviewed_at = timezone.now()
    row.save()
    schedule(_send_brand_decision_email,
             row.business_email, row.legal_name,
             decision == "verified", notes)
    return Response({"ok": True, "status": decision})


@api_view(["POST"])
@permission_classes([AllowAny])
def admin_approve_brand(request, vid):
    return _admin_brand_decision(request, vid, "verified")


@api_view(["POST"])
@permission_classes([AllowAny])
def admin_reject_brand(request, vid):
    return _admin_brand_decision(request, vid, "rejected")


def _send_brand_decision_email(biz_email, legal_name, approved, notes):
    from html import escape as _esc
    if approved:
        subject = f"You're verified ✦ — {legal_name} on Synfluencers"
        html = (
            f"<div style=\"font-family:Inter,sans-serif;background:#050505;color:#f5f5f5;"
            f"padding:32px;border-radius:14px;\">"
            f"<h2 style=\"color:#22c55e;margin:0 0 18px;\">You're verified ✦</h2>"
            f"<p>{_esc(legal_name)}, you can now post gigs and send direct offers to creators "
            f"on Synfluencers. Your green verified badge appears on every listing.</p></div>"
        )
        text = f"You're verified on Synfluencers.\n\n{legal_name}, you can now post gigs and send direct offers."
    else:
        subject = f"Brand verification update — {legal_name}"
        # `notes` is reviewer input (admin), `legal_name` is brand
        # input. Both escaped — defense-in-depth.
        notes_html = (f"<p style=\"border-left:3px solid #ff5050;padding-left:12px;\">"
                      f"{_esc(notes)}</p>" if notes else "")
        html = (
            f"<div style=\"font-family:Inter,sans-serif;background:#050505;color:#f5f5f5;"
            f"padding:32px;border-radius:14px;\">"
            f"<h2 style=\"color:#ff5050;margin:0 0 18px;\">Verification needs more info</h2>"
            f"<p>We couldn't verify {_esc(legal_name)}. Update and resubmit — we re-review "
            f"within 1–3 business days.</p>{notes_html}</div>"
        )
        text = (f"Brand verification update — {legal_name}\n\n"
                f"We couldn't verify {legal_name}. Update your details and resubmit."
                f"{chr(10) + chr(10) + 'Reviewer notes: ' + notes if notes else ''}")
    send_email(to=biz_email, subject=subject, html_body=html, text_body=text)


# ════════════════════════════════════════════════════════════════
# DIRECT OFFERS (verified-brand → creator)
# ════════════════════════════════════════════════════════════════
def _normalise_handle(h: str) -> str:
    return (h or "").strip().lstrip("@").lower()[:80]


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def direct_offer_create(request):
    rate_limit("direct-offer", client_ip(request), max_hits=30, window_s=3600)
    # Auth-bypass fix: was AllowAny + trusted `fromBrandEmail`. Now
    # the actor is whoever signed the JWT — `request.user.email` —
    # and the only way to send an offer "as a brand" is to actually
    # own that brand's account.
    bv = _verified_brand_for_request(request)
    if not bv:
        raise PermissionDenied("brand not verified")
    brand_email = bv.business_email
    d = data_dict(request)
    handle = _normalise_handle(d.get("toHandle"))
    title = (d.get("title") or "").strip()
    if not handle:
        raise ValidationError("recipient handle required")
    if not title:
        raise ValidationError("title required")

    offer = M.DirectOffer.objects.create(
        from_brand_email=brand_email[:160],
        from_brand_name=(d.get("fromBrandName") or bv.legal_name)[:120],
        to_handle=handle,
        to_email=(d.get("toEmail") or "").lower().strip()[:160],
        title=title[:160],
        category=(d.get("category") or "brand")[:40],
        pay_amount=max(0, min(2_000_000_000, int(d.get("payAmount") or 0))),
        pay_type=(d.get("payType") or "flat")[:20],
        pay_terms=(d.get("payTerms") or "on-completion")[:20],
        scope=(d.get("scope") or "")[:4000],
        deliverables=(d.get("deliverables") or "")[:2000],
        deadline=(d.get("deadline") or "")[:20],
        message=(d.get("message") or "")[:4000],
        status="pending",
    )

    schedule(_send_offer_email_to_recipient,
             offer.id, offer.to_email, offer.to_handle,
             offer.from_brand_name, offer.title, offer.pay_amount,
             offer.pay_type, offer.deadline, offer.message)
    return Response({"ok": True, "id": offer.id, "status": "pending"},
                    status=status.HTTP_201_CREATED)


def _send_offer_email_to_recipient(offer_id, to_email, to_handle,
                                    from_brand_name, title, pay_amount,
                                    pay_type, deadline, message):
    from html import escape as _esc
    pay_label = ("Commission" if pay_type == "commission"
                 else f"${pay_amount:,} {pay_type}")
    subject = f"New direct offer from {from_brand_name} — {title}"
    text = (
        f"New direct offer on Synfluencers.\n\n"
        f"From: {from_brand_name} (verified)\n"
        f"To:   @{to_handle}\n"
        f"Role: {title}\n"
        f"Pay:  {pay_label}\n"
        f"Deadline: {deadline or '—'}\n\n"
        f"Message:\n{message or '(none)'}\n\n"
        f"Open Synfluencers → Bookings to accept or decline."
    )
    # HTML-escape brand-supplied fields. title / from_brand_name /
    # message are brand input — if a brand registered with a malicious
    # legal_name, it'd pop script in every creator's inbox preview.
    html = (
        f"<div style=\"font-family:Inter,sans-serif;background:#050505;color:#f5f5f5;"
        f"padding:32px;border-radius:14px;\">"
        f"<p style=\"color:#ff5570;letter-spacing:.5em;font-size:10px;margin:0;\">DIRECT OFFER</p>"
        f"<h2 style=\"margin:6px 0;\">{_esc(title)}</h2>"
        f"<p>From <strong>{_esc(from_brand_name)}</strong> "
        f"<span style=\"color:#22c55e;\">✓ Verified</span> · "
        f"to <strong style=\"color:#ff5570;\">@{_esc(to_handle)}</strong></p>"
        f"<p>Pay: <strong>{_esc(pay_label)}</strong> · Deadline: {_esc(deadline or '—')}</p>"
        f"<div style=\"padding:16px;background:rgba(255,255,255,.04);"
        f"border-radius:10px;white-space:pre-wrap;\">{_esc(message or '(no message)')}</div>"
        f"</div>"
    )
    target = to_email or (notify_targets()[0] if notify_targets() else "")
    if target:
        send_email(to=target, subject=subject, html_body=html, text_body=text)


def _serialise_offer(o):
    return {
        "id": o.id,
        "fromBrandEmail": o.from_brand_email,
        "fromBrandName":  o.from_brand_name,
        "toHandle":       o.to_handle,
        "toEmail":        o.to_email,
        "title":          o.title,
        "category":       o.category,
        "payAmount":      o.pay_amount,
        "payType":        o.pay_type,
        "payTerms":       o.pay_terms,
        "scope":          o.scope,
        "deliverables":   o.deliverables,
        "deadline":       o.deadline,
        "message":        o.message,
        "status":         o.status,
        "responseNotes":  o.response_notes,
        "createdAt":      o.created_at.isoformat() if o.created_at else None,
        "decidedAt":      o.decided_at.isoformat() if o.decided_at else None,
    }


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def direct_offer_inbox(request):
    """Creator-side inbox. Scoped to the JWT'd user's handle + email
    (was trusting `?handle=` / `?email=` query params — anyone could
    read anyone else's offer inbox)."""
    h = (getattr(request.user, "username", "") or "").lower()
    e = (getattr(request.user, "email", "") or "").lower()
    if not h and not e:
        return Response({"items": []})
    qs = M.DirectOffer.objects.all()
    if h and e:
        qs = qs.filter(Q(to_handle=h) | Q(to_email=e))
    elif h:
        qs = qs.filter(to_handle=h)
    else:
        qs = qs.filter(to_email=e)
    rows = qs.order_by("-created_at")[:200]
    return Response({"items": [_serialise_offer(r) for r in rows]})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def direct_offer_sent(request):
    """Brand-side sent log. Scoped to the authenticated user's email
    (used to trust a `?brand_email=` query param — IDOR-able)."""
    e = (getattr(request.user, "email", "") or "").lower().strip()
    if not e:
        return Response({"items": []})
    rows = M.DirectOffer.objects.filter(from_brand_email=e).order_by("-created_at")[:200]
    return Response({"items": [_serialise_offer(r) for r in rows]})


def _decide_offer(request, oid, new_status, notes):
    """Recipient-only accept/decline. Verifies the JWT'd user is
    actually the offer recipient (matches by username for handle or
    by email)."""
    row = M.DirectOffer.objects.filter(pk=oid).first()
    if not row:
        raise NotFound("not found")
    # Authorize: caller must own the recipient identity. Either
    # their username matches the offer's to_handle, OR their email
    # matches the offer's to_email.
    user = getattr(request, "user", None)
    if not user or not getattr(user, "is_authenticated", False):
        raise PermissionDenied("authentication required")
    user_handle = (getattr(user, "username", "") or "").lower()
    user_email  = (getattr(user, "email", "") or "").lower()
    target_handle = (row.to_handle or "").lower()
    target_email  = (row.to_email  or "").lower()
    handle_match = bool(target_handle) and user_handle == target_handle
    email_match  = bool(target_email)  and user_email  == target_email
    if not (handle_match or email_match):
        raise PermissionDenied("not your offer")
    if row.status != "pending":
        return Response({"detail": f"offer already {row.status}"},
                        status=status.HTTP_409_CONFLICT)
    row.status = new_status
    row.response_notes = (notes or "")[:2000]
    row.decided_at = timezone.now()
    row.save()

    # Notify the brand. HTML-escape every interpolated field:
    # `response_notes` is the recipient creator's free-text note,
    # `to_handle` came from creator's username at offer creation,
    # `title` came from the brand at offer creation. All three are
    # user-controlled and pre-this-fix flowed straight into HTML
    # sent to the brand's webmail inbox → XSS preview.
    if row.from_brand_email:
        from html import escape as _esc
        subj = (f"@{row.to_handle} {'accepted' if new_status == 'accepted' else 'declined'} "
                f"your offer — {row.title}")
        note_block = (f"\n\nTheir note: {row.response_notes}"
                      if row.response_notes else "")
        schedule(send_email,
                 to=row.from_brand_email, subject=subj,
                 html_body=(f"<p>@{_esc(row.to_handle)} {_esc(new_status)} your offer for "
                            f"<strong>{_esc(row.title)}</strong>.</p>"
                            f"{('<p>Their note: ' + _esc(row.response_notes) + '</p>') if row.response_notes else ''}"),
                 text_body=(f"@{row.to_handle} {new_status} your offer for {row.title}."
                            f"{note_block}"))
    return Response({"ok": True, "status": new_status})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def direct_offer_accept(request, oid):
    return _decide_offer(request, oid, "accepted", data_dict(request).get("notes", ""))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def direct_offer_decline(request, oid):
    return _decide_offer(request, oid, "declined", data_dict(request).get("notes", ""))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def direct_offer_withdraw(request, oid):
    """Sender-only withdrawal of a pending offer. Scoped to the
    authenticated user's email (was trusting `?brand_email=` from the
    caller — anyone with any verified-brand email could withdraw any
    pending offer)."""
    brand_email = (getattr(request.user, "email", "") or "").lower().strip()
    if not brand_email:
        raise PermissionDenied("not your offer")
    row = M.DirectOffer.objects.filter(pk=oid).first()
    if not row:
        raise NotFound("not found")
    if row.from_brand_email != brand_email:
        raise PermissionDenied("not your offer")
    if row.status != "pending":
        return Response({"detail": f"offer already {row.status}"},
                        status=status.HTTP_409_CONFLICT)
    row.status = "withdrawn"
    row.decided_at = timezone.now()
    row.save()
    return Response({"ok": True, "status": "withdrawn"})


# ════════════════════════════════════════════════════════════════
# GIGS MARKETPLACE
# ════════════════════════════════════════════════════════════════
def _serialise_gig(g):
    return {
        "id": g.id,
        "fromBrandEmail": g.from_brand_email,
        "fromBrandName":  g.from_brand_name,
        "title":          g.title,
        "category":       g.category,
        "duration":       g.duration,
        "location":       g.location,
        "remote":         bool(g.remote),
        "payAmount":      g.pay_amount,
        "payType":        g.pay_type,
        "payTerms":       g.pay_terms,
        "startDate":      g.start_date,
        "description":    g.description,
        "requirements":   g.requirements,
        "deliverables":   g.deliverables,
        "status":         g.status,
        "createdAt":      g.created_at.isoformat() if g.created_at else None,
        "brandVerified":  True,  # by construction: only verified brands have rows
    }


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
def gigs_list_or_create(request):
    """GET → public list (AllowAny). POST → verified-brand-only
    create (requires auth + verified-brand). Single endpoint
    /api/gigs dispatched by method."""
    if request.method == "GET":
        return _gigs_list(request)
    # POST path: enforce auth here since the @permission_classes is
    # AllowAny for the GET. _gigs_create then validates the JWT'd
    # user against the verified-brand list.
    if not getattr(request.user, "is_authenticated", False):
        raise PermissionDenied("authentication required")
    return _gigs_create(request)


def _gigs_list(request):
    """Public list. Only open gigs from verified brands (by construction).
    Filters: ?category=brand, ?remote=true."""
    category = request.query_params.get("category", "").strip()
    remote = request.query_params.get("remote", "").lower() in ("true", "1", "yes")
    qs = M.Gig.objects.filter(status="open")
    if category:
        qs = qs.filter(category=category[:40])
    if remote:
        qs = qs.filter(remote=True)
    rows = qs.order_by("-created_at")[:300]
    return Response({"items": [_serialise_gig(r) for r in rows]})


def _gigs_create(request):
    """THE trust boundary for 'only verified brands post deals'.
    Now uses the JWT'd user's email — request body no longer
    carries the actor identity (was an enumeration-driven bypass)."""
    rate_limit("gig-create", client_ip(request), max_hits=50, window_s=3600)
    d = data_dict(request)
    bv = _verified_brand_for_request(request)
    if not bv:
        raise PermissionDenied("brand not verified")
    title = (d.get("title") or "").strip()
    if not title:
        raise ValidationError("title required")

    ip = client_ip(request)
    gig = M.Gig.objects.create(
        from_brand_email=bv.business_email,
        from_brand_name=(d.get("fromBrandName") or bv.legal_name)[:120],
        title=title[:160],
        category=(d.get("category") or "brand")[:40],
        duration=(d.get("duration") or "")[:40],
        location=(d.get("location") or "")[:120],
        remote=bool(d.get("remote")),
        pay_amount=max(0, min(2_000_000_000, int(d.get("payAmount") or 0))),
        pay_type=(d.get("payType") or "flat")[:20],
        pay_terms=(d.get("payTerms") or "on-completion")[:20],
        start_date=(d.get("startDate") or "")[:20],
        description=(d.get("description") or "")[:4000],
        requirements=(d.get("requirements") or "")[:2000],
        deliverables=(d.get("deliverables") or "")[:2000],
        status="open",
    )
    _audit(bv.business_email, ip, "gig.create", "gig", gig.id, title[:200])
    return Response(_serialise_gig(gig), status=status.HTTP_201_CREATED)


@api_view(["DELETE"])
@permission_classes([IsAuthenticated])
def gigs_delete(request, gid):
    """Soft-delete owner-only. Actor email derived from JWT'd user
    (was trusting `?brand_email=` from the caller)."""
    rate_limit("gig-delete", client_ip(request), max_hits=20, window_s=3600)
    e = (getattr(request.user, "email", "") or "").lower().strip()
    if not e:
        raise PermissionDenied("not your listing")
    row = M.Gig.objects.filter(pk=gid).first()
    if not row or row.status == "deleted":
        raise NotFound("not found")
    if row.from_brand_email != e:
        raise PermissionDenied("not your listing")
    row.status = "deleted"
    row.deleted_at = timezone.now()
    row.save()
    _audit(e, client_ip(request), "gig.delete", "gig", gid, "soft-delete")
    return Response({"ok": True, "status": "deleted"})


@api_view(["POST"])
@permission_classes([AllowAny])
def gigs_apply(request, gid):
    rate_limit("gig-apply", client_ip(request), max_hits=30, window_s=3600)
    gig = M.Gig.objects.filter(pk=gid, status="open").first()
    if not gig:
        raise NotFound("not found")
    d = data_dict(request)
    h = (d.get("handle") or "").strip().lstrip("@").lower()[:80]
    e = (d.get("email") or "").strip().lower()[:160]
    if not h and not e:
        raise ValidationError("handle or email required")

    app_row = M.GigApplication.objects.create(
        gig=gig, handle=h, email=e,
        message=(d.get("message") or "")[:2000],
        status="pending",
    )
    _audit(e or f"@{h}", client_ip(request), "gig.apply", "gig", gid, "")

    # Notify the brand. HTML-escape: msg + handle + email are all
    # user input from a (potentially unauthenticated) applicant —
    # a malicious applicant could pop script in the brand's inbox.
    if gig.from_brand_email:
        from html import escape as _esc
        msg = d.get("message") or "(no message)"
        schedule(send_email,
                 to=gig.from_brand_email,
                 subject=f"New application — {gig.title}",
                 html_body=(f"<p>New applicant on <strong>{_esc(gig.title)}</strong>:</p>"
                            f"<p><strong>@{_esc(h or '—')}</strong>"
                            f"{f' &lt;{_esc(e)}&gt;' if e else ''}</p>"
                            f"<div style=\"white-space:pre-wrap;padding:14px;"
                            f"background:#f5f5f5;border-radius:8px;\">{_esc(msg)}</div>"),
                 text_body=(f"New applicant on {gig.title}\n"
                            f"@{h or '—'} {e}\n\n{msg}"))
    return Response({"ok": True, "id": app_row.id},
                    status=status.HTTP_201_CREATED)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def gigs_applicants(request, gid):
    """Owner-only applicant list. Actor email from JWT'd user."""
    e = (getattr(request.user, "email", "") or "").lower().strip()
    gig = M.Gig.objects.filter(pk=gid).first()
    if not gig:
        raise NotFound("not found")
    if not e or gig.from_brand_email != e:
        raise PermissionDenied("not your listing")
    rows = M.GigApplication.objects.filter(gig_id=gid).order_by("-created_at")
    return Response({"items": [{
        "id": r.id, "handle": r.handle, "email": r.email,
        "message": r.message, "status": r.status,
        "createdAt": r.created_at.isoformat() if r.created_at else None,
    } for r in rows]})
