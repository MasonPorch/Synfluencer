"""
Synfluencer Backend
- User auth (JWT)
- Posts with photo/video media via Cloudinary
- Likes, feed, delete
"""
from fastapi import FastAPI, Depends, HTTPException, Request, UploadFile, File, Form
from fastapi.responses import FileResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import create_engine, Column, Integer, String, Boolean, DateTime, Text, ForeignKey
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, Session, relationship
from sqlalchemy.sql import func
from pydantic import BaseModel, EmailStr
from passlib.context import CryptContext
from jose import jwt, JWTError
from datetime import datetime, timedelta
from typing import Optional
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

# ── MODELS ──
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
    created_at      = Column(DateTime(timezone=True), server_default=func.now())
    posts = relationship("Post", back_populates="author", cascade="all, delete-orphan")
    likes = relationship("Like", back_populates="user",   cascade="all, delete-orphan")

class Post(Base):
    __tablename__ = "syn_posts"
    id           = Column(Integer, primary_key=True, index=True)
    author_id    = Column(Integer, ForeignKey("syn_users.id"), nullable=False)
    caption      = Column(Text, nullable=False)
    emoji        = Column(String(10), default="✨")
    tag          = Column(String(80),  default="")
    pts          = Column(Integer, default=50)
    # Media
    media_url    = Column(Text, default="")       # Cloudinary URL
    media_type   = Column(String(20), default="") # "image" | "video" | ""
    media_public_id = Column(Text, default="")    # Cloudinary public_id for deletion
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

# ── SCHEMAS ──
class RegisterReq(BaseModel):
    email:        EmailStr
    username:     str
    display_name: Optional[str] = ""
    password:     str

class LoginReq(BaseModel):
    email:    EmailStr
    password: str

# ── AUTH HELPERS ──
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

# ── CLOUDINARY UPLOAD ──
async def upload_to_cloudinary(file_bytes: bytes, filename: str, resource_type: str) -> dict:
    """Upload file to Cloudinary and return url + public_id."""
    if not CLOUDINARY_CLOUD or not CLOUDINARY_KEY or not CLOUDINARY_SECRET:
        raise HTTPException(502, "Media storage not configured")

    import hashlib, hmac, time
    timestamp = str(int(time.time()))
    # Build signature
    params = f"timestamp={timestamp}"
    sig = hmac.new(CLOUDINARY_SECRET.encode(), params.encode(), hashlib.sha1).hexdigest()

    url = f"https://api.cloudinary.com/v1_1/{CLOUDINARY_CLOUD}/{resource_type}/upload"

    async with httpx.AsyncClient(timeout=30.0) as client:
        r = await client.post(url, data={
            "api_key": CLOUDINARY_KEY,
            "timestamp": timestamp,
            "signature": sig,
        }, files={"file": (filename, file_bytes)})

        if r.status_code != 200:
            print(f"[CLOUDINARY ERROR] {r.text[:300]}")
            raise HTTPException(502, "Media upload failed")

        data = r.json()
        return {
            "url": data.get("secure_url", ""),
            "public_id": data.get("public_id", ""),
        }

async def delete_from_cloudinary(public_id: str, resource_type: str):
    if not public_id or not CLOUDINARY_CLOUD: return
    import hashlib, hmac, time
    timestamp = str(int(time.time()))
    params = f"public_id={public_id}&timestamp={timestamp}"
    sig = hmac.new(CLOUDINARY_SECRET.encode(), params.encode(), hashlib.sha1).hexdigest()
    url = f"https://api.cloudinary.com/v1_1/{CLOUDINARY_CLOUD}/{resource_type}/destroy"
    async with httpx.AsyncClient(timeout=10.0) as client:
        await client.post(url, data={
            "public_id": public_id,
            "api_key": CLOUDINARY_KEY,
            "timestamp": timestamp,
            "signature": sig,
        })

# ── POST FORMATTER ──
def fmt_post(post: Post, uid=None) -> dict:
    liked = uid and any(l.user_id == uid for l in post.likes)
    d = post.created_at.replace(tzinfo=None)
    s = (datetime.utcnow() - d).total_seconds()
    time_ago = f"{int(s//60)}m ago" if s < 3600 else f"{int(s//3600)}h ago" if s < 86400 else f"{int(s//86400)}d ago"
    dn = post.author.display_name or post.author.username
    initials = "".join(w[0].upper() for w in dn.split()[:2])
    return {
        "id": post.id,
        "caption": post.caption,
        "emoji": post.emoji,
        "tag": post.tag,
        "pts": post.pts,
        "media_url": post.media_url or "",
        "media_type": post.media_type or "",
        "like_count": len(post.likes),
        "liked": bool(liked),
        "time_ago": time_ago,
        "author": {
            "id": post.author.id,
            "username": post.author.username,
            "display_name": dn,
            "avatar_color": post.author.avatar_color,
            "tier": post.author.tier,
            "initials": initials,
        }
    }

