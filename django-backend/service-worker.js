/* Synfluencers — offline-first service worker.
 *
 *   Strategy:
 *     - HTML / CSS / JS: NETWORK-FIRST (always fetch fresh; cache is the
 *       offline-only fallback). This means deploys land on the FIRST reload
 *       instead of the second — critical when we're shipping visual changes.
 *     - /assets/* (images / videos): cache-first (rarely change)
 *     - everything else (API, etc.): pass-through, never cached
 *
 *   CACHE_VERSION versioning:
 *     • Bumped by hand each time we ship a structural cache change
 *       (e.g. new core asset added, MIME map changed, fetch handler
 *       rewritten). Manual bumps are fine — there's no build step
 *       that mutates this file, so injecting a build hash would
 *       require CI plumbing we don't have yet.
 *     • TODO when CI lands: replace the literal below with a build-
 *       time substitution (e.g. `__BUILD_HASH__` token replaced
 *       during `collectstatic` or a pre-deploy shell hook).
 */
// v46 bump: Elly carousel trimmed from 21 (8 photos + 13 vids) to
// 5 vids. Visitors with the previous SW are still serving the
// deleted vids 06-13 + photos 06-13 from their on-device cache
// (cache-first for /assets/*). Bumping the version invalidates
// every old cached entry on next load — the new SW's `activate`
// handler deletes every cache key that isn't the current one.
const CACHE_VERSION = 'syn-v46';
const CORE_ASSETS = [
  '/',
  '/synfluencer.css',
  '/synfluencer.js',
  '/manifest.json',
  '/assets/sinfluencer-icon.png',
  '/assets/sinfluencer-favicon.png',
  '/assets/sinfluencer-logo.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(CORE_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Allow the page to nudge a waiting SW into immediate control if needed.
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Same-origin only. Skip cross-origin (CDNs handle their own caching).
  if (url.origin !== self.location.origin) return;

  // Never cache API responses — they're dynamic.
  if (url.pathname.startsWith('/api/')) return;

  // ── Video files: NEVER go through the SW cache ──
  // <video> uses HTTP Range requests to stream byte ranges. A
  // cache-first SW would store a 206 Partial Content response
  // and return it for EVERY subsequent range request, breaking
  // seeking + playback. Plus video files are too big to cache
  // sensibly. Let the browser talk to the server directly.
  if (/\.(mp4|m4v|mov|webm|ogv)$/i.test(url.pathname)) return;

  // Range requests (any file): also skip — Range is fundamentally
  // incompatible with cache-first semantics.
  if (req.headers.get('range')) return;

  // Images under /assets/: cache-first (they rarely change; new
  // versions pulled in via CACHE_VERSION bumps).
  // IMPORTANT: only cache 2xx responses. Earlier behavior cached 404s
  // when the server route was misconfigured, so every subsequent
  // request served the same stale 404 until the cache was bumped.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then((cached) => cached ||
        fetch(req).then((res) => {
          if (res && res.ok && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        }).catch(() => cached))
    );
    return;
  }

  // HTML / CSS / JS: NETWORK-FIRST. Try fresh from network with a short
  // timeout; fall back to cache only when offline. This is the change that
  // makes deploys land on the FIRST reload — no more "refresh twice to see
  // the new styles" foot-gun.
  event.respondWith(
    (async () => {
      try {
        const res = await fetch(req);
        // Tee the response: return one copy to the page, stash the other.
        const copy = res.clone();
        caches.open(CACHE_VERSION).then((c) => c.put(req, copy)).catch(() => {});
        return res;
      } catch (_) {
        const cached = await caches.match(req);
        if (cached) return cached;
        throw new Error('offline + no cache');
      }
    })()
  );
});
