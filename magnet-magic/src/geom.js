// Magnet Magic — snap-graph geometry. Pure logic, no rendering.
// Units: 1u = one small square edge. Floor is the plane y = 0.
import { Vector3, Matrix4 } from 'three';

const S3 = Math.sqrt(3);
export const TOL = 0.03;

// Local 2D outlines, counter-clockwise. The large square carries a vertex at the
// middle of each side, so each side is two 1u magnet sockets.
export const SHAPES = {
  S: [[0, 0], [1, 0], [1, 1], [0, 1]],
  L: [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1]],
  T: [[0, 0], [1, 0], [0.5, S3 / 2]],
  R: [[0, 0], [1, 0], [0, 1]],
  I: [[0, 0], [1, 0], [0.5, 1.5]],
  H: [[0, 0], [1, 0], [1, 0.5], [0, 0.5]],                     // half rectangle
  C: [[0, 0], [1, 0], [2, 0], [2, 1], [1, 1], [0, 1]],         // car base with wheels, 2 x 1
};
export const WHEEL_H = 0.22; // a car base rides this high above the floor
export const MAX_BONDS = 2;  // up to three tiles can meet on one edge (fins, wings)
// Corner indices used to draw the outline (skips the large square's mid-side points).
export const CORNERS = { S: [0, 1, 2, 3], L: [0, 2, 4, 6], T: [0, 1, 2], R: [0, 1, 2], I: [0, 1, 2], H: [0, 1, 2, 3], C: [0, 2, 3, 5] };
export const LEANS = { T: true, I: true }; // pointy tiles that can lean into a pyramid

export function localCentroid(shape) {
  const V = SHAPES[shape];
  let x = 0, y = 0;
  for (const [a, b] of V) { x += a; y += b; }
  return [x / V.length, y / V.length];
}

export function worldVerts(shape, m) {
  return SHAPES[shape].map(([x, y]) => new Vector3(x, y, 0).applyMatrix4(m));
}

function avg(P) {
  const c = new Vector3();
  for (const p of P) c.add(p);
  return c.multiplyScalar(1 / P.length);
}

function newell(P) {
  const n = new Vector3();
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    n.x += (a.y - b.y) * (a.z + b.z);
    n.y += (a.z - b.z) * (a.x + b.x);
    n.z += (a.x - b.x) * (a.y + b.y);
  }
  return n.normalize();
}

export class Tile {
  constructor(id, shape, color, m) {
    this.id = id;
    this.shape = shape;
    this.color = color;
    this.m = m.clone();
    this.bonds = SHAPES[shape].map(() => []); // each edge: list of { tile, edge }
    this.refresh();
  }
  refresh() {
    this.verts = worldVerts(this.shape, this.m);
    this.center = avg(this.verts);
    this.normal = newell(this.verts);
    this.edges = this.verts.map((a, i) => {
      const b = this.verts[(i + 1) % this.verts.length];
      return { a, b, len: a.distanceTo(b), mid: a.clone().add(b).multiplyScalar(0.5) };
    });
  }
}

function coincide(a1, b1, a2, b2) {
  return (a1.distanceTo(b2) < TOL && b1.distanceTo(a2) < TOL) ||
         (a1.distanceTo(a2) < TOL && b1.distanceTo(b2) < TOL);
}

// ---------- intersection tests for thin plates ----------
function shrink(P, f) {
  const c = avg(P);
  return P.map(p => p.clone().sub(c).multiplyScalar(f).add(c));
}

function insideConvex(x, P, n, eps = 1e-5) {
  const e = new Vector3(), w = new Vector3(), c = new Vector3();
  for (let i = 0; i < P.length; i++) {
    e.subVectors(P[(i + 1) % P.length], P[i]);
    w.subVectors(x, P[i]);
    if (c.crossVectors(e, w).dot(n) < -eps) return false;
  }
  return true;
}

function segHitsPoly(p, q, P, n) {
  const d0 = new Vector3().subVectors(p, P[0]).dot(n);
  const d1 = new Vector3().subVectors(q, P[0]).dot(n);
  if ((d0 > 1e-4 && d1 > 1e-4) || (d0 < -1e-4 && d1 < -1e-4)) return false;
  if (Math.abs(d0 - d1) < 1e-6) return false; // parallel: handled by the coplanar test
  const t = d0 / (d0 - d1);
  const x = p.clone().lerp(q, t);
  return insideConvex(x, P, n);
}

