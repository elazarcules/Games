/* Word Quest service worker — offline-first.
   • install: pre-caches the app shell (one HTML file + manifest + icons)
   • navigation: stale-while-revalidate → opens instantly (even offline) and
     quietly fetches the newest version for next launch
   • other same-origin GETs: cache-first, filled on first use
   Bump CACHE when you deploy a new version to clean out old caches.
   Several games share this origin (elazarcules.github.io), so only caches
   whose name starts with PREFIX are ever deleted here. */
const PREFIX = 'wordquest-';
const CACHE = PREFIX + 'v3';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match('./index.html');
      const network = fetch(req).then((res) => { if (res.ok) cache.put('./index.html', res.clone()); return res; }).catch(() => null);
      return cached || (await network) || new Response('Offline', { status: 503 });
    }));
    return;
  }

  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  })));
});
