/* עושים שכל – עובד גם בלי אינטרנט (קודם מהרשת, ואם אין – מהמטמון).
   הכול מגיע מאותו אתר: אין גופנים, ספריות או מעקב מצד שלישי. */
const CACHE = 'good-sense-v5';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './favicon-32.png',
  './fonts/rubik-hebrew-400-normal.woff2', './fonts/rubik-hebrew-500-normal.woff2', './fonts/rubik-hebrew-700-normal.woff2', './fonts/rubik-hebrew-800-normal.woff2',
  './fonts/rubik-latin-400-normal.woff2', './fonts/rubik-latin-700-normal.woff2',
  './img/hero.webp', './img/today.webp', './img/water.webp', './img/done.webp',
  './img/coach-ok.webp', './img/coach-clap.webp', './img/coach-turn.webp', './img/coach-calm.webp'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return;
  // Video uses range requests: leave it to the browser (offline, the poster image is shown)
  if (u.pathname.endsWith('.mp4')) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok && r.status === 200) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)).catch(() => {}); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(m => m || caches.match('./index.html'))));
});
