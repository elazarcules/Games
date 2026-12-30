// =====================================================================================
// screen.js : the game is always landscape and full screen. Loaded first, as a plain script, so that even the loading screen is right.
//   Safari does not let a page lock the orientation, so when the window is taller than wide the whole page is turned a quarter turn.
//   Sizes, touches, rectangles and media queries are then translated; the rest of the game only ever sees a landscape screen.
//   Full screen starts with the first tap (browsers demand a tap) and comes back with the next one if it was closed.
// =====================================================================================
(() => {
  const S = window.SCREEN = { w: 1, h: 1, rot: false };
  // a touch, and the box of an element, in the game's own coordinates
  S.point = e => S.rot ? { x: e.clientY, y: innerWidth - e.clientX } : { x: e.clientX, y: e.clientY };
  S.rect = el => { const r = el.getBoundingClientRect(); return S.rot ? { left: r.top, right: r.bottom, top: innerWidth - r.right, bottom: innerWidth - r.left, width: r.height, height: r.width } : r; };
  const swap = t => t.replace(/width|height|landscape|portrait/g, m => ({ width: 'height', height: 'width', landscape: 'portrait', portrait: 'landscape' })[m]);
  function queries() { for (const sh of document.styleSheets) { let R; try { R = sh.cssRules; } catch (e) { continue; } for (const r of R) if (r.media) { const o = r.__m ??= r.media.mediaText; if (!/width|height|orientation/.test(o)) continue; const t = S.rot ? swap(o) : o; if (r.media.mediaText !== t) r.media.mediaText = t; } } }
  function layout() {
    const W = innerWidth, H = innerHeight, b = document.body.style; S.rot = H > W; S.w = S.rot ? H : W; S.h = S.rot ? W : H;
    const r = document.documentElement.style; r.setProperty('--vw', S.w / 100 + 'px'); r.setProperty('--vh', S.h / 100 + 'px');
    if (S.rot) { b.position = 'fixed'; b.left = b.top = '0'; b.width = H + 'px'; b.height = W + 'px'; b.transformOrigin = '0 0'; b.transform = `translateX(${W}px) rotate(90deg)`; } else b.position = b.left = b.top = b.width = b.height = b.transformOrigin = b.transform = '';
    queries();
  }
  layout(); addEventListener('resize', layout); addEventListener('orientationchange', () => setTimeout(() => dispatchEvent(new Event('resize')), 250)); document.addEventListener('DOMContentLoaded', layout);
  const D = document, E = D.documentElement, alone = () => navigator.standalone || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches; let fails = 0;
  function full() {
    if (alone() || D.fullscreenElement || D.webkitFullscreenElement || fails > 1) return; const f = E.requestFullscreen || E.webkitRequestFullscreen; if (!f) { fails = 9; return; }
    try { const p = f.call(E, { navigationUI: 'hide' }); p?.then?.(() => { fails = 0; try { screen.orientation?.lock?.('landscape')?.catch?.(() => { }); } catch (e) { } }, () => { fails++; }); } catch (e) { fails++; }
  }
  addEventListener('click', full, true); addEventListener('touchend', full, { capture: true, passive: true });
})();
