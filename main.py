from fastapi import FastAPI, Depends, HTTPException, Request, UploadFile, File, Form, BackgroundTasks
from fastapi.responses import FileResponse, JSONResponse, HTMLResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import create_engine, Column, Integer, String, Boolean, DateTime, Text, ForeignKey, text
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, Session, relationship
from sqlalchemy.sql import func
from pydantic import BaseModel, EmailStr
from passlib.context import CryptContext
from jose import jwt, JWTError
from datetime import datetime, timedelta
from typing import Optional, List
import os, httpx

DATABASE_URL      = os.environ.get("DATABASE_URL", "")
SECRET_KEY        = os.environ.get("SECRET_KEY", "synfluencer-secret-key-change-me")
CLOUDINARY_CLOUD  = os.environ.get("CLOUDINARY_CLOUD_NAME", "")
CLOUDINARY_KEY    = os.environ.get("CLOUDINARY_API_KEY", "")
CLOUDINARY_SECRET = os.environ.get("CLOUDINARY_API_SECRET", "")
ALGORITHM         = "HS256"
TOKEN_EXPIRE      = 60 * 24 * 7

# If DATABASE_URL isn't set (typical local dev), fall back to a SQLite file so
# the app can boot without Postgres. Production / Railway will always have
# DATABASE_URL injected, so behavior there is unchanged.
if not DATABASE_URL:
    DATABASE_URL = "sqlite:///./synfluencer-dev.db"
IS_SQLITE = DATABASE_URL.startswith("sqlite")

if IS_SQLITE:
    engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
else:
    engine = create_engine(DATABASE_URL, pool_pre_ping=True, pool_size=5, max_overflow=10)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base         = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

# ══════════════════════════════════════════════
# MODELS
# ══════════════════════════════════════════════

class User(Base):
    __tablename__ = "syn_users"
    id              = Column(Integer, primary_key=True, index=True)
    email           = Column(String(255), unique=True, index=True, nullable=False)
    username        = Column(String(80),  unique=True, index=True, nullable=False)
    display_name    = Column(String(120), default="")
    hashed_pw       = Column(String(255), nullable=False)
    avatar_color    = Column(String(20),  default="#FF3CAC")
    bio             = Column(Text,        default="")
    age             = Column(Integer,     default=0)
    interests       = Column(Text,        default="")   # comma-sep niche tags
    following       = Column(Text,        default="")   # comma-sep user IDs
    avatar_url      = Column(Text,        default="")
    bio_links       = Column(Text,        default="")
    tier            = Column(String(50),  default="Scout")
    influence_score = Column(Integer,     default=0)
    is_active       = Column(Boolean,     default=True)
    is_admin        = Column(Boolean,     default=False)
    created_at      = Column(DateTime(timezone=True), server_default=func.now())
    posts     = relationship("Post",    back_populates="author",   cascade="all, delete-orphan")
    likes     = relationship("Like",    back_populates="user",     cascade="all, delete-orphan")
    sponsors  = relationship("Sponsor", back_populates="owner",    cascade="all, delete-orphan")
    threads   = relationship("DMThread",back_populates="owner",    cascade="all, delete-orphan")
    contacts  = relationship("Contact", back_populates="owner",    cascade="all, delete-orphan")

class Post(Base):
    __tablename__ = "syn_posts"
    id           = Column(Integer, primary_key=True, index=True)
    author_id    = Column(Integer, ForeignKey("syn_users.id"), nullable=False)
    caption      = Column(Text, nullable=False)
    emoji        = Column(String(10), default="✨")
    tag          = Column(String(80),  default="")
    pts          = Column(Integer, default=50)
    media_url    = Column(Text, default="")
    media_type   = Column(String(20), default="")
    media_public_id = Column(Text, default="")
    created_at   = Column(DateTime(timezone=True), server_default=func.now())
    author = relationship("User", back_populates="posts")
    likes  = relationship("Like", back_populates="post", cascade="all, delete-orphan")

class Like(Base):
    __tablename__ = "syn_likes"
    id         = Column(Integer, primary_key=True, index=True)
    user_id    = Column(Integer, ForeignKey("syn_users.id"), nullable=False)
    post_id    = Column(Integer, ForeignKey("syn_posts.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    user = relationship("User", back_populates="likes")
    post = relationship("Post", back_populates="likes")

class Sponsor(Base):
    """A brand deal / sponsor entry owned by a user."""
    __tablename__ = "syn_sponsors"
    id           = Column(Integer, primary_key=True, index=True)
    owner_id     = Column(Integer, ForeignKey("syn_users.id"), nullable=False)
    company      = Column(String(120), nullable=False)
    category     = Column(String(80),  default="")
    initials     = Column(String(4),   default="")   # 2-char logo text
    logo_color   = Column(String(60),  default="rgba(255,60,172,.1)")
    logo_text_color = Column(String(30), default="var(--hot)")
    deal_summary = Column(String(200), default="")   # "Brand ambassador · $1,200/mo"
    status       = Column(String(20),  default="new") # new | open | pend | done
    platform     = Column(String(80),  default="")   # "Via Synfluencer"
    notes        = Column(Text,        default="")
    created_at   = Column(DateTime(timezone=True), server_default=func.now())
    owner = relationship("User", back_populates="sponsors")

class DMThread(Base):
    """A DM conversation thread owned by a user."""
    __tablename__ = "syn_dm_threads"
    id           = Column(Integer, primary_key=True, index=True)
    owner_id     = Column(Integer, ForeignKey("syn_users.id"), nullable=False)
    contact_name = Column(String(120), nullable=False)
    platform     = Column(String(20),  default="SF")  # SF | IG | TT | LI | FB
    platform_color = Column(String(60), default="linear-gradient(135deg,var(--hot),#B721FF)")
    avatar_color = Column(String(60),  default="rgba(255,60,172,.15)")
    avatar_text_color = Column(String(30), default="var(--hot)")
    initials     = Column(String(4),   default="")
    last_preview = Column(String(200), default="")
    unread       = Column(Boolean,     default=False)
    created_at   = Column(DateTime(timezone=True), server_default=func.now())
    updated_at   = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    owner    = relationship("User",      back_populates="threads")
    messages = relationship("DMMessage", back_populates="thread", cascade="all, delete-orphan", order_by="DMMessage.created_at")

class DMMessage(Base):
    """A single message inside a DMThread."""
    __tablename__ = "syn_dm_messages"
    id         = Column(Integer, primary_key=True, index=True)
    thread_id  = Column(Integer, ForeignKey("syn_dm_threads.id"), nullable=False)
    body       = Column(Text, nullable=False)
    from_me    = Column(Boolean, default=False)  # True = sent by the user, False = received
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    thread = relationship("DMThread", back_populates="messages")


class Contact(Base):
    """CRM contact  -  a brand, agent, or person the influencer manages."""
    __tablename__ = "syn_contacts"
    id            = Column(Integer, primary_key=True, index=True)
    owner_id      = Column(Integer, ForeignKey("syn_users.id"), nullable=False)
    name          = Column(String(120), nullable=False)
    company       = Column(String(120), default="")
    role          = Column(String(80),  default="")        # "Brand Manager", "Agent"
    email         = Column(String(200), default="")
    phone         = Column(String(50),  default="")
    platform      = Column(String(20),  default="SF")      # primary platform
    platform_color = Column(String(60), default="linear-gradient(135deg,var(--hot),#B721FF)")
    avatar_color  = Column(String(60),  default="rgba(255,60,172,.15)")
    avatar_text   = Column(String(30),  default="var(--hot)")
    initials      = Column(String(4),   default="")
    stage         = Column(String(30),  default="lead")    # lead | contacted | negotiating | active | closed | lost
    deal_value    = Column(String(40),  default="")        # "$1,200/mo", "$800 flat"
    deal_type     = Column(String(80),  default="")        # "Ambassador", "Event Collab"
    follow_up_date = Column(String(20), default="")        # ISO date string
    priority      = Column(String(10),  default="medium")  # high | medium | low
    tags          = Column(String(200), default="")        # comma-sep tags
    notes         = Column(Text,        default="")
    last_contact  = Column(String(50),  default="")        # time_ago string, updated on message
    unread        = Column(Boolean,     default=False)
    created_at    = Column(DateTime(timezone=True), server_default=func.now())
    updated_at    = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    owner    = relationship("User",     back_populates="contacts")
    messages = relationship("ContactMessage", back_populates="contact", cascade="all, delete-orphan", order_by="ContactMessage.created_at")
    activities = relationship("ContactActivity", back_populates="contact", cascade="all, delete-orphan", order_by="ContactActivity.created_at")

class ContactMessage(Base):
    """A message/DM in a contact thread."""
    __tablename__ = "syn_contact_messages"
    id         = Column(Integer, primary_key=True, index=True)
    contact_id = Column(Integer, ForeignKey("syn_contacts.id"), nullable=False)
    body       = Column(Text, nullable=False)
    from_me    = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    contact = relationship("Contact", back_populates="messages")

class ContactActivity(Base):
    """Activity log entry for a contact."""
    __tablename__ = "syn_contact_activities"
    id         = Column(Integer, primary_key=True, index=True)
    contact_id = Column(Integer, ForeignKey("syn_contacts.id"), nullable=False)
    type       = Column(String(30), default="note")   # note | message | stage_change | deal | call | email
    body       = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    contact = relationship("Contact", back_populates="activities")

class WaitlistSignup(Base):
    """Early-access signup from the landing page (Syncing the careers and pioneers of our future.).
    Indexed on every column the admin / export endpoints filter or sort on
    so queries stay constant-time as the table grows into the millions."""
    __tablename__ = "syn_waitlist"
    id         = Column(Integer, primary_key=True, index=True)
    email      = Column(String(255), unique=True, index=True, nullable=False)
    name       = Column(String(120), default="")
    handle     = Column(String(120), default="")
    interests  = Column(Text,        default="")
    source     = Column(String(40),  default="hero",  index=True)  # hero | modal | final | login | register
    referrer   = Column(Text,        default="")
    user_agent = Column(Text,        default="")
    ip         = Column(String(64),  default="",      index=True)  # for spam-wave forensics
    notified   = Column(Boolean,     default=False,   index=True)
    confirmed  = Column(Boolean,     default=False,   index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)


class BrandVerification(Base):
    """Brand verification submission. Admin reviews via the dashboard at
    /admin/verifications (ADMIN_TOKEN-gated) and flips status to
    'verified' or 'rejected'. The brand's browser polls the public
    status endpoint by businessEmail to learn the outcome and update
    locally — and approval also fires a confirmation email."""
    __tablename__ = "syn_brand_verifications"
    id              = Column(Integer, primary_key=True, index=True)
    legal_name      = Column(String(120), nullable=False)
    country         = Column(String(60),  default="")
    tax_id          = Column(String(40),  default="")
    website         = Column(String(240), default="", index=True)
    business_email  = Column(String(160), nullable=False, index=True)
    contact_name    = Column(String(80),  default="")
    contact_title   = Column(String(80),  default="")
    founded          = Column(String(8),   default="")
    industry         = Column(String(60),  default="")
    socials         = Column(String(240), default="")
    notes           = Column(Text,        default="")
    status          = Column(String(20),  default="pending", index=True)  # pending | verified | rejected
    review_notes    = Column(Text,        default="")
    submitted_ip    = Column(String(64),  default="")
    submitted_ua    = Column(Text,        default="")
    created_at      = Column(DateTime(timezone=True), server_default=func.now(), index=True)
    reviewed_at     = Column(DateTime(timezone=True))


class DirectOffer(Base):
    """A verified brand → specific creator deal offer. This is the
    closed counterpart to the public Gigs marketplace: instead of
    posting to anyone, a brand picks a creator by @handle and sends
    them a private brief. Recipient fetches by handle and can
    accept / decline. Only brands with a 'verified' BrandVerification
    row (matched on business_email) can create these — enforced at
    POST time, not just in the UI."""
    __tablename__ = "syn_direct_offers"
    id                = Column(Integer, primary_key=True, index=True)
    from_brand_email  = Column(String(160), nullable=False, index=True)
    from_brand_name   = Column(String(120), default="")
    to_handle         = Column(String(80),  nullable=False, index=True)
    to_email          = Column(String(160), default="",     index=True)
    title             = Column(String(160), nullable=False)
    category          = Column(String(40),  default="brand")
    pay_amount        = Column(Integer,     default=0)
    pay_type          = Column(String(20),  default="flat")   # flat | daily | hourly | commission
    pay_terms         = Column(String(20),  default="on-completion")
    scope             = Column(Text,        default="")
    deliverables      = Column(Text,        default="")
    deadline          = Column(String(20),  default="")       # ISO date string
    message           = Column(Text,        default="")
    status            = Column(String(20),  default="pending", index=True)  # pending | accepted | declined | withdrawn
    response_notes    = Column(Text,        default="")
    created_at        = Column(DateTime(timezone=True), server_default=func.now(), index=True)
    decided_at        = Column(DateTime(timezone=True))


class Gig(Base):
    """Public marketplace gig. ONLY verified brands can create rows
    here — enforced at POST time by matching from_brand_email against
    a BrandVerification row with status='verified'. The /api/gigs
    public list filters by status='open' so soft-deleted listings
    disappear from the marketplace without losing the audit record."""
    __tablename__ = "syn_gigs"
    id                = Column(Integer, primary_key=True, index=True)
    from_brand_email  = Column(String(160), nullable=False, index=True)
    from_brand_name   = Column(String(120), default="")
    title             = Column(String(160), nullable=False)
    category          = Column(String(40),  default="brand", index=True)
    duration          = Column(String(40),  default="")
    location          = Column(String(120), default="")
    remote            = Column(Boolean,     default=False, index=True)
    pay_amount        = Column(Integer,     default=0)
    pay_type          = Column(String(20),  default="flat")
    pay_terms         = Column(String(20),  default="on-completion")
    start_date        = Column(String(20),  default="")
    description       = Column(Text,        default="")
    requirements      = Column(Text,        default="")
    deliverables      = Column(Text,        default="")
    status            = Column(String(20),  default="open", index=True)  # open | closed | deleted
    created_at        = Column(DateTime(timezone=True), server_default=func.now(), index=True)
    deleted_at        = Column(DateTime(timezone=True))


class GigApplication(Base):
    """Application to a public gig. Tied to a Gig row via FK. Soft
    delete: if a brand wipes a gig, its applications remain queryable
    for audit, but won't appear in any user-facing list."""
    __tablename__ = "syn_gig_applications"
    id        = Column(Integer, primary_key=True, index=True)
    gig_id    = Column(Integer, ForeignKey("syn_gigs.id"), nullable=False, index=True)
    handle    = Column(String(80),  default="", index=True)
    email     = Column(String(160), default="", index=True)
    message   = Column(Text,        default="")
    status    = Column(String(20),  default="pending", index=True)
    created_at= Column(DateTime(timezone=True), server_default=func.now(), index=True)


class ContestEntry(Base):
    """Sweepstakes entry — yacht-day giveaway etc. Captures legally
    required attestations (18+, T&Cs, photo release) explicitly so we
    have a per-entry audit trail. Rate-limited at the endpoint to
    prevent bulk auto-entry."""
    __tablename__ = "syn_contest_entries"
    id              = Column(Integer, primary_key=True, index=True)
    contest_id      = Column(String(40),  default="yacht-day", index=True)
    name            = Column(String(120), default="")
    email           = Column(String(160), nullable=False, index=True)
    age_confirmed   = Column(Boolean,     default=False)
    tcs_accepted    = Column(Boolean,     default=False)
    photo_release   = Column(Boolean,     default=False)
    preferred_host  = Column(String(80),  default="")
    plus_ones       = Column(Integer,     default=0)
    region          = Column(String(8),   default="", index=True)
    ip              = Column(String(64),  default="")
    user_agent      = Column(Text,        default="")
    created_at      = Column(DateTime(timezone=True), server_default=func.now(), index=True)


class EventDrop(Base):
    """Private content capture from real-world events. Accessed via
    an unlisted /event/{code} link given to attendees. Submissions
    queue for admin review — nothing publishes automatically."""
    __tablename__ = "syn_event_drops"
    id               = Column(Integer, primary_key=True, index=True)
    event_code       = Column(String(40),  nullable=False, index=True)
    submitter_name   = Column(String(120), default="")
    submitter_handle = Column(String(80),  default="")
    submitter_email  = Column(String(160), default="")
    media_url        = Column(Text,        default="")
    media_kind       = Column(String(20),  default="link")    # link | image | video
    note             = Column(Text,        default="")
    approved         = Column(Boolean,     default=False, index=True)
    ip               = Column(String(64),  default="")
    created_at       = Column(DateTime(timezone=True), server_default=func.now(), index=True)


class AuditLog(Base):
    """Single source of truth for sensitive actions. Every destructive
    or boundary-crossing operation writes a row here so we can replay
    history if something looks off. Pruned automatically after 2 years
    via a cron — not in this file."""
    __tablename__ = "syn_audit_log"
    id          = Column(Integer, primary_key=True, index=True)
    actor_email = Column(String(160), default="", index=True)
    actor_ip    = Column(String(64),  default="")
    action      = Column(String(60),  nullable=False, index=True)
    resource    = Column(String(60),  default="")
    resource_id = Column(Integer,     default=0,  index=True)
    detail      = Column(Text,        default="")
    created_at  = Column(DateTime(timezone=True), server_default=func.now(), index=True)


# ══════════════════════════════════════════════
# SCHEMAS
# ══════════════════════════════════════════════

class RegisterReq(BaseModel):
    email:        EmailStr
    username:     str
    display_name: Optional[str] = ""
    password:     str
    age:          Optional[int] = 0
    bio:          Optional[str] = ""
    interests:    Optional[str] = ""   # comma-separated niche tags

class ProfileUpdate(BaseModel):
    display_name: Optional[str] = None
    bio:          Optional[str] = None
    age:          Optional[int] = None
    interests:    Optional[str] = None
    avatar_url:   Optional[str] = None
    bio_links:    Optional[str] = None

class LoginReq(BaseModel):
    email:    EmailStr
    password: str

class WaitlistReq(BaseModel):
    email:     EmailStr
    name:      Optional[str] = ""
    handle:    Optional[str] = ""
    interests: Optional[List[str]] = None
    source:    Optional[str] = "modal"        # hero | modal | final


class BrandVerificationReq(BaseModel):
    """Brand verification submission. Routes to admin for manual review;
    until approved, the brand cannot post gigs or send direct offers."""
    legalName:     str
    country:       str
    taxId:         str
    website:       str
    businessEmail: EmailStr
    contactName:   str
    contactTitle:  str
    founded:       Optional[str] = ""
    industry:      Optional[str] = ""
    socials:       Optional[str] = ""
    notes:         Optional[str] = ""


class BrandVerifyDecision(BaseModel):
    """Admin approve/reject payload."""
    notes: Optional[str] = ""


class ContactReq(BaseModel):
    """Generic contact-form / media-inquiry intake. Posts to NOTIFY_EMAIL."""
    name:    str
    email:   EmailStr
    subject: Optional[str] = ""
    message: str


class DirectOfferReq(BaseModel):
    """Verified brand → creator direct offer. Backend verifies the
    brand is on the verified list before accepting."""
    fromBrandEmail:  EmailStr
    fromBrandName:   str
    toHandle:        str
    toEmail:         Optional[str] = ""
    title:           str
    category:        Optional[str] = "brand"
    payAmount:       int = 0
    payType:         Optional[str] = "flat"
    payTerms:        Optional[str] = "on-completion"
    scope:           Optional[str] = ""
    deliverables:    Optional[str] = ""
    deadline:        Optional[str] = ""
    message:         Optional[str] = ""


class DirectOfferDecision(BaseModel):
    """Recipient's accept / decline response."""
    notes: Optional[str] = ""


class GigCreateReq(BaseModel):
    """Verified-brand-only public gig posting."""
    fromBrandEmail:  EmailStr
    fromBrandName:   Optional[str] = ""
    title:           str
    category:        Optional[str] = "brand"
    duration:        Optional[str] = ""
    location:        Optional[str] = ""
    remote:          Optional[bool] = False
    payAmount:       int = 0
    payType:         Optional[str] = "flat"
    payTerms:        Optional[str] = "on-completion"
    startDate:       Optional[str] = ""
    description:     Optional[str] = ""
    requirements:    Optional[str] = ""
    deliverables:    Optional[str] = ""


class GigApplyReq(BaseModel):
    handle:  Optional[str] = ""
    email:   Optional[str] = ""
    message: Optional[str] = ""


class ContestEntryReq(BaseModel):
    """Yacht-day (or future) contest entry. Server enforces 18+ +
    T&Cs + photo release booleans must be true."""
    contestId:     Optional[str] = "yacht-day"
    name:          str
    email:         EmailStr
    ageConfirmed:  bool
    tcsAccepted:   bool
    photoRelease:  bool
    preferredHost: Optional[str] = ""
    plusOnes:      Optional[int] = 0


class EventDropReq(BaseModel):
    """Attendee content submission via /event/{code}."""
    eventCode:       str
    submitterName:   Optional[str] = ""
    submitterHandle: Optional[str] = ""
    submitterEmail:  Optional[str] = ""
    mediaUrl:        Optional[str] = ""
    mediaKind:       Optional[str] = "link"
    note:            Optional[str] = ""


class ContactCreate(BaseModel):
    name:          str
    company:       Optional[str] = ""
    role:          Optional[str] = ""
    email:         Optional[str] = ""
    phone:         Optional[str] = ""
    platform:      Optional[str] = "SF"
    stage:         Optional[str] = "lead"
    deal_value:    Optional[str] = ""
    deal_type:     Optional[str] = ""
    follow_up_date: Optional[str] = ""
    priority:      Optional[str] = "medium"
    tags:          Optional[str] = ""
    notes:         Optional[str] = ""
    platform_color: Optional[str] = "linear-gradient(135deg,var(--hot),#B721FF)"
    avatar_color:  Optional[str] = "rgba(255,60,172,.15)"
    avatar_text:   Optional[str] = "var(--hot)"
    initials:      Optional[str] = ""

class ContactUpdate(BaseModel):
    name:          Optional[str] = None
    company:       Optional[str] = None
    role:          Optional[str] = None
    email:         Optional[str] = None
    phone:         Optional[str] = None
    stage:         Optional[str] = None
    deal_value:    Optional[str] = None
    deal_type:     Optional[str] = None
    follow_up_date: Optional[str] = None
    priority:      Optional[str] = None
    tags:          Optional[str] = None
    notes:         Optional[str] = None

class ContactMessageCreate(BaseModel):
    body:    str
    from_me: Optional[bool] = True

class ActivityCreate(BaseModel):
    type: Optional[str] = "note"
    body: str

class SponsorCreate(BaseModel):
    company:      str
    category:     Optional[str] = ""
    initials:     Optional[str] = ""
    logo_color:   Optional[str] = "rgba(255,60,172,.1)"
    logo_text_color: Optional[str] = "var(--hot)"
    deal_summary: Optional[str] = ""
    status:       Optional[str] = "new"
    platform:     Optional[str] = ""
    notes:        Optional[str] = ""

class SponsorUpdate(BaseModel):
    company:      Optional[str] = None
    category:     Optional[str] = None
    deal_summary: Optional[str] = None
    status:       Optional[str] = None
    platform:     Optional[str] = None
    notes:        Optional[str] = None

class DMThreadCreate(BaseModel):
    contact_name:      str
    platform:          Optional[str] = "SF"
    platform_color:    Optional[str] = "linear-gradient(135deg,var(--hot),#B721FF)"
    avatar_color:      Optional[str] = "rgba(255,60,172,.15)"
    avatar_text_color: Optional[str] = "var(--hot)"
    initials:          Optional[str] = ""
    first_message:     Optional[str] = ""  # optional opening message body

class DMMessageCreate(BaseModel):
    body:    str
    from_me: Optional[bool] = True

# ══════════════════════════════════════════════
# SECURITY  -  rate limiting, password policy, headers, etc.
# ══════════════════════════════════════════════
import re
import secrets as _secrets
import time as _time
from collections import defaultdict, deque
from threading import Lock as _Lock
from fastapi import status as _http_status
from starlette.middleware.base import BaseHTTPMiddleware as _BaseHTTPMiddleware
from starlette.responses import Response as _Response
import logging as _logging

_security_log = _logging.getLogger("synfluencer.security")

# When true, the app refuses to boot with insecure defaults (e.g. dev SECRET_KEY).
IS_PRODUCTION = (os.environ.get("ENVIRONMENT", "").lower() in ("production", "prod")
                 or bool(os.environ.get("RAILWAY_ENVIRONMENT")))

# CORS allowlist — comma-separated. Empty list defaults to same-origin only.
_RAW_ORIGINS = os.environ.get("ALLOWED_ORIGINS", "").strip()
ALLOWED_ORIGINS = [o.strip() for o in _RAW_ORIGINS.split(",") if o.strip()]

# Refuse to boot in production without a real SECRET_KEY.
_DEFAULT_KEY = "synfluencer-secret-key-change-me"
if IS_PRODUCTION and (not SECRET_KEY or SECRET_KEY == _DEFAULT_KEY):
    raise RuntimeError(
        "SECRET_KEY env var is required in production (must not be the default)."
        " Generate one with: python -c \"import secrets;print(secrets.token_urlsafe(48))\""
    )

# ── Rate limiter ─────────────────────────────────────────────
# In-memory sliding-window. For multi-process / multi-instance deploys swap
# this for a Redis-backed implementation. The interface stays the same.
_rate_lock = _Lock()
_rate_buckets: dict[tuple[str, str], deque] = defaultdict(deque)

def client_ip(request: Request) -> str:
    """Best-effort client IP — respects X-Forwarded-For for Railway / proxies."""
    fwd = request.headers.get("x-forwarded-for", "")
    if fwd:
        return fwd.split(",")[0].strip()[:64]
    return (request.client.host if request.client else "unknown")[:64]

def rate_limit(scope: str, key: str, *, max_hits: int, window_s: int) -> None:
    """Raise 429 if `key` has exceeded `max_hits` within `window_s` for `scope`.
    Sliding-window: each call records `now`, drops entries older than the window,
    then counts what's left."""
    now = _time.monotonic()
    cutoff = now - window_s
    bucket_key = (scope, key)
    with _rate_lock:
        bucket = _rate_buckets[bucket_key]
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= max_hits:
            retry_after = int(window_s - (now - bucket[0])) + 1
            raise HTTPException(
                _http_status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Try again in a moment.",
                headers={"Retry-After": str(max(1, retry_after))},
            )
        bucket.append(now)

# ── Brute-force lockout (login) ──────────────────────────────
# Tracks failed logins per IP and per email. After N failures within the window
# the actor is locked out for the lockout period.
_login_lock = _Lock()
_login_fails: dict[str, deque] = defaultdict(deque)  # key = "ip:<x>" or "email:<x>"
_FAIL_WINDOW   = 15 * 60   # 15 min sliding window
_FAIL_THRESH   = 7         # 7 failures
_LOCKOUT_SEC   = 30 * 60   # locked out for 30 min after threshold

def _login_key_count(key: str) -> int:
    cutoff = _time.monotonic() - _FAIL_WINDOW
    with _login_lock:
        d = _login_fails[key]
        while d and d[0] < cutoff:
            d.popleft()
        return len(d)

def is_login_blocked(ip: str, email: str) -> bool:
    return (_login_key_count(f"ip:{ip}") >= _FAIL_THRESH
            or _login_key_count(f"email:{email.lower()}") >= _FAIL_THRESH)

def record_login_failure(ip: str, email: str) -> None:
    now = _time.monotonic()
    with _login_lock:
        _login_fails[f"ip:{ip}"].append(now)
        _login_fails[f"email:{email.lower()}"].append(now)

def reset_login_failures(ip: str, email: str) -> None:
    with _login_lock:
        _login_fails.pop(f"ip:{ip}", None)
        _login_fails.pop(f"email:{email.lower()}", None)

# ── Password policy ─────────────────────────────────────────
PASSWORD_MIN = 10
_PW_LOWER = re.compile(r"[a-z]")
_PW_UPPER = re.compile(r"[A-Z]")
_PW_DIGIT = re.compile(r"\d")
_PW_SYMB  = re.compile(r"[^A-Za-z0-9]")
# Top-200 most common breached passwords — hard reject regardless of complexity.
_BAD_PASSWORDS = {
    "password","password1","password123","123456","123456789","12345678","12345",
    "qwerty","qwerty123","letmein","welcome","admin","admin123","root","iloveyou",
    "abc123","monkey","dragon","master","login","passw0rd","p@ssw0rd","p@ssword",
    "trustno1","sunshine","princess","football","baseball","ninja","azerty",
}

def validate_password(pw: str) -> None:
    """Raise HTTPException(400) with a clear reason if pw fails policy.
    Enforced on /api/register only — existing accounts keep their old hash."""
    if not isinstance(pw, str):
        raise HTTPException(400, "Password is required.")
    if len(pw) < PASSWORD_MIN:
        raise HTTPException(400, f"Password must be at least {PASSWORD_MIN} characters.")
    if len(pw) > 128:
        raise HTTPException(400, "Password is too long (max 128 characters).")
    if pw.lower() in _BAD_PASSWORDS:
        raise HTTPException(400, "That password has appeared in too many breaches. Pick another.")
    misses = []
    if not _PW_LOWER.search(pw): misses.append("a lowercase letter")
    if not _PW_UPPER.search(pw): misses.append("an uppercase letter")
    if not _PW_DIGIT.search(pw): misses.append("a digit")
    if not _PW_SYMB.search(pw):  misses.append("a symbol")
    if misses:
        raise HTTPException(400, "Password must include " + ", ".join(misses) + ".")

# ── Username policy ─────────────────────────────────────────
# Must be safe to embed in URLs (`/u/{username}`) and not collide with reserved
# paths. 2–30 chars, lowercase letters / digits / underscore / dot / hyphen.
_USERNAME_RE = re.compile(r"^[a-z0-9_.\-]{2,30}$")
_RESERVED_USERNAMES = {
    "admin","administrator","root","system","support","help","api","auth","login",
    "logout","register","signup","signin","me","u","user","users","portal","studio",
    "command","health","static","public","assets","favicon","null","undefined",
    "synfluencer","synfluencers",
}

def validate_username(name: str) -> None:
    if not isinstance(name, str) or not _USERNAME_RE.match(name.lower()):
        raise HTTPException(400, "Username must be 2-30 chars: lowercase letters, digits, _ . -")
    if name.lower() in _RESERVED_USERNAMES:
        raise HTTPException(400, "That username is reserved.")

# ── Security-headers middleware ─────────────────────────────
class SecurityHeadersMiddleware(_BaseHTTPMiddleware):
    """Adds the standard set of defensive HTTP headers to every response."""
    CSP = "; ".join([
        "default-src 'self'",
        # inline tailwind-config + module exec; CDNs we actually load
        "script-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com https://cdnjs.cloudflare.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com",
        "font-src 'self' https://fonts.gstatic.com https://cdnjs.cloudflare.com data:",
        "img-src 'self' data: blob: https://randomuser.me https://i.pravatar.cc https://picsum.photos https://res.cloudinary.com",
        "connect-src 'self'",
        "media-src 'self' blob: https://res.cloudinary.com",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "object-src 'none'",
        "upgrade-insecure-requests",
    ])

    async def dispatch(self, request, call_next):
        try:
            resp: _Response = await call_next(request)
        except Exception:
            _security_log.exception("unhandled error on %s", request.url.path)
            resp = _Response("Internal Server Error", status_code=500)
        # Defensive headers — see https://owasp.org/www-project-secure-headers/
        resp.headers.setdefault("X-Content-Type-Options", "nosniff")
        resp.headers.setdefault("X-Frame-Options", "DENY")
        resp.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        resp.headers.setdefault("Permissions-Policy",
            "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()")
        resp.headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
        resp.headers.setdefault("Cross-Origin-Resource-Policy", "same-site")
        resp.headers.setdefault("Content-Security-Policy", self.CSP)
        if IS_PRODUCTION:
            # 1 year HSTS, only safe to send on HTTPS
            resp.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        # Hide tech stack — Starlette's MutableHeaders supports __delitem__
        if "server" in resp.headers:
            del resp.headers["server"]
        return resp

# ══════════════════════════════════════════════
# ADMIN EMAILS  -  auto-granted on login/register
# ══════════════════════════════════════════════
ADMIN_EMAILS = {
    "rimfinh@gmail.com",
    "mikemontoya@montoyacapital.org",
}

def ensure_admin(user, db):
    """Grant is_admin=True if email is in the hardcoded admin list."""
    if user.email.lower() in ADMIN_EMAILS and not user.is_admin:
        user.is_admin = True
        db.commit()

# ══════════════════════════════════════════════
# AUTH HELPERS
# ══════════════════════════════════════════════

pwd_ctx = CryptContext(schemes=["bcrypt"], deprecated="auto", bcrypt__rounds=12)

def hash_pw(pw): return pwd_ctx.hash(pw[:72])
def verify_pw(plain, hashed):
    try:
        return pwd_ctx.verify(plain[:72], hashed)
    except (ValueError, Exception):
        # malformed hash, etc — never crash the request, just fail closed
        return False

# Precomputed valid bcrypt hash for an unguessable random string. Used by the
# login flow when the user lookup misses, so verify_pw runs in roughly the
# same time as a real check (constant-time-ish — defends against email
# enumeration via response timing).
_DUMMY_PW_HASH = pwd_ctx.hash(_secrets.token_urlsafe(32))
def make_token(uid):
    exp = datetime.utcnow() + timedelta(minutes=TOKEN_EXPIRE)
    return jwt.encode({"sub": str(uid), "exp": exp}, SECRET_KEY, algorithm=ALGORITHM)

def get_current_user(request: Request, db: Session = Depends(get_db)):
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.lower().startswith("bearer "):
        raise HTTPException(401, "Not authenticated")
    token = auth_header[7:].strip()
    if not token or len(token) > 4096:
        raise HTTPException(401, "Not authenticated")
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        uid = int(payload.get("sub", "0"))
    except (JWTError, ValueError, TypeError, KeyError):
        # Specifically narrow — we don't want to swallow database errors here.
        raise HTTPException(401, "Invalid token")
    if uid <= 0:
        raise HTTPException(401, "Invalid token")
    user = db.query(User).filter(User.id == uid, User.is_active == True).first()
    if not user: raise HTTPException(401, "User not found")
    return user

def get_optional_user(request: Request, db: Session = Depends(get_db)):
    try: return get_current_user(request, db)
    except HTTPException: return None

def update_tier(user: User):
    s = user.influence_score
    if s >= 10000:   user.tier = "Syndicate"
    elif s >= 5000:  user.tier = "Icon"
    elif s >= 1000:  user.tier = "Signature"
    elif s >= 200:   user.tier = "Rising"

# ══════════════════════════════════════════════
# CLOUDINARY
# ══════════════════════════════════════════════

async def upload_to_cloudinary(file_bytes: bytes, filename: str, resource_type: str) -> dict:
    if not CLOUDINARY_CLOUD or not CLOUDINARY_KEY or not CLOUDINARY_SECRET:
        raise HTTPException(502, "Media storage not configured")
    import hashlib, hmac, time
    timestamp = str(int(time.time()))
    params = f"timestamp={timestamp}"
    sig = hmac.new(CLOUDINARY_SECRET.encode(), params.encode(), hashlib.sha1).hexdigest()
    url = f"https://api.cloudinary.com/v1_1/{CLOUDINARY_CLOUD}/{resource_type}/upload"
    async with httpx.AsyncClient(timeout=30.0) as client:
        r = await client.post(url, data={
            "api_key": CLOUDINARY_KEY, "timestamp": timestamp, "signature": sig,
        }, files={"file": (filename, file_bytes)})
        if r.status_code != 200:
            print(f"[CLOUDINARY ERROR] {r.text[:300]}")
            raise HTTPException(502, "Media upload failed")
        data = r.json()
        return {"url": data.get("secure_url",""), "public_id": data.get("public_id","")}

async def delete_from_cloudinary(public_id: str, resource_type: str):
    if not public_id or not CLOUDINARY_CLOUD: return
    import hashlib, hmac, time
    timestamp = str(int(time.time()))
    params = f"public_id={public_id}&timestamp={timestamp}"
    sig = hmac.new(CLOUDINARY_SECRET.encode(), params.encode(), hashlib.sha1).hexdigest()
    url = f"https://api.cloudinary.com/v1_1/{CLOUDINARY_CLOUD}/{resource_type}/destroy"
    async with httpx.AsyncClient(timeout=10.0) as client:
        await client.post(url, data={"public_id": public_id, "api_key": CLOUDINARY_KEY, "timestamp": timestamp, "signature": sig})

# ══════════════════════════════════════════════
# FORMATTERS
# ══════════════════════════════════════════════

def fmt_post(post: Post, uid=None) -> dict:
    liked = uid and any(l.user_id == uid for l in post.likes)
    d = post.created_at.replace(tzinfo=None)
    s = (datetime.utcnow() - d).total_seconds()
    time_ago = f"{int(s//60)}m ago" if s < 3600 else f"{int(s//3600)}h ago" if s < 86400 else f"{int(s//86400)}d ago"
    dn = post.author.display_name or post.author.username
    initials = "".join(w[0].upper() for w in dn.split()[:2])
    return {
        "id": post.id, "caption": post.caption, "emoji": post.emoji, "tag": post.tag,
        "pts": post.pts, "media_url": post.media_url or "", "media_type": post.media_type or "",
        "like_count": len(post.likes), "liked": bool(liked), "time_ago": time_ago,
        "author": {"id": post.author.id, "username": post.author.username, "display_name": dn,
                   "avatar_color": post.author.avatar_color, "tier": post.author.tier, "initials": initials}
    }


def fmt_contact(c: Contact, include_detail: bool = False) -> dict:
    d = c.updated_at or c.created_at
    d = d.replace(tzinfo=None)
    s = (datetime.utcnow() - d).total_seconds()
    if s < 60: time_ago = "Just now"
    elif s < 3600: time_ago = f"{int(s//60)}m ago"
    elif s < 86400: time_ago = f"{int(s//3600)}h ago"
    elif s < 172800: time_ago = "Yesterday"
    else: time_ago = d.strftime("%b %d")
    result = {
        "id": c.id, "name": c.name, "company": c.company, "role": c.role,
        "email": c.email, "phone": c.phone,
        "platform": c.platform, "platform_color": c.platform_color,
        "avatar_color": c.avatar_color, "avatar_text": c.avatar_text or "var(--hot)",
        "initials": c.initials or (c.name[:2].upper() if c.name else "??"),
        "stage": c.stage, "deal_value": c.deal_value, "deal_type": c.deal_type,
        "follow_up_date": c.follow_up_date, "priority": c.priority,
        "tags": c.tags, "notes": c.notes,
        "last_contact": time_ago, "unread": c.unread,
        "msg_count": len(c.messages),
        "created_at": c.created_at.isoformat() if c.created_at else None,
    }
    if include_detail:
        result["messages"] = [fmt_contact_msg(m) for m in c.messages]
        result["activities"] = [fmt_activity(a) for a in sorted(c.activities, key=lambda x: x.created_at, reverse=True)[:20]]
    return result

def fmt_contact_msg(m: ContactMessage) -> dict:
    d = m.created_at.replace(tzinfo=None)
    s = (datetime.utcnow() - d).total_seconds()
    time_ago = f"{int(s//60)}m ago" if s < 3600 else f"{int(s//3600)}h ago" if s < 86400 else f"{int(s//86400)}d ago"
    return {"id": m.id, "body": m.body, "from_me": m.from_me, "time_ago": time_ago,
            "created_at": m.created_at.isoformat()}

def fmt_activity(a: ContactActivity) -> dict:
    d = a.created_at.replace(tzinfo=None)
    s = (datetime.utcnow() - d).total_seconds()
    time_ago = f"{int(s//60)}m ago" if s < 3600 else f"{int(s//3600)}h ago" if s < 86400 else f"{int(s//86400)}d ago"
    return {"id": a.id, "type": a.type, "body": a.body, "time_ago": time_ago}

def fmt_sponsor(sp: Sponsor) -> dict:
    return {
        "id": sp.id, "company": sp.company, "category": sp.category,
        "initials": sp.initials or sp.company[:2].upper(),
        "logo_color": sp.logo_color, "logo_text_color": sp.logo_text_color,
        "deal_summary": sp.deal_summary, "status": sp.status,
        "platform": sp.platform, "notes": sp.notes,
        "created_at": sp.created_at.isoformat() if sp.created_at else None,
    }

def fmt_thread(th: DMThread, include_messages: bool = False) -> dict:
    d = th.updated_at or th.created_at
    d = d.replace(tzinfo=None)
    s = (datetime.utcnow() - d).total_seconds()
    time_ago = f"{int(s//60)}m ago" if s < 3600 else f"{int(s//3600)}h ago" if s < 86400 else f"{int(s//86400)}d ago"
    result = {
        "id": th.id, "contact_name": th.contact_name, "platform": th.platform,
        "platform_color": th.platform_color, "avatar_color": th.avatar_color,
        "avatar_text_color": th.avatar_text_color,
        "initials": th.initials or th.contact_name[:2].upper(),
        "last_preview": th.last_preview, "unread": th.unread, "time_ago": time_ago,
    }
    if include_messages:
        result["messages"] = [fmt_message(m) for m in th.messages]
    return result

def fmt_message(m: DMMessage) -> dict:
    d = m.created_at.replace(tzinfo=None)
    s = (datetime.utcnow() - d).total_seconds()
    time_ago = f"{int(s//60)}m ago" if s < 3600 else f"{int(s//3600)}h ago" if s < 86400 else f"{int(s//86400)}d ago"
    return {"id": m.id, "body": m.body, "from_me": m.from_me, "time_ago": time_ago,
            "created_at": m.created_at.isoformat()}

# ══════════════════════════════════════════════
# EMAIL
# ══════════════════════════════════════════════
# Two backends, picked at runtime:
#
#   1. Resend HTTPS API  (preferred — set  RESEND_API_KEY=re_xxx)
#      Uses httpx to POST https://api.resend.com/emails. Goes over 443,
#      never blocked by cloud egress firewalls. Gives clear JSON errors.
#      This is what we recommend on Railway / Render / Fly / Vercel.
#
#   2. Generic SMTP  (fallback — set SMTP_HOST + SMTP_USER + SMTP_PASS)
#      Works with any provider (Resend, SendGrid, Gmail, Mailgun, ...).
#      Some hosts get flaky on outbound 587/465; the API path above
#      avoids that whole class of problem.
#
# Common env vars (both backends):
#   SMTP_FROM           visible from address  ("info@synfluencer.org")
#   SMTP_FROM_NAME      visible from name      (default "Synfluencer")
#   NOTIFY_EMAIL        comma-separated list to ping on every signup
#                       (defaults to SMTP_FROM if unset)
#
# If neither backend is configured, send_email() is a no-op that logs a
# warning — the signup still saves to the DB so we don't lose anyone.
import smtplib, ssl, logging, html as html_mod
from email.message import EmailMessage

# ── Resend HTTPS API ─────────────────────────────────────────────
RESEND_API_KEY = os.environ.get("RESEND_API_KEY", "").strip()
RESEND_API_URL = "https://api.resend.com/emails"

# ── SMTP fallback ────────────────────────────────────────────────
SMTP_HOST      = os.environ.get("SMTP_HOST", "").strip()
SMTP_PORT      = int(os.environ.get("SMTP_PORT", "587"))
SMTP_USER      = os.environ.get("SMTP_USER", "").strip()
SMTP_PASS      = os.environ.get("SMTP_PASS", "").strip()

# ── Sender identity (both backends) ──────────────────────────────
SMTP_FROM      = os.environ.get("SMTP_FROM", SMTP_USER or "").strip()
SMTP_FROM_NAME = os.environ.get("SMTP_FROM_NAME", "Synfluencer").strip()
# NOTIFY_EMAIL — booking / contact-form / verification destination.
# Defaults to the canonical booking inbox so even unconfigured envs
# route messages somewhere a human reads. Railway should set this
# explicitly via the NOTIFY_EMAIL env var; the default is the
# fallback for local dev + new deployments.
NOTIFY_EMAIL   = os.environ.get(
    "NOTIFY_EMAIL", "synfluencers.booking@gmail.com"
).strip()

email_log = logging.getLogger("synfluencer.email")
# Make sure our logger emits at INFO even when the root logger is set higher.
# This is what makes the structured per-send log lines actually show up on
# Railway / stdout — otherwise FastAPI's default config suppresses them.
if not email_log.handlers:
    _h = logging.StreamHandler()
    _h.setFormatter(logging.Formatter("%(asctime)s [%(name)s] %(levelname)s: %(message)s"))
    email_log.addHandler(_h)
email_log.setLevel(logging.INFO)
email_log.propagate = False


def _email_backend() -> str:
    """Pick the backend at call time, not at import time, so an admin
    rotating env vars without a restart still works."""
    if RESEND_API_KEY:
        return "resend_http"
    if SMTP_HOST and SMTP_USER and SMTP_PASS:
        return "smtp"
    return "disabled"


def _format_from() -> str:
    """RFC-5322 `Name <addr>` header. Required by Resend."""
    if not SMTP_FROM:
        return ""
    return f"{SMTP_FROM_NAME} <{SMTP_FROM}>" if SMTP_FROM_NAME else SMTP_FROM


def _send_via_resend_api(to: str, subject: str, html_body: str, text_body: str) -> dict:
    """POST to Resend's HTTPS API. Returns a structured result dict —
    ALWAYS, even on failure. Caller logs it. We don't raise."""
    if not SMTP_FROM:
        return {"ok": False, "backend": "resend_http",
                "error": "SMTP_FROM (sender address) not configured"}
    payload = {
        "from": _format_from(),
        "to": [to],
        "subject": subject,
        "html": html_body,
    }
    if text_body:
        payload["text"] = text_body
    headers = {
        "Authorization": f"Bearer {RESEND_API_KEY}",
        "Content-Type": "application/json",
    }
    try:
        with httpx.Client(timeout=15.0) as c:
            r = c.post(RESEND_API_URL, headers=headers, json=payload)
        # Resend returns 200 + {"id": "..."} on success.
        # On error: 4xx/5xx + {"statusCode": NNN, "name": "...", "message": "..."}
        if r.status_code // 100 == 2:
            try:
                data = r.json()
            except Exception:
                data = {}
            return {"ok": True, "backend": "resend_http",
                    "provider_id": data.get("id", ""),
                    "status": r.status_code}
        # Try to surface the provider's error message
        try:
            body = r.json()
            msg = body.get("message") or body.get("name") or r.text[:200]
        except Exception:
            msg = r.text[:200]
        return {"ok": False, "backend": "resend_http",
                "status": r.status_code, "error": msg}
    except httpx.RequestError as e:
        return {"ok": False, "backend": "resend_http",
                "error": f"network: {type(e).__name__}: {e}"}
    except Exception as e:
        return {"ok": False, "backend": "resend_http",
                "error": f"{type(e).__name__}: {e}"}


def _smtp_connect():
    """Open an SMTP connection — STARTTLS on 587, SMTPS on 465."""
    if SMTP_PORT == 465:
        ctx = ssl.create_default_context()
        s = smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=15, context=ctx)
    else:
        s = smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=15)
        s.ehlo()
        s.starttls(context=ssl.create_default_context())
        s.ehlo()
    if SMTP_USER and SMTP_PASS:
        s.login(SMTP_USER, SMTP_PASS)
    return s


