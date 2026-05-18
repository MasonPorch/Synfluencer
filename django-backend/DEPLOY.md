# Deploying Django to Railway (in-place replacement of FastAPI)

This walks through swapping the existing Railway service from
`main.py` (FastAPI) to `django-backend/` (Django). After this,
`synfluencers.com` is served entirely by Django.

## What Django covers after Phase 2

✅ SPA shell at `/`
✅ `/synfluencer.css`, `/synfluencer.js`, `/manifest.json`, `/service-worker.js`
✅ `/assets/*` (logos, Elly, Zay folders)
✅ All `/api/auth/*` endpoints
✅ All `/api/*` endpoints we ported (waitlist, brand-verify, gigs, direct-offers, contest, event-drops, contact, region)
✅ `/legal/*` and `/event/{code}` pages
✅ Django admin at `/admin/`

## What Django does NOT cover yet (Phase 3.5)

❌ Live streaming (Mux integration) — port later if you use it
❌ CRM API endpoints (`/api/crm/*`) — admin UI works
❌ Cloudinary upload endpoint

If your traffic doesn't hit those routes, you're fine to flip now.
If it does, hold off until Phase 3.5 ships those.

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

### 3. Verify the build + start commands

Railway auto-detects Django when it sees `manage.py` + a `Procfile`.
The `Procfile` already declares:
```
release: python manage.py migrate --fake-initial && python manage.py collectstatic --noinput
web: gunicorn synbackend.wsgi:application --bind 0.0.0.0:$PORT --workers 2 --timeout 30 --access-logfile -
```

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

## After the deploy is stable

Phase 3.5 (port the missing groups):
- Live streaming endpoints (Mux integration)
- CRM endpoints (`/api/crm/contacts`, messages, activities)
- Cloudinary upload endpoint

Phase 4 (frontend tidying):
- Frontend `fetch()` calls all use same-origin paths now, so
  Phase 4 is mostly removing dead code from `main.py` once
  we're confident Django covers every path.