function seg2(a, b, c, d) {
  const r1 = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const r2 = (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x);
  const r3 = (d.x - c.x) * (a.y - c.y) - (d.y - c.y) * (a.x - c.x);
  const r4 = (d.x - c.x) * (b.y - c.y) - (d.y - c.y) * (b.x - c.x);
  return r1 * r2 < -1e-9 && r3 * r4 < -1e-9;
}

export function platesIntersect(A0, B0) {
  const A = shrink(A0, 0.94), B = shrink(B0, 0.94);
  const nA = newell(A), nB = newell(B);
  if (Math.abs(nA.dot(nB)) > 0.999) {
    if (Math.abs(new Vector3().subVectors(A[0], B[0]).dot(nB)) > 0.01) return false;
    for (const p of A) if (insideConvex(p, B, nB)) return true;
    for (const p of B) if (insideConvex(p, A, nA)) return true;
    if (insideConvex(avg(A), B, nB) || insideConvex(avg(B), A, nA)) return true;
    const u = new Vector3().subVectors(B[1], B[0]).normalize();
    const v = new Vector3().crossVectors(nB, u);
    const to2 = p => ({ x: p.dot(u), y: p.dot(v) });
    const A2 = A.map(to2), B2 = B.map(to2);
    for (let i = 0; i < A2.length; i++)
      for (let j = 0; j < B2.length; j++)
        if (seg2(A2[i], A2[(i + 1) % A2.length], B2[j], B2[(j + 1) % B2.length])) return true;
    return false;
  }
  for (let i = 0; i < A.length; i++) if (segHitsPoly(A[i], A[(i + 1) % A.length], B, nB)) return true;
  for (let i = 0; i < B.length; i++) if (segHitsPoly(B[i], B[(i + 1) % B.length], A, nA)) return true;
  return false;
}

// ---------- the world: tiles plus bonds ----------
export class World {
  constructor() { this.tiles = []; this.nextId = 1; }

  add(shape, color, m) {
    const t = new Tile(this.nextId++, shape, color, m);
    this.bondTile(t);
    this.tiles.push(t);
    return t;
  }

  remove(t) {
    t.bonds.forEach((list) => list.forEach((b) => { b.tile.bonds[b.edge] = b.tile.bonds[b.edge].filter(x => x.tile !== t); }));
    t.bonds = t.bonds.map(() => []);
    this.tiles = this.tiles.filter(x => x !== t);
  }

  clear() { this.tiles = []; }

  bondTile(t) {
    let made = 0;
    t.edges.forEach((e, i) => {
      for (const o of this.tiles) {
        if (o === t || t.bonds[i].length >= MAX_BONDS) continue;
        o.edges.forEach((f, j) => {
          if (t.bonds[i].length >= MAX_BONDS || o.bonds[j].length >= MAX_BONDS) return;
          if (o.bonds[j].some(b => b.tile === t)) return;
          if (!coincide(e.a, e.b, f.a, f.b)) return;
          t.bonds[i].push({ tile: o, edge: j });
          o.bonds[j].push({ tile: t, edge: i });
          made++;
        });
      }
    });
    return made;
  }

  bondCount(t) { return t.bonds.reduce((n, b) => n + b.length, 0); }
  isClosed(list = this.tiles) { return list.length > 0 && list.every(t => t.bonds.every(b => b.length > 0)); }

  cluster(t) {
    const seen = new Set([t]);
    const stack = [t];
    while (stack.length) {
      const x = stack.pop();
      for (const list of x.bonds) for (const b of list) if (!seen.has(b.tile)) { seen.add(b.tile); stack.push(b.tile); }
    }
    return [...seen];
  }

  collides(verts, ignore) {
    const c = avg(verts);
    for (const o of this.tiles) {
      if (o === ignore) continue;
      if (o.center.distanceTo(c) > 3.2) continue;
      if (platesIntersect(verts, o.verts)) return true;
    }
    return false;
  }