def _send_via_smtp(to: str, subject: str, html_body: str, text_body: str) -> dict:
    """Send via stdlib smtplib. Returns same shape as _send_via_resend_api."""
    if not SMTP_HOST or not SMTP_FROM:
        return {"ok": False, "backend": "smtp",
                "error": "SMTP_HOST and/or SMTP_FROM not configured"}
    msg = EmailMessage()
    msg["From"]    = _format_from()
    msg["To"]      = to
    msg["Subject"] = subject
    msg.set_content(text_body or "Open this email in an HTML-capable client.")
    msg.add_alternative(html_body, subtype="html")
    try:
        with _smtp_connect() as s:
            s.send_message(msg)
        return {"ok": True, "backend": "smtp"}
    except smtplib.SMTPAuthenticationError as e:
        return {"ok": False, "backend": "smtp",
                "error": f"auth: {e.smtp_code} {e.smtp_error!r}"}
    except smtplib.SMTPSenderRefused as e:
        return {"ok": False, "backend": "smtp",
                "error": f"sender refused (domain not verified?): {e.smtp_code} {e.smtp_error!r}"}
    except smtplib.SMTPRecipientsRefused as e:
        return {"ok": False, "backend": "smtp",
                "error": f"recipient refused: {e.recipients!r}"}
    except smtplib.SMTPResponseException as e:
        return {"ok": False, "backend": "smtp",
                "error": f"smtp {e.smtp_code}: {e.smtp_error!r}"}
    except (TimeoutError, OSError) as e:
        return {"ok": False, "backend": "smtp",
                "error": f"network: {type(e).__name__}: {e}"}
    except Exception as e:
        return {"ok": False, "backend": "smtp",
                "error": f"{type(e).__name__}: {e}"}


def send_email(to: str, subject: str, html_body: str, text_body: str = "") -> bool:
    """Send an HTML email. Tries Resend HTTPS API first, falls back to SMTP.

    Returns True if any backend accepted the message. Logs a structured
    one-liner with the backend used and outcome so Railway logs make the
    failure mode obvious. Never raises."""
    backend = _email_backend()
    if backend == "disabled":
        email_log.warning("send_email skip to=%s reason=no_backend_configured "
                          "(set RESEND_API_KEY or SMTP_HOST+USER+PASS)", to)
        return False

    # Primary path
    if backend == "resend_http":
        result = _send_via_resend_api(to, subject, html_body, text_body)
        if result.get("ok"):
            email_log.info("send_email ok to=%s backend=resend_http id=%s",
                           to, result.get("provider_id", ""))
            return True
        # Fall back to SMTP if it's set up — sometimes the API key is wrong
        # but the SMTP creds aren't, or vice versa.
        if SMTP_HOST and SMTP_USER and SMTP_PASS:
            email_log.warning("send_email fallback to=%s resend_http_err=%s",
                              to, result.get("error"))
            smtp_result = _send_via_smtp(to, subject, html_body, text_body)
            if smtp_result.get("ok"):
                email_log.info("send_email ok to=%s backend=smtp (fallback)", to)
                return True
            email_log.error("send_email FAIL to=%s resend_http=%s smtp=%s",
                            to, result.get("error"), smtp_result.get("error"))
            return False
        email_log.error("send_email FAIL to=%s backend=resend_http error=%s",
                        to, result.get("error"))
        return False

    # SMTP-only path
    result = _send_via_smtp(to, subject, html_body, text_body)
    if result.get("ok"):
        email_log.info("send_email ok to=%s backend=smtp", to)
        return True
    email_log.error("send_email FAIL to=%s backend=smtp error=%s",
                    to, result.get("error"))
    return False


def email_status() -> dict:
    """Inspectable snapshot of the email config — used by /api/admin/email/diag.
    Never returns secrets, just whether they're present."""
    def mask(v: str, keep: int = 4) -> str:
        if not v:
            return ""
        if len(v) <= keep:
            return "*" * len(v)
        return v[:keep] + "*" * (len(v) - keep)
    return {
        "backend": _email_backend(),
        "from_address": SMTP_FROM,
        "from_name": SMTP_FROM_NAME,
        "from_header": _format_from(),
        "notify_targets": [t.strip() for t in (NOTIFY_EMAIL or "").split(",") if t.strip()],
        "resend_api_key_present": bool(RESEND_API_KEY),
        "resend_api_key_preview": mask(RESEND_API_KEY, 6) if RESEND_API_KEY else "",
        "smtp_host": SMTP_HOST,
        "smtp_port": SMTP_PORT,
        "smtp_user": SMTP_USER,
        "smtp_pass_present": bool(SMTP_PASS),
        "smtp_pass_len": len(SMTP_PASS),
    }

