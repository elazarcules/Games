// =====================================================================================
// nav.js : console-style navigation. One highlighted item at a time, moved by d-pad, stick or arrow keys.
// Works on whatever buttons are visible in the top-most open screen, so screens need no wiring of their own.
// =====================================================================================
const SCREENS = ['end', 'set', 'menu']; // top-most first
const $ = id => document.getElementById(id);
let cur = null, onMove = () => { }, active = false;
const screen = () => SCREENS.map($).find(e => e && !e.hidden);
const items = () => { const s = screen(); return s ? [...s.querySelectorAll('button')].filter(b => !b.disabled && b.offsetParent !== null) : []; };
export function initNav(move) { onMove = move; addEventListener('pointerdown', () => clear(), true); }
export function clear() { active = false; cur?.classList.remove('foc'); cur = null; }
export function focus(el) { if (!el) return; if (cur !== el) cur?.classList.remove('foc'); cur = el; active = true; el.classList.add('foc'); el.focus({ preventScroll: true }); el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }
const first = L => L.find(b => b.classList.contains('main')) || L.find(b => b.classList.contains('big') && !b.classList.contains('alt')) || L[0];
// after a screen changes: keep a highlight only for people who navigate without touching the glass
export function refresh() { cur?.classList.remove('foc'); cur = null; if (active) focus(first(items())); }
export function move(dx, dy) {
  const L = items(); if (!L.length) return false; if (!cur || !L.includes(cur)) { focus(first(L)); onMove(); return true; }
  const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2; let best = null, score = 1e9;
  for (const b of L) { if (b === cur) continue; const r = b.getBoundingClientRect(), x = r.left + r.width / 2 - ax, y = r.top + r.height / 2 - ay, along = x * dx + y * dy, side = Math.abs(x * dy) + Math.abs(y * dx); if (along < 8) continue; const s = along + side * 2.4; if (s < score) { score = s; best = b; } }
  if (best) { focus(best); onMove(); } return !!best;
}
export function press() { const L = items(); if (!L.length) return false; if (!cur || !L.includes(cur)) { focus(first(L)); return true; } cur.classList.add('hit'); const c = cur; setTimeout(() => c.classList.remove('hit'), 140); c.click(); return true; }
export const isOpen = () => !!screen();
