// Magnet Heroes (גיבורי המגנטים) — real physics (optional). Every tile is a thin rigid plate;
// every magnet bond is a hinge along the shared edge that holds its angle up
// to a limit and tears off when pulled too hard. A bond is as strong as the
// stretch of edge the two tiles share (half a magnet holds half as much), and
// free edges that meet while things fall grab each other, like real magnets.
// Off by default: the easy mode in main.js never lets a build collapse.
import * as CANNON from 'cannon-es';
import { Vector3, Matrix4, Quaternion } from 'three';
import { SHAPES, area, localCentroid, WHEELED, DEAD, MAX_BONDS } from './geom.js';

const G = 40;             // gravity in tiles/s² (a little slower than real, so falls can be seen)
const THICK = 0.06;       // plate thickness
const HOLD = 1.7;         // torque a hinge holds inside a locked shape (keeps the solver steady)
const FLAP = 0.08;        // a tile hanging on one hinge line: real magnets roll, so it barely
                          // holds at all; it stays only if it balances (upright) or rests on something
const TEAR = 14;          // most pull one magnet takes before it tears off, in square-weights
const STEP = 1 / 150;
const STIFF = 8;          // how firmly a hinge keeps its angle
const DAMP = 0.9;
const CATCH = 0.14;       // free edges this close (and in line) grab each other
const PIN = 6;            // a hinge a hand is holding: it keeps its angle whatever hangs on it
const LOOSE = 0.05;       // while a hand holds the build, hinges swing almost freely (real magnets roll)
const isDead = (s, i) => !!(DEAD[s] && DEAD[s].includes(i));

// the outline's convex hull (curved and notched tiles collide as their hull)
function hull(V) {
  const P = V.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const p of P) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 1e-9) lo.pop(); lo.push(p); }
  for (const p of P.slice().reverse()) { while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], p) <= 1e-9) hi.pop(); hi.push(p); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}
function plateShape(shape) {
  const V = hull(SHAPES[shape]);
  const [cx, cy] = localCentroid(shape);
  // shrink a little so neighbours touching along an edge don't fight
  const pts = V.map(([x, y]) => [(x - cx) * 0.94, (y - cy) * 0.94]);
  const verts = [];
  for (const [x, y] of pts) verts.push(new CANNON.Vec3(x, y, -THICK / 2));
  for (const [x, y] of pts) verts.push(new CANNON.Vec3(x, y, THICK / 2));
  const n = pts.length;
  const faces = [];
  faces.push([...Array(n).keys()].reverse());               // bottom
  faces.push([...Array(n).keys()].map(i => i + n));        // top
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; faces.push([i, j, j + n, i + n]); }
  return new CANNON.ConvexPolyhedron({ vertices: verts, faces });
}
const shapeCache = {};
const plate = (s) => shapeCache[s] || (shapeCache[s] = plateShape(s));

const v3c = (v) => new CANNON.Vec3(v.x, v.y, v.z);