def _confirmation_html(name: str) -> str:
    """Stylish dark/red HTML confirmation matching the landing page."""
    safe_name = html_mod.escape(name) if name else "Creator"
    return f"""\
<!doctype html>
<html><head><meta charset="utf-8"><title>You're in.</title></head>
<body style="margin:0;padding:0;background:#050505;color:#f5f5f5;font-family:'Inter',Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#050505;padding:40px 16px;">
    <tr><td align="center">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0"
             style="max-width:560px;width:100%;background:#0a0a0a;border:1px solid rgba(255,0,51,0.25);border-radius:24px;padding:36px 32px;">
        <tr><td>
          <div style="display:inline-block;background:linear-gradient(135deg,#ff1744,#7a0019);width:40px;height:40px;border-radius:12px;text-align:center;line-height:40px;font-weight:900;font-size:18px;color:#fff;font-family:'Times New Roman',serif;font-style:italic;box-shadow:0 0 0 1px rgba(255,0,51,0.35),0 18px 40px -10px rgba(255,0,51,0.65);">S</div>
          <div style="display:inline-block;margin-left:10px;font-size:13px;letter-spacing:.3em;font-weight:700;color:#f5f5f5;text-transform:uppercase;">SYN<span style="color:#ff0033">FLUENCERS</span></div>
          <h1 style="margin:28px 0 8px 0;font-family:Georgia,'Playfair Display',serif;font-size:34px;line-height:1.1;font-weight:900;color:#f5f5f5;letter-spacing:-1px;">
            You're in, {safe_name}.
          </h1>
          <p style="margin:0 0 18px 0;color:rgba(245,245,245,.7);font-size:15px;line-height:1.65;">
            Welcome to the Founders Cohort. We're letting creators in a few thousand at a time —
            you'll get your founding key the moment a slot opens.
          </p>
          <p style="margin:0 0 22px 0;color:rgba(245,245,245,.55);font-size:14px;line-height:1.65;">
            In the meantime, here's what we're building:
            <span style="color:#fff;font-weight:600;">real-time sync, viral rooms, brand-match AI, and pulse analytics.</span>
            One platform. Every weapon a creator needs.
          </p>
          <table role="presentation" cellpadding="0" cellspacing="0">
            <tr><td style="background:linear-gradient(135deg,#ff0033 0%, #c2001f 100%);border-radius:999px;">
              <a href="https://synfluencer.app" target="_blank"
                 style="display:inline-block;padding:14px 28px;color:#fff;font-weight:700;font-size:13px;letter-spacing:.12em;text-decoration:none;">
                Syncing the careers and pioneers of our future.
              </a>
            </td></tr>
          </table>
          <p style="margin:32px 0 0 0;color:rgba(245,245,245,.35);font-size:11px;line-height:1.6;letter-spacing:.05em;">
            We'll never sell your email. Promise.
            <br>If this wasn't you, just delete this and we'll wipe the entry.
          </p>
        </td></tr>
      </table>
      <p style="margin:18px 0 0 0;color:rgba(245,245,245,.25);font-size:11px;letter-spacing:.3em;text-transform:uppercase;font-family:'Courier New',monospace;">
        // operating system for creators
      </p>
    </td></tr>
  </table>
</body></html>"""

def _notification_html(s: WaitlistSignup) -> str:
    """Founder notification email — quick scannable signup details."""
    rows = [
        ("Email",     s.email),
        ("Name",      s.name or "—"),
        ("Handle",    s.handle or "—"),
        ("Interests", s.interests or "—"),
        ("Source",    s.source or "modal"),
        ("Referrer",  s.referrer or "—"),
        ("IP",        s.ip or "—"),
        ("UA",        (s.user_agent or "")[:120]),
    ]
    body_rows = "".join(
        f"<tr><td style='padding:6px 14px 6px 0;color:#777;font-size:12px;text-transform:uppercase;letter-spacing:.1em;'>{k}</td>"
        f"<td style='padding:6px 0;color:#111;font-size:14px;'>{html_mod.escape(str(v))}</td></tr>"
        for k, v in rows
    )
    return f"""\
<!doctype html>
<html><body style="margin:0;background:#f5f5f5;font-family:Arial,sans-serif;">
  <div style="max-width:560px;margin:24px auto;background:#fff;border:1px solid #e5e5e5;border-radius:12px;padding:24px;">
    <div style="font-family:'Courier New',monospace;font-size:11px;letter-spacing:.3em;color:#999;text-transform:uppercase;">// new signup</div>
    <h2 style="margin:6px 0 4px 0;font-size:22px;">{html_mod.escape(s.email)}</h2>
    <div style="color:#777;font-size:13px;">joined the Sinfluencers waitlist · id #{s.id}</div>
    <table style="margin-top:16px;width:100%;border-collapse:collapse;">{body_rows}</table>
  </div>
</body></html>"""

# ══════════════════════════════════════════════
# APP
# ══════════════════════════════════════════════

app = FastAPI(title="Sinfluencers", docs_url=None, redoc_url=None)

# ── CORS — restrict to known origins ─────────────────────────
# Same-origin requests don't need CORS at all (the browser doesn't send the
# Origin header). The allowlist only matters for cross-origin clients (mobile
# webview, Vercel preview, etc.). Defaults closed; set ALLOWED_ORIGINS=...
# in env to open it up.
if ALLOWED_ORIGINS:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=ALLOWED_ORIGINS,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Admin-Token"],
        allow_credentials=False,
        max_age=600,
    )

# Defensive HTTP headers on every response (CSP, HSTS, X-Frame, etc.)
app.add_middleware(SecurityHeadersMiddleware)

@app.on_event("startup")
def startup():
    # Log email config the moment we boot so Railway startup logs make
    # any misconfiguration obvious. No secrets — just presence flags.
    _es = email_status()
    email_log.info(
        "boot email_config backend=%s from=%r notify=%s resend_key=%s "
        "smtp_host=%s smtp_port=%s smtp_user=%r smtp_pass_len=%s",
        _es["backend"], _es["from_header"] or "(none)", _es["notify_targets"],
        "set" if _es["resend_api_key_present"] else "MISSING",
        _es["smtp_host"] or "(none)", _es["smtp_port"],
        _es["smtp_user"] or "(none)", _es["smtp_pass_len"],
    )
    if _es["backend"] == "disabled":
        email_log.warning("boot email_config NO BACKEND — signups will save "
                          "to DB but no emails will be sent. Set RESEND_API_KEY.")

    # Create any brand-new tables
    Base.metadata.create_all(bind=engine)

    # ── SAFE COLUMN MIGRATIONS ──
    # ADD COLUMN IF NOT EXISTS is idempotent  -  safe every boot.
    # Handles tables that existed before new columns were introduced.
    migrations = [
        "ALTER TABLE syn_users ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT FALSE",
        "ALTER TABLE syn_users ADD COLUMN IF NOT EXISTS age INTEGER DEFAULT 0",
        "ALTER TABLE syn_users ADD COLUMN IF NOT EXISTS interests TEXT DEFAULT ''",
        "ALTER TABLE syn_users ADD COLUMN IF NOT EXISTS following TEXT DEFAULT ''",
        "ALTER TABLE syn_users ADD COLUMN IF NOT EXISTS avatar_url TEXT DEFAULT ''",
        "ALTER TABLE syn_users ADD COLUMN IF NOT EXISTS bio_links TEXT DEFAULT ''",
        "ALTER TABLE syn_posts ADD COLUMN IF NOT EXISTS media_url TEXT DEFAULT ''",
        "ALTER TABLE syn_posts ADD COLUMN IF NOT EXISTS media_type VARCHAR(20) DEFAULT ''",
        "ALTER TABLE syn_posts ADD COLUMN IF NOT EXISTS media_public_id TEXT DEFAULT ''",
        # waitlist scaling — partial-index style postgres-only DDL, fail-soft
        "CREATE INDEX IF NOT EXISTS ix_syn_waitlist_source     ON syn_waitlist (source)",
        "CREATE INDEX IF NOT EXISTS ix_syn_waitlist_ip         ON syn_waitlist (ip)",
        "CREATE INDEX IF NOT EXISTS ix_syn_waitlist_notified   ON syn_waitlist (notified)",
        "CREATE INDEX IF NOT EXISTS ix_syn_waitlist_confirmed  ON syn_waitlist (confirmed)",
        "CREATE INDEX IF NOT EXISTS ix_syn_waitlist_created_at ON syn_waitlist (created_at)",
        # composite for the common admin query "give me last N signups"
        "CREATE INDEX IF NOT EXISTS ix_syn_waitlist_created_id ON syn_waitlist (created_at DESC, id DESC)",
    ]
    try:
        with engine.connect() as conn:
            for sql in migrations:
                try:
                    conn.execute(text(sql))
                except Exception as e:
                    print(f"[MIGRATION SKIP] {e}")
            conn.commit()
    except Exception as e:
        print(f"[MIGRATION ERROR] {e}")

    # Auto-promote existing users whose emails are in the admin list
    db = SessionLocal()
    try:
        admins = db.query(User).filter(User.email.in_(list(ADMIN_EMAILS))).all()
        for u in admins:
            if not u.is_admin:
                u.is_admin = True
        db.commit()
    except Exception as e:
        print(f"[ADMIN PROMOTE] {e}")
    finally:
        db.close()

    # ── SEED SPONSORS FOR MasonPorch (rimfinh@gmail.com) ──
    db = SessionLocal()
    try:
        mason = db.query(User).filter(User.email == "rimfinh@gmail.com").first()
        if mason:
            # Always re-seed — delete existing seed sponsors first
            db.query(Sponsor).filter(
                Sponsor.owner_id == mason.id,
                Sponsor.notes.like("%(seed)%")
            ).delete(synchronize_session=False)
            db.commit()
        if mason:
            seed_sponsors = [
                Sponsor(owner_id=mason.id, company="Versace",        category="Luxury Fashion",    initials="VE", logo_color="rgba(255,215,0,.15)",   logo_text_color="#FFD700", deal_summary="Brand ambassador · $8,500/mo",  status="active",  platform="Via Synfluencer", notes="Quarterly campaign, Miami Fashion Week activation (seed)"),
                Sponsor(owner_id=mason.id, company="Nike",           category="Sportswear",        initials="NK", logo_color="rgba(255,60,172,.12)",   logo_text_color="var(--hot)", deal_summary="Content creator · $4,200/mo", status="active",  platform="Via Synfluencer", notes="Footwear & apparel UGC, 4 posts/month"),
                Sponsor(owner_id=mason.id, company="Revolve",        category="Fashion Retail",    initials="RV", logo_color="rgba(183,33,255,.12)",   logo_text_color="#B721FF", deal_summary="Affiliate partner · $2,800/mo",  status="active",  platform="Via Synfluencer", notes="Event coverage + product seeding"),
                Sponsor(owner_id=mason.id, company="Red Bull",       category="Energy / Events",   initials="RB", logo_color="rgba(255,69,0,.12)",     logo_text_color="#FF4500", deal_summary="Event sponsor · $3,600 flat",    status="active",  platform="Direct",          notes="Synfluencer Run Club & hackathon sponsorship"),
                Sponsor(owner_id=mason.id, company="Dior Beauty",    category="Beauty",            initials="DB", logo_color="rgba(200,180,255,.12)",  logo_text_color="var(--lav)", deal_summary="Brand gifting + $1,900/mo",   status="pend",    platform="Via Synfluencer", notes="Awaiting contract sign-off — campaign starts Q3"),
                Sponsor(owner_id=mason.id, company="Porsche Miami",  category="Automotive",        initials="PM", logo_color="rgba(0,212,255,.12)",    logo_text_color="#00D4FF", deal_summary="Event activation · $5,000 flat", status="active",  platform="Direct",          notes="Exotic showcase car-meet activation"),
                Sponsor(owner_id=mason.id, company="1 Hotel",        category="Hospitality",       initials="1H", logo_color="rgba(0,237,184,.12)",    logo_text_color="var(--mint)", deal_summary="Hosted stay + $1,200/mo",    status="active",  platform="Via Synfluencer", notes="South Beach rooftop events, Instagram coverage"),
                Sponsor(owner_id=mason.id, company="MIAMI Magazine",  category="Media",            initials="MM", logo_color="rgba(255,209,102,.12)",  logo_text_color="#FFD166", deal_summary="Feature placement · $750/mo",    status="open",    platform="Direct",          notes="Quarterly editorial feature, 2 issues confirmed"),
                Sponsor(owner_id=mason.id, company="FashionNova",    category="Fast Fashion",      initials="FN", logo_color="rgba(255,60,172,.12)",   logo_text_color="var(--hot)", deal_summary="Collab drops · $2,100/mo",    status="active",  platform="Via Synfluencer", notes="Monthly drop collab, TikTok + Instagram"),
                Sponsor(owner_id=mason.id, company="Bumble BFF",     category="Tech / Social",     initials="BB", logo_color="rgba(255,215,0,.12)",    logo_text_color="#FFD700", deal_summary="Campaign · $1,500 flat",         status="done",    platform="Via Synfluencer", notes="Miami launch event coverage — completed"),
            ]
            for sp in seed_sponsors:
                db.add(sp)
            db.commit()
            print("[SEED] Sponsors seeded for MasonPorch")
    except Exception as e:
        print(f"[SEED SPONSORS ERROR] {e}")
        db.rollback()
    finally:
        db.close()

# ── STATIC ──
@app.get("/")
def home(): return FileResponse("./synfluencer.html")

@app.get("/logo.svg")
def logo_svg(): return FileResponse("./logo.svg", media_type="image/svg+xml")

@app.get("/logo.jpg")
def logo_jpg(): return FileResponse("./logo.jpg", media_type="image/jpeg")

@app.get("/logo.gif")
def logo_gif(): return FileResponse("./logo.gif", media_type="image/gif")

@app.get("/synfluencer.css")
def synf_css(): 
    from fastapi.responses import FileResponse
    r = FileResponse("./synfluencer.css", media_type="text/css")
    r.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    r.headers["Pragma"] = "no-cache"
    return r

@app.get("/synfluencer.js")
def synf_js():
    from fastapi.responses import FileResponse
    r = FileResponse("./synfluencer.js", media_type="application/javascript")
    r.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    r.headers["Pragma"] = "no-cache"
    return r

# PWA manifest + service worker — let browsers install Synfluencers
# as an app and cache assets for offline.
@app.get("/manifest.json")
def manifest():
    from fastapi.responses import FileResponse
    r = FileResponse("./manifest.json", media_type="application/manifest+json")
    r.headers["Cache-Control"] = "public, max-age=3600"
    return r

@app.get("/service-worker.js")
def service_worker():
    from fastapi.responses import FileResponse
    r = FileResponse("./service-worker.js", media_type="application/javascript")
    # SW must NOT be aggressively cached — browsers re-check it
    r.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    r.headers["Service-Worker-Allowed"] = "/"
    return r

@app.get("/health")
def health(): return {"status": "ok"}

# ── /assets/** — single consolidated route covering both flat asset
# files (synfluencer-logo.png) and one-level subfolders (elly/foo.png).
# Uses the {rel:path} converter so Starlette doesn't stop at slashes,
# then validates every segment with the same strict allowlist as
# before. Two-level cap on segments prevents recursive traversal.
_ASSET_MEDIA_TYPES = {
    "svg":  "image/svg+xml",
    "png":  "image/png",
    "jpg":  "image/jpeg", "jpeg": "image/jpeg",
    "webp": "image/webp",
    "gif":  "image/gif",
    "ico":  "image/x-icon",
    "mp4":  "video/mp4",
    # iPhone .mov files are H.264 + AAC under the hood — the same codec
    # bitstream as .mp4. Chrome and Firefox refuse to play them when
    # served as video/quicktime even though the bytes work. Lying about
    # the container with video/mp4 makes them play everywhere; Safari
    # ignores the MIME on .mov anyway.
    "mov":  "video/mp4",
    "webm": "video/webm",
    "ogg":  "video/ogg",
}
_ASSET_SEGMENT_RE = re.compile(r"^[A-Za-z0-9._-]{1,80}$")


@app.get("/assets/{rel:path}")
def asset(rel: str):
    """Single asset endpoint. Validates the URL is well-formed BEFORE
    touching the filesystem. Returns 404 on anything that looks even
    slightly off — path-traversal attempts, wildcards, percent-encoded
    sneakery, deeper-than-one-level paths, you name it."""
    if not rel or len(rel) > 200:
        raise HTTPException(404, "Not found")
    segments = rel.split("/")
    # One level of subfolder max — keeps the surface area tight
    if len(segments) > 2:
        raise HTTPException(404, "Not found")
    for seg in segments:
        if not _ASSET_SEGMENT_RE.fullmatch(seg) or seg in (".", "..", ""):
            raise HTTPException(404, "Not found")

    full = "./assets/" + rel
    if not os.path.exists(full) or not os.path.isfile(full):
        raise HTTPException(404, "Not found")

    ext = rel.lower().rsplit(".", 1)[-1] if "." in rel else ""
    media = _ASSET_MEDIA_TYPES.get(ext, "application/octet-stream")
    r = FileResponse(full, media_type=media)
    r.headers["Cache-Control"] = "public, max-age=86400"
    return r

# ══════════════════════════════════════════════
# WAITLIST  (landing-page early-access signups)
# ══════════════════════════════════════════════

def _send_waitlist_emails(signup_id: int, email: str, name: str, handle: str,
                          interests: str, source: str, ref: str, ip: str) -> None:
    """Background-task worker that runs after the HTTP response has been
    flushed to the client. Opens its own DB session — never reuses the
    request's session (FastAPI closes that one immediately after the
    response). Failures here are logged but never visible to the client."""
    confirmed = False
    notified  = False
    try:
        confirmed = send_email(
            to=email,
            subject="You're in — Sinfluencers Founders Cohort",
            html_body=_confirmation_html(name),
            text_body=(
                f"Welcome to Sinfluencers, {name or 'Creator'}.\n\n"
                "You're on the Founders Cohort waitlist. We're letting creators in a few thousand "
                "at a time — you'll get your founding key the moment a slot opens.\n\n"
                "Synfluencers — Syncing the careers and pioneers of our future.\n— the Synfluencers team"
            ),
        )
    except Exception:
        email_log.exception("confirmation email crashed for %s", email)

    targets = [t.strip() for t in (NOTIFY_EMAIL or "").split(",") if t.strip()]
    if targets:
        snapshot = type("S", (), dict(
            id=signup_id, email=email, name=name, handle=handle,
            interests=interests, source=source, referrer=ref, ip=ip,
            user_agent="",  # not needed in the founder ping
        ))()
        for t in targets:
            try:
                if send_email(
                    to=t,
                    subject=f"+1 waitlist · {email}",
                    html_body=_notification_html(snapshot),
                    text_body=(
                        f"New Sinfluencers waitlist signup\n"
                        f"Email:  {email}\nName:   {name}\nHandle: {handle}\n"
                        f"Tags:   {interests}\nSource: {source}\nRef:    {ref}\nIP:     {ip}\n"
                    ),
                ):
                    notified = True
            except Exception:
                email_log.exception("founder notification to %s crashed", t)

    # write the email-result flags back via a fresh session
    db = SessionLocal()
    try:
        row = db.query(WaitlistSignup).filter(WaitlistSignup.id == signup_id).first()
        if row:
            row.confirmed = confirmed
            row.notified  = notified
            db.commit()
    finally:
        db.close()


@app.post("/api/waitlist", status_code=201)
def waitlist_signup(req: WaitlistReq, request: Request,
                    background: BackgroundTasks,
                    db: Session = Depends(get_db)):
    """Accept a waitlist signup, queue the confirmation email + founder
    notification as background tasks, and return immediately. Idempotent:
    re-submitting the same email is a no-op."""
    # rate limit — protects against signup-form spam (5 per IP per hour)
    rate_limit("waitlist", client_ip(request), max_hits=5, window_s=3600)

    email = req.email.lower().strip()
    name  = (req.name or "").strip()[:120]
    handle = (req.handle or "").strip().lstrip("@")[:120]
    interests = ",".join((req.interests or []))[:500]
    source = (req.source or "modal").lower()[:40]
    # 'login' = redirected from /api/login attempt; 'register' = closed
    # registration endpoint forwarding here.
    if source not in ("hero", "modal", "final", "login", "register"):
        source = "modal"

    fwd = request.headers.get("x-forwarded-for", "")
    ip  = (fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else ""))[:64]
    ua  = (request.headers.get("user-agent") or "")[:500]
    ref = (request.headers.get("referer") or "")[:500]

    existing = db.query(WaitlistSignup).filter(WaitlistSignup.email == email).first()
    if existing:
        if name      and not existing.name:      existing.name      = name
        if handle    and not existing.handle:    existing.handle    = handle
        if interests and not existing.interests: existing.interests = interests
        db.commit()
        return {"ok": True, "already_on_list": True, "id": existing.id}

    signup = WaitlistSignup(
        email=email, name=name, handle=handle, interests=interests,
        source=source, referrer=ref, user_agent=ua, ip=ip,
    )
    db.add(signup)
    db.commit()
    db.refresh(signup)

    # Queue the SMTP work AFTER the response is sent — keeps p95 < 50ms
    # even when the email provider is slow. confirmed/notified flags are
    # written back by the worker once it completes.
    background.add_task(_send_waitlist_emails, signup.id, email, name, handle,
                        interests, source, ref, ip)

    return {"ok": True, "already_on_list": False, "id": signup.id}


@app.get("/api/waitlist/stats")
def waitlist_stats(db: Session = Depends(get_db)):
    """Public counter for the landing page (used by the hero strip)."""
    total = db.query(WaitlistSignup).count()
    return {"total": total}


def _send_brand_verification_email(req: BrandVerificationReq, ip: str, ua: str) -> None:
    """Background-task worker: emails admin with a brand's verification
    submission so a human can review (check the website, validate the EIN,
    confirm the contact email matches the domain, etc.). Failures are
    logged, never raised back to the client."""
    targets = [t.strip() for t in (NOTIFY_EMAIL or "").split(",") if t.strip()]
    if not targets:
        email_log.warning("brand verification submitted but no NOTIFY_EMAIL configured "
                          "brand=%s domain=%s", req.legalName, req.website)
        return

    # Human-readable summary for the admin inbox
    text_body = (
        f"Brand verification submitted — manual review required.\n\n"
        f"Legal entity   : {req.legalName}\n"
        f"Country        : {req.country}\n"
        f"Tax ID / EIN   : {req.taxId}\n"
        f"Website        : {req.website}\n"
        f"Business email : {req.businessEmail}\n"
        f"Contact name   : {req.contactName}\n"
        f"Contact role   : {req.contactTitle}\n"
        f"Founded        : {req.founded or '—'}\n"
        f"Industry       : {req.industry or '—'}\n"
        f"Socials        : {req.socials or '—'}\n"
        f"Notes          : {req.notes or '—'}\n"
        f"\nSubmitter IP   : {ip}\n"
        f"User-agent     : {ua}\n"
        f"\nChecklist before approving:\n"
        f"  ☐ Website resolves and looks like a real brand site\n"
        f"  ☐ businessEmail domain matches the website domain\n"
        f"  ☐ Tax ID / EIN format checks out for the country\n"
        f"  ☐ Brand has public social presence\n"
        f"  ☐ Reply to {req.businessEmail} when approved (or rejected)\n"
    )
    html_body = (
        f"<div style=\"font-family:Inter,sans-serif;background:#050505;color:#f5f5f5;"
        f"padding:24px;border-radius:12px;\">"
        f"<h2 style=\"font-family:'Playfair Display',serif;font-style:italic;"
        f"color:#ff0033;margin:0 0 18px;\">Brand verification · review needed</h2>"
        f"<table style=\"border-collapse:collapse;font-size:13px;line-height:1.7;\">"
        f"<tr><td style=\"color:#ff5570;font-weight:600;padding-right:18px;\">Legal entity</td><td>{req.legalName}</td></tr>"
        f"<tr><td style=\"color:#ff5570;font-weight:600;padding-right:18px;\">Country</td><td>{req.country}</td></tr>"
        f"<tr><td style=\"color:#ff5570;font-weight:600;padding-right:18px;\">Tax ID</td><td>{req.taxId}</td></tr>"
        f"<tr><td style=\"color:#ff5570;font-weight:600;padding-right:18px;\">Website</td><td><a href=\"{req.website}\" style=\"color:#fff;\">{req.website}</a></td></tr>"
        f"<tr><td style=\"color:#ff5570;font-weight:600;padding-right:18px;\">Business email</td><td><a href=\"mailto:{req.businessEmail}\" style=\"color:#fff;\">{req.businessEmail}</a></td></tr>"
        f"<tr><td style=\"color:#ff5570;font-weight:600;padding-right:18px;\">Contact</td><td>{req.contactName} — {req.contactTitle}</td></tr>"
        f"<tr><td style=\"color:#ff5570;font-weight:600;padding-right:18px;\">Founded</td><td>{req.founded or '—'}</td></tr>"
        f"<tr><td style=\"color:#ff5570;font-weight:600;padding-right:18px;\">Industry</td><td>{req.industry or '—'}</td></tr>"
        f"<tr><td style=\"color:#ff5570;font-weight:600;padding-right:18px;\">Socials</td><td>{req.socials or '—'}</td></tr>"
        f"<tr><td style=\"color:#ff5570;font-weight:600;padding-right:18px;vertical-align:top;\">Notes</td><td>{req.notes or '—'}</td></tr>"
        f"</table>"
        f"<p style=\"margin-top:20px;font-size:12px;color:rgba(245,245,245,.45);\">"
        f"IP: {ip} · UA: {ua[:90]}</p>"
        f"</div>"
    )
    for t in targets:
        try:
            send_email(
                to=t,
                subject=f"[Brand Verify] {req.legalName} ({req.businessEmail})",
                html_body=html_body,
                text_body=text_body,
            )
        except Exception:
            email_log.exception("brand-verification notification to %s crashed", t)


