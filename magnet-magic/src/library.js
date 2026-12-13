// Magnet Magic — the build library: hand-made recipes plus families that
// generate a build of any size (towers, pyramids, castles, houses, rockets,
// trains, balls, cities). Generated builds are laid out with plain geometry,
// tile by tile, so even a 400-tile tower is instant.
import { Vector3, Matrix4 } from 'three';
import { World, SHAPES, floorCandidate, edgeCandidates } from './geom.js';
import { RECIPES, resolveRecipe } from './recipes.js';

const S3 = Math.sqrt(3);
const H3 = S3 / 2;
export const TILE_CM = 7.5; // one small square is 3 inches

export const SIZES = [
  { id: 's', he: 'קטן', max: 20 },
  { id: 'm', he: 'בינוני', max: 50 },
  { id: 'l', he: 'גדול', max: 120 },
  { id: 'xl', he: 'ענק', max: Infinity },
];
export const sizeOf = (n) => SIZES.find(s => n <= s.max).id;

const RAINBOW = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'];
const v3 = (x, y, z) => new Vector3(x, y, z);
const UP = v3(0, 1, 0);

// A tile whose local x axis runs along U and local y axis along V, local origin at O.
function at(O, U, V) {
  const u = U.clone().normalize(), v = V.clone().normalize();
  return new Matrix4().makeBasis(u, v, new Vector3().crossVectors(u, v)).setPosition(O);
}
const flat = (x, y, z) => at(v3(x, y, z), v3(1, 0, 0), v3(0, 0, -1));      // lying, local +y toward -z
const wall = (A, B) => at(A, B.clone().sub(A), UP);                          // standing on segment A→B
// A triangle-shaped tile on base A→B tipping toward `apex`.
function tri(A, B, apex) {
  const U = B.clone().sub(A).normalize();
  const mid = A.clone().add(B).multiplyScalar(0.5);
  return at(A, U, apex.clone().sub(mid));
}

// Corners of a regular k-gon with unit sides, centred at (cx, cz), first edge along +x at the front.
function polygon(k, cx = 0, cz = 0) {
  const R = 1 / (2 * Math.sin(Math.PI / k));
  const out = [];
  for (let i = 0; i < k; i++) {
    const th = -Math.PI / 2 - Math.PI / k + (2 * Math.PI * i) / k;
    out.push(v3(cx + R * Math.cos(th), 0, cz - R * Math.sin(th)));
  }
  return out;
}
// Footprint outlines: list of corner points going round, every side 1 long.
function squareRing(n, x0 = 0, z0 = 0) {
  const P = [];
  for (let i = 0; i < n; i++) P.push(v3(x0 + i, 0, z0));
  for (let i = 0; i < n; i++) P.push(v3(x0 + n, 0, z0 - i));
  for (let i = 0; i < n; i++) P.push(v3(x0 + n - i, 0, z0 - n));
  for (let i = 0; i < n; i++) P.push(v3(x0, 0, z0 - n + i));
  return P;
}
const lift = (p, y) => v3(p.x, y, p.z);

// A ring of walls on a closed outline at height y.
function ringWalls(out, P, y, shape, color, pick) {
  for (let i = 0; i < P.length; i++) {
    const a = lift(P[i], y), b = lift(P[(i + 1) % P.length], y);
    out.push({ s: pick ? pick(i, P.length) || shape : shape, c: typeof color === 'function' ? color(i) : color, m: wall(a, b) });
  }
}

// Pointed roof of k triangles over a regular polygon (sides of length 1).
function cone(out, P, y, shape, color) {
  const k = P.length;
  const hT = { T: H3, I: 1.5, J: 1.83 }[shape];
  const c = P.reduce((s, p) => s.add(p), v3(0, 0, 0)).multiplyScalar(1 / k);
  const apo = 1 / (2 * Math.tan(Math.PI / k));
  const H = Math.sqrt(Math.max(0.0001, hT * hT - apo * apo));
  const apex = v3(c.x, y + H, c.z);
  for (let i = 0; i < k; i++) out.push({ s: shape, c: typeof color === 'function' ? color(i) : color, m: tri(lift(P[i], y), lift(P[(i + 1) % k], y), apex) });
  return y + H;
}

