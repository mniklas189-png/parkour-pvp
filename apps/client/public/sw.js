// Offline cache.
//  - hashed build assets: cache-first (immutable)
//  - weapon models / Draco decoder: stale-while-revalidate (instant load, refreshed after updates)
//  - HTML & everything else: network-first with offline fallback
const CACHE = 'vr-v7';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/account/')) return;
  if (url.pathname.includes('/assets/')) {
    e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(e.request)) || fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; })));
  } else if (url.pathname.includes('/models/') || url.pathname.includes('/draco/')) {
    e.respondWith(caches.open(CACHE).then(async (c) => {
      const hit = await c.match(e.request);
      const net = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
  } else {
    e.respondWith(fetch(e.request).then((r) => { const cl = r.clone(); if (r.ok) caches.open(CACHE).then((c) => c.put(e.request, cl)); return r; }).catch(() => caches.match(e.request)));
  }
});
