// Magnet Magic — build recipes for Watch Magic.
// Each step hangs one tile from a tile already placed, and names the pose by intent
// ("up", "lean", "close"...). The same snap rules a child uses resolve every step,
// so every show is a build a child could make by hand.
import { Vector3 } from 'three';
import { World, edgeCandidates, floorCandidate } from './geom.js';

const RAINBOW = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'];
const ring = (on, c, pick = 'up', dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]]) =>
  dirs.map((edge, i) => ({ s: 'S', c: Array.isArray(c) ? c[i % c.length] : c, on, edge, pick }));
const stack = (from, c, shape = 'S', pick = 'up') =>
  from.map((on, i) => ({ s: shape, c: Array.isArray(c) ? c[i % c.length] : c, on, edge: 'top', pick }));

function star() {
  const steps = [{ s: 'T', c: 'red', floor: [0, 0] }];
  for (let i = 1; i < 6; i++) steps.push({ s: 'T', c: RAINBOW[i], on: i - 1, edge: { touch: [0, 0] }, pick: 'flat' });
  for (let i = 0; i < 6; i++) steps.push({ s: 'T', c: RAINBOW[(i + 3) % 6], on: i, edge: 'free', pick: 'flat' });
  return steps;
}

export const RECIPES = [
  { id: 'cube', he: 'קוביית קסם', en: 'Magic Cube', stars: 1, finale: 'spin',
    steps: [{ s: 'S', c: 'blue', floor: [0, 0] }, ...ring(0, ['red', 'yellow', 'green', 'orange']), { s: 'S', c: 'purple', on: 1, edge: 'top', pick: 'close' }] },
  { id: 'pyramid', he: 'פירמידת פרעה', en: "Pharaoh's Pyramid", stars: 1, finale: 'bounce',
    steps: [{ s: 'S', c: 'yellow', floor: [0, 0] }, ...[[1, 0], [0, 1], [-1, 0], [0, -1]].map((edge, i) => ({ s: 'T', c: ['orange', 'yellow', 'orange', 'yellow'][i], on: 0, edge, pick: 'lean' }))] },
  { id: 'gem', he: 'יהלום משולשים', en: 'Triangle Gem', stars: 1, finale: 'spin',
    steps: [{ s: 'T', c: 'purple', floor: [0, 0] }, ...[0, 1, 2].map(e => ({ s: 'T', c: ['blue', 'green', 'red'][e], on: 0, edge: e, pick: 'lean' }))] },
  { id: 'tent', he: 'אוהל', en: 'Camping Tent', stars: 1, finale: 'bounce',
    steps: [{ s: 'S', c: 'green', floor: [0, 0] }, { s: 'T', c: 'yellow', on: 0, edge: [1, 0], pick: 'up' }, { s: 'T', c: 'yellow', on: 0, edge: [-1, 0], pick: 'up' },
      { s: 'S', c: 'orange', on: 0, edge: [0, 1], pick: 'close' }, { s: 'S', c: 'red', on: 0, edge: [0, -1], pick: 'close' }] },
  { id: 'sukkah', he: 'סוכה', en: 'Sukkah', stars: 1, finale: 'bounce',
    steps: [{ s: 'S', c: 'yellow', floor: [0, 0] }, ...ring(0, ['blue', 'orange', 'blue'], 'up', [[-1, 0], [0, -1], [1, 0]]), { s: 'S', c: 'green', on: 2, edge: 'top', pick: 'close' },
      { s: 'T', c: 'red', on: 4, edge: 'free', pick: 'up' }] },
  { id: 'house', he: 'בית קטן', en: 'Little House', stars: 1, finale: 'bounce',
    steps: [{ s: 'S', c: 'green', floor: [0, 0] }, ...ring(0, ['blue', 'yellow', 'blue', 'yellow']), ...stack([1, 2, 3, 4], 'red', 'T', 'lean')] },
  { id: 'rocket', he: 'טיל מחודד', en: 'Pointy Rocket', stars: 2, finale: 'launch',
    steps: [{ s: 'S', c: 'blue', floor: [0, 0] }, ...ring(0, 'blue'), ...stack([1, 2, 3, 4], ['yellow', 'purple', 'yellow', 'purple']), ...stack([5, 6, 7, 8], 'red', 'I', 'lean')] },
  { id: 'tower', he: 'מגדל הקשת', en: 'Rainbow Tower', stars: 2, finale: 'spin',
    steps: [{ s: 'S', c: 'purple', floor: [0, 0] }, ...ring(0, 'red'), ...stack([1, 2, 3, 4], 'orange'), ...stack([5, 6, 7, 8], 'yellow'), ...stack([9, 10, 11, 12], 'green'),
      { s: 'S', c: 'blue', on: 13, edge: 'top', pick: 'close' }] },
  { id: 'star', he: 'כוכב הקשת', en: 'Rainbow Star', stars: 2, finale: 'spin', steps: star() },
  { id: 'castle', he: 'מגדל הטירה', en: 'Castle Tower', stars: 3, finale: 'bounce',
    steps: [{ s: 'L', c: 'purple', floor: [0, 0] },
      ...[0, 1, 2, 3, 4, 5, 6, 7].map(e => ({ s: 'S', c: e % 2 ? 'blue' : 'purple', on: 0, edge: e, pick: 'up' })),
      ...stack([1, 2, 3, 4, 5, 6, 7, 8], ['purple', 'blue']),
      ...stack([9, 10, 11, 12, 13, 14, 15, 16], ['yellow', 'orange'], 'T', 'up')] },
];