// Square pyramid of side n, faces tiled with equilateral triangles.
function pyramidFaces(out, x0, z0, n, y, color) {
  const corners = [v3(x0, y, z0), v3(x0 + n, y, z0), v3(x0 + n, y, z0 - n), v3(x0, y, z0 - n)];
  const apex = v3(x0 + n / 2, y + n / Math.SQRT2, z0 - n / 2);
  for (let f = 0; f < 4; f++) {
    const A = corners[f], B = corners[(f + 1) % 4];
    const U = B.clone().sub(A).normalize();
    const mid = A.clone().add(B).multiplyScalar(0.5);
    const V = apex.clone().sub(mid).normalize(); // up the slope; the slope is n * H3 long
    const P = (u, w) => A.clone().addScaledVector(U, u).addScaledVector(V, w * H3);
    for (let r = 0; r < n; r++) {
      for (let i = 0; i < n - r; i++) {
        const u0 = i + r / 2;
        out.push({ s: 'T', c: color(f, r, 0), m: at(P(u0, r), U, V) });                       // pointing up the slope
        if (i < n - r - 1) out.push({ s: 'T', c: color(f, r, 1), m: at(P(u0 + 1.5, r + 1), U.clone().negate(), V.clone().negate()) }); // pointing down
      }
    }
  }
  return y + n / Math.SQRT2;
}

// Gable roof over a w × d box: d squares a side at 60°, gables of d² triangles.
function gableRoof(out, x0, z0, w, d, y, roofColor, gableColor) {
  for (let i = 0; i < w; i++) {
    for (let k = 0; k < d; k++) {
      // front slope
      const A = v3(x0 + i, y + k * H3, z0 - k * 0.5);
      out.push({ s: 'S', c: roofColor, m: at(A, v3(1, 0, 0), v3(0, H3, -0.5)) });
      // back slope
      const B = v3(x0 + i + 1, y + k * H3, z0 - d + k * 0.5);
      out.push({ s: 'S', c: roofColor, m: at(B, v3(-1, 0, 0), v3(0, H3, 0.5)) });
    }
  }
  // gables: equilateral triangle of side d at each end, tiled with d² triangles
  for (const xx of [x0, x0 + w]) {
    const A = v3(xx, y, z0), U = v3(0, 0, -1), V = UP;
    const P = (u, r) => A.clone().addScaledVector(U, u).addScaledVector(V, r * H3);
    for (let r = 0; r < d; r++) {
      for (let i = 0; i < d - r; i++) {
        const u0 = i + r / 2;
        out.push({ s: 'T', c: gableColor, m: at(P(u0, r), U, V) });
        if (i < d - r - 1) out.push({ s: 'T', c: gableColor, m: at(P(u0 + 1.5, r + 1), U.clone().negate(), V.clone().negate()) });
      }
    }
  }
}

// ---------------- the families ----------------
const colorScheme = {
  rainbow: (lvl) => RAINBOW[lvl % RAINBOW.length],
  stripes: (lvl) => (lvl % 2 ? 'blue' : 'yellow'),
  fire: (lvl) => ['red', 'orange', 'yellow'][lvl % 3],
  sea: (lvl) => ['blue', 'teal', 'green'][lvl % 3],
};

function tower({ base = 'sq1', h = 5, roof = 'pyr', colors = 'rainbow' }) {
  const out = [];
  const col = colorScheme[colors] || colorScheme.rainbow;
  let P, floorTile = null;
  if (base === 'sq1') { P = squareRing(1, -0.5, 0.5); floorTile = { s: 'S', m: flat(-0.5, 0, 0.5) }; }
  else if (base === 'sq2') { P = squareRing(2, -1, 1); floorTile = { s: 'L', m: flat(-1, 0, 1) }; }
  else if (base === 'sq3') { P = squareRing(3, -1.5, 1.5); }
  else if (base === 'hex') { P = polygon(6); floorTile = { s: 'X', m: polyFloor(P) }; }
  else { P = polygon(3); floorTile = { s: 'T', m: polyFloor(P) }; }
  if (floorTile) out.push({ ...floorTile, c: 'blue' });
  for (let l = 0; l < h; l++) {
    // a window in every other level on the front, for the bigger towers
    ringWalls(out, P, l, 'S', col(l), (i) => (l % 2 === 1 && i === 0 && h > 3 ? 'W' : null));
  }
  const top = h;
  if (base === 'sq1') cone(out, P, top, roof === 'spire' ? 'J' : roof === 'tall' ? 'I' : 'T', 'red');
  else if (base === 'sq2' || base === 'sq3') {
    const n = base === 'sq2' ? 2 : 3;
    pyramidFaces(out, P[0].x, P[0].z, n, top, (f, r) => (r % 2 ? 'orange' : 'red'));
  } else if (base === 'hex') cone(out, P, top, roof === 'spire' ? 'J' : 'I', 'red');
  else cone(out, P, top, 'T', 'red');
  return out;
}
function polyFloor(P) {
  // a regular polygon tile lying on the floor, its first edge on P[0]→P[1]
  return at(P[0], P[1].clone().sub(P[0]), P[2].clone().sub(P[1]).projectOnPlane(P[1].clone().sub(P[0]).normalize()).normalize().setY(0));
}

