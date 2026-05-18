"""
Django settings for the Synfluencers backend port.

Pairs with the existing FastAPI main.py — same database, same schema,
same JWT signing key. Both can run side-by-side during cutover.
"""

from pathlib import Path
import os

try:
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parent.parent / ".env")
except Exception:
    pass  # python-dotenv is optional; in prod Railway injects env vars directly

BASE_DIR = Path(__file__).resolve().parent.parent

# ── Core ────────────────────────────────────────────────────────
# SECRET_KEY MUST be the same value as the FastAPI side's
# SECRET_KEY env var or JWTs issued by FastAPI won't validate here
# (and vice versa). That's the whole trick that lets the two
# backends run in parallel during cutover.
SECRET_KEY = os.environ.get(
    "SECRET_KEY",
    "synfluencer-secret-key-change-me",  # matches main.py's dev default
)
DEBUG = os.environ.get("DJANGO_DEBUG", "1") == "1"
ALLOWED_HOSTS = os.environ.get("ALLOWED_HOSTS", "*").split(",")

# ── Application registry ────────────────────────────────────────
INSTALLED_APPS = [
    # contrib.auth + admin are pulled in so we can use the built-in
    # Django admin app for our staff dashboards (BrandVerification
    # approve/reject, EventDrop curation, etc.). The API itself
    # still uses our custom JWT auth — admin login is separate.
    "django.contrib.contenttypes",
    "django.contrib.auth",
    "django.contrib.admin",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "corsheaders",
    "core",
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    # SessionMiddleware + AuthenticationMiddleware + MessageMiddleware
    # required by django.contrib.admin. The API itself ignores
    # sessions — auth goes through Authorization: Bearer JWT.
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
                "django.template.context_processors.request",
            ],
        },
    },
]

ROOT_URLCONF = "synbackend.urls"
WSGI_APPLICATION = "synbackend.wsgi.application"

# ── Database ────────────────────────────────────────────────────
# DATABASE_URL is the production source of truth (Railway injects it).
# Locally, no DATABASE_URL → SQLite fallback (matches main.py behavior).
import dj_database_url
DATABASES = {
    "default": dj_database_url.config(
        default="sqlite:///" + str(BASE_DIR / "synfluencer-dev.db"),
        conn_max_age=600,
        conn_health_checks=True,
    )
}

# ── DRF ─────────────────────────────────────────────────────────
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        # Our custom JWT auth — decodes the SAME tokens main.py issues.
        "core.auth.JWTAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.AllowAny",  # per-view override as needed
    ],
    "DEFAULT_RENDERER_CLASSES": [
        "rest_framework.renderers.JSONRenderer",
    ],
    "DEFAULT_PARSER_CLASSES": [
        "rest_framework.parsers.JSONParser",
    ],
    # Match FastAPI's default rate-limit knobs. Per-view overrides
    # land in core/security.py.
    "UNAUTHENTICATED_USER": None,  # we don't need AnonymousUser
}

# ── CORS ────────────────────────────────────────────────────────
# Mirrors FastAPI's CORSMiddleware allowlist. Default closed —
# explicitly opt in via ALLOWED_ORIGINS env var (comma-separated).
_origins = os.environ.get("ALLOWED_ORIGINS", "").strip()
CORS_ALLOWED_ORIGINS = [o.strip() for o in _origins.split(",") if o.strip()]
CORS_ALLOW_CREDENTIALS = False  # JWT is in Authorization header, not cookies

# ── i18n / tz ───────────────────────────────────────────────────
TIME_ZONE = "UTC"
USE_TZ = True
USE_I18N = False

# ── Static ──────────────────────────────────────────────────────
STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {
        "BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage",
    },
}

# ── Default primary key ─────────────────────────────────────────
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# ── Auth bridge to FastAPI ──────────────────────────────────────
# JWT token TTL — match main.py's TOKEN_EXPIRE (7 days in minutes).
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_MINUTES = 60 * 24 * 7
# Bootstrap admin emails — same set as main.py's ADMIN_EMAILS.
# Users registering with these emails are auto-promoted to is_admin.
ADMIN_EMAILS = set(
    e.strip().lower()
    for e in os.environ.get(
        "ADMIN_EMAILS",
        "rimfinh@gmail.com,mikemontoya@montoyacapital.org",
    ).split(",")
    if e.strip()
)

# ── Security headers ────────────────────────────────────────────
# The FastAPI side has a custom SecurityHeadersMiddleware that sets
# CSP / HSTS / X-Frame-Options / etc. on every response. Django has
# native equivalents for most; CSP we leave to the FastAPI front-end
# server (Django here only serves /api/* JSON, no HTML).
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "strict-origin-when-cross-origin"
X_FRAME_OPTIONS = "DENY"
if not DEBUG:
    SECURE_HSTS_SECONDS = 31536000
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
