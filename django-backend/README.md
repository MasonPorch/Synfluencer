# Synfluencers · Django backend

Parallel-runs alongside the existing FastAPI `main.py`. Both services
read/write the **same Postgres database** (`syn_*` tables) using
schemas that match column-for-column.

## Status

| Phase | Scope | Done |
|---|---|---|
| **1** | Project scaffold + Auth endpoint group + full schema port (all 18 models) + Django admin | ✅ |
| **2** | Port the remaining FastAPI endpoint groups (waitlist, brand-verify, gigs, direct-offers, contest, event-drops, contact) to DRF views | ⏳ |
| **3** | Deploy alongside FastAPI on Railway, validate against prod | ⏳ |
| **4** | Frontend retargeting, cutover, decommission FastAPI auth | ⏳ |

## Database schema (18 tables, all live)

| Model | Table | Notes |
|---|---|---|
| `User` | `syn_users` | Custom auth via JWTAuthentication, NOT AbstractUser |
| `Post` | `syn_posts` | FK to User, CASCADE |
| `Like` | `syn_likes` | FK to User + Post, CASCADE both |
| `Sponsor` | `syn_sponsors` | FK to User, CASCADE |
| `DMThread` | `syn_dm_threads` | FK to User, CASCADE |
| `DMMessage` | `syn_dm_messages` | FK to DMThread, CASCADE |
| `Contact` | `syn_contacts` | FK to User, CASCADE |
| `ContactMessage` | `syn_contact_messages` | FK to Contact, CASCADE |
| `ContactActivity` | `syn_contact_activities` | FK to Contact, CASCADE |
| `WaitlistSignup` | `syn_waitlist` | indexed on source/ip/notified/confirmed/created_at |
| `BrandVerification` | `syn_brand_verifications` | admin-reviewed |
| `DirectOffer` | `syn_direct_offers` | verified-brand-only at view layer |
| `Gig` | `syn_gigs` | verified-brand-only, soft-delete via status='deleted' |
| `GigApplication` | `syn_gig_applications` | FK to Gig with **PROTECT** so soft-delete keeps audit trail |
| `ContestEntry` | `syn_contest_entries` | yacht-day giveaway + future contests |
| `EventDrop` | `syn_event_drops` | `/event/{code}` content captures, admin-curated |
| `AuditLog` | `syn_audit_log` | append-only forensic record |
| `LiveStream` | `syn_live_streams` | Mux integration, FK to User with **PROTECT** |

## Endpoints shipped (Phase 1)

| Endpoint                  | Method   | Auth        |
| ------------------------- | -------- | ----------- |
| `/api/health`             | GET      | open        |
| `/api/auth/register`      | POST     | open        |
| `/api/auth/login`         | POST     | open        |
| `/api/auth/me`            | GET      | Bearer JWT  |
| `/api/auth/me`            | PATCH    | Bearer JWT  |
| `/api/auth/logout`        | POST     | Bearer JWT  |
| `/api/auth/disable`       | POST     | Bearer JWT  |
| `/api/auth/delete`        | DELETE   | Bearer JWT  |
| `/admin/`                 | GET      | session     |

Wire-compatible with `main.py`'s `/api/register`, `/api/login`,
`/api/me` — same input shapes, same response shapes. JWTs issued
by either backend verify on the other (same `SECRET_KEY`,
`HS256`, `{sub, exp}` claims). Password hashes use the same
`passlib` bcrypt-12 config — verify against either backend.

| Endpoint                  | Method   | Auth        |
| ------------------------- | -------- | ----------- |
| `/api/auth/register`      | POST     | open        |
| `/api/auth/login`         | POST     | open        |
| `/api/auth/me`            | GET      | Bearer JWT  |
| `/api/auth/me`            | PATCH    | Bearer JWT  |
| `/api/auth/logout`        | POST     | Bearer JWT  |
| `/api/health`             | GET      | open        |

Wire-compatible with `main.py`'s `/api/register`, `/api/login`,
`/api/me` — same input shapes, same response shapes. JWTs issued
by either backend verify on the other (same `SECRET_KEY`,
`HS256`, `{sub, exp}` claims). Password hashes use the same
`passlib` bcrypt-12 config — verify against either backend.

## Run locally

```bash
cd django-backend
python -m venv .venv && source .venv/bin/activate  # or .venv\Scripts\activate on Windows
pip install -r requirements.txt
cp .env.example .env
python manage.py migrate
python manage.py runserver 0.0.0.0:8001
```

## Smoke test

```bash
# Register
curl -s -X POST http://localhost:8001/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"test@example.com","username":"tester","password":"Hunter2!"}'

# Login
TOKEN=$(curl -s -X POST http://localhost:8001/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"test@example.com","password":"Hunter2!"}' \
  | python -c 'import json,sys;print(json.load(sys.stdin)["access_token"])')

# Me
curl -s http://localhost:8001/api/auth/me -H "Authorization: Bearer $TOKEN"
```

## Cutover plan (when ready)

This Phase 1 build is **not connected to the frontend yet**. The
frontend still hits `main.py`. To cut over auth:

1. Deploy `django-backend/` to Railway as a second service with
   the SAME Postgres `DATABASE_URL` and the SAME `SECRET_KEY` as
   the FastAPI service.
2. On first deploy: `python manage.py migrate --fake-initial` so
   Django registers the existing `syn_users` table without trying
   to re-create it.
3. Smoke test the Django side against the live data.
4. Update the frontend `fetch()` calls for `/api/register`,
   `/api/login`, `/api/me` to point at the Django service URL.
   (JWTs issued by FastAPI keep working — same `SECRET_KEY`.)
5. After a stability window, retire the FastAPI auth endpoints.

## What's NOT in Phase 1

These remain on FastAPI for now — porting comes in later phases:

- Waitlist, brand verification, gigs, direct offers, contest,
  event drops, contact, region detection, legal pages
- Admin dashboards
- Static asset serving
- Service worker
- The cinematic landing page itself