# ── APP ──
app = FastAPI(title="Synfluencer", docs_url=None, redoc_url=None)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

@app.on_event("startup")
def startup():
    Base.metadata.create_all(bind=engine)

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

# ── AUTH ──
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
    return {"access_token": make_token(user.id), "user_id": user.id,
            "username": user.username, "display_name": user.display_name,
            "avatar_color": user.avatar_color, "tier": user.tier, "influence_score": 0}

@app.post("/api/login")
def login(req: LoginReq, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == req.email.lower()).first()
    if not user or not verify_pw(req.password, user.hashed_pw): raise HTTPException(401, "Invalid email or password")
    if not user.is_active: raise HTTPException(403, "Account suspended")
    return {"access_token": make_token(user.id), "user_id": user.id,
            "username": user.username, "display_name": user.display_name,
            "avatar_color": user.avatar_color, "tier": user.tier,
            "influence_score": user.influence_score}

@app.get("/api/me")
def me(u: User = Depends(get_current_user)):
    return {"user_id": u.id, "username": u.username, "display_name": u.display_name,
            "avatar_color": u.avatar_color, "tier": u.tier,
            "influence_score": u.influence_score, "bio": u.bio}

# ── MEDIA UPLOAD ──
@app.post("/api/upload")
async def upload_media(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    """Upload a photo or video to Cloudinary. Returns url + public_id."""
    # Validate file type
    content_type = file.content_type or ""
    if content_type.startswith("image/"):
        resource_type = "image"
        max_size = 10 * 1024 * 1024  # 10MB
    elif content_type.startswith("video/"):
        resource_type = "video"
        max_size = 100 * 1024 * 1024  # 100MB
    else:
        raise HTTPException(400, "Only images and videos are allowed")

    file_bytes = await file.read()
    if len(file_bytes) > max_size:
        raise HTTPException(400, f"File too large. Max {'10MB' if resource_type == 'image' else '100MB'}.")
    if len(file_bytes) == 0:
        raise HTTPException(400, "Empty file")

    result = await upload_to_cloudinary(file_bytes, file.filename or "upload", resource_type)
    return {"url": result["url"], "public_id": result["public_id"], "type": resource_type}

# ── POSTS ──
@app.get("/api/posts")
def get_posts(limit: int = 20, offset: int = 0, request: Request = None, db: Session = Depends(get_db)):
    u = get_optional_user(request, db) if request else None
    posts = db.query(Post).order_by(Post.created_at.desc()).offset(offset).limit(limit).all()
    return [fmt_post(p, u.id if u else None) for p in posts]

@app.post("/api/posts", status_code=201)
async def create_post(
    caption:    str = Form(...),
    emoji:      str = Form("✨"),
    tag:        str = Form(""),
    media_url:  str = Form(""),
    media_type: str = Form(""),
    media_public_id: str = Form(""),
    u: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not caption.strip(): raise HTTPException(400, "Caption cannot be empty")
    if len(caption) > 500:  raise HTTPException(400, "Caption too long (max 500 chars)")

    pts = 50 + len(caption) // 10
    if media_url: pts += 25  # bonus pts for media

    post = Post(
        author_id=u.id,
        caption=caption.strip(),
        emoji=emoji or "✨",
        tag=tag or "",
        pts=pts,
        media_url=media_url or "",
        media_type=media_type or "",
        media_public_id=media_public_id or "",
    )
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
        db.delete(existing)
        post.author.influence_score = max(0, post.author.influence_score - 5)
        liked = False
    else:
        db.add(Like(user_id=u.id, post_id=post_id))
        post.author.influence_score += 5
        liked = True
    update_tier(post.author)
    db.commit(); db.refresh(post)
    return {"liked": liked, "like_count": len(post.likes)}

@app.delete("/api/posts/{post_id}", status_code=204)
async def delete_post(post_id: int, u: User = Depends(get_current_user), db: Session = Depends(get_db)):
    post = db.query(Post).filter(Post.id == post_id, Post.author_id == u.id).first()
    if not post: raise HTTPException(404, "Post not found")
    # Delete media from Cloudinary
    if post.media_public_id and post.media_type:
        await delete_from_cloudinary(post.media_public_id, post.media_type)
    db.delete(post); db.commit()
