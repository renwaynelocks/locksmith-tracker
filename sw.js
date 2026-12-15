// Offline support: keeps a copy of the app on the device.
// Bump VERSION whenever the app changes so devices pick up the update.
const VERSION = 'v1.3.0';
const CACHE = `locksmith-${VERSION}`;
// The photo reader (about 7 MB) is saved the first time it's used and kept across updates.
const READER_CACHE = 'locksmith-reader-5.1.1';
const FILES = [
  './', 'index.html', 'app.css', 'config.js', 'manifest.webmanifest',
  'js/app.js', 'js/calc.js', 'js/data.js', 'js/db.js', 'js/entry.js', 'js/money.js', 'js/reports.js', 'js/ui.js',
  'js/boxes.js', 'js/schedule.js', 'js/tickets.js', 'js/ocr.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE && k !== READER_CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // never cache the database
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (req.mode === 'navigate') {
      return (await cache.match('index.html')) || fetch(req);
    }
    if (url.pathname.includes('/vendor/')) {
      const rc = await caches.open(READER_CACHE);
      const got = await rc.match(req, { ignoreSearch: true });
      if (got) return got;
      const res = await fetch(req);
      if (res.ok) rc.put(req, res.clone());
      return res;
    }
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try { return await fetch(req); } catch { return new Response('', { status: 504 }); }
  })());
});