  closures(verts, skipTile, skipEdge, hingeEdge) {
    let n = 0;
    for (let k = 0; k < verts.length; k++) {
      if (k === hingeEdge) continue;
      const a = verts[k], b = verts[(k + 1) % verts.length];
      outer: for (const o of this.tiles) {
        for (let j = 0; j < o.edges.length; j++) {
          if (o.bonds[j].length || (o === skipTile && j === skipEdge)) continue;
          if (coincide(a, b, o.edges[j].a, o.edges[j].b)) { n++; break outer; }
        }
      }
    }
    return n;
  }

  serialize() {
    return this.tiles.map(t => ({ s: t.shape, c: t.color, m: t.m.elements.map(v => Math.round(v * 1e5) / 1e5) }));
  }

  load(list) {
    this.tiles = [];
    for (const r of list) {
      if (!SHAPES[r.s] || !Array.isArray(r.m) || r.m.length !== 16) continue;
      this.add(r.s, r.c, new Matrix4().fromArray(r.m));
    }
  }
}

// ---------- placing a tile on a free edge ----------
export function hingeFrame(parent, ei) {
  const e = parent.edges[ei];
  const p0 = e.a, p1 = e.b;
  const X = p0.clone().sub(p1).normalize();
  const w = e.mid.clone().sub(parent.center);
  const U = w.sub(X.clone().multiplyScalar(w.dot(X))).normalize();
  const N = new Vector3().crossVectors(X, U).normalize();
  return { p0, p1, X, U, N, mid: e.mid };
}

function edgeBasis(shape, ej) {
  const V = SHAPES[shape];
  const a = V[ej], b = V[(ej + 1) % V.length];
  let tx = b[0] - a[0], ty = b[1] - a[1];
  const len = Math.hypot(tx, ty);
  tx /= len; ty /= len;
  return { a, len, tx, ty, lx: -ty, ly: tx };
}

export function placeOnEdge(shape, ej, f, phi) {
  const { a, tx, ty, lx, ly } = edgeBasis(shape, ej);
  const Y = f.U.clone().multiplyScalar(Math.cos(phi)).addScaledVector(f.N, Math.sin(phi));
  const Xw = f.X.clone().multiplyScalar(tx).addScaledVector(Y, lx);
  const Yw = f.X.clone().multiplyScalar(ty).addScaledVector(Y, ly);
  const Zw = new Vector3().crossVectors(Xw, Yw);
  const origin = f.p1.clone()
    .addScaledVector(f.X, -(a[0] * tx + a[1] * ty))
    .addScaledVector(Y, -(a[0] * lx + a[1] * ly));
  return new Matrix4().makeBasis(Xw, Yw, Zw).setPosition(origin);
}

// Angles where another corner of the new tile lands exactly on a free corner nearby:
// this is how folding a net closes a cube, a pyramid or a ball.
function matchAngles(world, shape, ej, f) {
  const { a, tx, ty, lx, ly } = edgeBasis(shape, ej);
  const pts = SHAPES[shape].map(([x, y]) => ({ s: (x - a[0]) * tx + (y - a[1]) * ty, r: (x - a[0]) * lx + (y - a[1]) * ly }))
    .filter(p => p.r > 0.05);
  const out = [];
  const d = new Vector3();
  for (const o of world.tiles) {
    if (o.center.distanceTo(f.p1) > 3.5) continue;
    o.edges.forEach((e, j) => {
      if (o.bonds[j].length) return;
      for (const w of [e.a, e.b]) {
        d.subVectors(w, f.p1);
        const s = d.dot(f.X);
        const perp = d.clone().addScaledVector(f.X, -s);
        const r = perp.length();
        if (r < 0.05) continue;
        for (const p of pts) {
          if (Math.abs(p.s - s) < TOL && Math.abs(p.r - r) < TOL) out.push(Math.atan2(perp.dot(f.N), perp.dot(f.U)));
        }
      }
    });
  }
  return out;
}

// For pointy tiles on a level edge: lean so the tip sits over the middle of the build.
function leanAngles(shape, ej, f, centre) {
  if (!LEANS[shape] || Math.abs(f.X.y) > 0.1) return [];
  const { a, tx, ty, lx, ly } = edgeBasis(shape, ej);
  let rApex = 0;
  for (const [x, y] of SHAPES[shape]) rApex = Math.max(rApex, (x - a[0]) * lx + (y - a[1]) * ly);
  const d = centre.clone().sub(f.p1);
  d.addScaledVector(f.X, -d.dot(f.X));
  d.y = 0;
  const dist = d.length();
  if (dist < 0.05 || dist >= rApex - 0.02) return [];
  const H = d.normalize();
  const al = Math.acos(dist / rApex);
  const Yd = H.multiplyScalar(Math.cos(al)).add(new Vector3(0, Math.sin(al), 0));
  return [Math.atan2(Yd.dot(f.N), Yd.dot(f.U))];
}