export class Sim {
  constructor(world, opts = {}) {
    this.world = world;
    this.hold = opts.hold ?? HOLD;
    this.flap = opts.flap ?? FLAP;
    // opts.tilt leans gravity a little (a bumped table): a build that only
    // balances on a knife edge shows it
    const tx = opts.tilt ? opts.tilt[0] : 0, tz = opts.tilt ? opts.tilt[1] : 0;
    const w = this.cw = new CANNON.World({ gravity: new CANNON.Vec3(G * Math.sin(tx), -G * Math.cos(tx) * Math.cos(tz), G * Math.sin(tz)) });
    w.allowSleep = opts.sleep ?? true;
    w.broadphase = new CANNON.SAPBroadphase(w);
    // tall stacks need more solver passes, or they sag and buckle in the simulation (not in life)
    const H = Math.max(0, ...world.tiles.flatMap(t => t.verts.map(v => v.y)));
    w.solver.iterations = opts.iterations ?? Math.round(Math.min(160, 30 + 6 * H));
    w.defaultContactMaterial.friction = 0.55;
    w.defaultContactMaterial.restitution = 0.02;
    this.floor = new CANNON.Body({ type: CANNON.Body.KINEMATIC, shape: new CANNON.Plane() });
    this.floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    w.addBody(this.floor);
    this.bodies = new Map();   // tile -> body
    this.offset = new Map();   // tile -> local matrix from body to tile frame
    this.joints = [];
    this.time = 0;
    this.quake = 0;
    this.broken = [];
    this.made = [];          // bonds that magnets grabbed during the fall
    this.used = new Map();   // "tile:edge" -> how many magnets it holds now
    this.ever = new Set();   // edge pairs that were ever joined (a torn bond doesn't grab right back)
    this.steps = 0;
    for (const t of world.tiles) this.addTile(t);
    // real tiles are never perfectly placed: a tiny nudge lets an unstable build show it
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
    for (const b of this.bodies.values()) b.angularVelocity.set(rnd() * 0.06, rnd() * 0.06, rnd() * 0.06);
    const seen = new Set();
    for (const t of world.tiles) t.bonds.forEach((list, i) => list.forEach(b => {
      const key = t.id < b.tile.id ? `${t.id}:${i}:${b.tile.id}:${b.edge}` : `${b.tile.id}:${b.edge}:${t.id}:${i}`;
      if (seen.has(key)) return;
      seen.add(key);
      this.addJoint(t, i, b.tile, b.edge);
    }));
    // a tile whose magnets all sit on one line (or on parallel lines, like a
    // link in a chain) swings on them: its hinges hold only what real ones do
    const dirs = new Map();
    for (const j of this.joints) for (const [t, i] of [[j.a, j.ei], [j.b, j.ej]]) {
      const e = t.edges[i];
      if (!dirs.has(t)) dirs.set(t, []);
      dirs.get(t).push(e.b.clone().sub(e.a).normalize());
    }
    const loose = (t) => { const d = dirs.get(t) || []; return d.every(u => Math.abs(u.dot(d[0])) > 0.99); };
    for (const j of this.joints) j.flap = loose(j.a) || loose(j.b);
    // opts.pinned: tiles a hand is holding at the angle they were put: their
    // hinges can't swing (they still move with what they hang on)
    const pinned = new Set(opts.pinned || []);
    for (const j of this.joints) j.pin = pinned.has(j.a) || pinned.has(j.b);
  }

  addTile(t) {
    const [cx, cy] = localCentroid(t.shape);
    const off = new Matrix4().makeTranslation(-cx, -cy, 0);
    const bodyM = t.m.clone().multiply(new Matrix4().makeTranslation(cx, cy, 0));
    const p = new Vector3(), q = new Quaternion(), s = new Vector3();
    bodyM.decompose(p, q, s);
    const mass = area(t.shape) * (WHEELED[t.shape] ? 2 : 1);
    const b = new CANNON.Body({ mass, linearDamping: 0.04, angularDamping: 0.08 });
    b.addShape(plate(t.shape));
    if (WHEELED[t.shape]) { // wheels under the car or truck base
      for (const [x, y] of (t.shape === 'Y' ? [0.4, 1.5, 2.6] : [0.4, 1.6]).flatMap(ax => [[ax, 0], [ax, 1]])) b.addShape(new CANNON.Sphere(0.2), new CANNON.Vec3(x - cx, y - cy, -0.02));
    }
    b.position.set(p.x, p.y, p.z);
    b.quaternion.set(q.x, q.y, q.z, q.w);
    b.sleepSpeedLimit = 0.12;
    b.sleepTimeLimit = 0.6;
    this.cw.addBody(b);
    this.bodies.set(t, b);
    this.offset.set(t, off);
    b.tile = t;
  }

