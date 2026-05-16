# Synfluencers — Django Migration Plan

> **Status:** Plan only. Migration begins post-Saturday-event.
> **Estimated total effort:** 5–7 focused dev days.
> **Author:** Generated alongside the FastAPI build; revisit before kickoff.

---

## 1. Why Django

The FastAPI stack we have is fine, but Django earns its keep specifically because:

- **Built-in admin.** Our hand-rolled `/admin/verifications` and `/admin/event-drops`
  dashboards are real code we're maintaining. Django admin gives us those for free
  (with approve/reject as `admin actions`) and never breaks because we forgot to update
  a template.
- **Built-in auth.** The current localStorage-only multi-account is a UX feature, not a
  security feature. Django's `auth.User` + sessions + DRF token auth gives us real
  server-side identity without a third-party.
- **Migrations.** `makemigrations` + `migrate` is much safer than `Base.metadata.create_all`
  for schema evolution. We've already hit one near-miss adding columns to existing tables.
- **Forms framework.** Replaces the per-endpoint `Pydantic` model + validation boilerplate
  for surfaces that don't need a JSON API (e.g. `/event/{code}`, `/legal/{slug}`).
- **`django-ratelimit`, `django-csp`, `django-allauth`, `django-storages`** all replace
  hand-written helpers we currently maintain.

---

## 2. Current architecture (FastAPI, as of v10 service-worker)

### Tables (SQLAlchemy → see `main.py`)

| Table | Purpose |
|---|---|
| `syn_users` | App accounts (the old register/login flow — currently unused by the new localStorage auth) |
| `syn_waitlist` | Landing-page waitlist signups |
| `syn_brand_verifications` | Brand verification queue + decisions |
| `syn_direct_offers` | Verified-brand-to-creator deal offers |
| `syn_gigs` | Public marketplace listings (verified brands only) |
| `syn_gig_applications` | Applications to public gigs |
| `syn_contest_entries` | Sweepstakes / giveaway entries |
| `syn_event_drops` | Real-event content submissions (Saturday event uses this) |
| `syn_audit_log` | Every destructive / boundary-crossing action |
| `syn_contacts`, `syn_contact_messages`, `syn_contact_activities` | CRM (legacy) |

### Endpoint groups (all in `main.py`)

| Prefix | Endpoints | Notes |
|---|---|---|
| `/api/waitlist*` | landing waitlist + admin export | rate-limited, email-on-submit |
| `/api/contact` | generic contact form intake | rate-limited, email-only (no DB) |
| `/api/brand-verification*` | submit, status, admin approve/reject | DB-backed |
| `/api/direct-offers*` | create, inbox, sent, accept/decline/withdraw | verified-brand gate |
| `/api/gigs*` | list, create, delete, apply, applicants | verified-brand gate on create |
| `/api/contests/enter` | sweepstakes entry | 18+ attestations enforced |
| `/api/event-drops*` | JSON + multipart upload | Cloudinary integration |
| `/api/admin/*` | brand verifications + event drops admin JSON | `ADMIN_TOKEN` query / header |
| `/api/region` | best-effort geo for cookie banner | |
| `/admin/verifications`, `/admin/event-drops` | server-rendered admin dashboards | HTML f-strings |
| `/event/{code}` | unlisted attendee content portal | HTML f-string |
| `/legal/{slug}` | placeholder Privacy / Terms / Cookies / Sweepstakes / DMCA | HTML f-strings |
| `/api/crm/*` | legacy CRM (rarely used) | candidate for deletion |

### Middleware / cross-cutting

- `SecurityHeadersMiddleware` — CSP, HSTS, X-Frame-Options, COOP, CORP, Referrer-Policy, Permissions-Policy, Server-header stripping.
- `CORSMiddleware` (conditional on `ALLOWED_ORIGINS`).
- `rate_limit()` — in-process counter, in-memory dict keyed by (scope, ip).
- `send_email()` — Resend HTTP API with SMTP fallback.
- `upload_to_cloudinary()` — signed upload to the Cloudinary REST API.

### Auth

Two parallel systems:

1. **Backend** (`syn_users`, JWT, `/api/login`, `/api/register`) — written but **unused by the current frontend**.
2. **Frontend** (`synfluencer:accounts` + `synfluencer:session` in localStorage) — multi-account, SHA-256-hashed passwords, no server validation.

Migration will collapse these into Django's `auth.User`.

---

## 3. Target architecture (Django)