function uniqAngles(list) {
  const out = [];
  for (let x of list) {
    x = Math.atan2(Math.sin(x), Math.cos(x));
    if (!out.some(y => Math.abs(Math.atan2(Math.sin(x - y), Math.cos(x - y))) < 0.02)) out.push(x);
  }
  return out;
}

// Every valid way to hang `shape` from free edge `ei` of `parent`.
// On an edge two tiles already share: point straight out between them (a fin),
// or carry on the other tile's plane past the edge.
function sharedAngles(parent, ei, f) {
  const out = [];
  for (const b of parent.bonds[ei]) {
    const q = b.tile;
    const w = f.mid.clone().sub(q.center);
    const dq = w.addScaledVector(f.X, -w.dot(f.X)).normalize().negate(); // from the edge into q
    const bis = f.U.clone().sub(dq);
    if (bis.lengthSq() > 1e-6) { bis.normalize(); out.push(Math.atan2(bis.dot(f.N), bis.dot(f.U))); }
    const on = dq.clone().negate();
    out.push(Math.atan2(on.dot(f.N), on.dot(f.U)));
  }
  return out;
}

export function edgeCandidates(world, shape, parent, ei, extra = []) {
  if (shape === 'C') return []; // wheels belong on the floor
  if (parent.bonds[ei].length >= MAX_BONDS) return [];
  const pe = parent.edges[ei];
  const V = SHAPES[shape];
  const f = hingeFrame(parent, ei);
  const cl = world.cluster(parent);
  const centre = avg(cl.map(t => t.center));
  const shared = parent.bonds[ei].length > 0;
  const out = [];
  for (let ej = 0; ej < V.length; ej++) {
    const { len } = edgeBasis(shape, ej);
    if (Math.abs(len - pe.len) > TOL) continue;
    const ex = extra.flatMap(d => [d, -d].map(x => x * Math.PI / 180));
    const angles = uniqAngles([0, Math.PI / 2, -Math.PI / 2, ...ex, ...matchAngles(world, shape, ej, f), ...leanAngles(shape, ej, f, centre), ...(shared ? sharedAngles(parent, ei, f) : [])]);
    for (const phi of angles) {
      const m = placeOnEdge(shape, ej, f, phi);
      const verts = worldVerts(shape, m);
      if (verts.some(v => v.y < -0.01)) continue;
      const c = avg(verts);
      if (out.some(o => o.centre.distanceTo(c) < 0.02 && Math.abs(o.normal.dot(newell(verts))) > 0.999)) continue;
      if (world.collides(verts, null)) continue;
      out.push({ m, verts, centre: c, normal: newell(verts), parent, ei, ej, phi, shared, closures: world.closures(verts, parent, ei, ej) });
    }
  }
  return out;
}

// A tile lying flat on the floor, centred near `point`, on a half-unit grid.
export function floorMatrix(shape, point, turn = 0) {
  const [cx, cy] = localCentroid(shape);
  const m = new Matrix4().makeBasis(new Vector3(1, 0, 0), new Vector3(0, 0, -1), new Vector3(0, 1, 0));
  if (turn) m.premultiply(new Matrix4().makeRotationY(turn));
  const c = new Vector3(cx, cy, 0).applyMatrix4(m);
  const ox = Math.round((point.x - c.x) * 2) / 2;
  const oz = Math.round((point.z - c.z) * 2) / 2;
  return m.setPosition(ox, shape === 'C' ? WHEEL_H : 0, oz);
}

export function floorCandidate(world, shape, point, turn = 0) {
  const m = floorMatrix(shape, point, turn);
  const verts = worldVerts(shape, m);
  if (world.collides(verts, null)) return null;
  return { m, verts, centre: avg(verts), normal: newell(verts), floor: true, closures: world.closures(verts, null, -1, -1) };
}