function pyramid({ n = 3 }) {
  const out = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) out.push({ s: 'S', c: 'orange', m: flat(i - n / 2, 0, n / 2 - j) });
  pyramidFaces(out, -n / 2, n / 2, n, 0, (f, r, down) => (down ? 'orange' : r % 2 ? 'yellow' : 'orange'));
  return out;
}

function castle({ w = 4, h = 2 }) {
  const out = [];
  const H = h + 2;
  const x0 = -w / 2, z0 = w / 2;
  const towers = [[x0, z0], [x0 + w - 1, z0], [x0 + w - 1, z0 - w + 1], [x0, z0 - w + 1]];
  // corner towers, built up level by level, with windows high up
  for (let l = 0; l < H; l++) {
    for (const [tx, tz] of towers) ringWalls(out, squareRing(1, tx, tz), l, 'S', l >= h ? 'purple' : 'blue', (i) => (l === H - 2 && i % 2 === 0 ? 'W' : null));
    if (l < h) {
      // curtain walls between the towers; the gate in the middle of the front
      const segs = [];
      for (let i = 1; i < w - 1; i++) segs.push([v3(x0 + i, l, z0), v3(x0 + i + 1, l, z0), i === Math.floor(w / 2) && l === 0 ? 'O' : 'S']);
      for (let i = 1; i < w - 1; i++) segs.push([v3(x0 + w, l, z0 - i), v3(x0 + w, l, z0 - i - 1), 'S']);
      for (let i = 1; i < w - 1; i++) segs.push([v3(x0 + w - i, l, z0 - w), v3(x0 + w - i - 1, l, z0 - w), 'S']);
      for (let i = 1; i < w - 1; i++) segs.push([v3(x0, l, z0 - w + i), v3(x0, l, z0 - w + i + 1), 'S']);
      for (const [a, b, s] of segs) out.push({ s, c: s === 'O' ? 'orange' : 'yellow', m: wall(a, b) });
    }
  }
  // battlements on the curtain walls
  for (let i = 1; i < w - 1; i += 2) {
    out.push({ s: 'H', c: 'yellow', m: wall(v3(x0 + i, h, z0), v3(x0 + i + 1, h, z0)) });
    out.push({ s: 'H', c: 'yellow', m: wall(v3(x0 + w - i, h, z0 - w), v3(x0 + w - i - 1, h, z0 - w)) });
  }
  for (const [tx, tz] of towers) cone(out, squareRing(1, tx, tz), H, 'I', 'red');
  return out;
}

function house({ w = 2, d = 1, f = 1 }) {
  const out = [];
  const x0 = -w / 2, z0 = d / 2;
  for (let l = 0; l < f; l++) {
    const P = [];
    for (let i = 0; i < w; i++) P.push(v3(x0 + i, 0, z0));
    for (let i = 0; i < d; i++) P.push(v3(x0 + w, 0, z0 - i));
    for (let i = 0; i < w; i++) P.push(v3(x0 + w - i, 0, z0 - d));
    for (let i = 0; i < d; i++) P.push(v3(x0, 0, z0 - d + i));
    const door = Math.floor(w / 2);
    ringWalls(out, P, l, 'S', l % 2 ? 'teal' : 'yellow', (i) => (l === 0 && i === door ? 'O' : (i % 2 === 1 || (l > 0 && i < w && i % 2 === 0)) ? 'W' : null));
  }
  gableRoof(out, x0, z0, w, d, f, 'red', 'orange');
  return out;
}