```
synfluencer/                 # Django project
├── manage.py
├── synfluencer/
│   ├── settings.py          # split into base / dev / prod
│   ├── urls.py              # top-level routing
│   ├── wsgi.py / asgi.py
│   └── middleware.py        # ports SecurityHeadersMiddleware
├── accounts/                # auth.User customisation, signup/login views
│   ├── models.py            # Profile (1:1 with User), Brand, Verification
│   ├── serializers.py
│   ├── views.py
│   └── admin.py             # BrandVerificationAdmin with approve/reject actions
├── feed/                    # posts, threads (currently localStorage; future server)
├── gigs/                    # public marketplace + applications
├── offers/                  # direct offers
├── contests/                # sweepstakes entries
├── events/                  # event drops + admin views
├── waitlist/                # landing waitlist
├── compliance/              # /api/region, legal pages
├── crm/                     # CRM (decide: port or drop)
└── core/
    ├── audit.py             # AuditLog signal-based wiring
    ├── ratelimit.py         # django-ratelimit wrappers
    ├── email.py             # Resend + SMTP send_email port
    └── cloudinary.py        # upload helper port
```

### Stack choice

- **Django 5.x** (Python 3.12+).
- **Django REST Framework** for every `/api/*` route. Vanilla Django views for `/admin/*`, `/legal/*`, `/event/*`.
- **django-allauth** for email/password signup + future social login. Replaces the localStorage auth on the frontend.
- **dj-rest-auth** for the REST API auth endpoints (login, logout, password reset, etc.).
- **django-ratelimit** for `rate_limit()`.
- **django-csp** for CSP (rest of headers from `SecurityMiddleware`).
- **django-storages + Cloudinary backend** OR keep the existing HTTP upload helper. Decide in Phase 2.
- **PostgreSQL** (same Railway DB).
- **Background tasks:** `django-q2` or `Celery + redis`. We use background tasks for emails — light enough that `django-q2` is plenty.

---

## 4. Phase-by-phase port

### Phase 0 — Setup (½ day)

