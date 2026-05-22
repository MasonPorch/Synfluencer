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
# DEBUG defaults FALSE in production (Railway). Local dev sets
# DJANGO_DEBUG=1 in the .env to flip it. Never let DEBUG=True ship
# to prod — it leaks env vars and stack traces.
DEBUG = os.environ.get("DJANGO_DEBUG", "0") == "1"

# SECRET_KEY MUST be the same value as the FastAPI side's
# SECRET_KEY env var or JWTs issued by FastAPI won't validate here
# (and vice versa). That's the whole trick that lets the two
# backends run in parallel during cutover.
#
# Fail-closed in production: if the env var is unset, REFUSE to
# start. Previously this fell back to a hardcoded dev value which
# meant any production deploy that lost its env config would
# silently sign JWTs with a known-public secret — JWT forgery for
# anyone who reads the repo.
_secret = os.environ.get("SECRET_KEY", "").strip()
if not _secret:
    if DEBUG:
        # Dev-only fallback. Never ships to prod because the assert
        # below short-circuits on DEBUG=False.
        _secret = "synfluencer-dev-secret-CHANGE-ME"
    else:
        raise RuntimeError(
            "SECRET_KEY env var is required in production. Refusing "
            "to boot with a default secret — every JWT signed under "
            "that fallback would be forgeable by anyone who reads "
            "the repo. Set SECRET_KEY in your Railway service env."
        )
SECRET_KEY = _secret

# ALLOWED_HOSTS: lock down in prod. Defaults are permissive in DEBUG
# mode, conservative-but-localhost-friendly otherwise. In production
# set ALLOWED_HOSTS to your Railway domain + any custom domain you
# point at the service. Localhost stays in the default for the
# DEBUG=0 case so we can test prod-like behavior locally without
# tripping DisallowedHost (400).
if DEBUG:
    _default_hosts = "*"
else:
    # Production allowlist — synfluencers.com (custom domain) + www
    # alias + the SPECIFIC Railway-assigned subdomain + localhost so
    # prod-like local testing doesn't trip DisallowedHost.
    #
    # IMPORTANT: previously this allowed `.railway.app` (wildcard
    # match against ANY subdomain) — meaning any Railway tenant
    # could spoof a Host header against us. Now we require the
    # explicit subdomain via the RAILWAY_PUBLIC_DOMAIN env var
    # Railway injects on every deploy. If the env var is missing,
    # the wildcard is omitted entirely — Host-header attacks 400
    # at the door.
    _hosts = ["localhost", "127.0.0.1", "synfluencers.com", "www.synfluencers.com"]
    _railway_domain = os.environ.get("RAILWAY_PUBLIC_DOMAIN", "").strip()
    if _railway_domain:
        _hosts.append(_railway_domain)
    _default_hosts = ",".join(_hosts)
ALLOWED_HOSTS = [h.strip() for h in os.environ.get("ALLOWED_HOSTS", _default_hosts).split(",") if h.strip()]
# CSRF_TRUSTED_ORIGINS — Django 4+ requires this for HTTPS form posts
# even though we don't actually use Django sessions for the API.
# Admin still uses CSRF; legal pages render forms; that's why we
# build the trusted-origins list.
#
# Filter out wildcards + leading-dot wildcards so we don't end up
# trusting `https://railway.app` (the Railway corporate domain) just
# because someone added `.railway.app` to ALLOWED_HOSTS.
CSRF_TRUSTED_ORIGINS = [
    f"https://{h}" for h in ALLOWED_HOSTS
    if h not in ("*", "localhost", "127.0.0.1") and not h.startswith(".")
]

# ── Application registry ────────────────────────────────────────
INSTALLED_APPS = [
    # daphne MUST come before staticfiles per Channels' install docs
    # so its runserver overrides take precedence in dev. In production
    # gunicorn + uvicorn workers handle ASGI directly.
    "daphne",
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
    "channels",
    "core",
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    # Custom CSP + Permissions-Policy + COOP. Sits after Django's
    # SecurityMiddleware (which handles HSTS / referrer / nosniff
    # / SSL redirect) so the two compose cleanly.
    "core.security_headers.SecurityHeadersMiddleware",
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
ASGI_APPLICATION = "synbackend.asgi.application"

# ── Channels (WebSocket) layer ──
# Production: REDIS_URL env var → channels_redis. Multi-worker safe.
# Dev: no REDIS_URL → InMemoryChannelLayer. Single-process only —
# broadcasts won't reach other workers, but local runserver is one
# process anyway so this is fine for `runserver` testing.
_REDIS_URL = os.environ.get("REDIS_URL", "").strip()
if _REDIS_URL:
    CHANNEL_LAYERS = {
        "default": {
            "BACKEND": "channels_redis.core.RedisChannelLayer",
            "CONFIG": {"hosts": [_REDIS_URL]},
        },
    }
else:
    CHANNEL_LAYERS = {
        "default": {"BACKEND": "channels.layers.InMemoryChannelLayer"},
    }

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

# Public base URL — used when generating absolute links in emails
# (e.g. password reset). Override via env in case the apex domain
# changes; default points to the prod canonical host.
PUBLIC_BASE_URL = os.environ.get("PUBLIC_BASE_URL", "https://synfluencers.com").rstrip("/")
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
    SECURE_HSTS_SECONDS = 31536000          # 1 year
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = True              # eligible for HSTS preload list
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    # Force HTTPS on every request. Combined with HSTS this hardens
    # against TLS-strip attacks during the small window before
    # browsers cache the HSTS pin.
    SECURE_SSL_REDIRECT = True

# Cookie hardening — applies to BOTH the Django admin session cookie
# (the only cookie this app actually uses) and the CSRF cookie that
# admin forms read. We don't use sessions for the API auth, so the
# 'Strict' SameSite policy here doesn't break the JWT flow.
#
# In DEBUG keep SECURE off so runserver-over-HTTP can still set them;
# in production force secure + httponly + strict.
SESSION_COOKIE_HTTPONLY = True
CSRF_COOKIE_HTTPONLY    = False  # admin reads it from JS for the form POST
SESSION_COOKIE_SAMESITE = "Strict"
CSRF_COOKIE_SAMESITE    = "Strict"
if not DEBUG:
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE    = True

# ── Sentry error reporting ──
# No-op when SENTRY_DSN is unset (which is fine for dev). When set,
# captures uncaught exceptions + DB errors + 5xx responses with
# context. Sample rate kept conservative — 10% of requests get a
# performance trace, 100% of errors get captured.
_SENTRY_DSN = os.environ.get("SENTRY_DSN", "").strip()
if _SENTRY_DSN:
    import sentry_sdk
    from sentry_sdk.integrations.django import DjangoIntegration
    sentry_sdk.init(
        dsn=_SENTRY_DSN,
        integrations=[DjangoIntegration()],
        traces_sample_rate=0.1,
        send_default_pii=False,    # don't leak emails / IPs into Sentry
        environment=os.environ.get("RAILWAY_ENVIRONMENT_NAME", "production"),
        release=os.environ.get("RAILWAY_DEPLOYMENT_ID", ""),
    )
