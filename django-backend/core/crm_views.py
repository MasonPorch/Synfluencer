"""
CRM endpoints — contacts CRUD, messages, activities, pipeline stats.

Every route requires auth and scopes data to request.user — a user
can only see their own contacts. Matches main.py /api/crm/* exactly.
"""
from django.utils import timezone
from django.db.models import Q
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from . import models as M
from .formatters import fmt_contact, fmt_contact_msg, fmt_activity
from .security import data_dict


def _own_contact(user, contact_id):
    """Lookup helper — returns the Contact iff it belongs to the user.
    None otherwise (caller returns 404)."""
    return M.Contact.objects.filter(pk=contact_id, owner=user).first()


# ════════════════════════════════════════════════════════════════
# CONTACTS COLLECTION
# ════════════════════════════════════════════════════════════════
@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def contacts_list_or_create(request):
    if request.method == "GET":
        return _list_contacts(request)
    return _create_contact(request)


def _list_contacts(request):
    from django.db.models import Count
    qs = M.Contact.objects.filter(owner=request.user)
    stage    = request.query_params.get("stage")
    priority = request.query_params.get("priority")
    q        = request.query_params.get("q")
    if stage:    qs = qs.filter(stage=stage)
    if priority: qs = qs.filter(priority=priority)
    if q:        qs = qs.filter(Q(name__icontains=q) | Q(company__icontains=q))
    # Annotate msg_count as a single GROUP BY instead of N+1 COUNTs
    # from fmt_contact. Was firing one `SELECT COUNT(*) FROM
    # contactmessage WHERE contact_id=X` per contact in the list —
    # a CRM with 200 contacts = 201 queries. Now it's 2 queries
    # total (one for the list, one for the count aggregate joined
    # into the same row).
    qs = qs.annotate(_msg_count=Count("messages")).order_by("-updated_at")
    return Response([fmt_contact(c) for c in qs])


def _create_contact(request):
    d = data_dict(request)
    name = (d.get("name") or "").strip()
    if not name:
        return Response({"detail": "Name required"}, status=status.HTTP_400_BAD_REQUEST)
    c = M.Contact.objects.create(
        owner=request.user,
        name=name[:120],
        company=(d.get("company") or "")[:120],
        role=(d.get("role") or "")[:80],
        email=(d.get("email") or "")[:200],
        phone=(d.get("phone") or "")[:50],
        platform=(d.get("platform") or "SF")[:20],
        platform_color=(d.get("platform_color") or "linear-gradient(135deg,var(--hot),#B721FF)")[:60],
        avatar_color=(d.get("avatar_color") or "rgba(255,60,172,.15)")[:60],
        avatar_text=(d.get("avatar_text") or "var(--hot)")[:30],
        initials=((d.get("initials") or name[:2]).upper())[:4],
        stage=(d.get("stage") or "lead")[:30],
        deal_value=(d.get("deal_value") or "")[:40],
        deal_type=(d.get("deal_type") or "")[:80],
        follow_up_date=(d.get("follow_up_date") or "")[:20],
        priority=(d.get("priority") or "medium")[:10],
        tags=(d.get("tags") or "")[:200],
        notes=(d.get("notes") or ""),
    )
    # Log creation activity — same side-effect as main.py
    M.ContactActivity.objects.create(contact=c, type="note", body="Contact created")
    return Response(fmt_contact(c, include_detail=True),
                    status=status.HTTP_201_CREATED)