- [ ] New Django project alongside the FastAPI app (don't break prod).
- [ ] Wire Postgres via Railway env vars (`DATABASE_URL` parses cleanly with `dj-database-url`).
- [ ] Settings split: `base.py`, `dev.py`, `prod.py`.
- [ ] `django-csp` configured with the same CSP as `SecurityHeadersMiddleware` (Tailwind + FontAwesome CDNs whitelisted).
- [ ] `SECURE_HSTS_SECONDS=31536000`, `SECURE_HSTS_INCLUDE_SUBDOMAINS=True`, `SECURE_BROWSER_XSS_FILTER`, `X_FRAME_OPTIONS=DENY`.
- [ ] `ADMIN_TOKEN` env var → custom permission class for the admin-only endpoints.
- [ ] Logging configured to write `email_log` + `_security_log` equivalents.

### Phase 1 — Models (1 day)

For each FastAPI SQLAlchemy model, write the equivalent Django model. The columns map 1:1, but:

- `String(N)` → `models.CharField(max_length=N)`
- `Text` → `models.TextField()`
- `Boolean` → `models.BooleanField()`
- `DateTime(timezone=True, server_default=func.now())` → `models.DateTimeField(auto_now_add=True)`
- `ForeignKey("...")` → `models.ForeignKey(..., on_delete=models.CASCADE)`
- `index=True` → `db_index=True`

**Critical:** name the tables exactly the same so we can `inspectdb` against the existing Postgres database, then `migrate --fake-initial` to adopt them without recreating. Use `class Meta: db_table = 'syn_brand_verifications'` etc.

Example port for `BrandVerification`:

```python
class BrandVerification(models.Model):
    STATUS = [('pending', 'Pending'), ('verified', 'Verified'), ('rejected', 'Rejected')]
    legal_name      = models.CharField(max_length=120)
    country         = models.CharField(max_length=60, blank=True)
    tax_id          = models.CharField(max_length=40, blank=True)
    website         = models.CharField(max_length=240, blank=True, db_index=True)
    business_email  = models.EmailField(max_length=160, db_index=True)
    contact_name    = models.CharField(max_length=80, blank=True)
    contact_title   = models.CharField(max_length=80, blank=True)
    founded         = models.CharField(max_length=8, blank=True)
    industry        = models.CharField(max_length=60, blank=True)
    socials         = models.CharField(max_length=240, blank=True)
    notes           = models.TextField(blank=True)
    status          = models.CharField(max_length=20, default='pending', choices=STATUS, db_index=True)
    review_notes    = models.TextField(blank=True)
    submitted_ip    = models.CharField(max_length=64, blank=True)
    submitted_ua    = models.TextField(blank=True)
    created_at      = models.DateTimeField(auto_now_add=True, db_index=True)
    reviewed_at     = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = 'syn_brand_verifications'
        ordering = ['-created_at']
```

Repeat for `WaitlistSignup`, `DirectOffer`, `Gig`, `GigApplication`, `ContestEntry`, `EventDrop`, `AuditLog`, `Contact*`.

### Phase 2 — Helpers (½ day)

Port the cross-cutting helpers:

- `send_email()` → `core/email.py`, identical Resend + SMTP fallback logic.
- `upload_to_cloudinary()` → `core/cloudinary.py`. Or swap for `django-cloudinary-storage` (cleaner but new dependency).
- `_audit()` → `core/audit.py`. Recommend using **Django signals** instead: `@receiver(post_save, sender=Gig)` writes audit rows automatically.
- `_check_admin_token()` → DRF `BasePermission`:

```python
class HasAdminToken(BasePermission):
    def has_permission(self, request, view):
        token = request.query_params.get('token') or request.headers.get('X-Admin-Token', '')
        return token and constant_time_compare(token, settings.ADMIN_TOKEN)
```

- `client_ip()`, `rate_limit()` → either keep our in-process version or use `django-ratelimit`. Recommend: `django-ratelimit` for HTTP endpoints + keep our helper for the few non-view places.
- `_infer_region()` → utility function on `core/`.

### Phase 3 — Endpoints (2 days)

Each FastAPI `@app.post/...` becomes a DRF view. Stick to **function-based `@api_view` views** for clarity; switch to viewsets only where it cuts repetition.

Example port (brand verification submit):

```python
# accounts/views.py
@api_view(['POST'])
@throttle_classes([BrandVerifySubmitThrottle])  # 3 / hr / IP
def brand_verification_submit(request):
    s = BrandVerificationSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    email = s.validated_data['business_email'].lower().strip()
    existing = BrandVerification.objects.filter(business_email=email).order_by('-created_at').first()
    if existing and existing.status == 'verified':
        return Response({'ok': True, 'status': 'verified', 'id': existing.id, 'already_verified': True})
    if existing:
        for k, v in s.validated_data.items():
            setattr(existing, k, v)
        existing.status = 'pending'
        existing.reviewed_at = None
        existing.save()
        row_id = existing.id
    else:
        row = BrandVerification.objects.create(**s.validated_data, status='pending')
        row_id = row.id
    transaction.on_commit(lambda: send_brand_verification_email.delay(row_id))  # django-q2 task
    return Response({'ok': True, 'status': 'pending', 'id': row_id}, status=202)
```

Endpoint port order (lowest-risk first):

1. **Waitlist** (`/api/waitlist*`) — simple, well-tested, no auth dependencies.
2. **Region + legal pages** (`/api/region`, `/legal/{slug}`) — pure read.
3. **Contact + event drops** (`/api/contact`, `/api/event-drops*`) — write-only, no read endpoints to break.
4. **Contests** (`/api/contests/enter`) — write-only.
5. **Brand verification** — JSON + admin dashboard. Test thoroughly.
6. **Direct offers** — depends on brand verification working.
7. **Gigs** — depends on brand verification working.
8. **Admin dashboards** — replace HTML f-strings with Django templates + admin actions.

### Phase 4 — Frontend retargeting (½ day)

Most fetches stay the same. Changes:

- **CSRF.** Django requires CSRF tokens on `POST/PUT/PATCH/DELETE` from same-origin requests. Either:
  - Read the `csrftoken` cookie and send `X-CSRFToken` header on every fetch (10-line helper), OR
  - Mark the API as `@csrf_exempt` per-view (simpler but loses CSRF protection — only acceptable if auth is token-based).
- **Auth endpoints.** Replace `/api/login` + `/api/register` calls in the localStorage auth module with `dj-rest-auth` endpoints (`/api/auth/login/`, `/api/auth/registration/`, `/api/auth/logout/`).
- **Backend session check.** Add a `/api/auth/me` call on app load so the frontend knows whether the current session is server-valid (not just localStorage-claimed). If invalid, force a re-login.

### Phase 5 — Admin (½ day)

Register every model in `admin.py`. The two custom dashboards become Django admin pages:

```python
@admin.register(BrandVerification)
class BrandVerificationAdmin(admin.ModelAdmin):
    list_display = ['legal_name', 'business_email', 'status', 'created_at']
    list_filter = ['status', 'industry', 'country']
    search_fields = ['legal_name', 'business_email', 'website']
    actions = ['approve_selected', 'reject_selected']
    readonly_fields = ['submitted_ip', 'submitted_ua', 'created_at', 'reviewed_at']

    @admin.action(description="Approve selected")
    def approve_selected(self, request, queryset):
        for bv in queryset:
            bv.status = 'verified'
            bv.reviewed_at = timezone.now()
            bv.save()
            send_brand_decision_email.delay(bv.id, approved=True)

    @admin.action(description="Reject selected")
    def reject_selected(self, request, queryset):
        ...
```

EventDrop admin gets the same treatment with thumbnail rendering in `list_display` via a method.

### Phase 6 — Cutover (½ day)

Deployment flip strategy (zero-downtime):

1. Deploy Django to a different Railway service / preview URL.
2. Point it at the **same** Postgres database (read-only at first if paranoid).
3. Run `inspectdb` against the existing schema to confirm models match.
4. `migrate --fake-initial` to adopt the tables without rebuilding them.
5. Smoke test every endpoint against the Django service.
6. Flip DNS / domain routing from FastAPI to Django.
7. Keep FastAPI alive for 24h as the rollback target.
8. Once stable, archive FastAPI service.

---

## 5. Open decisions for the user

| # | Question | Default if undecided |
|---|---|---|
| 1 | Use DRF or vanilla Django for APIs? | **DRF** — frontend already speaks JSON |
| 2 | `django-allauth` or `dj-rest-auth` for auth? | **Both** — allauth for templates, dj-rest-auth for the API |
| 3 | Same Postgres database or fresh start? | **Same** — preserves waitlist signups + verification queue |
| 4 | Migrate localStorage accounts → server users on cutover, or wipe? | **Wipe** — accounts have no real value (no posts on server yet); ask everyone to re-signup |
| 5 | Keep the CRM (`/api/crm/*`) or drop it? | **Drop** — unused since the agency dashboard supersedes it |
| 6 | Background tasks: `django-q2` or `Celery`? | **django-q2** — Celery is overkill for our volume |
| 7 | Cloudinary access via `django-storages` or the existing helper? | **Helper** — fewer moving parts |
| 8 | Hosting target: Railway or migrate? | **Railway** — already working |

---

## 6. Risk register

| Risk | Probability | Mitigation |
|---|---|---|
| Schema mismatch during `--fake-initial` | Low | Run `inspectdb` first and diff against our hand-written models before `migrate` |
| CSRF breaks every form fetch on cutover | Medium | Land the CSRF helper before flipping DNS; test against the Django preview |
| `localStorage` auth users can't log back in | High | Decision #4 — wipe + force re-signup, OR write a one-time migration script |
| Cloudinary upload regressions | Low | Port + smoke-test on Phase 2 against a real file |
| `send_email` regressions on Resend/SMTP fallback | Low | Test on staging with both backends |
| Admin token bypass | Low | DRF permission class is the only path — easier to reason about than `_check_admin_token` |
| Background task losses on deploy | Medium | django-q2 persists tasks in DB — survives restarts |

---

## 7. What we DON'T need to migrate

- The frontend (`synfluencer.html` / `.css` / `.js`) — Django will serve the same SPA. Only `fetch()` calls and auth endpoints change.
- The service worker (`service-worker.js`) — Django's `staticfiles` serves it with the same cache headers.
- The legal page bodies (in `_LEGAL_PAGES`) — port the dict verbatim into a Django template loop.
- The CSS — zero changes needed.

---

## 8. Rollback plan

If anything breaks post-cutover:

1. Flip Railway DNS back to the FastAPI service (DNS TTL is 30s on Railway, so propagation is fast).
2. Both services have been writing to the same DB, so no data loss either direction.
3. File any "Django-only" issues; FastAPI keeps the lights on.

---

## 9. After cutover: gardening

- Delete CRM tables if unused (Decision #5).
- Audit the `synfluencer:accounts` localStorage entries for anyone who never re-signed up; email them with a "you had an account, come back" nudge.
- Replace the hand-rolled `/admin/verifications` HTML with a hosted Django admin URL on a different subdomain (e.g. `admin.synfluencer.app`).
- Add `django-debug-toolbar` in dev for query profiling on the SPA load.
- Move from `django-q2` to Celery if email volume passes ~1000/hr.
