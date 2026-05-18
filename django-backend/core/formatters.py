"""
Shared response-shape helpers — ported verbatim from main.py's
fmt_* functions. The frontend reads these exact shapes from the
FastAPI side, so the Django response must match key-for-key.
"""
from datetime import datetime, timezone


def _time_ago(dt) -> str:
    """Same buckets as main.py: <60s 'Just now', <1h Xm, <1d Xh,
    <2d 'Yesterday' (contact-style) OR Xd (post-style). Posts use
    the simpler bucket below; contacts use a slightly different one.
    Caller picks the right helper."""
    if dt is None:
        return ""
    # Compare in UTC. Stored datetimes may or may not carry tz.
    now = datetime.now(timezone.utc) if (dt.tzinfo is not None) else datetime.utcnow()
    delta = (now - dt).total_seconds()
    if delta < 60:
        return f"{int(delta)}s ago"
    if delta < 3600:
        return f"{int(delta // 60)}m ago"
    if delta < 86400:
        return f"{int(delta // 3600)}h ago"
    return f"{int(delta // 86400)}d ago"


def _time_ago_contact(dt) -> str:
    """Contact-style time-ago: includes 'Just now' / 'Yesterday' /
    long-form date for older entries. Matches main.py:fmt_contact."""
    if dt is None:
        return ""
    now = datetime.now(timezone.utc) if (dt.tzinfo is not None) else datetime.utcnow()
    delta = (now - dt).total_seconds()
    if delta < 60:    return "Just now"
    if delta < 3600:  return f"{int(delta // 60)}m ago"
    if delta < 86400: return f"{int(delta // 3600)}h ago"
    if delta < 172800: return "Yesterday"
    return dt.strftime("%b %d")


def _initials(name: str, fallback: str = "??") -> str:
    parts = (name or "").split()[:2]
    if not parts:
        return fallback
    return "".join(p[0].upper() for p in parts if p)


# ── Tier progression (mirrors main.py:update_tier) ──
def update_tier(user) -> None:
    """Bump a user's tier label based on their influence_score.
    Caller is responsible for saving the user."""
    s = user.influence_score or 0
    if s >= 10000:
        user.tier = "Syndicate"
    elif s >= 5000:
        user.tier = "Icon"
    elif s >= 1000:
        user.tier = "Signature"
    elif s >= 200:
        user.tier = "Rising"


# ── Post / Like ──
def fmt_post(post, viewer_uid=None) -> dict:
    """Same key set as main.py:fmt_post — frontend reads this exact shape."""
    # liked = does the viewer have a Like row on this post?
    liked = False
    if viewer_uid:
        # Avoid an extra query by walking the prefetched .likes if available
        try:
            liked = any(l.user_id == viewer_uid for l in post.likes.all())
        except Exception:
            liked = False
    author = post.author
    dn = author.display_name or author.username
    return {
        "id":         post.id,
        "caption":    post.caption,
        "emoji":      post.emoji,
        "tag":        post.tag,
        "pts":        post.pts,
        "media_url":  post.media_url or "",
        "media_type": post.media_type or "",
        "like_count": post.likes.count() if hasattr(post.likes, "count") else len(list(post.likes.all())),
        "liked":      bool(liked),
        "time_ago":   _time_ago(post.created_at),
        "author": {
            "id":           author.id,
            "username":     author.username,
            "display_name": dn,
            "avatar_color": author.avatar_color,
            "tier":         author.tier,
            "initials":     _initials(dn),
        },
    }


# ── Contact / Message / Activity ──
def fmt_contact(c, include_detail: bool = False) -> dict:
    last_seen = c.updated_at or c.created_at
    result = {
        "id":              c.id,
        "name":            c.name,
        "company":         c.company,
        "role":            c.role,
        "email":           c.email,
        "phone":           c.phone,
        "platform":        c.platform,
        "platform_color":  c.platform_color,
        "avatar_color":    c.avatar_color,
        "avatar_text":     c.avatar_text or "var(--hot)",
        "initials":        c.initials or _initials(c.name, "??"),
        "stage":           c.stage,
        "deal_value":      c.deal_value,
        "deal_type":       c.deal_type,
        "follow_up_date":  c.follow_up_date,
        "priority":        c.priority,
        "tags":            c.tags,
        "notes":           c.notes,
        "last_contact":    _time_ago_contact(last_seen),
        "unread":          c.unread,
        "msg_count":       c.messages.count() if hasattr(c.messages, "count") else len(list(c.messages.all())),
        "created_at":      c.created_at.isoformat() if c.created_at else None,
    }
    if include_detail:
        result["messages"] = [fmt_contact_msg(m) for m in c.messages.all().order_by("created_at")]
        result["activities"] = [
            fmt_activity(a)
            for a in c.activities.all().order_by("-created_at")[:20]
        ]
    return result


def fmt_contact_msg(m) -> dict:
    return {
        "id":         m.id,
        "body":       m.body,
        "from_me":    m.from_me,
        "time_ago":   _time_ago(m.created_at),
        "created_at": m.created_at.isoformat() if m.created_at else None,
    }


def fmt_activity(a) -> dict:
    return {
        "id":       a.id,
        "type":     a.type,
        "body":     a.body,
        "time_ago": _time_ago(a.created_at),
    }


# ── Live stream ──
def fmt_stream(s, owner=None) -> dict:
    dn = (owner.display_name or owner.username) if owner else "Unknown"
    return {
        "id":              s.id,
        "owner_id":        s.owner_id,
        "title":           s.title,
        "is_live":         s.is_live,
        "viewer_count":    s.viewer_count or 0,
        "mux_playback_id": s.mux_playback_id,
        "stream_key":      s.stream_key,         # only return to owner — caller guards this
        "rtmp_url":        s.rtmp_url,
        "owner": {
            "id":           owner.id if owner else None,
            "username":     owner.username if owner else "",
            "display_name": dn,
            "avatar_color": owner.avatar_color if owner else "#FF3CAC",
            "initials":     _initials(dn, "??"),
        },
        "created_at": s.created_at.isoformat() if s.created_at else None,
        "ended_at":   s.ended_at.isoformat() if s.ended_at else None,
    }