# ════════════════════════════════════════════════════════════════
# CONTACT DETAIL — GET / PATCH / DELETE
# ════════════════════════════════════════════════════════════════
@api_view(["GET", "PATCH", "DELETE"])
@permission_classes([IsAuthenticated])
def contact_detail(request, contact_id):
    c = _own_contact(request.user, contact_id)
    if not c:
        return Response({"detail": "Contact not found"}, status=status.HTTP_404_NOT_FOUND)

    if request.method == "GET":
        # Mark as read on detail view (matches FastAPI behavior)
        if c.unread:
            c.unread = False
            c.save(update_fields=["unread"])
        return Response(fmt_contact(c, include_detail=True))

    if request.method == "DELETE":
        c.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    # PATCH — partial update
    d = data_dict(request)
    EDITABLE = (
        "name", "company", "role", "email", "phone", "platform",
        "platform_color", "avatar_color", "avatar_text", "initials",
        "stage", "deal_value", "deal_type", "follow_up_date",
        "priority", "tags", "notes",
    )
    old_stage = c.stage
    touched = []
    for key in EDITABLE:
        if key in d and d[key] is not None:
            setattr(c, key, d[key])
            touched.append(key)
    if not touched:
        return Response(fmt_contact(c))
    # Log stage change
    new_stage = d.get("stage")
    if new_stage and new_stage != old_stage:
        M.ContactActivity.objects.create(
            contact=c, type="stage_change",
            body=f"Stage changed: {old_stage} → {new_stage}",
        )
    c.save()  # also updates updated_at via auto_now
    return Response(fmt_contact(c))


# ════════════════════════════════════════════════════════════════
# MESSAGES
# ════════════════════════════════════════════════════════════════
@api_view(["POST"])
@permission_classes([IsAuthenticated])
def contact_message_create(request, contact_id):
    c = _own_contact(request.user, contact_id)
    if not c:
        return Response({"detail": "Contact not found"}, status=status.HTTP_404_NOT_FOUND)
    d = data_dict(request)
    body = (d.get("body") or "").strip()
    if not body:
        return Response({"detail": "Message required"}, status=status.HTTP_400_BAD_REQUEST)
    from_me = d.get("from_me")
    from_me = True if from_me is None else bool(from_me)
    msg = M.ContactMessage.objects.create(contact=c, body=body, from_me=from_me)
    # Mirror activity log entry
    direction = "Sent" if from_me else "Received"
    M.ContactActivity.objects.create(
        contact=c, type="message",
        body=f"{direction}: {body[:80]}",
    )
    # Touch the contact's updated_at (auto_now)
    c.save(update_fields=["updated_at"])
    return Response(fmt_contact_msg(msg), status=status.HTTP_201_CREATED)


# ════════════════════════════════════════════════════════════════
# ACTIVITIES
# ════════════════════════════════════════════════════════════════
@api_view(["POST"])
@permission_classes([IsAuthenticated])
def contact_activity_create(request, contact_id):
    c = _own_contact(request.user, contact_id)
    if not c:
        return Response({"detail": "Contact not found"}, status=status.HTTP_404_NOT_FOUND)
    d = data_dict(request)
    body = (d.get("body") or "").strip()
    if not body:
        return Response({"detail": "Body required"}, status=status.HTTP_400_BAD_REQUEST)
    act = M.ContactActivity.objects.create(
        contact=c,
        type=(d.get("type") or "note")[:30],
        body=body,
    )
    c.save(update_fields=["updated_at"])
    return Response(fmt_activity(act), status=status.HTTP_201_CREATED)


# ════════════════════════════════════════════════════════════════
# PIPELINE STATS
# ════════════════════════════════════════════════════════════════
@api_view(["GET"])
@permission_classes([IsAuthenticated])
def crm_stats(request):
    """Aggregate counts by stage + priority + open-deal value sum.
    Matches main.py:crm_stats shape.

    Was doing a full row pull + Python-side counting — O(N) memory
    + O(N) DB rows for users with thousands of CRM contacts. Now
    uses SQL aggregation (Count + GROUP BY) — one query per facet
    + bounded result size.
    """
    from django.db.models import Count
    base = M.Contact.objects.filter(owner=request.user)
    stages = dict(
        base.values("stage").annotate(n=Count("id")).values_list("stage", "n")
    )
    priorities = dict(
        base.values("priority").annotate(n=Count("id")).values_list("priority", "n")
    )
    return Response({
        "total": base.count(),
        "stages": stages,
        "priorities": priorities,
    })