function pickEdge(p, sel, w) {
  const free = p.edges.map((e, i) => i).filter(i => !p.bonds[i]);
  if (typeof sel === 'number') return p.bonds[sel] ? -1 : sel;
  if (sel === 'free') return free.length ? free[0] : -1;
  if (sel === 'top') return free.reduce((b, i) => (b < 0 || p.edges[i].mid.y > p.edges[b].mid.y + 1e-3 ? i : b), -1);
  if (sel && sel.touch) {
    const pt = sel.pt;
    return free.find(i => p.edges[i].a.distanceTo(pt) < 0.03 || p.edges[i].b.distanceTo(pt) < 0.03) ?? -1;
  }
  if (Array.isArray(sel)) {
    const d = new Vector3(sel[0], 0, sel[1]).normalize();
    return free.reduce((b, i) => {
      const v = p.edges[i].mid.clone().sub(p.center).setY(0).dot(d);
      return b < 0 || v > b.v + 1e-3 ? { i, v } : b;
    }, -1)?.i ?? -1;
  }
  return -1;
}

function pickCand(cs, rule, p, ei, w) {
  const cen = new Vector3();
  w.tiles.forEach(t => cen.add(t.center));
  cen.multiplyScalar(1 / Math.max(1, w.tiles.length));
  const ny = c => Math.abs(c.normal.y);
  const by = (list, f) => list.sort((a, b) => f(b) - f(a))[0] || null;
  switch (rule) {
    case 'up': return by(cs.filter(c => ny(c) < 0.05), c => c.centre.y);
    case 'flat': return by(cs.filter(c => ny(c) > 0.95 && Math.abs(c.centre.y - p.edges[ei].mid.y) < 0.05), c => c.closures);
    case 'lean': return by(cs.filter(c => ny(c) > 0.05 && ny(c) < 0.98 && c.centre.y > p.edges[ei].mid.y), c => c.closures * 10 + c.centre.y);
    case 'close': return by(cs.filter(c => c.closures > 0), c => c.closures * 10 + c.centre.y);
    case 'in': return by(cs.filter(c => ny(c) > 0.95), c => -c.centre.distanceTo(cen));
    case 'out': return by(cs.filter(c => ny(c) > 0.95), c => c.centre.distanceTo(cen));
    default: return null;
  }
}

// Turn a recipe into placed tiles, in build order. Throws if a step can't snap.
export function resolveRecipe(r) {
  const w = new World();
  const out = [];
  r.steps.forEach((st, i) => {
    let k;
    if (st.floor) {
      k = floorCandidate(w, st.s, new Vector3(st.floor[0], 0, st.floor[1]), st.turn || 0);
      if (!k) throw new Error(`${r.id} step ${i}: floor spot taken`);
    } else {
      const p = w.tiles[st.on];
      if (!p) throw new Error(`${r.id} step ${i}: no tile ${st.on}`);
      const sel = st.edge && st.edge.touch ? { touch: true, pt: new Vector3(st.edge.touch[0], 0, st.edge.touch[1]) } : st.edge;
      if (sel && sel.touch) sel.pt = w.tiles[0].verts[0].clone();
      const ei = pickEdge(p, sel, w);
      if (ei < 0) throw new Error(`${r.id} step ${i}: no free edge ${JSON.stringify(st.edge)}`);
      const cs = edgeCandidates(w, st.s, p, ei).map(c => ({ ...c, shape: st.s }));
      k = pickCand(cs, st.pick, p, ei, w);
      if (!k) throw new Error(`${r.id} step ${i}: no '${st.pick}' pose`);
    }
    const t = w.add(st.s, st.c, k.m);
    out.push({ shape: st.s, color: st.c, m: k.m.clone(), floor: !!st.floor, parent: k.parent ? w.tiles.indexOf(k.parent) : -1, ei: k.ei, ej: k.ej, phi: k.phi, seam: k.floor ? t.center.clone() : k.parent.edges[k.ei].mid.clone() });
  });
  return { id: r.id, tiles: out, world: w };
}
