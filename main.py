"""
Synfluencer Backend
- User auth (JWT)
- Posts with photo/video media via Cloudinary
- Likes, feed, delete
- Sponsors (user-owned deals)
- DMs (per-user message threads)
"""
from fastapi import FastAPI, Depends, HTTPException, Request, UploadFile, File, Form
from fastapi.responses import FileResponse, JSONResponse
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

engine       = create_engine(DATABASE_URL, pool_pre_ping=True, pool_size=5, max_overflow=10)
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
    """CRM contact — a brand, agent, or person the influencer manages."""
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
# ADMIN EMAILS — auto-granted on login/register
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

pwd_ctx = CryptContext(schemes=["bcrypt"], deprecated="auto")

def hash_pw(pw): return pwd_ctx.hash(pw[:72])
def verify_pw(plain, hashed): return pwd_ctx.verify(plain[:72], hashed)
def make_token(uid):
    exp = datetime.utcnow() + timedelta(minutes=TOKEN_EXPIRE)
    return jwt.encode({"sub": str(uid), "exp": exp}, SECRET_KEY, algorithm=ALGORITHM)

def get_current_user(request: Request, db: Session = Depends(get_db)):
    token = request.headers.get("Authorization", "").replace("Bearer ", "")
    if not token: raise HTTPException(401, "Not authenticated")
    try:
        uid = int(jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])["sub"])
    except: raise HTTPException(401, "Invalid token")
    user = db.query(User).filter(User.id == uid, User.is_active == True).first()
    if not user: raise HTTPException(401, "User not found")
    return user

def get_optional_user(request: Request, db: Session = Depends(get_db)):
    try: return get_current_user(request, db)
    except: return None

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
# APP
# ══════════════════════════════════════════════

app = FastAPI(title="Synfluencer", docs_url=None, redoc_url=None)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

@app.on_event("startup")
def startup():
    # Create any brand-new tables
    Base.metadata.create_all(bind=engine)

    # ── SAFE COLUMN MIGRATIONS ──
    # ADD COLUMN IF NOT EXISTS is idempotent — safe every boot.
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

# ── STATIC ──
@app.get("/")
def home(): return FileResponse("/app/synfluencer.html")

@app.get("/logo.svg")
def logo_svg(): return FileResponse("/app/logo.svg", media_type="image/svg+xml")

@app.get("/logo.jpg")
def logo_jpg(): return FileResponse("/app/logo.jpg", media_type="image/jpeg")

@app.get("/logo.gif")
def logo_gif(): return FileResponse("/app/logo.gif", media_type="image/gif")

@app.get("/synfluencer.css")
def synf_css(): return FileResponse("/app/synfluencer.css", media_type="text/css")

@app.get("/synfluencer.js")
def synf_js(): return FileResponse("/app/synfluencer.js", media_type="application/javascript")

@app.get("/health")
def health(): return {"status": "ok"}

# ══════════════════════════════════════════════
# AUTH
# ══════════════════════════════════════════════

@app.post("/api/register", status_code=201)
def register(req: RegisterReq, db: Session = Depends(get_db)):
    if len(req.password) < 6: raise HTTPException(400, "Password must be at least 6 characters")
    if len(req.username) < 2: raise HTTPException(400, "Username must be at least 2 characters")
    if db.query(User).filter(User.email == req.email.lower()).first(): raise HTTPException(409, "Email already registered")
    if db.query(User).filter(User.username == req.username.lower()).first(): raise HTTPException(409, "Username already taken")
    colors = ["#FF3CAC","#C8B4FF","#00F5C4","#FFD700","#4a9eff","#ff5f2e"]
    user = User(
        email=req.email.lower(), username=req.username.lower(),
        display_name=req.display_name or req.username,
        hashed_pw=hash_pw(req.password),
        avatar_color=colors[hash(req.email) % len(colors)],
        age=req.age or 0,
        bio=req.bio or "",
        interests=req.interests or "",
    )
    db.add(user); db.commit(); db.refresh(user)
    ensure_admin(user, db)
    return {"access_token": make_token(user.id), "user_id": user.id, "id": user.id,
            "username": user.username, "display_name": user.display_name,
            "avatar_color": user.avatar_color, "tier": user.tier,
            "influence_score": 0, "is_admin": user.is_admin}

