/* אריאל טורבו טרקטור – עובד גם בלי אינטרנט (קודם מהרשת, ואם אין – מהמטמון) */
const CACHE = 'ariel-turbo-tractor-v7';
const FILES = ['./', './img/icon-180.png', './img/icon-192.png', './img/icon-512.png', './img/icon-64.png', './img/logo.webp', './img/sky/city.webp', './img/sky/desert.webp', './img/sky/farm.webp', './img/sky/forest.webp', './img/sky/night.webp', './img/tex/asphalt_c.webp', './img/tex/asphalt_n.webp', './img/tex/bark_c.webp', './img/tex/bark_n.webp', './img/tex/concrete_c.webp', './img/tex/concrete_n.webp', './img/tex/dirt_c.webp', './img/tex/dirt_n.webp', './img/tex/grass_c.webp', './img/tex/grass_n.webp', './img/tex/plaster_c.webp', './img/tex/plaster_n.webp', './img/tex/stone_c.webp', './img/tex/stone_n.webp', './img/tex/wood_c.webp', './img/tex/wood_n.webp', './index.html', './js/audio.js', './js/avigail.js', './js/bake.js', './js/boy.js', './js/city.js', './js/corgi.js', './js/device.js', './js/effects.js', './js/feel.js', './js/game.js', './js/ground.js', './js/hud.js', './js/input.js', './js/lib/three.js', './js/litefx.js', './js/lod.js', './js/materials.js', './js/models.js', './js/music.js', './js/nature.js', './js/nav.js', './js/photo.js', './js/physics.js', './js/postfx.js', './js/screen.js', './js/trees.js', './js/util.js', './js/world.js', './manifest.json', './snd/bird-1.mp3', './snd/bird-2.mp3', './snd/bird-3.mp3', './snd/bird-4.mp3', './snd/car_crash-1.mp3', './snd/car_crash-2.mp3', './snd/dog-1.mp3', './snd/dog-3.mp3', './snd/dog-4.mp3', './snd/rain.mp3', './snd/splash-1.mp3', './snd/splash-3.mp3'];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
// the other games of this site keep their own caches: only old versions of this one are removed
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('ariel-turbo-tractor-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (FONT_HOSTS.includes(u.hostname)) {
    e.respondWith(caches.match(e.request).then(m => m || fetch(e.request).then(r => {
      const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); return r;
    })));
    return;
  }
  if (u.origin !== location.origin) return;
  // the soundtrack is large: a tune is kept the first time it is played, and survives updates of the game
  if (u.pathname.includes('/mus/')) {
    const MUSIC = 'ariel-music-v1';
    e.respondWith(caches.open(MUSIC).then(c => c.match(e.request).then(m => m || fetch(e.request).then(r => { if (r.status === 200) c.put(e.request, r.clone()); return r; }))));
    return;
  }
  e.respondWith(fetch(e.request).then(r => {
    if (r.status === 200) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(m => m || (e.request.mode === 'navigate' ? caches.match('./index.html') : Response.error()))));
});