@app.post("/api/brand-verification", status_code=202)
def brand_verification_submit(req: BrandVerificationReq, request: Request,
                              background: BackgroundTasks,
                              db: Session = Depends(get_db)):
    """Brand verification intake. Persists the submission in
    syn_brand_verifications, emails the admin, and returns 202. The
    frontend then polls /api/brand-verification/status?email=... to
    learn when admin approves / rejects. Re-submitting the same
    business_email overwrites the existing row's fields and resets
    status back to 'pending' (if it was rejected). Rate-limited at
    3 submissions per IP per hour to prevent abuse."""
    rate_limit("brand-verify", client_ip(request), max_hits=3, window_s=3600)

    fwd = request.headers.get("x-forwarded-for", "")
    ip  = (fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else ""))[:64]
    ua  = (request.headers.get("user-agent") or "")[:500]

    business_email = req.businessEmail.lower().strip()
    existing = (
        db.query(BrandVerification)
        .filter(BrandVerification.business_email == business_email)
        .order_by(BrandVerification.created_at.desc())
        .first()
    )
    if existing and existing.status != "verified":
        # Resubmit overwrites the pending/rejected row in place.
        existing.legal_name     = req.legalName[:120]
        existing.country        = (req.country or "")[:60]
        existing.tax_id         = (req.taxId or "")[:40]
        existing.website        = (req.website or "")[:240]
        existing.contact_name   = (req.contactName or "")[:80]
        existing.contact_title  = (req.contactTitle or "")[:80]
        existing.founded        = (req.founded or "")[:8]
        existing.industry       = (req.industry or "")[:60]
        existing.socials        = (req.socials or "")[:240]
        existing.notes          = (req.notes or "")
        existing.status         = "pending"
        existing.review_notes   = ""
        existing.submitted_ip   = ip
        existing.submitted_ua   = ua
        existing.reviewed_at    = None
        db.commit()
        row_id = existing.id
    elif existing and existing.status == "verified":
        # Already verified — return their existing record, don't re-queue.
        return {"ok": True, "status": "verified", "id": existing.id, "already_verified": True}
    else:
        row = BrandVerification(
            legal_name     = req.legalName[:120],
            country        = (req.country or "")[:60],
            tax_id         = (req.taxId or "")[:40],
            website        = (req.website or "")[:240],
            business_email = business_email[:160],
            contact_name   = (req.contactName or "")[:80],
            contact_title  = (req.contactTitle or "")[:80],
            founded        = (req.founded or "")[:8],
            industry       = (req.industry or "")[:60],
            socials        = (req.socials or "")[:240],
            notes          = (req.notes or ""),
            status         = "pending",
            submitted_ip   = ip,
            submitted_ua   = ua,
        )
        db.add(row)
        db.commit()
        db.refresh(row)
        row_id = row.id

    background.add_task(_send_brand_verification_email, req, ip, ua)
    return {"ok": True, "status": "pending", "id": row_id}


@app.get("/api/brand-verification/status")
def brand_verification_status(email: str, db: Session = Depends(get_db)):
    """Public endpoint — the brand's browser polls this with its
    business_email to learn whether admin has approved/rejected
    their submission. Returns 'unknown' if no record exists (e.g.
    after a localStorage wipe)."""
    key = (email or "").lower().strip()
    if not key:
        return {"status": "unknown"}
    row = (
        db.query(BrandVerification)
        .filter(BrandVerification.business_email == key)
        .order_by(BrandVerification.created_at.desc())
        .first()
    )
    if not row:
        return {"status": "unknown"}
    return {
        "status":        row.status,
        "legal_name":    row.legal_name,
        "website":       row.website,
        "review_notes":  row.review_notes or "",
        "reviewed_at":   row.reviewed_at.isoformat() if row.reviewed_at else None,
    }


def _send_brand_decision_email(business_email: str, legal_name: str,
                               approved: bool, review_notes: str) -> None:
    """Email the brand contact when admin decides on their submission."""
    if approved:
        subject = f"You're verified ✦ — {legal_name} on Synfluencers"
        html = (
            f"<div style=\"font-family:Inter,sans-serif;background:#050505;color:#f5f5f5;"
            f"padding:32px;border-radius:14px;\">"
            f"<h2 style=\"font-family:'Playfair Display',serif;font-style:italic;"
            f"color:#22c55e;margin:0 0 18px;\">You're verified ✦</h2>"
            f"<p style=\"font-size:14px;line-height:1.6;\">"
            f"{legal_name}, you can now post gigs and send direct offers to creators on "
            f"Synfluencers. Your green verified badge appears on every listing.</p>"
            f"<p style=\"font-size:12px;color:rgba(245,245,245,.55);margin-top:24px;\">"
            f"— Synfluencers — Syncing the careers and pioneers of our future.</p>"
            f"</div>"
        )
        text = (
            f"You're verified on Synfluencers.\n\n"
            f"{legal_name}, you can now post gigs and send direct offers to creators. "
            f"Your green verified badge appears on every listing.\n\n"
            f"— Synfluencers"
        )
    else:
        notes_block = f"\n\nReviewer notes:\n{review_notes}\n" if review_notes else ""
        subject = f"Brand verification update — {legal_name}"
        html = (
            f"<div style=\"font-family:Inter,sans-serif;background:#050505;color:#f5f5f5;"
            f"padding:32px;border-radius:14px;\">"
            f"<h2 style=\"font-family:'Playfair Display',serif;font-style:italic;"
            f"color:#ff5050;margin:0 0 18px;\">Verification needs more info</h2>"
            f"<p style=\"font-size:14px;line-height:1.6;\">"
            f"We couldn't verify {legal_name} with the info provided. Update your details "
            f"and resubmit — we'll re-review within 1–3 business days.</p>"
            + (f"<p style=\"font-size:13px;line-height:1.6;color:rgba(245,245,245,.7);"
               f"border-left:3px solid #ff5050;padding-left:12px;\">"
               f"{review_notes}</p>" if review_notes else "")
            + f"<p style=\"font-size:12px;color:rgba(245,245,245,.55);margin-top:24px;\">"
              f"— the Synfluencers verification team</p></div>"
        )
        text = (
            f"Brand verification update — {legal_name}\n\n"
            f"We couldn't verify {legal_name} with the info provided. "
            f"Update your details and resubmit — we'll re-review within 1–3 business days."
            f"{notes_block}\n— the Synfluencers verification team"
        )
    try:
        send_email(to=business_email, subject=subject, html_body=html, text_body=text)
    except Exception:
        email_log.exception("brand decision email crashed for %s", business_email)


@app.get("/api/admin/brand-verifications")
def admin_list_brand_verifications(
    request: Request,
    db: Session = Depends(get_db),
    status: str = "",
    limit: int = 100,
    offset: int = 0,
):
    """Admin JSON list of verification submissions. Filter by status."""
    _check_admin_token(request)
    limit  = min(500, max(1, limit))
    offset = max(0, offset)
    q = db.query(BrandVerification)
    if status in ("pending", "verified", "rejected"):
        q = q.filter(BrandVerification.status == status)
    total = q.count()
    rows = q.order_by(BrandVerification.created_at.desc()).offset(offset).limit(limit).all()
    return {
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
    }


@app.post("/api/admin/brand-verifications/{vid}/approve")
def admin_approve_brand(vid: int, decision: BrandVerifyDecision, request: Request,
                        background: BackgroundTasks, db: Session = Depends(get_db)):
    _check_admin_token(request)
    row = db.query(BrandVerification).filter(BrandVerification.id == vid).first()
    if not row:
        raise HTTPException(404, "not found")
    row.status       = "verified"
    row.review_notes = (decision.notes or "")[:2000]
    row.reviewed_at  = func.now()
    db.commit()
    background.add_task(_send_brand_decision_email, row.business_email, row.legal_name, True, row.review_notes)
    return {"ok": True, "status": "verified"}


@app.post("/api/admin/brand-verifications/{vid}/reject")
def admin_reject_brand(vid: int, decision: BrandVerifyDecision, request: Request,
                       background: BackgroundTasks, db: Session = Depends(get_db)):
    _check_admin_token(request)
    row = db.query(BrandVerification).filter(BrandVerification.id == vid).first()
    if not row:
        raise HTTPException(404, "not found")
    row.status       = "rejected"
    row.review_notes = (decision.notes or "")[:2000]
    row.reviewed_at  = func.now()
    db.commit()
    background.add_task(_send_brand_decision_email, row.business_email, row.legal_name, False, row.review_notes)
    return {"ok": True, "status": "rejected"}