@app.post("/api/login")
def login(req: LoginReq, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == req.email.lower()).first()
    if not user or not verify_pw(req.password, user.hashed_pw): raise HTTPException(401, "Invalid email or password")
    if not user.is_active: raise HTTPException(403, "Account suspended")
    ensure_admin(user, db)
    return {"access_token": make_token(user.id), "user_id": user.id, "id": user.id,
            "username": user.username, "display_name": user.display_name,
            "avatar_color": user.avatar_color, "tier": user.tier,
            "influence_score": user.influence_score, "is_admin": user.is_admin}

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
d
- User auth (JWT)
- Posts with photo/video media via Cloudinary
- Likes, feed, delete
- Sponsors (user-owned deals)
- DMs (per-user message threads)
"""
from fastapi import FastAPI, Depends, HTTPException, Request, UploadFile, File, Form
from fastapi.responses import FileResponse, JSONResponse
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

engine       = create_engine(DATABASE_URL, pool_pre_ping=True, pool_size=5, max_overflow=10)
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
    """CRM contact — a brand, agent, or person the influencer manages."""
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
# ADMIN EMAILS — auto-granted on login/register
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

pwd_ctx = CryptContext(schemes=["bcrypt"], deprecated="auto")

def hash_pw(pw): return pwd_ctx.hash(pw[:72])
def verify_pw(plain, hashed): return pwd_ctx.verify(plain[:72], hashed)
def make_token(uid):
    exp = datetime.utcnow() + timedelta(minutes=TOKEN_EXPIRE)
    return jwt.encode({"sub": str(uid), "exp": exp}, SECRET_KEY, algorithm=ALGORITHM)

def get_current_user(request: Request, db: Session = Depends(get_db)):
    token = request.headers.get("Authorization", "").replace("Bearer ", "")
    if not token: raise HTTPException(401, "Not authenticated")
    try:
        uid = int(jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])["sub"])
    except: raise HTTPException(401, "Invalid token")
    user = db.query(User).filter(User.id == uid, User.is_active == True).first()
    if not user: raise HTTPException(401, "User not found")
    return user

def get_optional_user(request: Request, db: Session = Depends(get_db)):
    try: return get_current_user(request, db)
    except: return None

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
# APP
# ══════════════════════════════════════════════

app = FastAPI(title="Synfluencer", docs_url=None, redoc_url=None)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

@app.on_event("startup")
def startup():
    # Create any brand-new tables
    Base.metadata.create_all(bind=engine)

    # ── SAFE COLUMN MIGRATIONS ──
    # ADD COLUMN IF NOT EXISTS is idempotent — safe every boot.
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

# ── STATIC ──
@app.get("/")
def home(): return FileResponse("/app/synfluencer.html")

@app.get("/logo.svg")
def logo_svg(): return FileResponse("/app/logo.svg", media_type="image/svg+xml")

@app.get("/logo.jpg")
def logo_jpg(): return FileResponse("/app/logo.jpg", media_type="image/jpeg")

@app.get("/logo.gif")
def logo_gif(): return FileResponse("/app/logo.gif", media_type="image/gif")

@app.get("/synfluencer.css")
def synf_css(): return FileResponse("/app/synfluencer.css", media_type="text/css")

@app.get("/synfluencer.js")
def synf_js(): return FileResponse("/app/synfluencer.js", media_type="application/javascript")

@app.get("/health")
def health(): return {"status": "ok"}

# ══════════════════════════════════════════════
# AUTH
# ══════════════════════════════════════════════

@app.post("/api/register", status_code=201)
def register(req: RegisterReq, db: Session = Depends(get_db)):
    if len(req.password) < 6: raise HTTPException(400, "Password must be at least 6 characters")
    if len(req.username) < 2: raise HTTPException(400, "Username must be at least 2 characters")
    if db.query(User).filter(User.email == req.email.lower()).first(): raise HTTPException(409, "Email already registered")
    if db.query(User).filter(User.username == req.username.lower()).first(): raise HTTPException(409, "Username already taken")
    colors = ["#FF3CAC","#C8B4FF","#00F5C4","#FFD700","#4a9eff","#ff5f2e"]
    user = User(
        email=req.email.lower(), username=req.username.lower(),
        display_name=req.display_name or req.username,
        hashed_pw=hash_pw(req.password),
        avatar_color=colors[hash(req.email) % len(colors)],
        age=req.age or 0,
        bio=req.bio or "",
        interests=req.interests or "",
    )
    db.add(user); db.commit(); db.refresh(user)
    ensure_admin(user, db)
    return {"access_token": make_token(user.id), "user_id": user.id, "id": user.id,
            "username": user.username, "display_name": user.display_name,
            "avatar_color": user.avatar_color, "tier": user.tier,
            "influence_score": 0, "is_admin": user.is_admin}

@app.post("/api/login")
def login(req: LoginReq, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == req.email.lower()).first()
    if not user or not verify_pw(req.password, user.hashed_pw): raise HTTPException(401, "Invalid email or password")
    if not user.is_active: raise HTTPException(403, "Account suspended")
    ensure_admin(user, db)
    return {"access_token": make_token(user.id), "user_id": user.id, "id": user.id,
            "username": user.username, "display_name": user.display_name,
            "avatar_color": user.avatar_color, "tier": user.tier,
            "influence_score": user.influence_score, "is_admin": user.is_admin}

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

@app.get("/api/sponsors")
def list_sponsors(u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    sponsors = db.query(Sponsor).filter(Sponsor.owner_id == u.id)\
                 .order_by(Sponsor.created_at.desc()).all()
    return [fmt_sponsor(s) for s in sponsors]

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
def portal(): return FileResponse("/app/portal.html")

@app.get("/command")
def command_center(): return FileResponse("/app/command.html")

@app.get("/studio")
def studio(): return FileResponse("/app/studio.html")

@app.get("/command.js")
def command_js(): return FileResponse("/app/command.js", media_type="application/javascript")

@app.get("/studio.js")
def studio_js(): return FileResponse("/app/studio.js", media_type="application/javascript")

@app.get("/command.css")
def command_css(): return FileResponse("/app/command.css", media_type="text/css")

@app.get("/studio.css")
def studio_css(): return FileResponse("/app/studio.css", media_type="text/css")

# ── ADMIN: platform stats overview ──
@app.get("/api/leaderboard")
def leaderboard(limit: int = 100, db: Session = Depends(get_db)):
    """Public leaderboard — all users ordered by influence_score desc, zero-score users included."""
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
# CRM — CONTACTS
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
# LIVE STREAMING — MUX INTEGRATION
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
    """Search platform users by username or display name — used for CRM Name autocomplete and DMs."""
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
    return FileResponse("/app/profile.html")

@app.get("/profile.html")
def profile_html(): return FileResponse("/app/profile.html")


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
