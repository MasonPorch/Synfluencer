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
    tier            = Column(String(50),  default="Scout")
    influence_score = Column(Integer,     default=0)
    is_active       = Column(Boolean,     default=True)
    is_admin        = Column(Boolean,     default=False)
    created_at      = Column(DateTime(timezone=True), server_default=func.now())
    posts     = relationship("Post",    back_populates="author",   cascade="all, delete-orphan")
    likes     = relationship("Like",    back_populates="user",     cascade="all, delete-orphan")
    sponsors  = relationship("Sponsor", back_populates="owner",    cascade="all, delete-orphan")
    threads   = relationship("DMThread",back_populates="owner",    cascade="all, delete-orphan")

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

# ══════════════════════════════════════════════
# SCHEMAS
# ══════════════════════════════════════════════

class RegisterReq(BaseModel):
    email:        EmailStr
    username:     str
    display_name: Optional[str] = ""
    password:     str

class LoginReq(BaseModel):
    email:    EmailStr
    password: str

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
    )
    db.add(user); db.commit(); db.refresh(user)
    ensure_admin(user, db)
    return {"access_token": make_token(user.id), "user_id": user.id,
            "username": user.username, "display_name": user.display_name,
            "avatar_color": user.avatar_color, "tier": user.tier,
            "influence_score": 0, "is_admin": user.is_admin}

@app.post("/api/login")
def login(req: LoginReq, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == req.email.lower()).first()
    if not user or not verify_pw(req.password, user.hashed_pw): raise HTTPException(401, "Invalid email or password")
    if not user.is_active: raise HTTPException(403, "Account suspended")
    ensure_admin(user, db)
    return {"access_token": make_token(user.id), "user_id": user.id,
            "username": user.username, "display_name": user.display_name,
            "avatar_color": user.avatar_color, "tier": user.tier,
            "influence_score": user.influence_score, "is_admin": user.is_admin}

@app.get("/api/me")
def me(u: User = Depends(get_current_user)):
    return {"user_id": u.id, "username": u.username, "display_name": u.display_name,
            "avatar_color": u.avatar_color, "tier": u.tier,
            "influence_score": u.influence_score, "bio": u.bio, "is_admin": u.is_admin}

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