  // Two magnets at the ends of the shared stretch of edge: together a hinge.
  // `cur` gives the edges and centres where the tiles are now (during a fall).
  addJoint(a, ei, b, ej, cur) {
    const A = this.bodies.get(a), B = this.bodies.get(b);
    if (!A || !B) return null;
    const e = cur ? cur.e : a.edges[ei], f = cur ? cur.f : b.edges[ej];
    const ca = cur ? cur.ca : a.center, cb = cur ? cur.cb : b.center;
    const d = e.b.clone().sub(e.a);
    const L = d.length();
    d.normalize();
    const s1 = f.a.clone().sub(e.a).dot(d), s2 = f.b.clone().sub(e.a).dot(d);
    const lo = Math.max(0, Math.min(s1, s2)), hi = Math.min(L, Math.max(s1, s2));
    if (hi - lo < 0.2) return null;
    const p = e.a.clone().addScaledVector(d, lo + 0.1), q = e.a.clone().addScaledVector(d, hi - 0.1);
    const cons = [p, q].map(pt => {
      const P = v3c(pt);
      const pa = A.pointToLocalFrame(P), pb = B.pointToLocalFrame(P);
      // rigid in every direction; whether the magnet lets go is decided from the pull (see tears)
      const c = new CANNON.PointToPointConstraint(A, pa, B, pb, 1e6);
      c.collideConnected = false;
      this.cw.addConstraint(c);
      return { c, pa, pb };
    });
    const axisA = A.vectorToLocalFrame(v3c(d));
    // directions from the edge into each tile: pulling along these opens the magnet
    const mid = p.clone().add(q).multiplyScalar(0.5);
    const into = (c) => { const w = c.clone().sub(mid); return w.addScaledVector(d, -w.dot(d)).normalize(); };
    const dA = A.vectorToLocalFrame(v3c(into(ca))), dB = B.vectorToLocalFrame(v3c(into(cb)));
    // the magnets sit along the edge: sharing half an edge is half the hold
    const str = Math.max(0.3, Math.min(3, hi - lo));
    const j = { a, ei, b, ej, A, B, cons, axisA, dA, dB, str, pull: 0, rest: null };
    j.rest = this.angle(j);
    this.joints.push(j);
    const ka = `${a.id}:${ei}`, kb = `${b.id}:${ej}`;
    this.used.set(ka, (this.used.get(ka) || 0) + 1);
    this.used.set(kb, (this.used.get(kb) || 0) + 1);
    this.ever.add(ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`);
    return j;
  }

  // Where a tile's corners are right now.
  vertsNow(t) {
    const m = this.matrixOf(t);
    return SHAPES[t.shape].map(([x, y]) => new Vector3(x, y, 0).applyMatrix4(m));
  }

  // Real magnets grab: a free edge that comes to lie along another free edge
  // (falling tiles, a wall folding onto its neighbour) joins it where it is.
  catches() {
    const live = this.world.tiles.filter(t => { const b = this.bodies.get(t); return b && b.sleepState !== CANNON.Body.SLEEPING && b.position.y > -1; });
    if (!live.length) return;
    const cache = new Map();
    const edgesOf = (t) => {
      if (cache.has(t)) return cache.get(t);
      const V = this.vertsNow(t);
      const c = V.reduce((s, v) => s.add(v), new Vector3()).multiplyScalar(1 / V.length);
      const E = V.map((a, i) => ({ a, b: V[(i + 1) % V.length] }));
      const r = { V, c, E };
      cache.set(t, r);
      return r;
    };
    const d = new Vector3(), w = new Vector3();
    for (const a of live) {
      const pa = this.bodies.get(a).position;
      for (const b of this.world.tiles) {
        if (b === a || (live.includes(b) && b.id < a.id)) continue;
        const pb = this.bodies.get(b).position;
        if (Math.abs(pa.x - pb.x) > 3 || Math.abs(pa.y - pb.y) > 3 || Math.abs(pa.z - pb.z) > 3) continue;
        const A = edgesOf(a), B = edgesOf(b);
        A.E.forEach((e, i) => {
          if (isDead(a.shape, i) || (this.used.get(`${a.id}:${i}`) || 0) >= MAX_BONDS) return;
          d.subVectors(e.b, e.a);
          const L = d.length();
          d.multiplyScalar(1 / L);
          B.E.forEach((f, j) => {
            if (isDead(b.shape, j) || (this.used.get(`${b.id}:${j}`) || 0) >= MAX_BONDS) return;
            const ka = `${a.id}:${i}`, kb = `${b.id}:${j}`;
            if (this.ever.has(ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`)) return;
            // both ends of f lie on e's line...
            for (const p of [f.a, f.b]) { w.subVectors(p, e.a); if (w.addScaledVector(d, -w.dot(d)).length() > CATCH) return; }
            // ...they overlap by at least half a magnet, and the tiles are on different sides
            const s1 = w.subVectors(f.a, e.a).dot(d), s2 = w.subVectors(f.b, e.a).dot(d);
            if (Math.min(L, Math.max(s1, s2)) - Math.max(0, Math.min(s1, s2)) < 0.45) return;
            if (A.c.distanceTo(B.c) < 0.25) return; // lying flat on top of each other
            const jn = this.addJoint(a, i, b, j, { e, f, ca: A.c, cb: B.c });
            if (jn) { jn.caught = this.time; this.made.push(jn); }
          });
        });
      }
    }
  }

  // Signed hinge angle between the two plates about the edge.
  angle(j) {
    const u = j.A.vectorToWorldFrame(j.axisA);
    const nA = j.A.vectorToWorldFrame(new CANNON.Vec3(0, 0, 1));
    const nB = j.B.vectorToWorldFrame(new CANNON.Vec3(0, 0, 1));
    const cr = nA.cross(nB);
    return Math.atan2(cr.dot(u), nA.dot(nB));
  }

  // Magnets resist turning on their hinge (up to HOLD), then slip and hold at the new angle.
  hinges() {
    for (const j of this.joints) {
      if (j.gone) continue;
      if (j.A.sleepState === CANNON.Body.SLEEPING && j.B.sleepState === CANNON.Body.SLEEPING) continue;
      const u = j.A.vectorToWorldFrame(j.axisA);
      let da = this.angle(j) - j.rest;          // how far B has turned on the hinge, relative to A
      da = Math.atan2(Math.sin(da), Math.cos(da));
      const wrel = j.B.angularVelocity.vsub(j.A.angularVelocity).dot(u);
      const max = (this.hand ? LOOSE : j.pin ? PIN : j.flap ? this.flap : this.hold) * G * j.str;
      // a weak hinge is also a soft one: it gives a little before it slips, so
      // jitter alone never walks a balanced tile over
      const k = this.hand ? 0 : j.pin ? STIFF * G : Math.min(STIFF * G, max / 0.08); // in the hand they swing freely
      let tau = -k * da - DAMP * wrel;           // torque on B (A gets the opposite)
      if (Math.abs(tau) > max) {
        tau = Math.sign(tau) * max;
        j.rest += da * 0.02; // slipping: the hinge settles where it was pushed
      }
      const T = u.scale(tau);
      j.B.torque.vadd(T, j.B.torque);
      j.A.torque.vsub(T, j.A.torque);
    }
  }

  // Magnets only hold against pulling apart (pushing is taken by the plastic edges).
  // A pull above TEAR, held for a moment, tears the magnet off.
  tears() {
    const F = new CANNON.Vec3();
    for (const j of this.joints) {
      if (j.gone) continue;
      if (j.A.sleepState === CANNON.Body.SLEEPING && j.B.sleepState === CANNON.Body.SLEEPING) continue;
      const dA = j.A.vectorToWorldFrame(j.dA), dB = j.B.vectorToWorldFrame(j.dB);
      let pull = 0;
      for (const k of j.cons) {
        F.set(k.c.equationX.multiplier, k.c.equationY.multiplier, k.c.equationZ.multiplier); // force on B
        pull = Math.max(pull, -F.dot(dB), F.dot(dA));
      }
      j.pull = j.pull * 0.85 + pull * 0.15; // ignore one-step knocks
      if (this.time < 0.35 || this.time - (j.caught ?? -1) < 0.15) continue; // the build taking its weight; a fresh grab
      if (j.pull > TEAR * G * j.str * (this.hand ? 3 : 1)) { // a careful hand lifts a build without pulling it apart
        j.gone = true; j.at = this.time;
        const ka = `${j.a.id}:${j.ei}`, kb = `${j.b.id}:${j.ej}`;
        this.used.set(ka, this.used.get(ka) - 1);
        this.used.set(kb, this.used.get(kb) - 1);
        for (const k of j.cons) this.cw.removeConstraint(k.c);
        this.broken.push(j);
      }
    }
  }

  shake(seconds = 2.2) { this.quake = seconds; this.wake(); }
  wake() { for (const b of this.bodies.values()) b.wakeUp(); }
  push(point, dir, strength = 8) {
    for (const b of this.bodies.values()) {
      const d = b.position.vsub(v3c(point));
      const r = d.length();
      if (r > 3) continue;
      b.wakeUp();
      b.applyImpulse(new CANNON.Vec3(dir.x, dir.y, dir.z).scale(strength * (1 - r / 3) * b.mass), b.position);
    }
  }

  // A hand picks the build up by one point of one tile: the rest hangs from
  // it on loose hinges, so a flat net folds up as it rises and its edges grab.
  grab(t, point) {
    const b = this.bodies.get(t);
    if (!b) return;
    this.release();
    this.wake();
    const hb = new CANNON.Body({ type: CANNON.Body.KINEMATIC, mass: 0 });
    hb.position.copy(v3c(point));
    hb.collisionResponse = false;
    this.cw.addBody(hb);
    const local = b.pointToLocalFrame(v3c(point));
    const c = new CANNON.PointToPointConstraint(b, local, hb, new CANNON.Vec3(0, 0, 0), 1e6);
    this.cw.addConstraint(c);
    b.angularDamping = 0.6; // a held tile doesn't spin in the fingers
    for (const x of this.bodies.values()) { x.linearDamping = 0.35; x.angularDamping = Math.max(x.angularDamping, 0.35); } // a dangling build calms down
    this.hand = { body: hb, cons: c, held: b, goal: v3c(point), speed: 0 };
  }
  // Let go gently: the hand lowers the build until it touches down, then opens.
  setDown() { if (this.hand) this.hand.down = 0; }
  lowest() {
    let lo = Infinity;
    for (const t of this.world.tiles) for (const v of this.vertsNow(t)) lo = Math.min(lo, v.y);
    return lo;
  }
  // Move the hand toward `point` (it eases there, like an arm).
  handTo(point) { if (this.hand) this.hand.goal.set(point.x, Math.max(0.02, point.y), point.z); }
  release() {
    if (!this.hand) return;
    this.cw.removeConstraint(this.hand.cons);
    this.cw.removeBody(this.hand.body);
    for (const x of this.bodies.values()) { x.linearDamping = 0.04; x.angularDamping = 0.08; }
    this.hand = null;
    this.wake();
  }
  moveHand() {
    const h = this.hand;
    const d = h.goal.vsub(h.body.position);
    const L = d.length();
    // follows the finger, never faster than a quick arm, speeding up gently (no jerks)
    const v = Math.min(L / STEP, 7, h.speed + 40 * STEP);
    h.speed = v;
    h.body.velocity.copy(L > 1e-5 ? d.scale(v / L) : new CANNON.Vec3());
    for (const b of this.bodies.values()) if (b.sleepState === CANNON.Body.SLEEPING) b.wakeUp();
  }

  // A finger pokes a tile at `point`, pushing along `dir`.
  poke(t, point, dir, speed = 7) {
    const b = this.bodies.get(t);
    if (!b) return;
    this.wake();
    const imp = new CANNON.Vec3(dir.x, dir.y, dir.z).scale(speed * b.mass);
    b.applyImpulse(imp, v3c(point).vsub(b.position));
  }

  // Advance by dt seconds. Returns true while anything still moves.
  step(dt) {
    const n = Math.min(6, Math.max(1, Math.round(dt / STEP)));
    for (let i = 0; i < n; i++) {
      if (this.quake > 0) {
        this.quake -= STEP;
        const tq = this.time * 9;
        this.floor.velocity.set(Math.cos(tq) * 3.2 * Math.min(1, this.quake), 0, Math.sin(tq * 1.3) * 2.2 * Math.min(1, this.quake));
        this.wake();
      } else this.floor.velocity.set(0, 0, 0);
      this.floor.position.set(0, 0, 0); // the table shakes but stays put
      if (this.hand && this.hand.down !== undefined) { // setting down
        const h = this.hand;
        h.down += STEP;
        const lo = this.steps % 3 === 0 || h.lo === undefined ? (h.lo = this.lowest()) : h.lo;
        if (lo < 0.03 || h.down > 2.5) { if ((h.touch = (h.touch || 0) + STEP) > 0.12) this.release(); }
        else h.goal.y -= Math.min(lo, 1.6 * STEP);
      }
      if (this.hand) this.moveHand();
      this.hinges();
      this.cw.step(STEP);
      this.tears();
      if (this.live && ++this.steps % 4 === 0) this.catches();
      this.time += STEP;
    }
    return !!this.hand || this.quake > 0 || [...this.bodies.values()].some(b => b.sleepState !== CANNON.Body.SLEEPING && b.position.y > -5);
  }

  // How fast the liveliest piece still moves (a fallen build that only jitters is done).
  speed() {
    let v = 0;
    for (const b of this.bodies.values()) if (b.position.y > -3) v = Math.max(v, b.velocity.length() + 0.3 * b.angularVelocity.length());
    return v;
  }

  // Where a tile is drawn right now.
  matrixOf(t, out = new Matrix4()) {
    const b = this.bodies.get(t);
    out.compose(new Vector3(b.position.x, b.position.y, b.position.z), new Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w), new Vector3(1, 1, 1));
    return out.multiply(this.offset.get(t));
  }

  // Largest distance any corner moved from where the tile was placed.
  drift() {
    let worst = 0;
    const m = new Matrix4();
    for (const t of this.world.tiles) {
      if (!this.bodies.has(t)) continue; // placed after this simulation began
      this.matrixOf(t, m);
      for (const [x, y] of SHAPES[t.shape]) worst = Math.max(worst, new Vector3(x, y, 0).applyMatrix4(m).distanceTo(new Vector3(x, y, 0).applyMatrix4(t.m)));
    }
    return worst;
  }

  // Write the settled poses back into the world, dropping torn magnets.
  commit() {
    for (const j of this.broken) {
      j.a.bonds[j.ei] = j.a.bonds[j.ei].filter(x => x.tile !== j.b);
      j.b.bonds[j.ej] = j.b.bonds[j.ej].filter(x => x.tile !== j.a);
    }
    for (const j of this.made) {
      if (j.gone || j.a.bonds[j.ei].length >= MAX_BONDS || j.b.bonds[j.ej].length >= MAX_BONDS) continue;
      j.a.bonds[j.ei].push({ tile: j.b, edge: j.ej });
      j.b.bonds[j.ej].push({ tile: j.a, edge: j.ei });
    }
    const lost = [];
    for (const t of this.world.tiles) {
      const b = this.bodies.get(t);
      if (!b) continue;
      if (b.position.y < -3) { lost.push(t); continue; }
      t.m.copy(this.matrixOf(t));
      t.refresh();
    }
    this.broken = [];
    this.made = [];
    return lost;
  }
}