function rocket({ n = 5, body = 'sq' }) {
  const out = [];
  const P = body === 'hex' ? polygon(6) : squareRing(1, -0.5, 0.5);
  out.push({ s: body === 'hex' ? 'X' : 'S', c: 'blue', m: body === 'hex' ? polyFloor(P) : flat(-0.5, 0, 0.5) });
  for (let l = 0; l < n; l++) ringWalls(out, P, l, 'S', l === n - 2 ? 'yellow' : l % 3 === 1 ? 'blue' : 'purple', (i) => (l === n - 2 && i === 0 ? 'W' : null));
  // fins on alternate corners, standing out along the diagonal
  const c = P.reduce((s, p) => s.add(p), v3(0, 0, 0)).multiplyScalar(1 / P.length);
  P.forEach((p, i) => {
    if (body === 'hex' && i % 2) return;
    const outDir = p.clone().sub(c).setY(0).normalize();
    out.push({ s: 'R', c: 'red', m: at(p.clone(), outDir, UP) });
  });
  cone(out, P, n, body === 'hex' ? 'J' : 'I', 'red');
  return out;
}

function train({ n = 3 }) {
  const out = [];
  const L = 2; // a car base is 2 long
  for (let k = 0; k < n; k++) {
    const x = (n * L) / 2 - (k + 1) * L; // engine at the front (+x)
    const y = 0.22;
    out.push({ s: 'C', c: k === 0 ? 'red' : RAINBOW[(k + 2) % RAINBOW.length], m: flat(x, y, 0.5) });
    const c = k === 0 ? 'red' : RAINBOW[(k + 2) % RAINBOW.length];
    // sides (windows on the cars), ends, a long rectangle for the roof
    for (const z of [0.5, -0.5]) {
      for (let i = 0; i < 2; i++) {
        const a = v3(x + i, y, z), b = v3(x + i + 1, y, z);
        out.push({ s: k > 0 && i === 0 ? 'W' : 'S', c, m: z > 0 ? wall(a, b) : wall(b, a) });
      }
    }
    if (k === 0) out.push({ s: 'S', c, m: wall(v3(x + L, y, 0.5), v3(x + L, y, -0.5)) }); // cars share the wall in between
    out.push({ s: 'S', c, m: wall(v3(x, y, -0.5), v3(x, y, 0.5)) });
    out.push({ s: 'B', c: k === 0 ? 'yellow' : 'blue', m: flat(x, y + 1, 0.5) });
    if (k === 0) out.push({ s: 'J', c: 'purple', m: wall(v3(x + L, y + 1, 0.5), v3(x + L, y + 1, -0.5)) }); // funnel at the front
  }
  return out;
}

function city({ n = 2 }) {
  const out = [];
  const step = 4;
  let k = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const ox = (i - (n - 1) / 2) * step, oz = (j - (n - 1) / 2) * step;
      const kind = (i + j * 2 + k) % 3;
      const part = kind === 0 ? tower({ base: 'sq1', h: 4 + ((i * 3 + j * 5) % 6), colors: ['rainbow', 'sea', 'fire'][(i + j) % 3] })
        : kind === 1 ? house({ w: 2, d: 1, f: 1 + ((i + j) % 2) })
          : tower({ base: 'sq2', h: 3 + ((i + j) % 4), colors: 'stripes' });
      const T = new Matrix4().makeTranslation(ox, 0, oz);
      for (const t of part) out.push({ ...t, m: t.m.clone().premultiply(T) });
      k++;
    }
  }
  return out;
}

// Solids whose faces all touch one sphere: grown face by face with the snap
// engine, keeping each new face at its distance from the centre.
const SOLIDS = {
  tetra: { he: 'טטרהדרון', faces: { T: 4 }, dist: { T: 0.20412 }, folds: [109.4712] },
  cube: { he: 'קובייה', faces: { S: 6 }, dist: { S: 0.5 }, folds: [90] },
  octa: { he: 'אוקטהדרון', faces: { T: 8 }, dist: { T: 0.40825 }, folds: [70.5288] },
  icosa: { he: 'כדור משולשים', faces: { T: 20 }, dist: { T: 0.75576 }, folds: [41.8103] },
  dodeca: { he: 'כדור מחומשים', faces: { P: 12 }, dist: { P: 1.11352 }, folds: [63.4349] },
  cubocta: { he: 'קובוקטהדרון', faces: { S: 6, T: 8 }, dist: { S: 0.70711, T: 0.8165 }, folds: [54.7356] },
  rhombi: { he: 'כדור ענק', faces: { S: 18, T: 8 }, dist: { S: 1.20711, T: 1.27428 }, folds: [45, 35.2644] },
  hexprism: { he: 'מנסרה משושה', faces: { X: 2, S: 6 }, dist: null },
  pentprism: { he: 'מנסרה מחומשת', faces: { P: 2, S: 5 }, dist: null },
  triprism: { he: 'מנסרה משולשת', faces: { T: 2, S: 3 }, dist: null },
};
const SOLID_COLORS = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'];

