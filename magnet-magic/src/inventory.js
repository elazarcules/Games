// Magnet Heroes (גיבורי המגנטים) — the tiles you own at home (optional), and whether a build fits.
const KEY = 'magnet-magic.inventory';
export const CLASSIC = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'];
export const RAINBOW8 = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'];

// Published contents of popular sets (shape letters as in geom.js).
export const PRESETS = [
  // classic shapes every brand has
  { id: 'mt32', he: 'Magna-Tiles 32', colors: CLASSIC, shapes: { S: 14, L: 2, T: 8, R: 4, I: 4 } },
  { id: 'mt74', he: 'Magna-Tiles 74', colors: CLASSIC, shapes: { S: 40, L: 6, T: 14, R: 6, I: 8 } },
  { id: 'mt100', he: 'Magna-Tiles 100', colors: CLASSIC, shapes: { S: 50, L: 4, T: 20, R: 11, I: 15 } },
  { id: 'pt100', he: 'Picasso 100', colors: CLASSIC, shapes: { S: 46, L: 8, T: 20, I: 12, J: 14 } },
  // sets with each maker's own pieces (staircases, spinner and the like are left out)
  { id: 'mt110', he: 'Magna-Tiles Metropolis 110', colors: CLASSIC, shapes: { L: 2, S: 56, T: 12, R: 12, I: 10, C: 2, O: 1, B: 1, Q: 4, W: 6, A: 1 } },
  { id: 'cx60', he: 'Connetix Starter 60', colors: RAINBOW8, shapes: { L: 6, S: 24, T: 6, R: 6, I: 6, W: 6, O: 6 } },
  { id: 'cx102', he: 'Connetix Creative 102', colors: RAINBOW8, shapes: { L: 6, S: 36, T: 12, R: 12, I: 12, W: 6, O: 6, H: 6, F: 6 } },
  { id: 'cx50t', he: 'Connetix Transport 50', colors: RAINBOW8, shapes: { Y: 1, C: 2, T: 3, R: 3, I: 2, O: 15, S: 4, W: 2, H: 18 } },
  { id: 'cx24s', he: 'Connetix Shape Expansion 24', colors: RAINBOW8, shapes: { P: 4, K: 4, E: 4, D: 4, Z: 4, Q: 4 } },
  { id: 'cx120p', he: 'Connetix Pastel Creative 120', colors: RAINBOW8, shapes: { L: 8, S: 48, T: 16, R: 16, I: 16, W: 8, Fr: 8 } },
  { id: 'cx48r', he: 'Connetix Creative Roads 48', colors: ['blue'], shapes: { U: 2, U3: 2, N: 12, Q: 4, S: 20, B: 2, M: 2, H: 4 } },
  { id: 'cx16ri', he: 'Connetix Ramps & Intersections 16', colors: ['blue'], shapes: { U: 2, U3: 2, N: 8, H: 4 } },
  { id: 'pm20t', he: 'Playmags Train 20', colors: CLASSIC, shapes: { C: 4, O: 16 } },
];

export function emptyInventory() {
  return { enabled: false, colorsRequired: false, shapes: {}, colors: {}, sets: [] };
}
export function loadInventory() {
  try { return Object.assign(emptyInventory(), JSON.parse(localStorage.getItem(KEY)) || {}); } catch { return emptyInventory(); }
}
export function saveInventory(inv) { try { localStorage.setItem(KEY, JSON.stringify(inv)); } catch {} }

// Spread a count over colours as evenly as the set does.
function spread(n, colors) {
  const out = {};
  colors.forEach((c, i) => { out[c] = Math.floor(n / colors.length) + (i < n % colors.length ? 1 : 0); });
  return out;
}
// Add a set to what you own (sets add up: two boxes, twice the tiles).
export function addPreset(inv, id) {
  const p = PRESETS.find(x => x.id === id);
  if (!p) return inv;
  inv.enabled = true;
  inv.sets = [...(inv.sets || []), id];
  for (const [s, n] of Object.entries(p.shapes)) {
    inv.shapes[s] = (inv.shapes[s] || 0) + n;
    const add = spread(n, p.colors);
    inv.colors[s] = inv.colors[s] || {};
    for (const [c, k] of Object.entries(add)) inv.colors[s][c] = (inv.colors[s][c] || 0) + k;
  }
  return inv;
}
export function setCount(inv, shape, n) {
  n = Math.max(0, Math.min(999, n | 0));
  const old = inv.shapes[shape] || 0;
  inv.shapes[shape] = n;
  // keep the colour split in step with the total: add to / take from the fullest colours
  const col = inv.colors[shape] = inv.colors[shape] || {};
  let diff = n - Object.values(col).reduce((a, b) => a + b, 0);
  if (old === 0 && diff > 0 && !Object.keys(col).length) Object.assign(col, spread(n, CLASSIC));
  else {
    const order = () => Object.keys(col).length ? Object.keys(col).sort((a, b) => col[b] - col[a]) : ['red'];
    while (diff > 0) { const c = order()[order().length - 1] || 'red'; col[c] = (col[c] || 0) + 1; diff--; }
    while (diff < 0) { const c = order()[0]; if (!col[c]) break; col[c]--; diff++; }
  }
  inv.enabled = true;
  return inv;
}
export function setColorCount(inv, shape, color, n) {
  const col = inv.colors[shape] = inv.colors[shape] || {};
  col[color] = Math.max(0, Math.min(999, n | 0));
  inv.shapes[shape] = Object.values(col).reduce((a, b) => a + b, 0);
  inv.enabled = true;
  return inv;
}
export const totalOwned = (inv) => Object.values(inv.shapes || {}).reduce((a, b) => a + b, 0);

// What is missing for a build, given its piece list. Empty object means it fits.
export function missing(inv, pieces) {
  const out = {};
  if (!inv || !inv.enabled) return out;
  if (inv.colorsRequired) {
    for (const [k, need] of Object.entries(pieces.byColor)) {
      const [s, c] = k.split('|');
      const have = (inv.colors[s] && inv.colors[s][c]) || 0;
      if (need > have) out[k] = need - have;
    }
  } else {
    for (const [s, need] of Object.entries(pieces.byShape)) {
      const have = inv.shapes[s] || 0;
      if (need > have) out[s] = need - have;
    }
  }
  return out;
}
export const missingCount = (m) => Object.values(m).reduce((a, b) => a + b, 0);

// When colours are not required, paint the build with colours you actually own,
// keeping its own colours wherever you have enough.
export function recolor(inv, specs) {
  if (!inv || !inv.enabled || inv.colorsRequired) return specs;
  const left = {};
  for (const [s, col] of Object.entries(inv.colors || {})) left[s] = { ...col };
  const out = specs.map(t => ({ ...t }));
  const pending = [];
  for (const t of out) {
    const l = left[t.s];
    if (!l || !Object.values(l).some(n => n > 0)) continue; // no colour info for this shape
    if (l[t.c] > 0) l[t.c]--;
    else pending.push(t);
  }
  for (const t of pending) {
    const l = left[t.s];
    const c = Object.keys(l).sort((a, b) => l[b] - l[a])[0];
    if (c && l[c] > 0) { t.c = c; l[c]--; }
  }
  return out;
}
