/*
 * Small offline fallback. It caches only the signed-out offline page and the brand art it uses (fetched without cookies), and
 * serves that page when a navigation fails. API responses and personalised pages are never cached.
 */
const CACHE = 'irl-offline-v1';
const ASSETS = ['/brand/empty-states/offline.svg', '/brand/empty-states/offline-dark.svg', '/brand/logo/irl-around-horizontal-light-bg.svg', '/brand/logo/irl-around-horizontal-dark-bg.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const page = await fetch(new Request('/offline', { credentials: 'omit', cache: 'no-store' }));
      if (page.ok) {
        const html = await page.clone().text();
        await cache.put('/offline', page);
        // The page needs its own CSS and JS to look right without a connection.
        const assets = [...html.matchAll(/(?:href|src)="(\/_next\/static\/[^"]+)"/g)].map((m) => m[1]);
        await Promise.all([...new Set([...assets, ...ASSETS])].map((url) => cache.add(url).catch(() => undefined)));
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (await caches.match('/offline')) ?? Response.error()));
    return;
  }
  if (url.pathname.startsWith('/_next/static/') || ASSETS.includes(url.pathname)) {
    event.respondWith(caches.match(request).then((hit) => hit ?? fetch(request)));
  }
});