function solid({ kind = 'icosa' }) {
  const sp = SOLIDS[kind];
  const w = new World();
  const order = Object.keys(sp.faces);
  if (!sp.dist) { // prisms: floor polygon, square walls, lid
    const cap = order[0];
    const base = w.add(cap, 'blue', floorCandidate(w, cap, new Vector3(0, 0, 0)).m);
    base.edges.forEach((_, i) => {
      const c = edgeCandidates(w, 'S', base, i).find(c => Math.abs(c.normal.y) < 0.05 && c.centre.y > 0.3);
      if (c) w.add('S', SOLID_COLORS[i % SOLID_COLORS.length], c.m);
    });
    const wall1 = w.tiles[1];
    const top = wall1.edges.findIndex((e, k) => !wall1.bonds[k].length && e.a.y > 0.9);
    const lid = edgeCandidates(w, cap, wall1, top).sort((a, b) => b.closures - a.closures)[0];
    if (lid) w.add(cap, 'blue', lid.m);
    return w.tiles.map(t => ({ s: t.shape, c: t.color, m: t.m.clone() }));
  }
  const first = order[order.length > 1 ? 0 : 0];
  const base = w.add(first, SOLID_COLORS[0], floorCandidate(w, first, new Vector3(0, 0, 0)).m);
  const O = base.center.clone().add(new Vector3(0, sp.dist[first], 0));
  const left = { ...sp.faces };
  left[first]--;
  let guard = 0;
  while (Object.values(left).some(n => n > 0) && guard++ < 200) {
    let placed = false;
    // lowest free edge first, so the ball grows from the floor up
    const free = [];
    for (const t of w.tiles) t.edges.forEach((e, i) => { if (!t.bonds[i].length) free.push({ t, i, y: e.mid.y }); });
    free.sort((a, b) => a.y - b.y);
    for (const { t, i } of free) {
      for (const s of order) {
        if (!left[s]) continue;
        const cs = edgeCandidates(w, s, t, i, sp.folds);
        const c = cs.find(c => Math.abs(c.centre.distanceTo(O) - sp.dist[s]) < 0.03);
        if (c) { w.add(s, SOLID_COLORS[w.tiles.length % SOLID_COLORS.length], c.m); left[s]--; placed = true; break; }
      }
      if (placed) break;
    }
    if (!placed) break;
  }
  return w.tiles.map(t => ({ s: t.shape, c: t.color, m: t.m.clone() }));
}

