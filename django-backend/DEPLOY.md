# Deploying Django to Railway (in-place replacement of FastAPI)

This walks through swapping the existing Railway service from
`main.py` (FastAPI) to `django-backend/` (Django). After this,
`synfluencers.com` is served entirely by Django.

## What Django covers (FastAPI is fully decommissioned)

✅ SPA shell at `/`
✅ `/synfluencer.css`, `/synfluencer.js`, `/manifest.json`, `/service-worker.js`
✅ `/assets/*` (logos, Elly, Zay folders)
✅ All `/api/auth/*` endpoints
✅ All `/api/*` endpoints — waitlist, brand-verify, gigs, direct-offers, contest, event-drops, contact, region, posts, CRM, media upload, live streaming
✅ `/legal/*` and `/event/{code}` pages
✅ Django admin at `/admin/`
✅ WebSocket `/ws/live/<id>` (Channels + Redis fan-out)

---

## Railway dashboard steps

### 1. Set the build directory

The repo's Django app lives in `django-backend/`, not at the root.
Tell Railway to build + run from there:

- Open the project → service → **Settings**
- **Root Directory**: `django-backend`
- Save

### 2. Set environment variables

Open **Variables** and set / verify these:

| Variable | Value | Notes |
|---|---|---|
| `SECRET_KEY` | (your existing FastAPI value) | MUST match FastAPI's during cutover so existing JWTs verify |
| `DATABASE_URL` | (already set by Railway-Postgres plugin) | Same DB FastAPI was using |
| `DJANGO_DEBUG` | `0` | Off in prod. Default already false; setting explicitly is safer |
| `ALLOWED_HOSTS` | `synfluencers.com,www.synfluencers.com,.railway.app` | Comma-separated. Add any custom domain you've pointed |
| `ADMIN_TOKEN` | (your existing FastAPI value) | Gates `/api/admin/*` JSON endpoints |
| `ADMIN_EMAILS` | `rimfinh@gmail.com,mikemontoya@montoyacapital.org` | Auto-promotes these emails to is_admin on register |
| `NOTIFY_EMAIL` | `synfluencers.booking@gmail.com` | Destination for contact / verification / contest emails |
| `SMTP_HOST` | `smtp.gmail.com` | If using Gmail |
| `SMTP_PORT` | `587` | |
| `SMTP_USER` | `synfluencers.booking@gmail.com` | |
| `SMTP_PASS` | (Gmail App Password — 16 chars) | NOT your regular password |
| `SMTP_FROM` | `synfluencers.booking@gmail.com` | |
| `SMTP_FROM_NAME` | `Synfluencers` | |
| `RESEND_API_KEY` | (unset / remove) | Resend rejects gmail.com senders. Remove this so SMTP fallback fires |
| `REDIS_URL` | (set by Railway-Redis plugin) | Required for `/ws/live/<id>` fan-out across workers. Without it Channels falls back to InMemory (single-worker only — broadcasts won't reach other replicas) |
| `SENTRY_DSN` | (optional) | When set, uncaught exceptions + 5xx + DB errors are captured. No-op when unset. Get a DSN from sentry.io → Project → Settings → Client Keys |

### 3. Verify the build + start commands

Railway auto-detects Django when it sees `manage.py` + a `Procfile`.
The `Procfile` already declares:
```
release: python manage.py migrate --fake-initial && python manage.py collectstatic --noinput
web: gunicorn synbackend.asgi:application --bind 0.0.0.0:$PORT --workers 2 --worker-class uvicorn.workers.UvicornWorker --timeout 30 --access-logfile -
```
Note: `uvicorn.workers.UvicornWorker` makes gunicorn serve ASGI so
HTTP + WebSocket share the same port. Switching back to plain
`synbackend.wsgi:application` would break `/ws/live/<id>`.

If Railway's UI shows different commands, override them under
**Settings → Deploy** to match.

### 4. Deploy

Push to `master` (or whatever branch Railway is watching). Railway
runs the build automatically.

Watch the build logs for:
- `Applying core.0001_initial... FAKED` and `core.0002_*... FAKED`
  — confirms the existing FastAPI tables were recognised
- `collectstatic` summary line (e.g. `163 static files copied`)
- `gunicorn ... Listening at: http://0.0.0.0:PORT`

### 5. Verify

In your browser, hit:
- `https://synfluencers.com/` → should load the SPA (visually identical to before)
- `https://synfluencers.com/admin/` → Django admin login
- `https://synfluencers.com/api/health` → `{"status":"ok"}`

Via curl/PowerShell:
```bash
# Should return the SPA HTML
curl -I https://synfluencers.com/
# Should return JSON: {"region": "..."} (region from your IP)
curl https://synfluencers.com/api/region
# Should return JSON
curl https://synfluencers.com/api/waitlist/stats
```

### 6. Smoke-test the FastAPI-replaced flows

- Submit the contact form on the landing page → confirm email
  arrives at `synfluencers.booking@gmail.com`
- Sign up via the auth modal → JWT issued, account appears in
  Django admin under Users
- Submit a brand verification on `/#signup` → row appears in
  `/admin/core/brandverification/`
- Open `/event/SAT-TEST` → upload portal renders correctly

If any of those break, immediately roll back: in Railway
**Deployments**, pick the previous successful deploy → **Redeploy**.
That swaps back to FastAPI in ~30 seconds.

---

## Rollback plan

If anything misbehaves after deploy:

1. **Railway → Deployments → previous deploy → Redeploy**
2. Site is back on FastAPI in ~30s
3. Diagnose locally, fix, redeploy

The database is the same on both backends so user data is never
at risk during a roll-back. Only the request handlers change.

---

## Database backups

Railway-Postgres takes automatic daily snapshots (retained 7 days
on the Hobby plan, 30 days on Pro). You can also run on-demand
backups from the dashboard:

**Automatic (already enabled)**
- Railway → Postgres service → **Backups** tab → daily snapshots
  listed with their retention window
- Restore is one click: pick a snapshot → **Restore** → it spins
  up a new DB instance from that point in time

**Manual / off-Railway backup**
- Local one-off dump (run from your laptop after `railway login`):
  ```bash
  railway link  # if not already linked
  railway run pg_dump --no-owner --no-acl --format=custom \
    --file=synfluencer-$(date +%Y%m%d).dump $DATABASE_URL
  ```
  Or one-off via `psql` against the public proxy URL (Railway
  dashboard → Postgres → Connect → "Public Network").

- Restore an off-Railway dump locally:
  ```bash
  pg_restore --no-owner --no-acl -d $LOCAL_DATABASE_URL \
    synfluencer-YYYYMMDD.dump
  ```

**Cadence recommendation**
- Trust Railway's daily snapshots for routine recovery
- Take a manual `pg_dump` before any destructive migration
  (e.g. dropping a column, renaming a table). Stash it in your
  Google Drive / S3 so it's outside Railway in case of account
  issues
- Quarterly: download the latest Railway snapshot via the
  dashboard → **Backups → Download** as a cold off-platform copy

**What's NOT in the backup**
- Cloudinary-hosted media (asset files, post videos). Those live
  in Cloudinary's storage; their dashboard has its own backup /
  delete-protection settings. The Django DB only stores the
  URLs / IDs.
- The `staticfiles/` directory is rebuilt by `collectstatic` on
  every deploy from source — not a backup concern.