@app.get("/admin/verifications", response_class=HTMLResponse)
def admin_verifications_page(request: Request, db: Session = Depends(get_db),
                             status: str = "pending"):
    """Server-rendered admin dashboard for brand verification review.
    Token-gated via the same _check_admin_token check as the JSON API.
    Single self-contained HTML — no JS framework, just inline handlers
    that POST to the approve/reject endpoints and reload."""
    _check_admin_token(request)
    token = request.query_params.get("token", "")
    status_filter = status if status in ("pending", "verified", "rejected", "all") else "pending"

    q = db.query(BrandVerification)
    if status_filter != "all":
        q = q.filter(BrandVerification.status == status_filter)
    rows = q.order_by(BrandVerification.created_at.desc()).limit(200).all()

    counts = {
        s: db.query(BrandVerification).filter(BrandVerification.status == s).count()
        for s in ("pending", "verified", "rejected")
    }

    def _esc(s: str) -> str:
        return (
            (s or "")
            .replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
            .replace('"', "&quot;").replace("'", "&#39;")
        )

    def _row_html(r: BrandVerification) -> str:
        status_color = {"pending": "#ffc800", "verified": "#22c55e", "rejected": "#ff5050"}[r.status]
        return f"""
        <article class="card" data-id="{r.id}">
          <header class="card-head">
            <div>
              <h2>{_esc(r.legal_name)}</h2>
              <p class="sub">{_esc(r.contact_name)} · {_esc(r.contact_title)} · <a href="mailto:{_esc(r.business_email)}">{_esc(r.business_email)}</a></p>
            </div>
            <span class="badge" style="color:{status_color};border-color:{status_color}33;background:{status_color}11;">{r.status}</span>
          </header>
          <div class="grid">
            <div><span class="k">Country</span><span>{_esc(r.country) or '—'}</span></div>
            <div><span class="k">Tax ID</span><span>{_esc(r.tax_id) or '—'}</span></div>
            <div><span class="k">Website</span><span><a href="{_esc(r.website)}" target="_blank" rel="noopener">{_esc(r.website) or '—'}</a></span></div>
            <div><span class="k">Industry</span><span>{_esc(r.industry) or '—'}</span></div>
            <div><span class="k">Founded</span><span>{_esc(r.founded) or '—'}</span></div>
            <div><span class="k">Submitted</span><span>{r.created_at.isoformat() if r.created_at else '—'}</span></div>
            <div><span class="k">Socials</span><span>{_esc(r.socials) or '—'}</span></div>
            <div><span class="k">IP</span><span>{_esc(r.submitted_ip) or '—'}</span></div>
          </div>
          {f'<p class="notes"><span class="k">Notes from brand:</span> {_esc(r.notes)}</p>' if r.notes else ''}
          {f'<p class="notes review"><span class="k">Reviewer notes:</span> {_esc(r.review_notes)}</p>' if r.review_notes else ''}
          {'' if r.status != 'pending' else f'''
          <footer class="actions">
            <input type="text" placeholder="Optional reviewer note (visible to brand on rejection)" id="notes-{r.id}" />
            <button class="reject" onclick="decide({r.id}, false)">Reject</button>
            <button class="approve" onclick="decide({r.id}, true)">Approve ✦</button>
          </footer>
          '''}
        </article>
        """

    tab_link = lambda s, label: (
        f'<a class="tab {"active" if status_filter == s else ""}" '
        f'href="/admin/verifications?status={s}{("&token=" + token) if token else ""}">'
        f'{label}{(" · " + str(counts[s])) if s in counts else ""}</a>'
    )

    cards_html = "".join(_row_html(r) for r in rows) or '<p class="empty">No submissions in this state.</p>'

    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Brand Verifications · Admin</title>
  <style>
    * {{ box-sizing: border-box; }}
    body {{
      font-family: Inter, system-ui, -apple-system, Segoe UI, sans-serif;
      background: #050505; color: #f5f5f5; margin: 0;
      padding: 28px 18px 80px;
    }}
    .wrap {{ max-width: 1080px; margin: 0 auto; }}
    header.page {{
      display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between;
      padding-bottom: 18px; margin-bottom: 22px;
      border-bottom: 1px solid rgba(255,255,255,0.06);
    }}
    header.page h1 {{
      font-family: 'Playfair Display', Georgia, serif; font-style: italic; font-weight: 900;
      font-size: 28px; margin: 0;
    }}
    .tabs {{ display: flex; gap: 6px; flex-wrap: wrap; }}
    .tab {{
      padding: 8px 14px; border-radius: 999px;
      font-size: 11px; font-weight: 600; letter-spacing: .14em; text-transform: uppercase;
      color: rgba(245,245,245,.6); text-decoration: none;
      border: 1px solid rgba(255,255,255,.08);
    }}
    .tab:hover {{ color: #fff; border-color: rgba(255,0,51,.4); }}
    .tab.active {{
      background: linear-gradient(135deg,#ff0033,#c2001f); color: #fff; border-color: transparent;
    }}
    .card {{
      padding: 22px; border-radius: 18px;
      border: 1px solid rgba(255,255,255,.06);
      background: linear-gradient(180deg, rgba(255,0,51,.04), transparent 60%), rgba(17,17,17,.7);
      margin-bottom: 16px;
    }}
    .card-head {{
      display: flex; justify-content: space-between; gap: 12px; align-items: flex-start;
      margin-bottom: 14px;
    }}
    .card h2 {{ margin: 0 0 4px; font-family: 'Playfair Display', serif; font-style: italic; font-size: 22px; }}
    .sub {{ font-size: 12px; color: rgba(245,245,245,.55); margin: 0; }}
    .sub a {{ color: #ff5570; text-decoration: none; }}
    .badge {{
      display: inline-block; padding: 4px 10px;
      border-radius: 999px;
      font-size: 10px; font-weight: 700; letter-spacing: .2em; text-transform: uppercase;
      border: 1px solid;
    }}
    .grid {{
      display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px 16px;
      font-size: 13px;
    }}
    @media (min-width: 760px) {{ .grid {{ grid-template-columns: repeat(4, 1fr); }} }}
    .grid > div {{ display: flex; flex-direction: column; gap: 2px; min-width: 0; }}
    .grid span {{ overflow: hidden; text-overflow: ellipsis; }}
    .grid a {{ color: #ff5570; text-decoration: none; }}
    .grid a:hover {{ text-decoration: underline; }}
    .k {{
      font-size: 9px; font-weight: 700; letter-spacing: .18em; text-transform: uppercase;
      color: rgba(255,0,51,.8);
    }}
    .notes {{
      margin: 14px 0 0; padding: 12px; border-radius: 10px;
      background: rgba(255,255,255,.03);
      font-size: 13px; line-height: 1.55;
      color: rgba(245,245,245,.75);
    }}
    .notes.review {{ background: rgba(255,200,0,.05); border: 1px solid rgba(255,200,0,.2); }}
    .actions {{
      display: flex; gap: 10px; flex-wrap: wrap; margin-top: 16px;
      padding-top: 16px; border-top: 1px solid rgba(255,255,255,.05);
    }}
    .actions input {{
      flex: 1; min-width: 220px;
      padding: 11px 14px; border-radius: 10px;
      background: rgba(20,20,20,.85);
      border: 1px solid rgba(255,255,255,.08);
      color: #f5f5f5; font-family: inherit; font-size: 13px;
    }}
    .actions input:focus {{ outline: none; border-color: rgba(255,0,51,.55); }}
    .actions button {{
      padding: 11px 20px; border-radius: 999px;
      font-size: 11px; font-weight: 700; letter-spacing: .16em; text-transform: uppercase;
      border: 0; cursor: pointer;
    }}
    .actions .approve {{
      background: linear-gradient(135deg,#22c55e,#15803d); color: #fff;
      box-shadow: 0 8px 24px -10px rgba(34,197,94,.6);
    }}
    .actions .reject {{
      background: rgba(255,80,80,.12); color: #ff5050;
      border: 1px solid rgba(255,80,80,.4);
    }}
    .empty {{
      text-align: center; padding: 60px 20px;
      color: rgba(245,245,245,.45);
      border: 1px dashed rgba(255,255,255,.08);
      border-radius: 16px;
    }}
  </style>
</head>
<body>
  <div class="wrap">
    <header class="page">
      <h1>Brand verifications.</h1>
      <nav class="tabs">
        {tab_link("pending", "Pending")}
        {tab_link("verified", "Verified")}
        {tab_link("rejected", "Rejected")}
        {tab_link("all", "All")}
      </nav>
    </header>
    <main>
      {cards_html}
    </main>
  </div>
  <script>
    const TOKEN = {repr(token)};
    async function decide(id, approve) {{
      const notes = document.getElementById('notes-' + id).value || '';
      const url = '/api/admin/brand-verifications/' + id + (approve ? '/approve' : '/reject') + (TOKEN ? '?token=' + encodeURIComponent(TOKEN) : '');
      const res = await fetch(url, {{
        method: 'POST',
        headers: {{ 'Content-Type': 'application/json' }},
        body: JSON.stringify({{ notes: notes }})
      }});
      if (res.ok) {{ location.reload(); }}
      else {{ alert('Decision failed: ' + res.status); }}
    }}
  </script>
</body>
</html>"""


# ─── Direct offers: verified brand → specific creator ────────
def _normalise_handle(h: str) -> str:
    return (h or "").strip().lstrip("@").lower()[:80]


def _send_direct_offer_email(offer_id: int, to_email: str, to_handle: str,
                             from_brand_name: str, title: str, pay_amount: int,
                             pay_type: str, deadline: str, message: str) -> None:
    """Email the creator their new direct offer. If no to_email is on file,
    falls back to emailing NOTIFY_EMAIL so the agency can route it manually."""
    pay_label = (
        "Commission" if pay_type == "commission"
        else f"${pay_amount:,} {pay_type}"
    )
    subject = f"New direct offer from {from_brand_name} — {title}"
    text_body = (
        f"You have a new direct offer on Synfluencers.\n\n"
        f"From:    {from_brand_name} (verified brand)\n"
        f"To:      @{to_handle}\n"
        f"Role:    {title}\n"
        f"Pay:     {pay_label}\n"
        f"Deadline:{(' ' + deadline) if deadline else ' —'}\n\n"
        f"Message from the brand:\n{message or '(no message)'}\n\n"
        f"Open Synfluencers → Bookings to accept or decline."
    )
    html_body = (
        f"<div style=\"font-family:Inter,sans-serif;background:#050505;color:#f5f5f5;"
        f"padding:32px;border-radius:14px;\">"
        f"<p style=\"font-family:'JetBrains Mono',monospace;font-size:10px;"
        f"letter-spacing:0.5em;color:#ff5570;margin:0 0 8px;\">DIRECT OFFER</p>"
        f"<h2 style=\"font-family:'Playfair Display',serif;font-style:italic;"
        f"color:#fff;margin:0 0 6px;\">{title}</h2>"
        f"<p style=\"font-size:13px;color:rgba(245,245,245,.65);margin:0 0 18px;\">"
        f"From <strong>{from_brand_name}</strong> "
        f"<span style=\"color:#22c55e;font-weight:700;\">✓ Verified</span> · "
        f"to <strong style=\"color:#ff5570;\">@{to_handle}</strong></p>"
        f"<table style=\"font-size:13px;line-height:1.7;border-collapse:collapse;\">"
        f"<tr><td style=\"color:#ff5570;padding-right:18px;\">Pay</td><td style=\"font-weight:600;\">{pay_label}</td></tr>"
        f"<tr><td style=\"color:#ff5570;padding-right:18px;\">Deadline</td><td>{deadline or '—'}</td></tr>"
        f"</table>"
        f"<div style=\"margin-top:18px;padding:16px;border-radius:10px;"
        f"background:rgba(255,255,255,.04);font-size:14px;line-height:1.6;"
        f"white-space:pre-wrap;\">{message or '(no message)'}</div>"
        f"<p style=\"margin-top:24px;font-size:12px;color:rgba(245,245,245,.5);\">"
        f"Open Synfluencers → Bookings to accept or decline.</p></div>"
    )

    target_email = to_email or NOTIFY_EMAIL
    if not target_email:
        email_log.warning("direct offer #%s has no recipient email and NOTIFY_EMAIL unset", offer_id)
        return
    try:
        send_email(to=target_email, subject=subject, html_body=html_body, text_body=text_body)
    except Exception:
        email_log.exception("direct offer email crashed for offer=%s to=%s", offer_id, target_email)


@app.post("/api/direct-offers", status_code=201)
def direct_offer_create(req: DirectOfferReq, request: Request,
                        background: BackgroundTasks,
                        db: Session = Depends(get_db)):
    """Verified brand → creator direct offer. Rejects if the brand isn't
    in the verified list. Stores the offer + emails the recipient."""
    rate_limit("direct-offer", client_ip(request), max_hits=30, window_s=3600)

    brand_email = req.fromBrandEmail.lower().strip()
    bv = (
        db.query(BrandVerification)
        .filter(BrandVerification.business_email == brand_email,
                BrandVerification.status == "verified")
        .first()
    )
    if not bv:
        raise HTTPException(403, "brand not verified")

    handle = _normalise_handle(req.toHandle)
    if not handle:
        raise HTTPException(400, "recipient handle required")
    if not req.title.strip():
        raise HTTPException(400, "title required")

    offer = DirectOffer(
        from_brand_email = brand_email[:160],
        from_brand_name  = (req.fromBrandName or bv.legal_name)[:120],
        to_handle        = handle,
        to_email         = (req.toEmail or "").lower().strip()[:160],
        title            = req.title.strip()[:160],
        category         = (req.category or "brand")[:40],
        pay_amount       = max(0, int(req.payAmount or 0)),
        pay_type         = (req.payType or "flat")[:20],
        pay_terms        = (req.payTerms or "on-completion")[:20],
        scope            = (req.scope or "")[:4000],
        deliverables     = (req.deliverables or "")[:2000],
        deadline         = (req.deadline or "")[:20],
        message          = (req.message or "")[:4000],
        status           = "pending",
    )
    db.add(offer)
    db.commit()
    db.refresh(offer)

    background.add_task(
        _send_direct_offer_email,
        offer.id, offer.to_email, offer.to_handle,
        offer.from_brand_name, offer.title, offer.pay_amount,
        offer.pay_type, offer.deadline, offer.message,
    )
    return {"ok": True, "id": offer.id, "status": "pending"}


def _serialise_offer(o: DirectOffer) -> dict:
    return {
        "id":              o.id,
        "fromBrandEmail":  o.from_brand_email,
        "fromBrandName":   o.from_brand_name,
        "toHandle":        o.to_handle,
        "toEmail":         o.to_email,
        "title":           o.title,
        "category":        o.category,
        "payAmount":       o.pay_amount,
        "payType":         o.pay_type,
        "payTerms":        o.pay_terms,
        "scope":           o.scope,
        "deliverables":    o.deliverables,
        "deadline":        o.deadline,
        "message":         o.message,
        "status":          o.status,
        "responseNotes":   o.response_notes,
        "createdAt":       o.created_at.isoformat() if o.created_at else None,
        "decidedAt":       o.decided_at.isoformat() if o.decided_at else None,
    }


@app.get("/api/direct-offers/inbox")
def direct_offer_inbox(handle: str = "", email: str = "",
                       db: Session = Depends(get_db)):
    """Creator-side inbox. Looks up by @handle OR by email (whichever is
    provided). Returns offers in reverse-chronological order. Public —
    the handle/email IS the privacy boundary (treat handles as semi-public
    addresses, like an Instagram @)."""
    h = _normalise_handle(handle)
    e = (email or "").lower().strip()
    if not h and not e:
        return {"items": []}
    q = db.query(DirectOffer)
    if h and e:
        q = q.filter((DirectOffer.to_handle == h) | (DirectOffer.to_email == e))
    elif h:
        q = q.filter(DirectOffer.to_handle == h)
    else:
        q = q.filter(DirectOffer.to_email == e)
    rows = q.order_by(DirectOffer.created_at.desc()).limit(200).all()
    return {"items": [_serialise_offer(r) for r in rows]}


@app.get("/api/direct-offers/sent")
def direct_offer_sent(brand_email: str, db: Session = Depends(get_db)):
    """Brand-side sent log. Looks up by from_brand_email."""
    e = (brand_email or "").lower().strip()
    if not e:
        return {"items": []}
    rows = (
        db.query(DirectOffer)
        .filter(DirectOffer.from_brand_email == e)
        .order_by(DirectOffer.created_at.desc())
        .limit(200).all()
    )
    return {"items": [_serialise_offer(r) for r in rows]}


@app.post("/api/direct-offers/{oid}/accept")
def direct_offer_accept(oid: int, decision: DirectOfferDecision,
                        background: BackgroundTasks,
                        db: Session = Depends(get_db)):
    """Creator accepts a direct offer."""
    row = db.query(DirectOffer).filter(DirectOffer.id == oid).first()
    if not row:
        raise HTTPException(404, "not found")
    if row.status != "pending":
        raise HTTPException(409, f"offer already {row.status}")
    row.status         = "accepted"
    row.response_notes = (decision.notes or "")[:2000]
    row.decided_at     = func.now()
    db.commit()
    # Notify the brand
    if row.from_brand_email:
        background.add_task(
            send_email,
            row.from_brand_email,
            f"@{row.to_handle} accepted your offer — {row.title}",
            f"<p>@{row.to_handle} just accepted your offer for <strong>{row.title}</strong>.</p>"
            f"{('<p>Their note: ' + row.response_notes + '</p>') if row.response_notes else ''}",
            f"@{row.to_handle} accepted your offer for {row.title}.\n"
            + (f"\nTheir note: {row.response_notes}\n" if row.response_notes else ""),
        )
    return {"ok": True, "status": "accepted"}


@app.post("/api/direct-offers/{oid}/decline")
def direct_offer_decline(oid: int, decision: DirectOfferDecision,
                         background: BackgroundTasks,
                         db: Session = Depends(get_db)):
    """Creator declines a direct offer."""
    row = db.query(DirectOffer).filter(DirectOffer.id == oid).first()
    if not row:
        raise HTTPException(404, "not found")
    if row.status != "pending":
        raise HTTPException(409, f"offer already {row.status}")
    row.status         = "declined"
    row.response_notes = (decision.notes or "")[:2000]
    row.decided_at     = func.now()
    db.commit()
    if row.from_brand_email:
        background.add_task(
            send_email,
            row.from_brand_email,
            f"@{row.to_handle} declined your offer — {row.title}",
            f"<p>@{row.to_handle} declined your offer for <strong>{row.title}</strong>.</p>"
            f"{('<p>Their note: ' + row.response_notes + '</p>') if row.response_notes else ''}",
            f"@{row.to_handle} declined your offer for {row.title}.\n"
            + (f"\nTheir note: {row.response_notes}\n" if row.response_notes else ""),
        )
    return {"ok": True, "status": "declined"}


@app.post("/api/direct-offers/{oid}/withdraw")
def direct_offer_withdraw(oid: int, brand_email: str,
                          db: Session = Depends(get_db)):
    """Brand withdraws a pending offer. Verifies the caller is the sender."""
    row = db.query(DirectOffer).filter(DirectOffer.id == oid).first()
    if not row:
        raise HTTPException(404, "not found")
    if (brand_email or "").lower().strip() != row.from_brand_email:
        raise HTTPException(403, "not your offer")
    if row.status != "pending":
        raise HTTPException(409, f"offer already {row.status}")
    row.status     = "withdrawn"
    row.decided_at = func.now()
    db.commit()
    return {"ok": True, "status": "withdrawn"}


# ─── Audit log helper ────────────────────────────────────────
def _audit(db: Session, actor_email: str, actor_ip: str, action: str,
           resource: str = "", resource_id: int = 0, detail: str = "") -> None:
    """Write an audit row. Swallows DB errors so the surrounding business
    logic never fails because of audit noise — audit miss is preferable
    to a 500 on the real user action."""
    try:
        db.add(AuditLog(
            actor_email=(actor_email or "")[:160],
            actor_ip=(actor_ip or "")[:64],
            action=action[:60],
            resource=resource[:60],
            resource_id=resource_id or 0,
            detail=(detail or "")[:4000],
        ))
        db.commit()
    except Exception:
        try: db.rollback()
        except Exception: pass


def _is_verified_brand(db: Session, email: str) -> Optional[BrandVerification]:
    """Returns the BrandVerification row if email maps to a verified
    brand, else None. Single source of truth across endpoints."""
    e = (email or "").lower().strip()
    if not e:
        return None
    return (
        db.query(BrandVerification)
        .filter(BrandVerification.business_email == e,
                BrandVerification.status == "verified")
        .first()
    )


# ─── Public gigs marketplace (verified brands only) ──────────
def _serialise_gig(g: Gig) -> dict:
    return {
        "id":            g.id,
        "fromBrandEmail":g.from_brand_email,
        "fromBrandName": g.from_brand_name,
        "title":         g.title,
        "category":      g.category,
        "duration":      g.duration,
        "location":      g.location,
        "remote":        bool(g.remote),
        "payAmount":     g.pay_amount,
        "payType":       g.pay_type,
        "payTerms":      g.pay_terms,
        "startDate":     g.start_date,
        "description":   g.description,
        "requirements":  g.requirements,
        "deliverables":  g.deliverables,
        "status":        g.status,
        "createdAt":     g.created_at.isoformat() if g.created_at else None,
        "brandVerified": True,  # by construction: only verified brands can have rows here
    }


@app.get("/api/gigs")
def gigs_list(category: str = "", remote: str = "", db: Session = Depends(get_db)):
    """Public list. Filters: category, remote=true. Always returns only
    status='open' rows — soft-deleted listings disappear immediately."""
    q = db.query(Gig).filter(Gig.status == "open")
    if category:
        q = q.filter(Gig.category == category[:40])
    if remote.lower() in ("true", "1", "yes"):
        q = q.filter(Gig.remote == True)
    rows = q.order_by(Gig.created_at.desc()).limit(300).all()
    return {"items": [_serialise_gig(r) for r in rows]}


@app.post("/api/gigs", status_code=201)
def gigs_create(req: GigCreateReq, request: Request,
                background: BackgroundTasks,
                db: Session = Depends(get_db)):
    """Create a public gig listing. THE trust boundary for "only verified
    brands post deals" — we re-check the verification table here, never
    trust the client's claim."""
    rate_limit("gig-create", client_ip(request), max_hits=50, window_s=3600)
    bv = _is_verified_brand(db, req.fromBrandEmail)
    if not bv:
        raise HTTPException(403, "brand not verified")
    if not req.title.strip():
        raise HTTPException(400, "title required")

    fwd = request.headers.get("x-forwarded-for", "")
    ip  = (fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else ""))[:64]

    gig = Gig(
        from_brand_email = bv.business_email,
        from_brand_name  = (req.fromBrandName or bv.legal_name)[:120],
        title            = req.title.strip()[:160],
        category         = (req.category or "brand")[:40],
        duration         = (req.duration or "")[:40],
        location         = (req.location or "")[:120],
        remote           = bool(req.remote),
        pay_amount       = max(0, int(req.payAmount or 0)),
        pay_type         = (req.payType or "flat")[:20],
        pay_terms        = (req.payTerms or "on-completion")[:20],
        start_date       = (req.startDate or "")[:20],
        description      = (req.description or "")[:4000],
        requirements     = (req.requirements or "")[:2000],
        deliverables     = (req.deliverables or "")[:2000],
        status           = "open",
    )
    db.add(gig)
    db.commit()
    db.refresh(gig)
    _audit(db, bv.business_email, ip, "gig.create", "gig", gig.id, gig.title[:200])
    return _serialise_gig(gig)


@app.delete("/api/gigs/{gid}", status_code=200)
def gigs_delete(gid: int, brand_email: str, request: Request,
                db: Session = Depends(get_db)):
    """Soft-delete a gig. Owner-only — caller must pass their verified
    business_email, which must match the gig's from_brand_email exactly.
    Rate-limited to prevent bulk-wipe attacks if creds leak."""
    rate_limit("gig-delete", client_ip(request), max_hits=20, window_s=3600)
    e = (brand_email or "").lower().strip()
    if not e:
        raise HTTPException(400, "brand_email required")
    row = db.query(Gig).filter(Gig.id == gid).first()
    if not row or row.status == "deleted":
        raise HTTPException(404, "not found")
    if row.from_brand_email != e:
        raise HTTPException(403, "not your listing")

    fwd = request.headers.get("x-forwarded-for", "")
    ip  = (fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else ""))[:64]

    row.status     = "deleted"
    row.deleted_at = func.now()
    db.commit()
    _audit(db, e, ip, "gig.delete", "gig", gid, "soft-delete")
    return {"ok": True, "status": "deleted"}


@app.post("/api/gigs/{gid}/apply", status_code=201)
def gigs_apply(gid: int, req: GigApplyReq, request: Request,
               db: Session = Depends(get_db)):
    """Apply to a public gig."""
    rate_limit("gig-apply", client_ip(request), max_hits=30, window_s=3600)
    gig = db.query(Gig).filter(Gig.id == gid, Gig.status == "open").first()
    if not gig:
        raise HTTPException(404, "not found")
    h = (req.handle or "").strip().lstrip("@").lower()[:80]
    e = (req.email or "").strip().lower()[:160]
    if not h and not e:
        raise HTTPException(400, "handle or email required")
    app_row = GigApplication(
        gig_id=gid, handle=h, email=e,
        message=(req.message or "")[:2000], status="pending",
    )
    db.add(app_row)
    db.commit()
    db.refresh(app_row)

    fwd = request.headers.get("x-forwarded-for", "")
    ip  = (fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else ""))[:64]
    _audit(db, e or f"@{h}", ip, "gig.apply", "gig", gid, "")

    # Notify the brand
    if gig.from_brand_email:
        try:
            send_email(
                to=gig.from_brand_email,
                subject=f"New application — {gig.title}",
                html_body=(
                    f"<p>New applicant on <strong>{gig.title}</strong>:</p>"
                    f"<p><strong>@{h or '—'}</strong>{f' &lt;{e}&gt;' if e else ''}</p>"
                    f"<div style=\"white-space:pre-wrap;padding:14px;background:#f5f5f5;border-radius:8px;\">"
                    f"{(req.message or '(no message)')}</div>"
                ),
                text_body=(
                    f"New applicant on {gig.title}\n@{h or '—'} {e}\n\n"
                    f"{req.message or '(no message)'}"
                ),
            )
        except Exception:
            email_log.exception("gig apply email failed for gig=%s", gid)
    return {"ok": True, "id": app_row.id}


@app.get("/api/gigs/{gid}/applicants")
def gigs_applicants(gid: int, brand_email: str, db: Session = Depends(get_db)):
    """Owner-only applicant list."""
    e = (brand_email or "").lower().strip()
    gig = db.query(Gig).filter(Gig.id == gid).first()
    if not gig:
        raise HTTPException(404, "not found")
    if gig.from_brand_email != e:
        raise HTTPException(403, "not your listing")
    rows = (
        db.query(GigApplication)
        .filter(GigApplication.gig_id == gid)
        .order_by(GigApplication.created_at.desc())
        .all()
    )
    return {"items": [{
        "id": r.id, "handle": r.handle, "email": r.email, "message": r.message,
        "status": r.status,
        "createdAt": r.created_at.isoformat() if r.created_at else None,
    } for r in rows]}


# ─── Contest entries (yacht-day giveaway) ────────────────────
@app.post("/api/contests/enter", status_code=201)
def contest_enter(req: ContestEntryReq, request: Request,
                  background: BackgroundTasks, db: Session = Depends(get_db)):
    """Sweepstakes intake. Enforces 18+ + T&Cs + photo release server-side
    (UI checkboxes are not the trust boundary). Rate-limited so a single
    IP can't stuff the box. Stores region inferred from headers for
    'void where prohibited' compliance reporting."""
    rate_limit("contest", client_ip(request), max_hits=5, window_s=3600)
    if not (req.ageConfirmed and req.tcsAccepted and req.photoRelease):
        raise HTTPException(400, "all attestations required (18+, T&Cs, photo release)")

    fwd = request.headers.get("x-forwarded-for", "")
    ip  = (fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else ""))[:64]
    ua  = (request.headers.get("user-agent") or "")[:500]
    region = _infer_region(request)

    # Dedup on email+contest — re-entering with the same email updates plus_ones/host
    existing = (
        db.query(ContestEntry)
        .filter(ContestEntry.contest_id == (req.contestId or "yacht-day")[:40],
                ContestEntry.email == req.email.lower().strip())
        .first()
    )
    if existing:
        existing.name           = req.name[:120]
        existing.preferred_host = (req.preferredHost or "")[:80]
        existing.plus_ones      = max(0, min(6, int(req.plusOnes or 0)))
        existing.region         = region
        db.commit()
        _audit(db, req.email, ip, "contest.update", "contest_entry", existing.id, region)
        return {"ok": True, "id": existing.id, "updated": True}

    row = ContestEntry(
        contest_id     = (req.contestId or "yacht-day")[:40],
        name           = req.name[:120],
        email          = req.email.lower().strip()[:160],
        age_confirmed  = True,
        tcs_accepted   = True,
        photo_release  = True,
        preferred_host = (req.preferredHost or "")[:80],
        plus_ones      = max(0, min(6, int(req.plusOnes or 0))),
        region         = region,
        ip             = ip,
        user_agent     = ua,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    _audit(db, req.email, ip, "contest.enter", "contest_entry", row.id, region)

    # Confirmation + admin notification
    background.add_task(_send_contest_confirmation, req.email, req.name, req.preferredHost or "", row.plus_ones)
    return {"ok": True, "id": row.id, "updated": False}


def _send_contest_confirmation(to_email: str, name: str, host: str, plus_ones: int) -> None:
    try:
        send_email(
            to=to_email,
            subject="You're entered — Synfluencers Yacht Day",
            html_body=(
                f"<div style=\"font-family:Inter,sans-serif;background:#050505;color:#f5f5f5;"
                f"padding:32px;border-radius:14px;\">"
                f"<p style=\"font-family:'JetBrains Mono',monospace;font-size:10px;"
                f"letter-spacing:.5em;color:#ff5570;margin:0 0 8px;\">YOU'RE ENTERED</p>"
                f"<h2 style=\"font-family:'Playfair Display',serif;font-style:italic;"
                f"color:#fff;margin:0 0 12px;\">Synfluencers Yacht Day</h2>"
                f"<p style=\"font-size:14px;line-height:1.6;\">"
                f"Thanks for entering, {name}. We'll draw a winner at the end of the entry "
                f"window. If you win, you and your {plus_ones} +1s spend the day on a "
                f"chartered yacht with one of our cover creators"
                f"{' — preferred host: ' + host if host else ''}.</p>"
                f"<p style=\"font-size:12px;color:rgba(245,245,245,.55);margin-top:18px;\">"
                f"No purchase necessary · 18+ only · void where prohibited · "
                f"see full rules at /legal/sweepstakes</p>"
                f"</div>"
            ),
            text_body=(
                f"You're entered — Synfluencers Yacht Day.\n\n"
                f"Thanks for entering, {name}. We'll draw a winner at the end of the entry "
                f"window. No purchase necessary · 18+ only · void where prohibited.\n"
                f"Full rules: /legal/sweepstakes"
            ),
        )
    except Exception:
        email_log.exception("contest confirmation crashed for %s", to_email)


# ─── Event-drop (unlisted content capture from real events) ──
EVENT_DROP_MAX_BYTES = 25 * 1024 * 1024  # 25 MB — phone photos/short videos
EVENT_DROP_ALLOWED_PREFIXES = ("image/", "video/")


@app.post("/api/event-drops", status_code=201)
def event_drop_create(req: EventDropReq, request: Request, db: Session = Depends(get_db)):
    """Unlisted JSON endpoint — accepts a pre-existing share link. For
    direct phone-camera uploads see /api/event-drops/upload below."""
    rate_limit("event-drop", client_ip(request), max_hits=60, window_s=3600)
    if not req.eventCode.strip():
        raise HTTPException(400, "eventCode required")
    fwd = request.headers.get("x-forwarded-for", "")
    ip  = (fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else ""))[:64]
    row = EventDrop(
        event_code=req.eventCode.strip()[:40],
        submitter_name=(req.submitterName or "")[:120],
        submitter_handle=(req.submitterHandle or "").lstrip("@")[:80],
        submitter_email=(req.submitterEmail or "")[:160],
        media_url=(req.mediaUrl or "")[:2000],
        media_kind=(req.mediaKind or "link")[:20],
        note=(req.note or "")[:2000],
        approved=False,
        ip=ip,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    _audit(db, req.submitterEmail or f"@{req.submitterHandle}", ip,
           "event_drop.submit", "event_drop", row.id, req.eventCode)
    return {"ok": True, "id": row.id, "mediaUrl": row.media_url, "kind": row.media_kind}


@app.post("/api/event-drops/upload", status_code=201)
async def event_drop_upload(
    request: Request,
    eventCode: str = Form(...),
    file: UploadFile = File(...),
    submitterName: str = Form(""),
    submitterHandle: str = Form(""),
    submitterEmail: str = Form(""),
    note: str = Form(""),
    db: Session = Depends(get_db),
):
    """Direct multipart upload from /event/{code}. Accepts an image or
    video file from a phone camera or photo library, ships to Cloudinary,
    and creates an EventDrop row in 'pending' state for admin review.
    Soft rate limit at 60/hr/IP — generous so a busy attendee can drop
    multiple shots without getting throttled. Hard cap at 25MB per file."""
    rate_limit("event-drop-upload", client_ip(request), max_hits=60, window_s=3600)
    if not eventCode.strip():
        raise HTTPException(400, "eventCode required")

    # Content-Length check first (cheap) — many phones report this.
    declared = int(request.headers.get("content-length", "0") or "0")
    if declared and declared > EVENT_DROP_MAX_BYTES + 1024 * 1024:
        raise HTTPException(413, "File too large (25MB max)")

    # Type check from the multipart part itself.
    ctype = (file.content_type or "").lower()
    if not any(ctype.startswith(p) for p in EVENT_DROP_ALLOWED_PREFIXES):
        raise HTTPException(415, "Only images and videos accepted")

    raw = await file.read()
    if not raw:
        raise HTTPException(400, "Empty file")
    if len(raw) > EVENT_DROP_MAX_BYTES:
        raise HTTPException(413, "File too large (25MB max)")

    kind = "video" if ctype.startswith("video/") else "image"
    try:
        result = await upload_to_cloudinary(raw, file.filename or "drop", kind)
    except HTTPException:
        raise
    except Exception:
        email_log.exception("event-drop upload to cloudinary crashed for event=%s", eventCode)
        raise HTTPException(502, "Upload failed")

    fwd = request.headers.get("x-forwarded-for", "")
    ip  = (fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else ""))[:64]

    row = EventDrop(
        event_code=eventCode.strip()[:40],
        submitter_name=(submitterName or "")[:120],
        submitter_handle=(submitterHandle or "").lstrip("@")[:80],
        submitter_email=(submitterEmail or "")[:160],
        media_url=(result.get("url") or "")[:2000],
        media_kind=kind,
        note=(note or "")[:2000],
        approved=False,
        ip=ip,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    _audit(db, submitterEmail or f"@{submitterHandle}", ip,
           "event_drop.upload", "event_drop", row.id, eventCode)
    return {"ok": True, "id": row.id, "mediaUrl": row.media_url, "kind": kind}


# ─── Admin: event-drop review dashboard ──────────────────────
class EventDropDecision(BaseModel):
    approved: bool


@app.get("/api/admin/event-drops")
def admin_list_event_drops(
    request: Request,
    db: Session = Depends(get_db),
    event_code: str = "",
    status: str = "",  # "pending" | "approved" | "" (all)
    limit: int = 200,
):
    """Admin JSON list of event-drop submissions, newest first."""
    _check_admin_token(request)
    q = db.query(EventDrop)
    if event_code:
        q = q.filter(EventDrop.event_code == event_code[:40])
    if status == "pending":
        q = q.filter(EventDrop.approved == False)
    elif status == "approved":
        q = q.filter(EventDrop.approved == True)
    rows = q.order_by(EventDrop.created_at.desc()).limit(min(500, max(1, limit))).all()
    return {"items": [{
        "id": r.id, "eventCode": r.event_code,
        "submitterName": r.submitter_name, "submitterHandle": r.submitter_handle,
        "submitterEmail": r.submitter_email,
        "mediaUrl": r.media_url, "mediaKind": r.media_kind,
        "note": r.note, "approved": bool(r.approved),
        "ip": r.submitter_ip if hasattr(r, 'submitter_ip') else (r.ip or ""),
        "createdAt": r.created_at.isoformat() if r.created_at else None,
    } for r in rows]}


@app.post("/api/admin/event-drops/{drop_id}/decide")
def admin_decide_event_drop(drop_id: int, decision: EventDropDecision,
                            request: Request, db: Session = Depends(get_db)):
    """Admin flips approved on a submission."""
    _check_admin_token(request)
    row = db.query(EventDrop).filter(EventDrop.id == drop_id).first()
    if not row:
        raise HTTPException(404, "not found")
    row.approved = bool(decision.approved)
    db.commit()
    return {"ok": True, "approved": row.approved}


@app.delete("/api/admin/event-drops/{drop_id}")
def admin_delete_event_drop(drop_id: int, request: Request, db: Session = Depends(get_db)):
    """Admin removes a submission. Cloudinary asset stays — we don't track
    public_id on this table yet. Use the Cloudinary console for asset cleanup."""
    _check_admin_token(request)
    row = db.query(EventDrop).filter(EventDrop.id == drop_id).first()
    if not row:
        raise HTTPException(404, "not found")
    db.delete(row)
    db.commit()
    return {"ok": True}


@app.get("/admin/event-drops", response_class=HTMLResponse)
def admin_event_drops_page(request: Request, db: Session = Depends(get_db),
                           event_code: str = "", status: str = "pending"):
    """Server-rendered admin dashboard for curating event submissions in
    real-time. Mobile-first (you'll likely curate from your phone at the
    venue). Auto-refreshes every 15s so new drops appear without manual
    reload. Approve / Reject / Delete buttons hit JSON endpoints."""
    _check_admin_token(request)
    token = request.query_params.get("token", "")

    q = db.query(EventDrop)
    if event_code:
        q = q.filter(EventDrop.event_code == event_code[:40])
    status_norm = status if status in ("pending", "approved", "all") else "pending"
    if status_norm == "pending":
        q = q.filter(EventDrop.approved == False)
    elif status_norm == "approved":
        q = q.filter(EventDrop.approved == True)
    rows = q.order_by(EventDrop.created_at.desc()).limit(300).all()

    # Distinct event codes (for the filter chip row)
    codes = [r[0] for r in db.query(EventDrop.event_code).distinct().all() if r[0]]

    counts = {
        "pending":  db.query(EventDrop).filter(EventDrop.approved == False).count(),
        "approved": db.query(EventDrop).filter(EventDrop.approved == True).count(),
    }

    def _esc(s):
        return (s or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")

    def _media_html(r):
        if not r.media_url:
            return '<div class="drop-media drop-media-empty">no media</div>'
        if r.media_kind == "video":
            return (f'<video class="drop-media" src="{_esc(r.media_url)}" muted playsinline preload="metadata" '
                    f'onclick="this.paused?this.play():this.pause()"></video>')
        return f'<img class="drop-media" src="{_esc(r.media_url)}" alt="" loading="lazy" />'

    def _row(r):
        when = r.created_at.strftime("%H:%M:%S") if r.created_at else "—"
        approve_btn = '' if r.approved else (
            f'<button class="btn btn-approve" data-action="approve" data-id="{r.id}">Approve ✦</button>')
        unapprove_btn = (f'<button class="btn btn-undo" data-action="reject" data-id="{r.id}">Un-approve</button>'
                         if r.approved else
                         f'<button class="btn btn-reject" data-action="reject" data-id="{r.id}">Skip</button>')
        flag = 'approved' if r.approved else 'pending'
        return f'''
        <article class="drop" data-id="{r.id}">
          <div class="drop-frame">
            {_media_html(r)}
            <span class="drop-flag drop-flag-{flag}">{flag}</span>
          </div>
          <div class="drop-meta">
            <p class="drop-attrib">
              <strong>{_esc(r.submitter_name or "anon")}</strong>
              {(" · @" + _esc(r.submitter_handle)) if r.submitter_handle else ""}
              <span class="drop-time"> · {when} · {_esc(r.event_code)}</span>
            </p>
            {f'<p class="drop-note">{_esc(r.note)}</p>' if r.note else ''}
            <div class="drop-actions">
              {approve_btn}
              {unapprove_btn}
              <button class="btn btn-delete" data-action="delete" data-id="{r.id}">Delete</button>
              <a class="btn btn-open" href="{_esc(r.media_url)}" target="_blank" rel="noopener">Open ↗</a>
            </div>
          </div>
        </article>
        '''

    code_chips = ''.join(
        f'<a class="chip {"active" if c == event_code else ""}" '
        f'href="/admin/event-drops?event_code={c}&status={status_norm}{("&token=" + token) if token else ""}">{_esc(c)}</a>'
        for c in codes
    )

    def tab_link(s, label):
        active = " active" if status_norm == s else ""
        href_code = f"&event_code={event_code}" if event_code else ""
        return (f'<a class="tab{active}" href="/admin/event-drops?status={s}{href_code}'
                f'{("&token=" + token) if token else ""}">{label}'
                f'{(" · " + str(counts.get(s, ""))) if s in counts else ""}</a>')

    body = "".join(_row(r) for r in rows) or '<p class="empty">No submissions match. Refreshing every 15s…</p>'

    return f"""<!doctype html>
<html lang="en"><head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta name="robots" content="noindex,nofollow" />
<title>Event drops · Admin</title>
<style>
  * {{ box-sizing: border-box; }}
  body {{
    margin: 0; padding: 14px 12px 80px;
    background: #050505; color: #f5f5f5;
    font-family: -apple-system, system-ui, Inter, sans-serif;
  }}
  .wrap {{ max-width: 1180px; margin: 0 auto; }}
  header.page {{
    display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between;
    padding-bottom: 12px; margin-bottom: 14px;
    border-bottom: 1px solid rgba(255,255,255,.06);
  }}
  h1 {{
    font-family: Georgia, 'Playfair Display', serif;
    font-style: italic; font-weight: 900;
    font-size: 24px; margin: 0;
  }}
  .live {{
    display: inline-flex; align-items: center; gap: 6px;
    font-size: 10px; letter-spacing: .2em; text-transform: uppercase;
    color: #ff5570;
  }}
  .live::before {{ content: ""; width: 7px; height: 7px; border-radius: 50%;
    background: #ff0033; box-shadow: 0 0 10px #ff0033; animation: blip 1.6s infinite; }}
  @keyframes blip {{ 0%,100%{{opacity:1}} 50%{{opacity:.3}} }}
  .tabs, .chips {{ display: flex; gap: 6px; flex-wrap: wrap; margin: 8px 0 14px; }}
  .tab, .chip {{
    padding: 7px 12px; border-radius: 999px;
    font-size: 11px; font-weight: 600; letter-spacing: .14em; text-transform: uppercase;
    color: rgba(245,245,245,.6); text-decoration: none;
    border: 1px solid rgba(255,255,255,.08);
  }}
  .tab:hover, .chip:hover {{ color: #fff; border-color: rgba(255,0,51,.4); }}
  .tab.active, .chip.active {{
    background: linear-gradient(135deg,#ff0033,#c2001f); color: #fff; border-color: transparent;
  }}
  .grid {{
    display: grid; gap: 14px;
    grid-template-columns: 1fr;
  }}
  @media (min-width: 540px) {{ .grid {{ grid-template-columns: repeat(2, 1fr); }} }}
  @media (min-width: 900px) {{ .grid {{ grid-template-columns: repeat(3, 1fr); }} }}
  .drop {{
    border-radius: 16px;
    border: 1px solid rgba(255,255,255,.06);
    background: rgba(17,17,17,.7);
    overflow: hidden;
  }}
  .drop-frame {{
    position: relative;
    aspect-ratio: 4/5;
    background: #000;
    overflow: hidden;
  }}
  .drop-media {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
  .drop-media-empty {{
    display: flex; align-items: center; justify-content: center;
    color: rgba(245,245,245,.4); font-size: 12px; letter-spacing: .2em; text-transform: uppercase;
  }}
  .drop-flag {{
    position: absolute; top: 10px; left: 10px;
    padding: 4px 10px; border-radius: 999px;
    font-size: 9px; font-weight: 700; letter-spacing: .2em; text-transform: uppercase;
    color: white;
  }}
  .drop-flag-pending {{ background: rgba(255,200,0,.85); color: #1a1100; }}
  .drop-flag-approved {{ background: rgba(34,197,94,.85); }}
  .drop-meta {{ padding: 12px 14px 14px; }}
  .drop-attrib {{ font-size: 12px; color: rgba(245,245,245,.65); margin: 0; }}
  .drop-attrib strong {{ color: #fff; font-weight: 600; }}
  .drop-time {{ color: rgba(245,245,245,.4); }}
  .drop-note {{
    margin: 8px 0 10px; padding: 8px 10px;
    border-radius: 8px; background: rgba(255,255,255,.04);
    font-size: 12px; color: rgba(245,245,245,.7); line-height: 1.5;
  }}
  .drop-actions {{ display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }}
  .btn {{
    padding: 8px 14px; border-radius: 999px;
    font-size: 10.5px; font-weight: 700; letter-spacing: .16em; text-transform: uppercase;
    cursor: pointer; border: 0; text-decoration: none;
    color: white;
  }}
  .btn-approve {{ background: linear-gradient(135deg,#22c55e,#15803d); }}
  .btn-reject  {{ background: rgba(255,255,255,.06); color: rgba(245,245,245,.65); border: 1px solid rgba(255,255,255,.1); }}
  .btn-undo    {{ background: rgba(255,200,0,.12); color: #ffc800; border: 1px solid rgba(255,200,0,.35); }}
  .btn-delete  {{ background: rgba(255,80,80,.12); color: #ff5050; border: 1px solid rgba(255,80,80,.4); }}
  .btn-open    {{ background: rgba(255,0,51,.1); color: #ff5570; border: 1px solid rgba(255,0,51,.35); }}
  .empty {{
    grid-column: 1 / -1;
    text-align: center; padding: 60px 20px;
    color: rgba(245,245,245,.45);
    border: 1px dashed rgba(255,255,255,.08); border-radius: 16px;
  }}
</style>
</head>
<body>
<div class="wrap">
  <header class="page">
    <div>
      <h1>Event drops.</h1>
      <p class="live">Live · auto-refresh 15s</p>
    </div>
    <nav class="tabs">
      {tab_link("pending", "Pending")}
      {tab_link("approved", "Approved")}
      {tab_link("all", "All")}
    </nav>
  </header>
  {f'<div class="chips">{code_chips}</div>' if codes else ''}
  <main class="grid">{body}</main>
</div>
<script>
  const TOKEN = {repr(token)};
  async function act(id, action) {{
    const base = '/api/admin/event-drops/' + id;
    const tk = TOKEN ? '?token=' + encodeURIComponent(TOKEN) : '';
    let r;
    if (action === 'approve' || action === 'reject') {{
      r = await fetch(base + '/decide' + tk, {{
        method: 'POST', headers: {{ 'Content-Type': 'application/json' }},
        body: JSON.stringify({{ approved: action === 'approve' }})
      }});
    }} else if (action === 'delete') {{
      if (!confirm('Delete this drop?')) return;
      r = await fetch(base + tk, {{ method: 'DELETE' }});
    }}
    if (r && r.ok) location.reload();
    else alert('Action failed');
  }}
  document.addEventListener('click', (e) => {{
    const b = e.target.closest('[data-action]');
    if (!b) return;
    e.preventDefault();
    act(b.dataset.id, b.dataset.action);
  }});
  // Auto-refresh — keep the curator's queue fresh during the event
  setTimeout(() => location.reload(), 15000);
</script>
</body></html>"""


@app.get("/event/{code}", response_class=HTMLResponse)
def event_drop_page(code: str):
    """Self-contained content-drop portal. Unlisted — only people with
    the URL find it. Mobile-first: file picker that opens the device
    camera + photo library by default; URL paste is a fallback. Form
    persists across submissions so an attendee can drop multiple shots
    in a row without re-typing their name."""
    code_safe = (code or "")[:40]
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <title>Drop content · {code_safe}</title>
  <meta name="robots" content="noindex,nofollow" />
  <meta name="theme-color" content="#050505" />
  <style>
    * {{ box-sizing: border-box; -webkit-tap-highlight-color: transparent; }}
    body {{
      margin: 0; padding: 24px 18px 60px;
      background: #050505; color: #f5f5f5;
      font-family: -apple-system, BlinkMacSystemFont, system-ui, Inter, sans-serif;
      min-height: 100vh;
    }}
    .wrap {{ max-width: 520px; margin: 0 auto; }}
    .crumb {{ font-family: 'JetBrains Mono', monospace; font-size: 10px; letter-spacing: .5em; color: #ff5570; margin: 0; }}
    h1 {{ font-family: Georgia, 'Playfair Display', serif; font-style: italic; font-weight: 900; font-size: 32px; margin: 4px 0 6px; }}
    p.lead {{ color: rgba(245,245,245,.6); font-size: 14px; line-height: 1.6; margin: 0 0 22px; }}
    label {{ display: block; margin: 14px 0 6px; font-size: 11px; font-weight: 700; letter-spacing: .18em; text-transform: uppercase; color: rgba(255,0,51,.85); }}
    input[type=text], input[type=email], input[type=url], textarea {{
      width: 100%; padding: 13px 14px;
      border-radius: 12px; background: rgba(20,20,20,.85);
      border: 1px solid rgba(255,255,255,.08); color: #f5f5f5;
      font-family: inherit; font-size: 16px; /* 16px so iOS doesn't zoom */
    }}
    input:focus, textarea:focus {{ outline: none; border-color: rgba(255,0,51,.5); }}
    textarea {{ resize: vertical; min-height: 70px; line-height: 1.55; }}

    /* ── File-picker tiles ── */
    .pickers {{ display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 6px; }}
    .picker {{
      position: relative; display: block;
      padding: 22px 14px; border-radius: 14px;
      background: linear-gradient(180deg, rgba(255,0,51,.08), transparent 70%), rgba(17,17,17,.7);
      border: 1px solid rgba(255,0,51,.28);
      text-align: center; cursor: pointer;
    }}
    .picker:active {{ transform: scale(0.99); }}
    .picker input {{ position: absolute; inset: 0; opacity: 0; cursor: pointer; }}
    .picker i {{ display: block; font-size: 22px; color: #ff5570; margin-bottom: 8px; }}
    .picker strong {{ display: block; font-size: 13px; color: #fff; }}
    .picker span {{ display: block; font-size: 11px; color: rgba(245,245,245,.5); margin-top: 2px; }}

    .pasted {{ margin-top: 10px; }}
    .pasted summary {{
      cursor: pointer; padding: 10px 12px;
      border-radius: 10px; background: rgba(255,255,255,.03);
      border: 1px solid rgba(255,255,255,.06);
      font-size: 12px; color: rgba(245,245,245,.6);
      letter-spacing: .12em; text-transform: uppercase;
      list-style: none;
    }}
    .pasted summary::-webkit-details-marker {{ display: none; }}
    .pasted[open] summary {{ background: rgba(255,0,51,.06); color: #ff5570; border-color: rgba(255,0,51,.3); }}
    .pasted-body {{ padding-top: 12px; }}

    button.submit {{
      width: 100%; margin-top: 22px;
      padding: 16px; border-radius: 999px;
      background: linear-gradient(135deg,#ff0033,#c2001f);
      color: white; border: 0;
      font-size: 12px; font-weight: 800; letter-spacing: .2em; text-transform: uppercase;
      cursor: pointer;
    }}
    button.submit:disabled {{ opacity: .6; cursor: progress; }}

    /* ── Progress + history ── */
    #progress {{ display: none; margin-top: 18px; }}
    #progress.on {{ display: block; }}
    .bar {{ height: 6px; border-radius: 999px; background: rgba(255,255,255,.06); overflow: hidden; }}
    .bar > div {{
      height: 100%; width: 0%;
      background: linear-gradient(90deg,#ff0033,#ff5570);
      transition: width .2s ease;
    }}
    .progress-label {{ font-size: 11px; color: rgba(245,245,245,.55); margin-top: 6px; }}

    #history {{ margin-top: 26px; display: none; }}
    #history.on {{ display: block; }}
    .history-label {{
      font-size: 10px; font-weight: 700; letter-spacing: .22em; text-transform: uppercase;
      color: rgba(255,0,51,.85); margin-bottom: 10px;
    }}
    .history-grid {{ display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }}
    .history-tile {{
      aspect-ratio: 1; border-radius: 8px; overflow: hidden;
      background: #000; position: relative;
    }}
    .history-tile img, .history-tile video {{ width: 100%; height: 100%; object-fit: cover; }}
    .history-tile .badge {{
      position: absolute; top: 4px; right: 4px;
      padding: 2px 7px; border-radius: 999px;
      background: rgba(34,197,94,.85); color: #fff;
      font-size: 8px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase;
    }}

    .err {{
      display: none; margin-top: 12px;
      padding: 10px 14px; border-radius: 10px;
      background: rgba(255,80,80,.1); border: 1px solid rgba(255,80,80,.35);
      color: #ff5050; font-size: 12.5px; line-height: 1.5;
    }}
    .err.on {{ display: block; }}

    small {{ display: block; color: rgba(245,245,245,.4); font-size: 11px; margin-top: 14px; line-height: 1.5; }}
  </style>
</head>
<body>
<div class="wrap">
  <p class="crumb">EVENT · {code_safe.upper()}</p>
  <h1>Drop your shots.</h1>
  <p class="lead">Pictures and video from tonight. We curate the best and feature them on Synfluencers.</p>

  <form id="dropForm" enctype="multipart/form-data">
    <label>Your name</label>
    <input type="text" name="submitterName" maxlength="120" placeholder="Jane Doe" required autocomplete="name" />

    <label>@handle on Synfluencers <span style="text-transform:none;letter-spacing:0;font-weight:400;color:rgba(245,245,245,.4)">(optional)</span></label>
    <input type="text" name="submitterHandle" maxlength="80" placeholder="@yourhandle" autocapitalize="none" autocorrect="off" />

    <label>Email <span style="text-transform:none;letter-spacing:0;font-weight:400;color:rgba(245,245,245,.4)">(optional)</span></label>
    <input type="email" name="submitterEmail" maxlength="160" placeholder="you@example.com" autocomplete="email" />

    <label>Add media</label>
    <div class="pickers">
      <label class="picker">
        <i class="fa">📷</i>
        <strong>Camera</strong>
        <span>Take a shot now</span>
        <input type="file" accept="image/*,video/*" capture="environment" id="camInput" />
      </label>
      <label class="picker">
        <i class="fa">🖼</i>
        <strong>Photo library</strong>
        <span>Pick from album</span>
        <input type="file" accept="image/*,video/*" multiple id="libInput" />
      </label>
    </div>

    <details class="pasted">
      <summary>Or paste a share link instead</summary>
      <div class="pasted-body">
        <input type="url" id="urlInput" maxlength="2000" placeholder="https://photos.app.goo.gl/… or icloud share" />
      </div>
    </details>

    <label>Note <span style="text-transform:none;letter-spacing:0;font-weight:400;color:rgba(245,245,245,.4)">(optional)</span></label>
    <textarea name="note" maxlength="2000" placeholder="Who's in it? Permission to publish? Anything we should know."></textarea>

    <button type="submit" class="submit" id="submitBtn">Submit</button>

    <div class="err" id="err"></div>

    <div id="progress">
      <div class="bar"><div id="barFill"></div></div>
      <p class="progress-label" id="progressLabel">Uploading…</p>
    </div>
  </form>

  <div id="history">
    <p class="history-label">✓ Your drops in this session</p>
    <div class="history-grid" id="historyGrid"></div>
  </div>

  <small>By submitting you confirm everyone in the media has consented to its use on Synfluencers. Submissions are reviewed before anything publishes.</small>
</div>

<script>
  const EVENT_CODE   = {code_safe!r};
  const MAX_BYTES    = 25 * 1024 * 1024;
  const ALLOWED      = /^(image|video)\\//;
  const form         = document.getElementById('dropForm');
  const submitBtn    = document.getElementById('submitBtn');
  const errBox       = document.getElementById('err');
  const progBox      = document.getElementById('progress');
  const barFill      = document.getElementById('barFill');
  const progLabel    = document.getElementById('progressLabel');
  const camInput     = document.getElementById('camInput');
  const libInput     = document.getElementById('libInput');
  const urlInput     = document.getElementById('urlInput');
  const historyBox   = document.getElementById('history');
  const historyGrid  = document.getElementById('historyGrid');

  // Auto-trigger picker — clicking the tile already opens it because the
  // file input fills the tile with position:absolute + opacity:0. No JS
  // needed for that.

  // Validate file count + size as soon as the user picks something.
  function validateFiles(files) {{
    if (!files || !files.length) return null;
    for (const f of files) {{
      if (!ALLOWED.test(f.type || '')) return 'Pictures and video only.';
      if (f.size > MAX_BYTES) return `${{f.name}} is too big (max 25MB).`;
    }}
    return null;
  }}

  function showErr(msg) {{
    if (!msg) {{ errBox.classList.remove('on'); errBox.textContent = ''; return; }}
    errBox.textContent = msg;
    errBox.classList.add('on');
  }}

  function setSubmitting(on) {{
    submitBtn.disabled = !!on;
    submitBtn.textContent = on ? 'Uploading…' : 'Submit';
    progBox.classList.toggle('on', !!on);
    if (!on) {{ barFill.style.width = '0%'; }}
  }}

  function pushHistory(item) {{
    historyBox.classList.add('on');
    const tile = document.createElement('div');
    tile.className = 'history-tile';
    if (item.kind === 'video') {{
      tile.innerHTML = `<video src="${{item.url}}" muted playsinline></video><span class="badge">Sent</span>`;
    }} else if (item.kind === 'image') {{
      tile.innerHTML = `<img src="${{item.url}}" alt="" /><span class="badge">Sent</span>`;
    }} else {{
      tile.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;height:100%;font-size:10px;color:rgba(245,245,245,.55);padding:6px;text-align:center;line-height:1.4;">link sent</div><span class="badge">Sent</span>`;
    }}
    historyGrid.prepend(tile);
  }}

  async function uploadOne(file, sharedFields) {{
    return new Promise((resolve, reject) => {{
      const fd = new FormData();
      fd.append('eventCode',       EVENT_CODE);
      fd.append('submitterName',   sharedFields.name);
      fd.append('submitterHandle', sharedFields.handle);
      fd.append('submitterEmail',  sharedFields.email);
      fd.append('note',            sharedFields.note);
      fd.append('file', file, file.name || 'drop');
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/event-drops/upload');
      xhr.upload.onprogress = (e) => {{
        if (!e.lengthComputable) return;
        const pct = Math.round((e.loaded / e.total) * 100);
        barFill.style.width = pct + '%';
      }};
      xhr.onload = () => {{
        if (xhr.status >= 200 && xhr.status < 300) {{
          try {{ resolve(JSON.parse(xhr.responseText)); }} catch (_) {{ resolve({{}}); }}
        }} else {{
          let msg = 'Upload failed';
          try {{ msg = JSON.parse(xhr.responseText).detail || msg; }} catch (_) {{}}
          reject(new Error(msg));
        }}
      }};
      xhr.onerror = () => reject(new Error('Network error'));
      xhr.send(fd);
    }});
  }}

  async function postUrl(url, sharedFields) {{
    const res = await fetch('/api/event-drops', {{
      method: 'POST',
      headers: {{ 'Content-Type': 'application/json' }},
      body: JSON.stringify({{
        eventCode:       EVENT_CODE,
        submitterName:   sharedFields.name,
        submitterHandle: sharedFields.handle,
        submitterEmail:  sharedFields.email,
        mediaUrl:        url,
        mediaKind:       'link',
        note:            sharedFields.note,
      }})
    }});
    if (!res.ok) {{
      let msg = 'Submit failed';
      try {{ msg = (await res.json()).detail || msg; }} catch (_) {{}}
      throw new Error(msg);
    }}
    return res.json();
  }}

  form.addEventListener('submit', async (e) => {{
    e.preventDefault();
    showErr('');

    const fd = new FormData(form);
    const shared = {{
      name:   (fd.get('submitterName') || '').trim(),
      handle: (fd.get('submitterHandle') || '').trim(),
      email:  (fd.get('submitterEmail') || '').trim(),
      note:   (fd.get('note') || '').trim(),
    }};
    if (!shared.name) {{ showErr('Name required'); return; }}

    const files = [
      ...Array.from(camInput.files || []),
      ...Array.from(libInput.files || []),
    ];
    const url = (urlInput.value || '').trim();

    if (!files.length && !url) {{ showErr('Pick a photo / video, or paste a link.'); return; }}

    const fileErr = validateFiles(files);
    if (fileErr) {{ showErr(fileErr); return; }}

    setSubmitting(true);
    try {{
      let count = 0;
      const total = files.length + (url ? 1 : 0);
      // Uploads in series so the progress bar reflects ONE file at a time
      for (const f of files) {{
        count++;
        progLabel.textContent = `Uploading ${{count}} / ${{total}} — ${{f.name}}`;
        const r = await uploadOne(f, shared);
        pushHistory({{ url: r.mediaUrl, kind: r.kind || (f.type.startsWith('video/') ? 'video' : 'image') }});
        barFill.style.width = '0%';
      }}
      if (url) {{
        count++;
        progLabel.textContent = `Sending link ${{count}} / ${{total}}…`;
        const r = await postUrl(url, shared);
        pushHistory({{ url: r.mediaUrl || url, kind: r.kind || 'link' }});
      }}
      // Reset file inputs but keep name/handle/email/note for the next drop
      camInput.value = '';
      libInput.value = '';
      urlInput.value = '';
      const noteEl = form.querySelector('textarea[name=note]');
      if (noteEl) noteEl.value = '';
      progLabel.textContent = '✓ Sent. Drop more if you have them.';
      setTimeout(() => setSubmitting(false), 600);
    }} catch (err) {{
      setSubmitting(false);
      showErr(err.message || 'Something broke. Try again.');
    }}
  }});

  // Auto-validate files when the user picks them so they get instant
  // feedback instead of waiting until submit.
  [camInput, libInput].forEach((inp) => inp.addEventListener('change', () => {{
    showErr(validateFiles([...Array.from(camInput.files || []), ...Array.from(libInput.files || [])]) || '');
  }}));
</script>
</body>
</html>"""


@app.get("/api/region")
def get_region(request: Request):
    """Public — used by the frontend to choose between cookie banner
    flavours (GDPR-style for EU/UK/Brazil/California, lighter elsewhere)."""
    return {"region": _infer_region(request)}


# ─── Legal pages (placeholders) ──────────────────────────────
# These are minimal in-app legal landings. Production should replace the
# bodies with the actual policies, but having the routes resolve from day
# one prevents 404s on the consent banner / footer links and ensures
# search engines and app-store reviewers can find the pages.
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
        "<p>You can revoke consent any time in Settings → Privacy → Cookie preferences.</p>"),
    "sweepstakes": ("Sweepstakes &amp; Giveaway Rules",
        "<p><strong>NO PURCHASE NECESSARY. A PURCHASE WILL NOT INCREASE YOUR CHANCES OF WINNING.</strong></p>"
        "<p>Eligibility: open to legal residents of eligible regions, 18 years of age or older at the time "
        "of entry, where not prohibited by law. Employees of Synfluencers and immediate family are not "
        "eligible.</p>"
        "<p>How to enter: complete the giveaway entry form at the time advertised. One entry per email address. "
        "Bot, scripted, or duplicate entries are void.</p>"
        "<p>Prize: one (1) Synfluencers Yacht Day experience for the winner plus up to six (6) guests. "
        "Includes chartered yacht, crew, catered lunch, beverages, professional photo/video team on board, "
        "and travel where applicable. Approximate retail value varies by region.</p>"
        "<p>Selection: winner drawn at random from eligible entries. Notification by email; alternate winner "
        "drawn if no response within 72 hours. Government ID verification required to redeem.</p>"
        "<p>Photo/video release: by accepting the prize, the winner and guests grant Synfluencers and the "
        "host creator the right to publish photos and video captured during the experience.</p>"
        "<p>Void where prohibited. Sponsor: Synfluencers. Contact: <a href=\"mailto:legal@synfluencer.app\">legal@synfluencer.app</a>.</p>"),
    "dmca":  ("DMCA &amp; Content Takedown",
        "<p>If you believe your copyright has been infringed by content on Synfluencers, file a DMCA notice "
        "with our Designated Agent at <a href=\"mailto:dmca@synfluencer.app\">dmca@synfluencer.app</a>.</p>"
        "<p>Your notice must include: identification of the work, location of the infringing material, "
        "your contact information, a good-faith statement, an accuracy attestation, and your signature.</p>"
        "<p>We process valid notices within 24 business hours and notify the uploading party of any removal.</p>"),
}


@app.get("/legal/{slug}", response_class=HTMLResponse)
def legal_page(slug: str):
    page = _LEGAL_PAGES.get(slug.lower())
    if not page:
        raise HTTPException(404, "no such page")
    title, body = page
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>{title} · Synfluencers</title>
  <meta name="robots" content="index,follow" />
  <style>
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0; padding: 40px 22px 80px;
      background: #050505; color: #f5f5f5;
      font-family: Inter, system-ui, sans-serif;
      line-height: 1.65;
    }}
    .wrap {{ max-width: 720px; margin: 0 auto; }}
    h1 {{
      font-family: Georgia, 'Playfair Display', serif;
      font-style: italic; font-weight: 900;
      font-size: 38px; margin: 0 0 8px;
    }}
    .crumb {{
      font-family: 'JetBrains Mono', monospace;
      font-size: 10px; letter-spacing: .5em; text-transform: uppercase;
      color: #ff5570; margin: 0 0 6px;
    }}
    .body {{ font-size: 15px; color: rgba(245,245,245,.75); margin-top: 22px; }}
    .body p {{ margin: 0 0 14px; }}
    .body strong {{ color: #fff; font-weight: 600; }}
    a {{ color: #ff5570; }}
    .back {{
      display: inline-block; margin-top: 28px;
      padding: 9px 18px; border-radius: 999px;
      border: 1px solid rgba(255,255,255,.1);
      color: rgba(245,245,245,.6);
      text-decoration: none;
      font-size: 11px; font-weight: 600; letter-spacing: .14em; text-transform: uppercase;
    }}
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


def _infer_region(request: Request) -> str:
    """Best-effort region inference for compliance gating. Order:
    Cloudflare CF-IPCountry header → x-vercel-ip-country → Accept-Language.
    Returns a 2-letter ISO code or empty string."""
    for h in ("cf-ipcountry", "x-vercel-ip-country", "x-country-code"):
        v = request.headers.get(h, "").strip().upper()
        if len(v) == 2 and v.isalpha():
            return v
    al = request.headers.get("accept-language", "")
    if al:
        # Take the highest-quality tag, grab its region suffix
        primary = al.split(",")[0].strip()
        if "-" in primary:
            tail = primary.split("-", 1)[1].split(";")[0].strip().upper()
            if len(tail) == 2 and tail.isalpha():
                return tail
    return ""


# ─── Generic contact form / media inquiry intake ─────────────
@app.post("/api/contact", status_code=202)
def contact_submit(req: ContactReq, request: Request, background: BackgroundTasks):
    """Generic contact intake. Used by the public contact form and the
    media-inquiry path from the role-signup hub. Fires an email to
    NOTIFY_EMAIL — no DB row (these are one-off notes, not leads to
    track in a pipeline; the CRM has its own endpoints for that)."""
    rate_limit("contact", client_ip(request), max_hits=10, window_s=3600)

    fwd = request.headers.get("x-forwarded-for", "")
    ip  = (fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else ""))[:64]
    ua  = (request.headers.get("user-agent") or "")[:500]

    def _fire():
        targets = [t.strip() for t in (NOTIFY_EMAIL or "").split(",") if t.strip()]
        if not targets:
            email_log.warning("contact submitted but no NOTIFY_EMAIL configured from=%s", req.email)
            return
        subj = req.subject.strip() or "Contact form"
        text_body = (
            f"New contact form submission\n\n"
            f"From:    {req.name} <{req.email}>\n"
            f"Subject: {subj}\n"
            f"\nMessage:\n{req.message}\n"
            f"\nIP: {ip}\nUA: {ua[:120]}\n"
        )
        html_body = (
            f"<div style=\"font-family:Inter,sans-serif;background:#050505;color:#f5f5f5;"
            f"padding:24px;border-radius:12px;\">"
            f"<h2 style=\"font-family:'Playfair Display',serif;font-style:italic;"
            f"color:#ff0033;margin:0 0 18px;\">{subj}</h2>"
            f"<p style=\"font-size:13px;color:rgba(245,245,245,.7);margin:0 0 14px;\">"
            f"From <strong style=\"color:#fff;\">{req.name}</strong> "
            f"&lt;<a href=\"mailto:{req.email}\" style=\"color:#ff5570;\">{req.email}</a>&gt;</p>"
            f"<div style=\"font-size:14px;line-height:1.65;white-space:pre-wrap;\">"
            f"{req.message}</div>"
            f"<p style=\"margin-top:24px;font-size:11px;color:rgba(245,245,245,.4);\">"
            f"IP: {ip} · UA: {ua[:90]}</p></div>"
        )
        for t in targets:
            try:
                send_email(to=t, subject=f"[Contact] {subj} — {req.email}",
                           html_body=html_body, text_body=text_body)
            except Exception:
                email_log.exception("contact notification to %s crashed", t)

    background.add_task(_fire)
    return {"ok": True}


def _check_admin_token(request: Request) -> None:
    """Constant-time check of the ADMIN_TOKEN env var against the
    ?token=... query param or X-Admin-Token header. If ADMIN_TOKEN is
    unset (dev), the endpoint falls open — DON'T forget to set it on
    Railway."""
    admin_token = os.environ.get("ADMIN_TOKEN", "")
    if not admin_token:
        return
    provided = request.query_params.get("token") or request.headers.get("x-admin-token") or ""
    if not _secrets.compare_digest(provided, admin_token):
        raise HTTPException(401, "unauthorized")


@app.get("/api/admin/waitlist")
def waitlist_admin(
    request: Request,
    db: Session = Depends(get_db),
    limit: int = 100,
    offset: int = 0,
    source: str = "",          # filter by source (hero | modal | final | login | register)
    confirmed: str = "",       # "true" / "false" — filter by email-confirmed
):
    """Paginated founder feed of recent signups."""
    _check_admin_token(request)
    limit  = min(500, max(1, limit))
    offset = max(0, offset)

    q = db.query(WaitlistSignup)
    if source:
        q = q.filter(WaitlistSignup.source == source[:40])
    if confirmed in ("true", "false"):
        q = q.filter(WaitlistSignup.confirmed == (confirmed == "true"))

    total = q.count()
    rows = (
        q.order_by(WaitlistSignup.created_at.desc())
         .offset(offset).limit(limit).all()
    )
    return {
        "total": total,
        "limit": limit,
        "offset": offset,
        "items": [
            {
                "id": r.id, "email": r.email, "name": r.name, "handle": r.handle,
                "interests": r.interests, "source": r.source,
                "confirmed": r.confirmed, "notified": r.notified,
                "ip": r.ip, "referrer": r.referrer,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ],
    }


@app.get("/api/admin/waitlist/export")
def waitlist_export(request: Request, db: Session = Depends(get_db)):
    """Stream the entire waitlist as a CSV file. Uses SQLAlchemy's
    yield_per() so memory stays flat regardless of row count — works
    cleanly at millions of rows."""
    _check_admin_token(request)

    def _esc(v) -> str:
        if v is None:
            return ""
        s = str(v)
        # CSV quote if needed
        if any(c in s for c in (",", '"', "\n", "\r")):
            return '"' + s.replace('"', '""') + '"'
        return s

    def stream():
        yield "id,email,name,handle,interests,source,confirmed,notified,ip,created_at\n"
        # yield_per keeps memory bounded regardless of total row count
        q = (db.query(WaitlistSignup)
               .order_by(WaitlistSignup.created_at.asc())
               .yield_per(500))
        for r in q:
            yield ",".join(_esc(v) for v in (
                r.id, r.email, r.name, r.handle, r.interests, r.source,
                r.confirmed, r.notified, r.ip,
                r.created_at.isoformat() if r.created_at else "",
            )) + "\n"

    from fastapi.responses import StreamingResponse
    headers = {
        "Content-Disposition": 'attachment; filename="sinfluencers-waitlist.csv"',
        "Cache-Control": "no-store",
    }
    return StreamingResponse(stream(), media_type="text/csv; charset=utf-8", headers=headers)


@app.get("/api/admin/waitlist/stats")
def waitlist_admin_stats(request: Request, db: Session = Depends(get_db)):
    """Aggregate counters for a founder dashboard. Single round-trip,
    runs entirely in the DB so it's fine at any list size."""
    _check_admin_token(request)
    from sqlalchemy import func as _func

    total = db.query(_func.count(WaitlistSignup.id)).scalar() or 0
    confirmed = db.query(_func.count(WaitlistSignup.id)).filter(WaitlistSignup.confirmed == True).scalar() or 0
    notified  = db.query(_func.count(WaitlistSignup.id)).filter(WaitlistSignup.notified  == True).scalar() or 0

    by_source = dict(
        db.query(WaitlistSignup.source, _func.count(WaitlistSignup.id))
          .group_by(WaitlistSignup.source).all()
    )

    # last 24h / 7d
    now    = datetime.utcnow()
    day    = now - timedelta(days=1)
    week   = now - timedelta(days=7)
    last_24h = db.query(_func.count(WaitlistSignup.id)).filter(WaitlistSignup.created_at >= day).scalar() or 0
    last_7d  = db.query(_func.count(WaitlistSignup.id)).filter(WaitlistSignup.created_at >= week).scalar() or 0

    return {
        "total": total,
        "confirmed": confirmed,
        "notified":  notified,
        "last_24h": last_24h,
        "last_7d":  last_7d,
        "by_source": {k: v for k, v in by_source.items()},
    }


# ══════════════════════════════════════════════
# EMAIL ADMIN  (diag + test-send)
# ══════════════════════════════════════════════
# These let you debug a busted email pipeline from outside the box —
# no need to ssh into Railway / read live logs.
#
#   GET  /api/admin/email/diag        — what's configured (no secrets)
#   POST /api/admin/email/test        — body: {"to": "you@gmail.com"}
#                                        triggers a real send, returns
#                                        backend + provider response
#
# Both honour ADMIN_TOKEN exactly like the other /api/admin/* endpoints.

@app.get("/api/admin/email/diag")
def email_diag(request: Request):
    """What's wired up right now? Returns presence flags, not secrets."""
    _check_admin_token(request)
    s = email_status()
    # quick hints — surfaces the obvious misconfigs as a friendly checklist
    hints = []
    if s["backend"] == "disabled":
        hints.append("No backend configured. Set RESEND_API_KEY (preferred) "
                     "OR all of SMTP_HOST + SMTP_USER + SMTP_PASS.")
    if not s["from_address"]:
        hints.append("SMTP_FROM is empty — set it to a verified sender "
                     "(e.g. info@synfluencer.org).")
    if s["backend"] == "resend_http" and s["from_address"]:
        domain = s["from_address"].split("@")[-1] if "@" in s["from_address"] else ""
        if domain:
            hints.append(f"Verify the sending domain '{domain}' in Resend → "
                         "Domains. Unverified domains get 403 on every send.")
    if s["backend"] == "smtp" and s["smtp_user"] and s["smtp_user"].lower() not in ("apikey", "resend") and "@" not in s["smtp_user"]:
        hints.append("SMTP_USER looks odd. For Resend it should be literally "
                     "'resend'. For SendGrid it should be 'apikey'.")
    return {**s, "hints": hints}


class _EmailTestReq(BaseModel):
    to: EmailStr


@app.post("/api/admin/email/test")
def email_test(req: _EmailTestReq, request: Request):
    """Send a real email through the actual pipeline. Returns the same
    structured result that send_email() logs. Use this to debug from
    `curl` / Postman without poking at production data."""
    _check_admin_token(request)
    backend = _email_backend()
    if backend == "disabled":
        raise HTTPException(503, detail={
            "ok": False,
            "error": "no email backend configured",
            "config": email_status(),
        })
    # Run the same code path send_email() uses, but capture the
    # structured result for the HTTP response.
    if backend == "resend_http":
        result = _send_via_resend_api(
            to=req.to, subject="Synfluencer email test ✦",
            html_body="<p style='font:14px Inter,sans-serif'>If you can read this, "
                     "<b>email is working end-to-end</b>. Backend: Resend HTTPS API.</p>",
            text_body="If you can read this, email is working. Backend: Resend HTTPS API.",
        )
        # Fall back to SMTP if the API failed and SMTP is configured
        if not result.get("ok") and SMTP_HOST and SMTP_USER and SMTP_PASS:
            smtp_result = _send_via_smtp(
                to=req.to, subject="Synfluencer email test ✦",
                html_body="<p>email is working — via SMTP fallback.</p>",
                text_body="email is working — via SMTP fallback.",
            )
            return {"primary": result, "fallback": smtp_result, "config": email_status()}
        return {"primary": result, "fallback": None, "config": email_status()}
    # SMTP-only path
    result = _send_via_smtp(
        to=req.to, subject="Synfluencer email test ✦",
        html_body="<p style='font:14px Inter,sans-serif'>If you can read this, "
                 "<b>email is working end-to-end</b>. Backend: SMTP.</p>",
        text_body="If you can read this, email is working. Backend: SMTP.",
    )
    return {"primary": result, "fallback": None, "config": email_status()}


# ══════════════════════════════════════════════
# AUTH
# ══════════════════════════════════════════════

def _add_to_waitlist_silent(email: str, source: str, request: Request,
                            background: BackgroundTasks, db: Session,
                            name: str = "", handle: str = "") -> bool:
    """Best-effort waitlist insert + queue confirmation/notification emails.
    Used as a side-effect from /api/login and /api/register so that anyone
    who tries to authenticate against the closed system is at least captured
    on the list. Returns True if we added a NEW row (not an existing one)."""
    email = (email or "").lower().strip()[:254]
    if not email or "@" not in email:
        return False
    existing = db.query(WaitlistSignup).filter(WaitlistSignup.email == email).first()
    if existing:
        return False
    fwd = request.headers.get("x-forwarded-for", "")
    ip  = (fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else ""))[:64]
    ua  = (request.headers.get("user-agent") or "")[:500]
    ref = (request.headers.get("referer") or "")[:500]
    row = WaitlistSignup(
        email=email, name=name[:120], handle=handle[:120],
        source=source, ip=ip, user_agent=ua, referrer=ref,
    )
    try:
        db.add(row); db.commit(); db.refresh(row)
    except Exception:
        db.rollback()
        return False
    background.add_task(_send_waitlist_emails, row.id, email, name, handle, "", source, ref, ip)
    return True


@app.post("/api/register", status_code=201)
def register(req: RegisterReq, request: Request, background: BackgroundTasks,
             db: Session = Depends(get_db)):
    """Open registration — creates an active User and returns a JWT.
    Same security envelope as /api/login: per-IP rate limit, password
    policy + 72-byte cap, username sanitisation, uniqueness checks. The
    waitlist still captures the email as a side-effect so we keep the
    marketing list growing alongside real accounts."""
    rate_limit("register", client_ip(request), max_hits=8, window_s=3600)

    email = (req.email or "").lower().strip()
    if not email or "@" not in email:
        raise HTTPException(400, "Invalid email")

    # Pull the requested username; fall back to the local-part of the
    # email if the client didn't send one, then sanitise.
    raw_username = (req.username or email.split("@")[0]).strip()
    try:
        validate_username(raw_username)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(400, f"Invalid username: {e}")
    username = raw_username

    # Enforce password policy (length, classes, ban-list, etc.)
    try:
        validate_password(req.password or "")
    except HTTPException:
        raise

    # Uniqueness — return 409 on collision so the client can show a
    # specific error instead of the generic 422 from a DB constraint.
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(409, "An account with that email already exists")
    if db.query(User).filter(User.username == username).first():
        raise HTTPException(409, "That username is taken")

    user = User(
        email=email,
        username=username,
        display_name=(req.display_name or username)[:120],
        hashed_pw=hash_pw(req.password),
        is_active=True,
        is_admin=(email in ADMIN_EMAILS),  # bootstrap seeded admins
        age=req.age or 0,
        bio=(req.bio or "")[:280],
        interests=(req.interests or "")[:500],
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    # Side-effect: drop the email on the waitlist too so marketing has it.
    # Best-effort — never let it block the registration response.
    try:
        _add_to_waitlist_silent(
            email=email, source="register",
            name=user.display_name or username,
            request=request, background=background, db=db,
        )
    except Exception:
        pass

    return {
        "access_token": make_token(user.id),
        "user_id": user.id, "id": user.id,
        "username": user.username, "display_name": user.display_name,
        "avatar_color": user.avatar_color, "tier": user.tier,
        "influence_score": user.influence_score, "is_admin": user.is_admin,
    }


@app.post("/api/login")
def login(req: LoginReq, request: Request, background: BackgroundTasks,
          db: Session = Depends(get_db)):
    ip   = client_ip(request)
    mail = (req.email or "").lower()

    # 1) lockout if this IP or email has been brute-forced recently
    if is_login_blocked(ip, mail):
        _security_log.warning("login lockout for ip=%s email=%s", ip, mail[:64])
        raise HTTPException(
            _http_status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed attempts. Try again in a few minutes.",
            headers={"Retry-After": str(_LOCKOUT_SEC)},
        )

    # 2) generic rate limit on top of the lockout (smooth 429 for hammering bots)
    rate_limit("login", ip, max_hits=20, window_s=300)

    user = db.query(User).filter(User.email == mail).first()
    # Always run verify_pw even when the user doesn't exist — keeps the response
    # time uniform so attackers can't enumerate accounts via timing.
    pw_ok = verify_pw(req.password, user.hashed_pw if user else _DUMMY_PW_HASH)

    # Login is open to any active user (not just admins). Admins still
    # get auto-promoted via ensure_admin() if their email is in the
    # seeded ADMIN_EMAILS set.
    if user and pw_ok and user.is_active:
        reset_login_failures(ip, mail)
        if user.email in ADMIN_EMAILS:
            ensure_admin(user, db)
        return {"access_token": make_token(user.id), "user_id": user.id, "id": user.id,
                "username": user.username, "display_name": user.display_name,
                "avatar_color": user.avatar_color, "tier": user.tier,
                "influence_score": user.influence_score, "is_admin": user.is_admin}

    record_login_failure(ip, mail)
    raise HTTPException(401, "Invalid email or password")

@app.get("/api/me")
def me(u: User = Depends(get_current_user)):
    return {"user_id": u.id, "id": u.id, "username": u.username, "display_name": u.display_name,
            "avatar_color": u.avatar_color, "avatar_url": u.avatar_url or "", "tier": u.tier,
            "influence_score": u.influence_score, "bio": u.bio or "", "age": u.age or 0,
            "interests": u.interests or "", "following": u.following or "", "is_admin": u.is_admin,
            "bio_links": u.bio_links or "[]"}

@app.patch("/api/me")
def update_me(req: ProfileUpdate, u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if req.display_name is not None: u.display_name = req.display_name
    if req.bio          is not None: u.bio = req.bio
    if req.age          is not None: u.age = req.age
    if req.interests    is not None: u.interests = req.interests
    if req.avatar_url   is not None: u.avatar_url = req.avatar_url
    if req.bio_links    is not None: u.bio_links = req.bio_links
    db.commit(); db.refresh(u)
    return {"user_id": u.id, "id": u.id, "username": u.username, "display_name": u.display_name,
            "avatar_color": u.avatar_color, "avatar_url": u.avatar_url or "", "tier": u.tier,
            "influence_score": u.influence_score, "bio": u.bio or "", "age": u.age or 0,
            "interests": u.interests or "", "following": u.following or "", "is_admin": u.is_admin,
            "bio_links": u.bio_links or "[]"}

@app.post("/api/me/follow/{target_id}")
def follow_user(target_id: int, u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ids = set(filter(None, (u.following or "").split(",")))
    sid = str(target_id)
    if sid in ids: ids.discard(sid); following = False
    else: ids.add(sid); following = True
    u.following = ",".join(ids)
    db.commit()
    return {"following": following, "user_id": target_id}

@app.get("/api/posts/following")
def following_feed(limit: int = 20, offset: int = 0, request: Request = None, db: Session = Depends(get_db)):
    u = get_optional_user(request, db) if request else None
    if not u: raise HTTPException(401, "Not authenticated")
    ids = [int(x) for x in (u.following or "").split(",") if x.strip().isdigit()]
    if not ids: return []
    posts = db.query(Post).filter(Post.author_id.in_(ids)).order_by(Post.created_at.desc()).offset(offset).limit(limit).all()
    return [fmt_post(p, u.id) for p in posts]

# ══════════════════════════════════════════════
# MEDIA UPLOAD
# ══════════════════════════════════════════════

@app.post("/api/upload")
async def upload_media(file: UploadFile = File(...), current_user: User = Depends(get_current_user)):
    content_type = file.content_type or ""
    if content_type.startswith("image/"):
        resource_type = "image"; max_size = 10 * 1024 * 1024
    elif content_type.startswith("video/"):
        resource_type = "video"; max_size = 100 * 1024 * 1024
    else:
        raise HTTPException(400, "Only images and videos are allowed")
    file_bytes = await file.read()
    if len(file_bytes) > max_size: raise HTTPException(400, f"File too large.")
    if len(file_bytes) == 0: raise HTTPException(400, "Empty file")
    result = await upload_to_cloudinary(file_bytes, file.filename or "upload", resource_type)
    return {"url": result["url"], "public_id": result["public_id"], "type": resource_type}

# ══════════════════════════════════════════════
# POSTS
# ══════════════════════════════════════════════

@app.get("/api/posts")
def get_posts(limit: int = 20, offset: int = 0, request: Request = None, db: Session = Depends(get_db)):
    u = get_optional_user(request, db) if request else None
    posts = db.query(Post).order_by(Post.created_at.desc()).offset(offset).limit(limit).all()
    return [fmt_post(p, u.id if u else None) for p in posts]

@app.post("/api/posts", status_code=201)
async def create_post(
    caption: str = Form(...), emoji: str = Form("✨"), tag: str = Form(""),
    media_url: str = Form(""), media_type: str = Form(""), media_public_id: str = Form(""),
    u: User = Depends(get_current_user), db: Session = Depends(get_db),
):
    if not caption.strip(): raise HTTPException(400, "Caption cannot be empty")
    if len(caption) > 500: raise HTTPException(400, "Caption too long (max 500 chars)")
    pts = 50 + len(caption) // 10
    if media_url: pts += 25
    post = Post(author_id=u.id, caption=caption.strip(), emoji=emoji or "✨",
                tag=tag or "", pts=pts, media_url=media_url or "",
                media_type=media_type or "", media_public_id=media_public_id or "")
    db.add(post)
    u.influence_score += pts
    update_tier(u)
    db.commit(); db.refresh(post)
    return fmt_post(post, u.id)

@app.post("/api/posts/{post_id}/like")
def toggle_like(post_id: int, u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    post = db.query(Post).filter(Post.id == post_id).first()
    if not post: raise HTTPException(404, "Post not found")
    existing = db.query(Like).filter(Like.user_id == u.id, Like.post_id == post_id).first()
    if existing:
        db.delete(existing); post.author.influence_score = max(0, post.author.influence_score - 5); liked = False
    else:
        db.add(Like(user_id=u.id, post_id=post_id)); post.author.influence_score += 5; liked = True
    update_tier(post.author)
    db.commit(); db.refresh(post)
    return {"liked": liked, "like_count": len(post.likes)}

@app.delete("/api/posts/{post_id}", status_code=204)
async def delete_post(post_id: int, u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    post = db.query(Post).filter(Post.id == post_id, Post.author_id == u.id).first()
    if not post: raise HTTPException(404, "Post not found")
    if post.media_public_id and post.media_type:
        await delete_from_cloudinary(post.media_public_id, post.media_type)
    db.delete(post); db.commit()

# ══════════════════════════════════════════════
# SPONSORS
# ══════════════════════════════════════════════

def _seed_sponsors_for_user(user_id: int, db):
    """Seed demo sponsors for MasonPorch account."""
    seed_list = [
        dict(company="Versace",       category="Luxury Fashion",   initials="VE", logo_color="rgba(255,215,0,.15)",  logo_text_color="#FFD700",      deal_summary="Brand ambassador · $8,500/mo",  status="active", platform="Via Synfluencer", notes="Miami Fashion Week campaign (seed)"),
        dict(company="Nike",          category="Sportswear",       initials="NK", logo_color="rgba(255,60,172,.12)", logo_text_color="var(--hot)",    deal_summary="Content creator · $4,200/mo",   status="active", platform="Via Synfluencer", notes="Footwear & apparel UGC, 4 posts/month (seed)"),
        dict(company="Revolve",       category="Fashion Retail",   initials="RV", logo_color="rgba(183,33,255,.12)", logo_text_color="#B721FF",       deal_summary="Affiliate partner · $2,800/mo", status="active", platform="Via Synfluencer", notes="Event coverage + product seeding (seed)"),
        dict(company="Red Bull",      category="Energy / Events",  initials="RB", logo_color="rgba(255,69,0,.12)",   logo_text_color="#FF4500",       deal_summary="Event sponsor · $3,600 flat",   status="active", platform="Direct",          notes="Run Club & hackathon sponsorship (seed)"),
        dict(company="Dior Beauty",   category="Beauty",           initials="DB", logo_color="rgba(200,180,255,.12)",logo_text_color="var(--lav)",    deal_summary="Brand gifting + $1,900/mo",     status="pend",   platform="Via Synfluencer", notes="Awaiting contract sign-off Q3 (seed)"),
        dict(company="Porsche Miami", category="Automotive",       initials="PM", logo_color="rgba(0,212,255,.12)",  logo_text_color="#00D4FF",       deal_summary="Event activation · $5,000 flat",status="active", platform="Direct",          notes="Exotic showcase car-meet activation (seed)"),
        dict(company="1 Hotel",       category="Hospitality",      initials="1H", logo_color="rgba(0,237,184,.12)",  logo_text_color="var(--mint)",   deal_summary="Hosted stay + $1,200/mo",       status="active", platform="Via Synfluencer", notes="South Beach rooftop events coverage (seed)"),
        dict(company="MIAMI Magazine",category="Media",            initials="MM", logo_color="rgba(255,209,102,.12)",logo_text_color="#FFD166",       deal_summary="Feature placement · $750/mo",   status="open",   platform="Direct",          notes="Quarterly editorial feature (seed)"),
        dict(company="FashionNova",   category="Fast Fashion",     initials="FN", logo_color="rgba(255,60,172,.12)", logo_text_color="var(--hot)",    deal_summary="Collab drops · $2,100/mo",      status="active", platform="Via Synfluencer", notes="Monthly drop collab TikTok + Instagram (seed)"),
        dict(company="Bumble BFF",    category="Tech / Social",    initials="BB", logo_color="rgba(255,215,0,.12)",  logo_text_color="#FFD700",       deal_summary="Campaign · $1,500 flat",        status="done",   platform="Via Synfluencer", notes="Miami launch event — completed (seed)"),
    ]
    # Remove old seeds
    db.query(Sponsor).filter(
        Sponsor.owner_id == user_id,
        Sponsor.notes.like("%(seed)%")
    ).delete(synchronize_session=False)
    for s in seed_list:
        db.add(Sponsor(owner_id=user_id, **s))
    db.commit()

@app.get("/api/sponsors")
def list_sponsors(u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    # Auto-seed demo sponsors for MasonPorch if they have none
    if u.email == "rimfinh@gmail.com" and db.query(Sponsor).filter(Sponsor.owner_id == u.id).count() == 0:
        try:
            _seed_sponsors_for_user(u.id, db)
        except Exception as e:
            print(f"[SEED SPONSORS] {e}")
    sponsors = db.query(Sponsor).filter(Sponsor.owner_id == u.id)\
                 .order_by(Sponsor.created_at.desc()).all()
    return [fmt_sponsor(s) for s in sponsors]

@app.post("/api/admin/seed-sponsors")
def seed_sponsors_endpoint(u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Force re-seed sponsors for MasonPorch. Can be called any time."""
    if u.email != "rimfinh@gmail.com" and not u.is_admin:
        raise HTTPException(status_code=403, detail="Not authorized")
    _seed_sponsors_for_user(u.id, db)
    return {"seeded": True, "count": 10}

@app.post("/api/sponsors", status_code=201)
def create_sponsor(req: SponsorCreate, u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not req.company.strip(): raise HTTPException(400, "Company name required")
    sp = Sponsor(
        owner_id=u.id, company=req.company.strip(), category=req.category or "",
        initials=(req.initials or req.company[:2]).upper(),
        logo_color=req.logo_color or "rgba(255,60,172,.1)",
        logo_text_color=req.logo_text_color or "var(--hot)",
        deal_summary=req.deal_summary or "", status=req.status or "new",
        platform=req.platform or "", notes=req.notes or "",
    )
    db.add(sp); db.commit(); db.refresh(sp)
    return fmt_sponsor(sp)

@app.patch("/api/sponsors/{sponsor_id}")
def update_sponsor(sponsor_id: int, req: SponsorUpdate, u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    sp = db.query(Sponsor).filter(Sponsor.id == sponsor_id, Sponsor.owner_id == u.id).first()
    if not sp: raise HTTPException(404, "Sponsor not found")
    for field, val in req.dict(exclude_none=True).items():
        setattr(sp, field, val)
    db.commit(); db.refresh(sp)
    return fmt_sponsor(sp)

@app.delete("/api/sponsors/{sponsor_id}", status_code=204)
def delete_sponsor(sponsor_id: int, u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    sp = db.query(Sponsor).filter(Sponsor.id == sponsor_id, Sponsor.owner_id == u.id).first()
    if not sp: raise HTTPException(404, "Sponsor not found")
    db.delete(sp); db.commit()

# ══════════════════════════════════════════════
# DM THREADS
# ══════════════════════════════════════════════

@app.get("/api/dms")
def list_threads(u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    threads = db.query(DMThread).filter(DMThread.owner_id == u.id)\
                .order_by(DMThread.updated_at.desc()).all()
    return [fmt_thread(t) for t in threads]

@app.post("/api/dms", status_code=201)
def create_thread(req: DMThreadCreate, u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not req.contact_name.strip(): raise HTTPException(400, "Contact name required")
    thread = DMThread(
        owner_id=u.id, contact_name=req.contact_name.strip(),
        platform=req.platform or "SF", platform_color=req.platform_color or "linear-gradient(135deg,var(--hot),#B721FF)",
        avatar_color=req.avatar_color or "rgba(255,60,172,.15)",
        avatar_text_color=req.avatar_text_color or "var(--hot)",
        initials=(req.initials or req.contact_name[:2]).upper(),
        last_preview=req.first_message[:80] if req.first_message else "",
        unread=False,
    )
    db.add(thread); db.commit(); db.refresh(thread)
    # Add opening message if provided
    if req.first_message and req.first_message.strip():
        msg = DMMessage(thread_id=thread.id, body=req.first_message.strip(), from_me=False)
        db.add(msg); db.commit()
    return fmt_thread(thread, include_messages=True)

@app.get("/api/dms/{thread_id}")
def get_thread(thread_id: int, u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread = db.query(DMThread).filter(DMThread.id == thread_id, DMThread.owner_id == u.id).first()
    if not thread: raise HTTPException(404, "Thread not found")
    # Mark as read
    if thread.unread:
        thread.unread = False; db.commit()
    return fmt_thread(thread, include_messages=True)

@app.post("/api/dms/{thread_id}/messages", status_code=201)
def send_message(thread_id: int, req: DMMessageCreate, u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread = db.query(DMThread).filter(DMThread.id == thread_id, DMThread.owner_id == u.id).first()
    if not thread: raise HTTPException(404, "Thread not found")
    if not req.body.strip(): raise HTTPException(400, "Message body required")
    msg = DMMessage(thread_id=thread_id, body=req.body.strip(), from_me=req.from_me if req.from_me is not None else True)
    db.add(msg)
    thread.last_preview = req.body.strip()[:80]
    thread.updated_at = datetime.utcnow()
    db.commit(); db.refresh(msg)
    return fmt_message(msg)

@app.delete("/api/dms/{thread_id}", status_code=204)
def delete_thread(thread_id: int, u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    thread = db.query(DMThread).filter(DMThread.id == thread_id, DMThread.owner_id == u.id).first()
    if not thread: raise HTTPException(404, "Thread not found")
    db.delete(thread); db.commit()

def require_admin(u: User = Depends(get_current_user)):
    if not u.is_admin:
        raise HTTPException(403, "Admin access required")
    return u

@app.get("/portal")
def portal(): return FileResponse("./portal.html")

# ── /feed — locked sneak-peek of the post-launch feed ───────────────
# FEED_ENABLED env flag controls public access. Default OFF — even
# logged-in users hit the coming-soon page until you flip the flag in
# Railway env. Admins always see the real feed for QA.
FEED_ENABLED = os.environ.get("FEED_ENABLED", "").lower() in ("1", "true", "yes")

@app.get("/feed")
def feed_page(request: Request, db: Session = Depends(get_db)):
    """Public route returns the locked coming-soon page. Admins always
    get the real /portal for QA. Once you set FEED_ENABLED=true,
    every logged-in user is sent through to /portal too."""
    user = get_optional_user(request, db)
    if user and user.is_admin:
        return FileResponse("./portal.html")
    if FEED_ENABLED and user:
        return FileResponse("./portal.html")
    return FileResponse("./feed.html")

@app.get("/feed.html")
def feed_html(): return FileResponse("./feed.html")

@app.get("/command")
def command_center(): return FileResponse("./command.html")

@app.get("/studio")
def studio(): return FileResponse("./studio.html")

@app.get("/command.js")
def command_js(): return FileResponse("./command.js", media_type="application/javascript")

@app.get("/studio.js")
def studio_js(): return FileResponse("./studio.js", media_type="application/javascript")

@app.get("/command.css")
def command_css(): return FileResponse("./command.css", media_type="text/css")

@app.get("/studio.css")
def studio_css(): return FileResponse("./studio.css", media_type="text/css")

# ── ADMIN: platform stats overview ──
@app.get("/api/leaderboard")
def leaderboard(limit: int = 100, db: Session = Depends(get_db)):
    """Public leaderboard  -  all users ordered by influence_score desc, zero-score users included."""
    # Use isnot(False) to include NULL rows (older accounts before is_active column was added)
    users = db.query(User).filter(User.is_active.isnot(False)).order_by(User.influence_score.desc()).limit(limit).all()
    return [
        {
            "id": u.id,
            "username": u.username,
            "display_name": u.display_name or u.username,
            "avatar_color": u.avatar_color or "#FF3CAC",
            "avatar_url": u.avatar_url or "",
            "tier": u.tier or "Scout",
            "influence_score": u.influence_score or 0,
            "initials": "".join(w[0].upper() for w in (u.display_name or u.username or "?").split()[:2])
        }
        for u in users
    ]

@app.get("/api/admin/stats")
def admin_stats(u: User = Depends(require_admin), db: Session = Depends(get_db)):
    total_users  = db.query(User).count()
    total_posts  = db.query(Post).count()
    total_likes  = db.query(Like).count()
    total_spons  = db.query(Sponsor).count()
    total_threads = db.query(DMThread).count()
    top_users = db.query(User).order_by(User.influence_score.desc()).limit(10).all()
    return {
        "total_users": total_users,
        "total_posts": total_posts,
        "total_likes": total_likes,
        "total_sponsors": total_spons,
        "total_threads": total_threads,
        "top_users": [{"id": u2.id, "display_name": u2.display_name or u2.username,
                       "email": u2.email, "tier": u2.tier,
                       "influence_score": u2.influence_score, "is_admin": u2.is_admin}
                      for u2 in top_users]
    }

# ── ADMIN: list all users ──
@app.get("/api/admin/users")
def admin_list_users(
    limit: int = 50, offset: int = 0,
    u: User = Depends(require_admin), db: Session = Depends(get_db)
):
    users = db.query(User).order_by(User.created_at.desc()).offset(offset).limit(limit).all()
    return [{"id": u2.id, "email": u2.email, "username": u2.username,
             "display_name": u2.display_name, "tier": u2.tier,
             "influence_score": u2.influence_score, "is_admin": u2.is_admin,
             "is_active": u2.is_active,
             "created_at": u2.created_at.isoformat() if u2.created_at else None}
            for u2 in users]

# ── ADMIN: grant/revoke admin ──
@app.post("/api/admin/users/{user_id}/admin")
def toggle_admin(user_id: int, u: User = Depends(require_admin), db: Session = Depends(get_db)):
    target = db.query(User).filter(User.id == user_id).first()
    if not target: raise HTTPException(404, "User not found")
    target.is_admin = not target.is_admin
    db.commit()
    return {"user_id": target.id, "is_admin": target.is_admin}

# ── ADMIN: suspend/unsuspend user ──
@app.post("/api/admin/users/{user_id}/suspend")
def toggle_suspend(user_id: int, u: User = Depends(require_admin), db: Session = Depends(get_db)):
    target = db.query(User).filter(User.id == user_id).first()
    if not target: raise HTTPException(404, "User not found")
    if target.email in ADMIN_EMAILS:
        raise HTTPException(400, "Cannot suspend an admin")
    target.is_active = not target.is_active
    db.commit()
    return {"user_id": target.id, "is_active": target.is_active}

# ── ADMIN: delete post ──
@app.delete("/api/admin/posts/{post_id}")
async def admin_delete_post(post_id: int, u: User = Depends(require_admin), db: Session = Depends(get_db)):
    post = db.query(Post).filter(Post.id == post_id).first()
    if not post: raise HTTPException(404, "Post not found")
    if post.media_public_id and post.media_type:
        await delete_from_cloudinary(post.media_public_id, post.media_type)
    db.delete(post); db.commit()
    return {"deleted": post_id}

# ── ADMIN: adjust influence score ──
@app.patch("/api/admin/users/{user_id}/score")
def admin_set_score(user_id: int, score: int, u: User = Depends(require_admin), db: Session = Depends(get_db)):
    target = db.query(User).filter(User.id == user_id).first()
    if not target: raise HTTPException(404, "User not found")
    target.influence_score = max(0, score)
    update_tier(target)
    db.commit()
    return {"user_id": target.id, "influence_score": target.influence_score, "tier": target.tier}

# ══════════════════════════════════════════════
# CRM  -  CONTACTS
# ══════════════════════════════════════════════

@app.get("/api/crm/contacts")
def list_contacts(
    stage: Optional[str] = None,
    priority: Optional[str] = None,
    q: Optional[str] = None,
    u: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(Contact).filter(Contact.owner_id == u.id)
    if stage:    query = query.filter(Contact.stage == stage)
    if priority: query = query.filter(Contact.priority == priority)
    if q:        query = query.filter(Contact.name.ilike(f"%{q}%") | Contact.company.ilike(f"%{q}%"))
    contacts = query.order_by(Contact.updated_at.desc()).all()
    return [fmt_contact(c) for c in contacts]

@app.post("/api/crm/contacts", status_code=201)
def create_contact(req: ContactCreate, u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not req.name.strip(): raise HTTPException(400, "Name required")
    c = Contact(
        owner_id=u.id, name=req.name.strip(), company=req.company or "",
        role=req.role or "", email=req.email or "", phone=req.phone or "",
        platform=req.platform or "SF", platform_color=req.platform_color or "linear-gradient(135deg,var(--hot),#B721FF)",
        avatar_color=req.avatar_color or "rgba(255,60,172,.15)",
        avatar_text=req.avatar_text or "var(--hot)",
        initials=(req.initials or req.name[:2]).upper(),
        stage=req.stage or "lead", deal_value=req.deal_value or "",
        deal_type=req.deal_type or "", follow_up_date=req.follow_up_date or "",
        priority=req.priority or "medium", tags=req.tags or "", notes=req.notes or "",
    )
    db.add(c)
    db.commit(); db.refresh(c)
    # Log creation activity
    act = ContactActivity(contact_id=c.id, type="note", body=f"Contact created")
    db.add(act); db.commit()
    return fmt_contact(c, include_detail=True)

@app.get("/api/crm/contacts/{contact_id}")
def get_contact(contact_id: int, u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    c = db.query(Contact).filter(Contact.id == contact_id, Contact.owner_id == u.id).first()
    if not c: raise HTTPException(404, "Contact not found")
    if c.unread:
        c.unread = False; db.commit()
    return fmt_contact(c, include_detail=True)

@app.patch("/api/crm/contacts/{contact_id}")
def update_contact(contact_id: int, req: ContactUpdate, u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    c = db.query(Contact).filter(Contact.id == contact_id, Contact.owner_id == u.id).first()
    if not c: raise HTTPException(404, "Contact not found")
    old_stage = c.stage
    for field, val in req.dict(exclude_none=True).items():
        setattr(c, field, val)
    # Log stage change
    if req.stage and req.stage != old_stage:
        act = ContactActivity(contact_id=c.id, type="stage_change",
                              body=f"Stage changed: {old_stage} → {req.stage}")
        db.add(act)
    c.updated_at = datetime.utcnow()
    db.commit(); db.refresh(c)
    return fmt_contact(c)

@app.delete("/api/crm/contacts/{contact_id}", status_code=204)
def delete_contact(contact_id: int, u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    c = db.query(Contact).filter(Contact.id == contact_id, Contact.owner_id == u.id).first()
    if not c: raise HTTPException(404, "Contact not found")
    db.delete(c); db.commit()

# ── MESSAGES ──
@app.post("/api/crm/contacts/{contact_id}/messages", status_code=201)
def send_contact_message(contact_id: int, req: ContactMessageCreate, u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    c = db.query(Contact).filter(Contact.id == contact_id, Contact.owner_id == u.id).first()
    if not c: raise HTTPException(404, "Contact not found")
    if not req.body.strip(): raise HTTPException(400, "Message required")
    msg = ContactMessage(contact_id=contact_id, body=req.body.strip(), from_me=req.from_me if req.from_me is not None else True)
    db.add(msg)
    # Log activity
    act = ContactActivity(contact_id=contact_id, type="message",
                          body=f"{'Sent' if req.from_me else 'Received'}: {req.body.strip()[:80]}")
    db.add(act)
    c.updated_at = datetime.utcnow()
    db.commit(); db.refresh(msg)
    return fmt_contact_msg(msg)

# ── ACTIVITIES ──
@app.post("/api/crm/contacts/{contact_id}/activities", status_code=201)
def add_activity(contact_id: int, req: ActivityCreate, u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    c = db.query(Contact).filter(Contact.id == contact_id, Contact.owner_id == u.id).first()
    if not c: raise HTTPException(404, "Contact not found")
    act = ContactActivity(contact_id=contact_id, type=req.type or "note", body=req.body.strip())
    db.add(act)
    c.updated_at = datetime.utcnow()
    db.commit(); db.refresh(act)
    return fmt_activity(act)

# ── PIPELINE STATS ──
@app.get("/api/crm/stats")
def crm_stats(u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    contacts = db.query(Contact).filter(Contact.owner_id == u.id).all()
    stages = {}
    for c in contacts:
        stages[c.stage] = stages.get(c.stage, 0) + 1
    total_unread = sum(1 for c in contacts if c.unread)
    # Follow-ups due today or in the past
    from datetime import date
    today_str = date.today().isoformat()
    follow_ups_due = sum(1 for c in contacts if c.follow_up_date and c.follow_up_date <= today_str)
    return {
        "total": len(contacts),
        "stages": stages,
        "unread": total_unread,
        "follow_ups_due": follow_ups_due,
        "contacted": stages.get("contacted", 0),
    }

# ══════════════════════════════════════════════
# LIVE STREAMING  -  MUX INTEGRATION
# ══════════════════════════════════════════════

from fastapi import WebSocket, WebSocketDisconnect
import json, base64

MUX_TOKEN_ID     = os.environ.get("MUX_TOKEN_ID",     "f528d9ac-95f5-4acd-94fc-e344abb63fe0")
MUX_TOKEN_SECRET = os.environ.get("MUX_TOKEN_SECRET", "i/Z99YZvjZsqqk5noTT0PqCg6W6T5MhyjxV3h0N6I1PV92DNcpUFER7PBWpUkm6xM6/aRGf8JqF")
MUX_API_BASE     = "https://api.mux.com"

def mux_auth_header() -> str:
    creds = base64.b64encode(f"{MUX_TOKEN_ID}:{MUX_TOKEN_SECRET}".encode()).decode()
    return f"Basic {creds}"

class LiveStream(Base):
    __tablename__ = "syn_live_streams"
    id             = Column(Integer, primary_key=True, index=True)
    owner_id       = Column(Integer, ForeignKey("syn_users.id"), nullable=False)
    mux_stream_id  = Column(String(120), nullable=False)
    mux_playback_id = Column(String(120), default="")
    stream_key     = Column(String(200), default="")
    rtmp_url       = Column(String(200), default="rtmps://global-live.mux.com:443/app")
    title          = Column(String(200), default="")
    is_live        = Column(Boolean, default=False)
    viewer_count   = Column(Integer, default=0)
    created_at     = Column(DateTime(timezone=True), server_default=func.now())
    ended_at       = Column(DateTime(timezone=True), nullable=True)

def fmt_stream(s: LiveStream, owner: User = None) -> dict:
    dn = owner.display_name or owner.username if owner else "Unknown"
    initials = "".join(w[0].upper() for w in dn.split()[:2]) if owner else "??"
    return {
        "id": s.id,
        "mux_stream_id": s.mux_stream_id,
        "mux_playback_id": s.mux_playback_id,
        "playback_url": f"https://stream.mux.com/{s.mux_playback_id}.m3u8" if s.mux_playback_id else "",
        "thumbnail_url": f"https://image.mux.com/{s.mux_playback_id}/thumbnail.jpg?time=0" if s.mux_playback_id else "",
        "stream_key": s.stream_key,
        "rtmp_url": s.rtmp_url,
        "title": s.title,
        "is_live": s.is_live,
        "viewer_count": s.viewer_count,
        "owner_id": s.owner_id,
        "owner_name": dn,
        "owner_initials": initials,
        "owner_color": owner.avatar_color if owner else "#FF3CAC",
        "owner_tier": owner.tier if owner else "Scout",
        "created_at": s.created_at.isoformat() if s.created_at else None,
    }

# ── WebSocket connection manager ──
class LiveConnectionManager:
    def __init__(self):
        # stream_id -> list of websockets
        self.rooms: dict[int, list[WebSocket]] = {}

    async def connect(self, stream_id: int, ws: WebSocket):
        await ws.accept()
        if stream_id not in self.rooms:
            self.rooms[stream_id] = []
        self.rooms[stream_id].append(ws)

    def disconnect(self, stream_id: int, ws: WebSocket):
        if stream_id in self.rooms:
            self.rooms[stream_id] = [w for w in self.rooms[stream_id] if w != ws]

    async def broadcast(self, stream_id: int, message: dict):
        if stream_id not in self.rooms:
            return
        dead = []
        for ws in self.rooms[stream_id]:
            try:
                await ws.send_json(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(stream_id, ws)

    def viewer_count(self, stream_id: int) -> int:
        return len(self.rooms.get(stream_id, []))

live_manager = LiveConnectionManager()

# ── Start a live stream ──
@app.post("/api/live/start", status_code=201)
async def start_live_stream(
    title: str = "",
    u: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # Check if user already has an active stream
    existing = db.query(LiveStream).filter(
        LiveStream.owner_id == u.id,
        LiveStream.is_live == True
    ).first()
    if existing:
        return fmt_stream(existing, u)

    # Create stream on Mux
    async with httpx.AsyncClient(timeout=15.0) as client:
        r = await client.post(
            f"{MUX_API_BASE}/video/v1/live-streams",
            headers={"Authorization": mux_auth_header(), "Content-Type": "application/json"},
            json={
                "playback_policy": ["public"],
                "new_asset_settings": {"playback_policy": ["public"]},
                "latency_mode": "low",
                "reconnect_window": 60,
            }
        )
        if r.status_code not in (200, 201):
            raise HTTPException(502, f"Mux error: {r.text[:200]}")
        data = r.json()["data"]

    stream = LiveStream(
        owner_id=u.id,
        mux_stream_id=data["id"],
        mux_playback_id=data["playback_ids"][0]["id"] if data.get("playback_ids") else "",
        stream_key=data.get("stream_key", ""),
        rtmp_url="rtmps://global-live.mux.com:443/app",
        title=title or f"{u.display_name or u.username}'s Live",
        is_live=True,
    )
    db.add(stream)
    u.influence_score += 100
    update_tier(u)
    db.commit()
    db.refresh(stream)
    return fmt_stream(stream, u)

# ── End a live stream ──
@app.post("/api/live/{stream_id}/end")
async def end_live_stream(
    stream_id: int,
    u: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    stream = db.query(LiveStream).filter(
        LiveStream.id == stream_id,
        LiveStream.owner_id == u.id
    ).first()
    if not stream:
        raise HTTPException(404, "Stream not found")

    # Tell Mux to end the stream
    async with httpx.AsyncClient(timeout=10.0) as client:
        await client.put(
            f"{MUX_API_BASE}/video/v1/live-streams/{stream.mux_stream_id}/complete",
            headers={"Authorization": mux_auth_header()}
        )

    stream.is_live = False
    stream.ended_at = datetime.utcnow()
    db.commit()

    # Notify all viewers
    await live_manager.broadcast(stream_id, {"type": "stream_ended"})
    return {"ended": True}

# ── Get all active streams ──
@app.get("/api/live/active")
def get_active_streams(db: Session = Depends(get_db)):
    streams = db.query(LiveStream).filter(LiveStream.is_live == True)\
                .order_by(LiveStream.created_at.desc()).all()
    result = []
    for s in streams:
        owner = db.query(User).filter(User.id == s.owner_id).first()
        d = fmt_stream(s, owner)
        d["viewer_count"] = live_manager.viewer_count(s.id)
        result.append(d)
    return result

# ── Get a single stream's info ──
@app.get("/api/live/{stream_id}")
def get_stream(stream_id: int, db: Session = Depends(get_db)):
    stream = db.query(LiveStream).filter(LiveStream.id == stream_id).first()
    if not stream:
        raise HTTPException(404, "Stream not found")
    owner = db.query(User).filter(User.id == stream.owner_id).first()
    d = fmt_stream(stream, owner)
    d["viewer_count"] = live_manager.viewer_count(stream_id)
    return d

# ── WebSocket for real-time comments & reactions ──
@app.websocket("/ws/live/{stream_id}")
async def live_websocket(stream_id: int, ws: WebSocket, db: Session = Depends(get_db)):
    stream = db.query(LiveStream).filter(LiveStream.id == stream_id).first()
    if not stream:
        await ws.close(code=4004)
        return

    await live_manager.connect(stream_id, ws)

    # Broadcast updated viewer count
    count = live_manager.viewer_count(stream_id)
    await live_manager.broadcast(stream_id, {"type": "viewer_count", "count": count})

    try:
        while True:
            raw = await ws.receive_text()
            try:
                msg = json.loads(raw)
            except Exception:
                continue

            msg_type = msg.get("type")

            if msg_type == "comment":
                await live_manager.broadcast(stream_id, {
                    "type": "comment",
                    "name": msg.get("name", "Anonymous"),
                    "text": str(msg.get("text", ""))[:200],
                    "color": msg.get("color", "#FF3CAC"),
                })

            elif msg_type == "reaction":
                await live_manager.broadcast(stream_id, {
                    "type": "reaction",
                    "emoji": msg.get("emoji", "🔥"),
                })

            elif msg_type == "ping":
                await ws.send_json({"type": "pong"})

    except WebSocketDisconnect:
        live_manager.disconnect(stream_id, ws)
        count = live_manager.viewer_count(stream_id)
        await live_manager.broadcast(stream_id, {"type": "viewer_count", "count": count})


@app.post("/api/me/avatar")
async def upload_avatar(file: UploadFile = File(...), u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    import base64
    content_type = file.content_type or "image/jpeg"
    if not content_type.startswith("image/"): raise HTTPException(400, "Images only")
    file_bytes = await file.read()
    if len(file_bytes) == 0: raise HTTPException(400, "Empty file")
    if len(file_bytes) > 10 * 1024 * 1024: raise HTTPException(400, "Image too large (max 10MB)")

    # Try Cloudinary first; fall back to base64 data URL if not configured or fails
    avatar_url = ""
    if CLOUDINARY_CLOUD and CLOUDINARY_KEY and CLOUDINARY_SECRET:
        try:
            result = await upload_to_cloudinary(file_bytes, file.filename or "avatar", "image")
            avatar_url = result.get("url", "")
        except Exception as e:
            print(f"[AVATAR] Cloudinary failed: {e}")

    if not avatar_url:
        b64 = base64.b64encode(file_bytes).decode("utf-8")
        avatar_url = f"data:{content_type};base64,{b64}"

    u.avatar_url = avatar_url
    db.commit()
    return {"avatar_url": u.avatar_url}


@app.get("/api/users/search")
def search_users(q: str = "", u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Search platform users by username or display name  -  used for CRM Name autocomplete and DMs."""
    if not q or len(q.strip()) < 1:
        return []
    like = f"%{q.strip().lower()}%"
    rows = db.query(User).filter(
        User.is_active == True,
        User.id != u.id,
        (User.username.ilike(like) | User.display_name.ilike(like))
    ).limit(15).all()
    return [
        {"id": r.id, "username": r.username,
         "display_name": r.display_name or r.username,
         "avatar_color": r.avatar_color or "linear-gradient(135deg,#FF3CAC,#B721FF)",
         "avatar_url":   r.avatar_url or "",
         "tier":         r.tier or "",
         "email":        r.email}
        for r in rows
    ]

@app.get("/api/users/{username}")
def get_user_profile(username: str, request: Request = None, db: Session = Depends(get_db)):
    viewer = get_optional_user(request, db) if request else None
    u = db.query(User).filter(User.username == username.lower()).first()
    if not u: raise HTTPException(404, "User not found")
    # Follower count = users who have this user's id in their following list
    follower_count = db.query(User).filter(User.following.contains(str(u.id))).count()
    following_ids = [x for x in (u.following or "").split(",") if x.strip().isdigit()]
    following_count = len(following_ids)
    posts = db.query(Post).filter(Post.author_id == u.id).order_by(Post.created_at.desc()).limit(30).all()
    is_following = viewer and str(u.id) in (viewer.following or "").split(",")
    # Parse links from user meta (stored as JSON in bio_links field or fallback to empty)
    links = []
    try:
        import json
        if u.bio_links: links = json.loads(u.bio_links)
    except: pass
    return {
        "user_id": u.id, "id": u.id, "username": u.username, "display_name": u.display_name,
        "avatar_color": u.avatar_color, "avatar_url": u.avatar_url or "",
        "tier": u.tier, "influence_score": u.influence_score,
        "bio": u.bio or "", "age": u.age or 0, "interests": u.interests or "",
        "follower_count": follower_count, "following_count": following_count,
        "post_count": len(posts), "is_following": bool(is_following),
        "links": links,
        "posts": [fmt_post(p, viewer.id if viewer else None) for p in posts],
    }

@app.get("/u/{username}")
def user_profile_page(username: str):
    return FileResponse("./profile.html")

@app.get("/profile.html")
def profile_html(): return FileResponse("./profile.html")


# ── Mux webhook (stream goes active/idle) ──
@app.post("/api/live/webhook")
async def mux_webhook(request: Request, db: Session = Depends(get_db)):
    body = await request.json()
    event_type = body.get("type", "")
    data = body.get("data", {})
    mux_stream_id = data.get("id", "")

    stream = db.query(LiveStream).filter(LiveStream.mux_stream_id == mux_stream_id).first()
    if not stream:
        return {"ok": True}

    if event_type == "video.live_stream.active":
        stream.is_live = True
        db.commit()
        await live_manager.broadcast(stream.id, {"type": "stream_active"})

    elif event_type in ("video.live_stream.idle", "video.live_stream.disconnected"):
        stream.is_live = False
        stream.ended_at = datetime.utcnow()
        db.commit()
        await live_manager.broadcast(stream.id, {"type": "stream_ended"})

    return {"ok": True}