// ---------------- family table ----------------
// Each family: sliders for the size builder, the cards it shows, and its victory dance.
export const FAMILIES = [
  { id: 'special', he: 'מבנים מיוחדים', icon: 'I' },
  {
    id: 'tower', he: 'מגדלים', icon: 'S', make: tower, finale: 'tower',
    params: [
      { key: 'base', he: 'בסיס', options: [['sq1', 'ריבוע'], ['sq2', 'ריבוע גדול'], ['sq3', 'ענק 3×3'], ['hex', 'משושה'], ['tri', 'משולש']] },
      { key: 'h', he: 'קומות', min: 1, max: 40, def: 6 },
      { key: 'roof', he: 'גג', options: [['pyr', 'פירמידה'], ['tall', 'גבוה'], ['spire', 'צריח']] },
      { key: 'colors', he: 'צבעים', options: [['rainbow', 'קשת'], ['stripes', 'פסים'], ['fire', 'אש'], ['sea', 'ים']] },
    ],
    name: (p) => `מגדל ${p.h} קומות`,
    presets: [
      { base: 'sq1', h: 3 }, { base: 'tri', h: 4 }, { base: 'sq1', h: 6, roof: 'tall' }, { base: 'hex', h: 4 },
      { base: 'sq1', h: 10, roof: 'spire', colors: 'fire' }, { base: 'sq2', h: 5, colors: 'stripes' }, { base: 'hex', h: 8, colors: 'sea' },
      { base: 'sq1', h: 15, roof: 'spire' }, { base: 'sq2', h: 10 }, { base: 'sq1', h: 20, roof: 'spire', colors: 'sea' },
      { base: 'sq3', h: 6, colors: 'fire' }, { base: 'hex', h: 15, roof: 'spire' }, { base: 'sq1', h: 30, roof: 'spire' },
      { base: 'sq2', h: 20, colors: 'sea' }, { base: 'sq3', h: 15 }, { base: 'sq2', h: 40, colors: 'rainbow' },
    ],
  },
  {
    id: 'pyramid', he: 'פירמידות', icon: 'T', make: pyramid, finale: 'pyramid',
    params: [{ key: 'n', he: 'גודל', min: 1, max: 9, def: 3 }],
    name: (p) => `פירמידה ${p.n}×${p.n}`,
    presets: [{ n: 1 }, { n: 2 }, { n: 3 }, { n: 4 }, { n: 5 }, { n: 6 }, { n: 8 }],
  },
  {
    id: 'castle', he: 'טירות', icon: 'O', make: castle, finale: 'castle',
    params: [{ key: 'w', he: 'רוחב', min: 3, max: 9, def: 4 }, { key: 'h', he: 'גובה החומה', min: 1, max: 4, def: 2 }],
    name: (p) => `טירה ${p.w}×${p.w}`,
    presets: [{ w: 3, h: 1 }, { w: 4, h: 2 }, { w: 5, h: 2 }, { w: 6, h: 3 }, { w: 8, h: 3 }, { w: 9, h: 4 }],
  },
  {
    id: 'house', he: 'בתים', icon: 'W', make: house, finale: 'house',
    params: [{ key: 'w', he: 'רוחב', min: 1, max: 6, def: 2 }, { key: 'd', he: 'עומק', min: 1, max: 4, def: 1 }, { key: 'f', he: 'קומות', min: 1, max: 5, def: 1 }],
    name: (p) => (p.f > 2 ? `בניין ${p.f} קומות` : p.w >= 3 ? 'בית גדול' : 'בית'),
    presets: [{ w: 1, d: 1, f: 1 }, { w: 2, d: 1, f: 1 }, { w: 2, d: 2, f: 2 }, { w: 3, d: 2, f: 2 }, { w: 4, d: 3, f: 3 }, { w: 6, d: 4, f: 5 }],
  },
  {
    id: 'rocket', he: 'טילים', icon: 'I', make: rocket, finale: 'launch',
    params: [{ key: 'n', he: 'גובה', min: 2, max: 20, def: 5 }, { key: 'body', he: 'גוף', options: [['sq', 'מרובע'], ['hex', 'משושה']] }],
    name: (p) => (p.n >= 10 ? 'טיל ענק' : 'טיל'),
    presets: [{ n: 3 }, { n: 6 }, { n: 6, body: 'hex' }, { n: 10 }, { n: 14, body: 'hex' }, { n: 20 }],
  },
  {
    id: 'train', he: 'רכבות', icon: 'C', make: train, finale: 'drive',
    params: [{ key: 'n', he: 'קרונות', min: 1, max: 12, def: 3 }],
    name: (p) => (p.n === 1 ? 'קטר' : `רכבת ${p.n} קרונות`),
    presets: [{ n: 1 }, { n: 3 }, { n: 5 }, { n: 8 }, { n: 12 }],
  },
  {
    id: 'ball', he: 'כדורים וגבישים', icon: 'P', make: solid, finale: 'roll',
    params: [{ key: 'kind', he: 'צורה', options: Object.entries(SOLIDS).map(([k, v]) => [k, v.he]) }],
    name: (p) => SOLIDS[p.kind].he,
    presets: Object.keys(SOLIDS).map(kind => ({ kind })),
  },
  {
    id: 'city', he: 'ערים', icon: 'X', make: city, finale: 'city',
    params: [{ key: 'n', he: 'שכונות', min: 2, max: 5, def: 2 }],
    name: (p) => `עיר ${p.n * p.n} בניינים`,
    presets: [{ n: 2 }, { n: 3 }, { n: 4 }],
  },
];
export const FAMILY = Object.fromEntries(FAMILIES.map(f => [f.id, f]));

function defaults(fam) {
  const p = {};
  for (const q of fam.params || []) p[q.key] = q.options ? q.options[0][0] : q.def;
  return p;
}
export function paramsWith(fam, p) { return { ...defaults(fam), ...p }; }

