// Network first so a new build shows up right away; the cache only serves the app shell offline.
// Streams, the proxy and anything outside the app's own folder (/, or /tuner/ when embedded in another site) are never touched.
const CACHE = 'tuner-shell-v1';
const BASE = new URL('./', location.href).pathname;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (!url.pathname.startsWith(BASE) || url.pathname.startsWith('/proxy') || url.pathname.startsWith('/api/')) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(async () => (await caches.match(e.request)) ?? (e.request.mode === 'navigate' ? caches.match(BASE) : Response.error())),
  );
});
