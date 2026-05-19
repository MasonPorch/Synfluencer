# Synfluencers API — Mobile Contract

This is the contract the iOS + Android apps consume. The Django
backend (in `/django-backend`) is the source of truth; this doc is
hand-maintained to stay in sync. When the backend changes a
response shape, both apps need updates — keep this doc as the
single place where mobile devs check the schema.

## Base URLs

| Env | Base URL |
|---|---|
| Production | `https://synfluencers.com` |
| Local dev (Django runserver) | `http://localhost:8000` |

All endpoints are reachable via HTTPS in prod. Local dev is HTTP.

## Authentication

JWT bearer token, HS256, payload `{ "sub": str(user_id), "exp": <unix_ts> }`.
Token TTL: 7 days. No refresh tokens in v1 — on 401 the app re-prompts
for sign-in.

Send on every authenticated request:
```
Authorization: Bearer <jwt>
```

Storage on mobile:
- iOS: Keychain (`kSecAttrAccount` = "synfluencers.jwt"). NEVER store in `UserDefaults`.
- Android: `EncryptedSharedPreferences` (key: `synfluencers.jwt`).

## Error format

All errors return JSON `{ "detail": "human readable message" }` plus an
HTTP status code. Common codes:

| Status | Meaning |
|---|---|
| 400 | Bad request — bad input. `detail` explains. |
| 401 | Missing / invalid / expired JWT. Clear the token + re-prompt sign in. |
| 403 | Authenticated but lacks permission (e.g. editing another user's listing). |
| 404 | Resource not found. |
| 409 | Conflict (e.g. registering an email that already exists). |
| 422 | DRF validation error — `detail` may be a dict of field → errors. |
| 429 | Rate limited — back off and retry. |
| 5xx | Server error. Show "Something went wrong, try again". Captured in Sentry. |

## Pagination

List endpoints accept `?limit=<n>&offset=<n>`. Defaults: `limit=24`,
`offset=0`. Max `limit=100`. No `next_cursor` in v1 — clients do offset
math (`offset += limit`).

---

# Endpoints

## Auth

### POST /api/auth/register
Open registration. Returns access_token + user fields inlined.

Request:
```json
{
  "email": "you@example.com",
  "password": "min8chars",
  "username": "yourhandle",       // optional; derived from email if omitted
  "display_name": "Your Name",    // optional
  "age": 21,                       // optional
  "bio": "...",                    // optional
  "interests": "fashion,music"     // optional, comma-separated tags
}
```

Response 201:
```json
{
  "user_id": 42,
  "id": 42,
  "username": "yourhandle",
  "display_name": "Your Name",
  "avatar_color": "#FF3CAC",
  "tier": "Scout",
  "influence_score": 0,
  "is_admin": false,
  "access_token": "eyJhbGciOiJIUzI1NiIs..."
}
```

Errors: 400 (validation), 409 (email or username already exists).

### POST /api/auth/login
Email + password → access_token + user fields.

Request: `{ "email": "...", "password": "..." }`
Response 200: same shape as register.
Errors: 401 (invalid credentials), 423 (account locked due to brute-force — back off).

### GET /api/auth/me
Returns the current user's full profile.

Auth: required.
Response 200: `UserDetailSerializer` — same fields as login plus `email`, `bio`, `interests`, `avatar_url`, `bio_links`, `created_at`.

### POST /api/auth/logout
Stateless — server is a no-op. Client just discards the JWT.
Auth: required (but failure is fine).
Response 200: `{ "ok": true }`

### POST /api/auth/disable
Soft-delete: marks `is_active=False`. User data preserved; reactivates
on successful login.

Auth: required.
Response 200: `{ "ok": true, "status": "disabled" }`

### POST /api/auth/delete
Hard delete: cascades to all owned resources (posts, listings, etc.).

Auth: required.
Request: `{ "confirm_email": "you@example.com" }` — must match the current user's email or 400.
Response 200: `{ "ok": true, "status": "deleted", "user_id": 42 }`

---

## Posts (feed)

### GET /api/posts
Public feed, recency-sorted.

Auth: optional. When a Bearer is sent, response includes `liked: true|false` per post.
Query: `?limit=20&offset=0`
Response 200: array of `Post` objects.

`Post` shape:
```json
{
  "id": 123,
  "author": {
    "id": 42,
    "username": "yourhandle",
    "display_name": "Your Name",
    "avatar_url": "https://...",
    "avatar_color": "#FF3CAC",
    "tier": "Scout"
  },
  "caption": "...",
  "emoji": "✨",
  "tag": "fashion",
  "media_url": "https://res.cloudinary.com/...",
  "media_type": "image" | "video" | "",
  "like_count": 12,
  "liked": false,
  "created_at": "3h ago"     // human-readable relative time
}
```

### POST /api/posts
Create a post.

Auth: required.
Request: `{ "caption": "...", "emoji": "✨", "tag": "fashion", "media_url": "...", "media_type": "image", "media_public_id": "..." }`
Response 201: `Post` object.

### DELETE /api/posts/<post_id>
Owner-only delete. Also destroys the Cloudinary media (best-effort).
Auth: required.
Response 204.

### POST /api/posts/<post_id>/like
Toggle like.
Auth: required.
Response 200: `{ "liked": true|false, "like_count": <int> }`

### GET /api/posts/following
Feed of users the viewer follows (via comma-separated IDs in `User.following`).
Auth: required.
Response 200: same shape as `/api/posts`.

---

## Marketplace (Listings)

### GET /api/listings
Browse listings.

Auth: optional.
Query (all optional):
```
?category=shoutout|photoshoot|videoshoot|livestream|collab|event|modeling|music|coaching|other
?q=<search text>
?price_min=<cents>&price_max=<cents>
?lat=<float>&lng=<float>&radius_km=<float>     // proximity filter
?sort=recent|price_asc|price_desc|popular
?limit=24&offset=0
```

Response 200: array of `Listing` (card shape — `description` truncated, only first photo).

`Listing` card shape:
```json
{
  "id": 7,
  "title": "1-day photoshoot in Miami",
  "category": "photoshoot",
  "category_label": "Photo Shoot",
  "price_cents": 50000,
  "currency": "USD",
  "delivery_days": 3,
  "photo": "https://res.cloudinary.com/...",
  "description": "Truncated to 160 chars…",
  "location_label": "Miami, FL",
  "location_lat": 25.7617,
  "location_lng": -80.1918,
  "view_count": 0,
  "inquiry_count": 0,
  "is_active": true,
  "created_at": "2h ago",
  "seller": {
    "id": 42,
    "username": "yourhandle",
    "display_name": "Your Name",
    "avatar_url": "...",
    "avatar_color": "#FF3CAC",
    "tier": "Scout"
  }
}
```

### POST /api/listings
Create a listing.

Auth: required.
Request:
```json
{
  "title": "Required (max 120)",
  "description": "Optional (max 4000)",
  "category": "shoutout",     // see enum above
  "price_cents": 50000,        // integer cents
  "currency": "USD",
  "delivery_days": 3,
  "photos": ["https://...", "https://..."],   // array of URLs OR
  "photo_urls": "https://...\nhttps://...",   // newline-joined string
  "location_label": "Miami, FL",
  "location_lat": 25.7617,
  "location_lng": -80.1918,
  "is_active": true
}
```
Response 201: full `Listing` shape (`description` not truncated, `photos` array).

### GET /api/listings/<id>
Public detail. Increments `view_count`.

Auth: optional.
Response 200: full `Listing` (detailed — `description` not truncated, `photos` is array of all photo URLs).

### PATCH /api/listings/<id>
Owner-only edit. Only fields present in the request body are updated.

Auth: required.
Request: any subset of the create payload.
Response 200: full `Listing`.

### DELETE /api/listings/<id>
Owner-only. Cascades to inquiries.

Auth: required.
Response 204.

### POST /api/listings/<id>/inquire
Buyer sends a contact-only inquiry. Triggers a best-effort email to
the seller's account email.

Auth: required.
Request: `{ "message": "Required (max 2000)", "contact_hint": "Optional (max 160)" }`
Response 201: `Inquiry` (buyer-side shape — `other` is the seller).
Errors: 400 if inquiring on your own listing.

`Inquiry` shape:
```json
{
  "id": 99,
  "listing_id": 7,
  "listing_title": "1-day photoshoot in Miami",
  "message": "Are you available next week?",
  "contact_hint": "IG @buyer1",
  "status": "new",      // new | replied | closed
  "created_at": "5m ago",
  "other": {
    "id": 100,
    "username": "buyer1",
    "display_name": "Buyer One",
    "avatar_url": "",
    "avatar_color": "#FF3CAC"
  }
}
```

### GET /api/listings/categories
Returns the category enum. Both apps SHOULD cache this for at least a
session; the set is small + stable.

Auth: not required.
Response 200:
```json
[
  { "slug": "shoutout",   "label": "Social Media Shoutout" },
  { "slug": "photoshoot", "label": "Photo Shoot" },
  ...
]
```

### GET /api/me/listings
All my listings (including paused, which browse hides).

Auth: required.
Response 200: array of full `Listing` objects.

### GET /api/me/inquiries/inbox
Inquiries received on my listings.

Auth: required.
Response 200: array of `Inquiry` objects (seller-side shape — `other` is the buyer).

### GET /api/me/inquiries/sent
Inquiries I sent to other sellers.

Auth: required.
Response 200: array of `Inquiry` objects (buyer-side shape).

---

## Media uploads

### POST /api/upload
Upload an image or video to Cloudinary.

Auth: required.
Request: `multipart/form-data` with a single `file` field.
Limits: images ≤10 MB, videos ≤100 MB. Anything else → 400.
Response 200:
```json
{
  "url": "https://res.cloudinary.com/...",
  "public_id": "abcd1234",
  "type": "image" | "video"
}
```

Mobile usage pattern (creating a listing):
1. Pick photos from camera roll
2. For each photo, POST /api/upload (parallel OK)
3. Collect `url` strings into a `photos: [...]` array
4. POST /api/listings with that array

### POST /api/me/avatar
Set the current user's avatar. Falls back to data: URL if Cloudinary
isn't configured (dev only).

Auth: required.
Request: `multipart/form-data` with `file` (image, ≤10 MB).
Response 200: `{ "avatar_url": "https://..." }`

---

## Live streaming

### GET /api/live/active
Discover active streams.

Auth: optional.
Response 200: array of `LiveStream` objects.

`LiveStream` shape:
```json
{
  "id": 5,
  "title": "Live makeup tutorial",
  "owner": { "id": 42, "username": "...", "avatar_url": "..." },
  "mux_playback_id": "abc123",
  "is_live": true,
  "viewer_count": 12,
  "created_at": "12m ago"
}
```

The Mux HLS URL is `https://stream.mux.com/<mux_playback_id>.m3u8`.

### POST /api/live/start
Create a new live stream. Returns the RTMP ingest URL + stream key
the broadcaster needs.

Auth: required.
Request: `{ "title": "optional" }`
Response 201:
```json
{
  "id": 6,
  "title": "...",
  "rtmp_url": "rtmps://global-live.mux.com:443/app",
  "stream_key": "secret-do-not-log",
  "mux_playback_id": "..."
}
```

### GET /api/live/<id>
Stream detail.

Auth: optional.
Response 200: `LiveStream`.

### POST /api/live/<id>/end
End a stream. Owner-only.

Auth: required.
Response 200: `{ "ok": true }`

### WS /ws/live/<id>
Real-time chat + reactions while watching a stream. See
`mobile/WEBSOCKET.md` (to be written when we wire the viewer flow).

Wire format:
- Outgoing from client: `{ "type": "comment", "name": "...", "text": "...", "color": "#FF3CAC" }`
- Outgoing reaction: `{ "type": "reaction", "emoji": "🔥" }`
- Heartbeat: `{ "type": "ping" }` (server replies `{ "type": "pong" }`)
- Incoming broadcast: `comment` / `reaction` / `viewer_count_changed` / `stream_ended`

---

## Public endpoints (no auth)

These power the landing page and don't typically get called from mobile,
but listing for completeness:

| Method + Path | Purpose |
|---|---|
| `GET /api/region` | Geo-IP region detection (city / country). |
| `POST /api/contact` | Contact form. `{ name, email, message }`. |
| `POST /api/waitlist` | Waitlist signup. `{ email }`. |
| `GET /api/waitlist/stats` | Public counters: `{ total, today, this_week }`. |
| `POST /api/contests/enter` | Contest entry — captures email + handle. |
| `POST /api/event-drops` | Brand event-drop signup. |
| `POST /api/brand-verification` | Brand verification submission. |

---

## Rate limits

| Endpoint | Limit | Window |
|---|---|---|
| `POST /api/auth/login` | 20 per IP | 5 min |
| Login + per-account brute force | 5 fails | 15 min lock |
| `POST /api/upload` | 30 per user | 1 hour |
| `POST /api/listings` | 20 per user | 1 hour |
| `POST /api/listings/<id>/inquire` | 30 per user | 1 hour |
| Everything else | 240 per IP | 1 min |

Exceed → 429 with a `Retry-After` header in seconds.

---

## Versioning

No version path prefix in v1 (`/api/posts`, not `/api/v1/posts`). When
we break a response shape, we'll add `?v=2` query param + keep the old
shape under the default for a transition window. Mobile clients should
send `User-Agent: Synfluencers-iOS/<version>` / `Synfluencers-Android/<version>`
so the server can opt them into newer shapes once a minimum app version
is in the field.