const specCache = new Map();
function specsFor(e) {
  if (specCache.has(e.id)) return specCache.get(e.id);
  let specs;
  if (e.recipe) specs = resolveRecipe(e.recipe).tiles.map(t => ({ s: t.shape, c: t.color, m: t.m }));
  else specs = FAMILY[e.family].make(e.params);
  specCache.set(e.id, specs);
  return specs;
}

function starsFor(n) { return n <= 12 ? 1 : n <= 25 ? 2 : n <= 50 ? 3 : n <= 120 ? 4 : 5; }

// Make a library entry for a family and parameter set (also used by the size builder).
export function makeEntry(familyId, p) {
  const fam = FAMILY[familyId];
  const params = paramsWith(fam, p);
  const id = familyId + ':' + (fam.params || []).map(q => params[q.key]).join('-');
  const e = { id, family: familyId, params, he: fam.name(params), finale: fam.finale, generated: true };
  e.specs = () => specsFor(e);
  e.count = () => e.specs().length;
  e.stars = starsFor(e.count());
  if (familyId === 'train') e.smoke = 8; // the funnel of the engine
  if (familyId === 'rocket') e.launch = 0;
  return e;
}

let entries = null;
export function libraryEntries() {
  if (entries) return entries;
  entries = [];
  for (const r of RECIPES) {
    const e = { ...r, id: r.id, family: 'special', recipe: r, generated: false };
    e.specs = () => specsFor(e);
    e.count = () => r.steps.length;
    entries.push(e);
  }
  for (const fam of FAMILIES) for (const p of fam.presets || []) entries.push(makeEntry(fam.id, p));
  return entries;
}
export function entryById(id) {
  const hit = libraryEntries().find(e => e.id === id);
  if (hit) return hit;
  const [fam, rest] = id.split(':');
  if (!FAMILY[fam] || !rest) return null;
  const vals = rest.split('-');
  const p = {};
  (FAMILY[fam].params || []).forEach((q, i) => { p[q.key] = q.options ? vals[i] : Number(vals[i]); });
  return makeEntry(fam, p);
}

// Pieces needed, by shape and by shape+colour.
export function pieceList(e) {
  const byShape = {}, byColor = {};
  for (const t of e.specs()) {
    byShape[t.s] = (byShape[t.s] || 0) + 1;
    const k = t.s + '|' + t.c;
    byColor[k] = (byColor[k] || 0) + 1;
  }
  return { byShape, byColor, total: e.count() };
}
// Hand-made recipes know their pieces without being solved.
export function quickPieces(e) {
  if (!e.recipe) return pieceList(e);
  const byShape = {}, byColor = {};
  for (const st of e.recipe.steps) {
    byShape[st.s] = (byShape[st.s] || 0) + 1;
    const k = st.s + '|' + st.c;
    byColor[k] = (byColor[k] || 0) + 1;
  }
  return { byShape, byColor, total: e.recipe.steps.length };
}

// Bounding size in tiles (for "how tall is it in real life").
export function extent(e) {
  let x0 = Infinity, x1 = -Infinity, y1 = 0, z0 = Infinity, z1 = -Infinity;
  const p = new Vector3();
  for (const t of e.specs()) {
    for (const [x, y] of SHAPES[t.s]) {
      p.set(x, y, 0).applyMatrix4(t.m);
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z);
    }
  }
  return { w: x1 - x0, d: z1 - z0, h: y1 };
}

// Lay the tiles into a world in order; each one remembers the tile it snaps onto
// (for the flying show and the step-by-step instructions).
const resCache = new Map();
export function resolveEntry(e) {
  if (resCache.has(e.id)) return resCache.get(e.id);
  let res;
  if (e.recipe) res = resolveRecipe(e.recipe);
  else {
    const w = new World();
    const tiles = [];
    for (const sp of e.specs()) {
      const t = w.add(sp.s, sp.c, sp.m);
      let parent = null, ei = -1, seam = t.center.clone();
      t.bonds.forEach((list, i) => list.forEach(b => {
        if (parent && w.tiles.indexOf(parent) < w.tiles.indexOf(b.tile)) return;
        parent = b.tile; ei = b.edge; seam = t.edges[i].mid.clone();
      }));
      const floor = !parent;
      tiles.push({ shape: sp.s, color: sp.c, m: sp.m, floor, parent: parent ? w.tiles.indexOf(parent) : -1, ei, seam });
    }
    res = { id: e.id, tiles, world: w };
  }
  resCache.set(e.id, res);
  return res;
}
