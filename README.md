# Synfluencers

Production site at **[synfluencers.com](https://www.synfluencers.com)**.

A vanilla-JS single-page app with Tailwind CSS for the front end, served by a Django + DRF backend with a shared Postgres database. Deployed on Railway.

## Repo layout

```
synfluencer-deploy/
├── synfluencer.html          # SPA shell — loads the whole app
├── synfluencer.css           # All app styles (Tailwind CDN + custom)
├── synfluencer.js            # SPA logic (~6k lines, vanilla JS in one IIFE)
├── service-worker.js         # PWA / offline / cache management
├── manifest.json             # PWA manifest
├── assets/                   # logos, Elly + Zay carousels, icons
│   ├── elly/                 # 8 photos + 13 video clips + posters
│   ├── zay/                  # 12 photos
│   └── ...
├── django-backend/           # The whole backend ⬇
│   ├── manage.py
│   ├── Procfile              # Railway start command
│   ├── runtime.txt           # Python 3.12.7
│   ├── requirements.txt      # Django 6.0 + DRF + passlib + Mux + Cloudinary deps
│   ├── DEPLOY.md             # Step-by-step Railway setup
│   ├── synbackend/           # Django project (settings / urls / wsgi)
│   └── core/                 # The one Django app
│       ├── models.py         # 18 models (User, Post, Like, Contact, Gig, ...)
│       ├── admin.py          # Django admin registrations + bulk actions
│       ├── auth.py           # JWT auth (bcrypt + python-jose)
│       ├── security.py       # Rate limiting, lockout, validators
│       ├── email.py          # Resend HTTPS / SMTP fallback
│       ├── cloudinary.py     # Signed Cloudinary upload helpers
│       ├── formatters.py     # Shared fmt_* helpers for responses
│       ├── views.py          # Auth endpoints (register/login/me/...)
│       ├── public_views.py   # Region, contact, contest, waitlist, legal, event-drops
│       ├── gigs_views.py     # Brand verification, direct offers, gigs marketplace
│       ├── crm_views.py      # CRM contacts + messages + activities + stats
│       ├── posts_views.py    # Posts, likes, feed, following timeline
│       ├── media_views.py    # /api/upload + /api/me/avatar
│       ├── live_views.py     # Mux live streaming HTTP routes
│       ├── static_views.py   # Serves the SPA + /assets/* + /service-worker.js
│       ├── urls.py
│       └── migrations/
└── ...
```

Older HTML pages from earlier iterations (`feed.html`, `portal.html`, `studio.html`, `command.html`, `profile.html`) are still served by Django at their respective routes for backward compatibility.

## How it runs locally

```bash
cd django-backend
python -m venv .venv
.venv\Scripts\Activate.ps1            # Windows; or `source .venv/bin/activate`
pip install -r requirements.txt
copy .env.example .env                # or `cp .env.example .env`
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver 0.0.0.0:8001
```

Then open `http://127.0.0.1:8001/` — the SPA loads, the admin is at `/admin/`, the API lives under `/api/`.

## How it deploys

Push to `master`. Railway watches the branch, builds from `django-backend/` (Root Directory configured in the service settings), runs the `release` command in the Procfile (which runs `migrate --fake-initial` + `collectstatic`), then starts gunicorn.

Full step-by-step in [`django-backend/DEPLOY.md`](./django-backend/DEPLOY.md).

## How it migrated to Django

This was originally a FastAPI service. The migration history lives in [`DJANGO_MIGRATION.md`](./DJANGO_MIGRATION.md). FastAPI artifacts (`main.py`, root `requirements.txt`, `Dockerfile`, `railway.toml`) were deleted in Phase 4 — git history retains them if you ever need to look back.

## License

Proprietary. © 2026 Synfluencers.
