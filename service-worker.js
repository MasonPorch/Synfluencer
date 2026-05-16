/* Synfluencers — basic offline-first service worker.
 *
 *   Strategy:
 *     - HTML / CSS / JS / fonts: stale-while-revalidate (use cached
 *       copy, refresh in background)
 *     - /assets/* (images / videos): cache-first
 *     - everything else (API, etc.): network-first, fall back to
 *       cache when offline.
 *
 *   Bump CACHE_VERSION when shipping breaking changes.
 */
const CACHE_VERSION = 'syn-v12';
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

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Same-origin only. Skip cross-origin (CDNs handle their own caching).
  if (url.origin !== self.location.origin) return;

  // Never cache API responses — they're dynamic.
  if (url.pathname.startsWith('/api/')) return;

  // Images / videos under /assets/: cache-first
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then((cached) => cached ||
        fetch(req).then((res) => {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((c) => c.put(req, copy)).catch(() => {});
          return res;
        }).catch(() => cached))
    );
    return;
  }

  // HTML / CSS / JS: stale-while-revalidate
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkPromise = fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE_VERSION).then((c) => c.put(req, copy)).catch(() => {});
        return res;
      }).catch(() => cached);
      return cached || networkPromise;
    })
  );
});
