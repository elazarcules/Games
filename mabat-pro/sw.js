/* בראש טוב – עובד גם בלי אינטרנט (קודם מהרשת, ואם אין – מהמטמון).
   הכול מגיע מאותו אתר: אין גופנים, ספריות או מעקב מצד שלישי. */
const CACHE = 'good-sense-v29';
const META = 'good-sense-meta'; // the app's small reminder note (time, last training day, text)
const FILES = ['./img/fun/carmen-01.webp', './img/fun/carmen-03.webp', './img/fun/carmen-05.webp', './img/fun/carmen-06.webp', './img/fun/carmen-08.webp', './img/fun/sec-01.webp', './img/fun/sec-02.webp', './img/fun/sec-03.webp', './img/fun/sec-04.webp', './img/fun/sec-05.webp', './img/fun/sec-06.webp', './img/fun/sec-07.webp', './img/fun/sec-08.webp', './img/fun/sec-album.webp', './img/fun/sec-diary.webp', './design/tokens.css', './design/fonts.css', './design/guide.css', './design/app.css', './', './index.html', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './favicon-32.png', './icon-dark-180.png', './icon-dark-192.png', './favicon-dark-32.png', './badge-96.png',
  './fonts/noto-serif-hebrew-hebrew-500-normal.woff2', './fonts/noto-serif-hebrew-hebrew-700-normal.woff2', './fonts/noto-serif-hebrew-hebrew-900-normal.woff2', './fonts/noto-serif-hebrew-latin-700-normal.woff2',
  './fonts/assistant-hebrew-400-normal.woff2', './fonts/assistant-hebrew-600-normal.woff2', './fonts/assistant-hebrew-700-normal.woff2', './fonts/assistant-latin-400-normal.woff2', './fonts/assistant-latin-700-normal.woff2',
  './fonts/noto-emoji-0-400-normal.woff2', './fonts/noto-emoji-1-400-normal.woff2', './fonts/noto-emoji-2-400-normal.woff2', './fonts/noto-emoji-3-400-normal.woff2', './fonts/noto-emoji-4-400-normal.woff2', './fonts/noto-emoji-5-400-normal.woff2', './fonts/noto-emoji-6-400-normal.woff2', './fonts/noto-emoji-7-400-normal.woff2', './fonts/noto-emoji-8-400-normal.woff2', './fonts/noto-emoji-9-400-normal.woff2', './fonts/noto-emoji-10-400-normal.woff2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== META).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return;
  // Video uses range requests: leave it to the browser (offline, the poster image is shown)
  if (u.pathname.endsWith('.mp4')) return;
  // Pictures: from the cache first (a new version empties it). A failed picture is an error, never the page itself
  if (/\.(webp|png|jpe?g)$/.test(u.pathname)) {
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(m => m || fetch(e.request).then(r => {
      if (r.ok && r.status === 200) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(u.origin + u.pathname, cp)).catch(() => {}); }
      return r;
    })).catch(() => Response.error()));
    return;
  }
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok && r.status === 200) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)).catch(() => {}); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(m => m || (e.request.mode === 'navigate' ? caches.match('./index.html') : Response.error()))));
});

/* ---- a daily nudge without a calendar or a server (Android / Chrome, installed app) ----
   The browser wakes us now and then (Periodic Background Sync). We show at most one notification a day:
   after the chosen time, only if there was no training today, and not late at night. No network request is made. */
/* the day's line: the app stores a few and the day picks one (older notes have only a body) */
const lineOf = m => (m && Array.isArray(m.lines) && m.lines.length) ? (m.pre ? m.pre + ' · ' : '') + m.lines[Math.floor((Date.now() - new Date().getTimezoneOffset() * 6e4) / 864e5) % m.lines.length] : ((m && m.body) || 'הגיליון של היום מחכה');
const dk = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
async function remindCheck() {
  const c = await caches.open(META);
  const r = await c.match('./__remind.json'); if (!r) return;
  const m = await r.json().catch(() => null); if (!m || !m.on) return;
  const now = new Date(), today = dk(now);
  const shown = await c.match('./__shown.json').then(x => x ? x.text() : '').catch(() => '');
  if (m.last === today || shown === today) return;
  const [h, mi] = String(m.t || '09:00').split(':').map(Number);
  const start = h * 60 + (mi || 0), end = Math.max(Math.min(22 * 60, Math.max(21 * 60 + 30, start + 180)), start + 60) /* not after 22:00 unless the chosen time is late */, mins = now.getHours() * 60 + now.getMinutes();
  if (mins < start || mins > end) return;
  await self.registration.showNotification(m.title || 'בראש טוב', {
    body: lineOf(m), tag: 'gs-daily', icon: './icon-192.png', badge: './badge-96.png', lang: 'he', dir: 'rtl'
  });
  await c.put('./__shown.json', new Response(today));
  try { if (self.navigator.setAppBadge) await self.navigator.setAppBadge(1); } catch (e) {}
}
self.addEventListener('periodicsync', e => { if (e.tag === 'gs-remind') e.waitUntil(remindCheck().catch(() => {})); });
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    for (const w of ws) if ('focus' in w) return w.focus();
    return clients.openWindow('./');
  }));
});

/* ---- fixed-time reminder (Web Push from good-sense-push) ----
   The push arrives EMPTY: the text is written here, from the note the app keeps on the phone.
   A push must always show a notification (iPhone and Chrome require it); if a puzzle was already solved today
   – e.g. the "solved" signal didn't reach the service – the notification says so kindly instead of nudging. */
self.addEventListener('push', e => {
  e.waitUntil((async () => {
    let m = null;
    try { const c = await caches.open(META); const r = await c.match('./__remind.json'); m = r ? await r.json() : null; } catch (err) {}
    const done = !!(m && m.last === dk(new Date()));
    await self.registration.showNotification((m && m.title) || 'בראש טוב', {
      body: done ? ((m && m.done) || 'הגיליון של היום כבר נפתר. נתראה מחר.') : lineOf(m),
      tag: 'gs-daily', icon: './icon-192.png', badge: './badge-96.png', lang: 'he', dir: 'rtl'
    });
    if (!done) { try { if (self.navigator.setAppBadge) await self.navigator.setAppBadge(1); } catch (err) {} }
  })());
});
