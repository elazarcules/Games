// =====================================================================================
// nature.js : birds that sit in the trees along the way, now and then. They look around, hop, chirp,
// and burst into the air when the tractor (or a bark) gets close, then settle in another tree further on.
// Four local species: hoopoe, bulbul, laughing dove and house sparrow.
// =====================================================================================
import * as THREE from 'three';
import { Kit, ball, lathe, tube, damp } from './util.js';
const PI = Math.PI, std = (c, o) => new THREE.MeshStandardMaterial({ color: c, roughness: .8, ...o });
const SP = {
  hoopoe: { s: 1.2, body: 0xd9945a, head: 0xd9945a, belly: 0xe8b88a, wing: 0x17140f, bar: 0xfff6e6, tail: 0x17140f, beak: .15, crest: 1, f: 2600 },
  bulbul: { s: .95, body: 0x8a7a68, head: 0x17130f, belly: 0xc4b8a6, wing: 0x6e6050, bar: 0x7d6e5c, tail: 0x3a3028, beak: .055, vent: 0xffd21c, f: 1900 },
  dove: { s: 1.1, body: 0xb98a78, head: 0xc59a92, belly: 0xe2c6ba, wing: 0x8e8a96, bar: 0x6d7688, tail: 0x5c545a, beak: .05, f: 620 },
  sparrow: { s: .8, body: 0xa87848, head: 0x8a6a4a, belly: 0xe4d8c4, wing: 0x7a4e28, bar: 0xe9dcc4, tail: 0x5a4028, beak: .045, f: 3300 }
};
const cache = {};
function bird(kind) {
  const d = SP[kind], P = cache[kind] ??= (() => { const M = { body: std(d.body), head: std(d.head), belly: std(d.belly), wing: std(d.wing, { side: 2 }), bar: std(d.bar, { side: 2 }), tail: std(d.tail, { side: 2 }), beak: std(0x2a221c, { roughness: .4 }), leg: std(0x9a6a58), eye: std(0x080605, { roughness: .1 }), hot: d.vent && std(d.vent) };
    const b = new Kit(); b.add(M.body, lathe([[.001, -.2], [.035, -.18], [.075, -.1], [.092, 0], [.082, .08], [.05, .14], [.001, .17]], 20), [0, 0, 0], [PI / 2 - .5, 0, 0]); b.add(M.belly, ball(.078, 18, 14), [0, -.028, .035], [-.5, 0, 0], [.9, .8, 1.35]); if (M.hot) b.add(M.hot, ball(.036, 12, 10), [0, -.075, -.1], [0, 0, 0], [1, .7, 1.2]);
    const t = new Kit(); for (let i = -2; i <= 2; i++) { const S = new THREE.Shape(); S.moveTo(-.014, 0); S.lineTo(.014, 0); S.lineTo(.02, -.2); S.quadraticCurveTo(0, -.235, -.02, -.2); t.add(M.tail, new THREE.ShapeGeometry(S, 5), [i * .012, 0, -.004 * Math.abs(i)], [PI / 2, 0, i * .09]); }
    const h = new Kit(); h.add(M.head, ball(.066, 20, 16), [0, .035, .015], [0, 0, 0], [.95, 1, 1.05]); h.add(M.beak, new THREE.ConeGeometry(.013, d.beak, 10), [0, .03, .075 + d.beak / 2], [PI / 2 + (d.crest ? .18 : .06), 0, 0]); h.mirror(M.eye, ball(.012, 12, 10), [.052, .048, .045]); if (kind === 'sparrow') h.add(M.beak, ball(.03, 10, 8), [0, -.008, .056], [0, 0, 0], [1, .8, .6]); if (d.crest) for (let i = 0; i < 7; i++) { h.add(M.body, tube([[0, .08, .02], [0, .15, -.03 - i * .018]], .013, .008, 5, 7), [0, 0, 0]); h.add(M.wing, ball(.012, 8, 6), [0, .155 - i * .004, -.034 - i * .019]); } if (kind === 'bulbul') h.add(M.head, new THREE.ConeGeometry(.03, .06, 10), [0, .1, -.03], [-.7, 0, 0]);
    const w = new Kit(); for (let i = 0; i < 9; i++) { const l = .16 + i * .018 - (i > 6 ? (i - 6) * .02 : 0), S = new THREE.Shape(); S.moveTo(0, -.012); S.lineTo(l, -.016); S.quadraticCurveTo(l + .022, 0, l, .014); S.lineTo(0, .012); w.add(i % 3 === 1 ? M.bar : M.wing, new THREE.ShapeGeometry(S, 5), [.015, -.002 * i, -.055 + i * .014], [-PI / 2, .9 - i * .115, 0]); } w.add(M.body, ball(.045, 12, 10), [.03, .004, 0], [0, 0, 0], [1.1, .35, 1.3]);
    const l = new Kit(); l.add(M.leg, tube([[.03, -.07, .01], [.032, -.115, .0], [.032, -.15, .02]], .006, .005, 6, 6)); for (const a of [-.5, 0, .5, PI]) l.add(M.leg, tube([[.032, -.15, .02], [.032 + Math.sin(a) * .035, -.153, .02 + Math.cos(a) * .035]], .005, .003, 3, 5)); return { b: b.geos(), t: t.geos(), h: h.geos(), w: w.geos(), l: l.geos() }; })();
  const mk = L => { const g = new THREE.Group(); for (const [m, geo] of L) { const x = new THREE.Mesh(geo, m); x.castShadow = true; g.add(x); } return g; }, root = new THREE.Group(), body = mk(P.b), tail = mk(P.t), head = mk(P.h), wings = [1, -1].map(s => { const g = new THREE.Group(), q = mk(P.w); g.position.set(s * .055, .045, .03); q.scale.x = s; g.add(q); body.add(g); return g; }), legs = [1, -1].map(s => { const q = mk(P.l); q.scale.x = s; root.add(q); return q; });
  tail.position.set(0, .035, -.13); head.position.set(0, .085, .105); body.add(tail, head); root.add(body); root.scale.setScalar(d.s * 2.1); root.visible = false; return { root, body, tail, head, wings, legs, kind, d };
}
// where a bird can sit, in the tree's own units
const PERCH = { palm: [[.6, 6.45, .5], [-.8, 6.4, -.2], [.1, 6.5, -.9]], pine: [[0, 10.35, 0], [1.1, 6.1, .4], [-1.3, 5.2, -.5]], cypress: [[0, 8.75, 0], [.5, 6.9, .3]], bush: [[.2, 1.5, .1], [-.4, 1.35, .3]] }, BROAD = [[.1, 6.45, -.2], [1.6, 5, .6], [-1.5, 5.1, -.6], [.6, 6.2, .5], [-.7, 6.15, -.8], [.3, 4.9, 1.75]];

export class Birds {
  constructor(scene) { this.F = []; for (const [k, n] of [['hoopoe', 1], ['bulbul', 3], ['dove', 2], ['sparrow', 4]]) { const L = []; for (let i = 0; i < n; i++) { const b = bird(k); Object.assign(b, { a: i * 1.7, st: 0, p: new THREE.Vector3(), t: 0, hop: 0, look: 0, lw: 0 }); scene.add(b.root); L.push(b); } this.F.push({ L, wait: 1 + this.F.length * 3, tree: null, up: 0 }); } this.v = new THREE.Vector3(); this.w = new THREE.Vector3(); this.out = []; }
  reset(world, track) { this.trees = world.def.night ? [] : world.trees; this.track = track; this.F.forEach((f, i) => { f.tree = null; f.wait = .5 + i * 2.2; for (const b of f.L) b.root.visible = false; }); }
  spot(f, i, out) { const t = f.tree, P = PERCH[t.kind] || BROAD, p = P[(i * 2 + t.k) % P.length]; return out.set(...p).applyMatrix4(t.m); }
  land(f, me) { // some tree 30 to 95 m on, close to the road, that nobody sits in
    const sh = Math.sin(me.h), ch = Math.cos(me.h), C = this.trees.filter(t => { const dx = t.x - me.x, dz = t.z - me.z, a = dx * sh + dz * ch, s = Math.abs(dx * ch - dz * sh); return t.d < 15 && a > 30 && a < 95 && s < 34 && !this.F.some(q => q.tree === t); }); if (!C.length) return null; const t = C[Math.random() * C.length | 0]; t.k = Math.random() * 6 | 0; return t; }
  // scare: 0..1, how loud things are right now. Returns 'chirp' with f and distance, or 'flap'
  update(dt, me, scare) {
    this.out.length = 0; if (!this.trees?.length) return this.out; for (const f of this.F) {
      if (!f.tree) { if ((f.wait -= dt) > 0) continue; f.wait = 4 + Math.random() * 7; if (Math.random() < .3) continue; f.tree = this.land(f, me); if (!f.tree) continue; f.up = 0; f.L.forEach((b, i) => { b.fly = 0; b.root.visible = true; this.spot(f, i, b.p); b.root.position.copy(b.p); b.root.rotation.set(0, Math.random() * 6.28, 0); b.yaw = b.root.rotation.y; }); }
      const t = f.tree, dx = t.x - me.x, dz = t.z - me.z, d = Math.hypot(dx, dz), a = dx * Math.sin(me.h) + dz * Math.cos(me.h); if (!f.up && (d < 13 + scare * 14 || (Math.abs(me.v) > 13 && d < 18))) { f.up = 1e-3; f.next = Math.random() < .6 ? this.land(f, me) : null; f.L.forEach((b, i) => { b.fly = -.09 * i - Math.random() * .12; b.from = b.p.clone(); b.dir = Math.atan2(dx, dz) + (Math.random() - .5) * 1.5; b.sp = .9 + Math.random() * .3; }); this.out.push({ e: 'flap', d }); }
      if (!f.up && a < -32) { f.tree = null; for (const b of f.L) b.root.visible = false; continue; }
      let alive = 0; f.L.forEach((b, i) => { const R = b.root, B = b; b.t += dt;
        if (!f.up || b.fly < 0) { if (f.up) b.fly += dt; if ((b.look -= dt) < 0) { b.look = .3 + Math.random() * 1.5; b.hy = (Math.random() - .5) * 2; b.hp = (Math.random() - .5) * .6; if (Math.random() < .25) { b.hop = 1; b.yaw += (Math.random() - .5) * 1.6; } if (Math.random() < .13 && d < 45) this.out.push({ e: 'chirp', d, f: b.d.f }); } b.hop = Math.max(0, b.hop - dt * 5); B.head.rotation.set(damp(B.head.rotation.x, b.hp || 0, 22, dt), damp(B.head.rotation.y, b.hy || 0, 22, dt), 0); R.rotation.y = damp(R.rotation.y, b.yaw, 14, dt); R.position.y = b.p.y + .3 * b.d.s + Math.sin(b.hop * PI) * .16; B.body.rotation.x = Math.sin(b.t * 2.4) * .03; B.tail.rotation.x = .1 + Math.max(0, Math.sin(b.t * 5 + b.a)) * .22 * (Math.sin(b.t * .8 + b.a) > .4 ? 1 : 0); B.wings.forEach((w, k) => w.rotation.set(0, (k ? -1 : 1) * 1.28, (k ? 1 : -1) * .42)); for (const l of B.legs) l.visible = true; alive++; return; }
        b.fly += dt * b.sp; const T = f.next ? 3.6 : 3.2, u = b.fly / T; if (u >= 1) { if (f.next) { alive++; b.fly = T / 1.0001; } else R.visible = false; return; } alive++; const P = this.v; if (f.next) { const q = f.tree; f.tree = f.next; this.spot(f, i, this.w); f.tree = q; const e = u * u * (3 - 2 * u); P.lerpVectors(b.from, this.w, e); P.y += Math.sin(u * PI) * (7 + i) + .3; P.x += Math.sin(u * 9 + i) * .9 * Math.sin(u * PI); } else P.set(b.from.x + Math.sin(b.dir) * b.fly * 11 + Math.sin(b.fly * 3 + i) * .8, b.from.y + b.fly * 4.6 + Math.sin(b.fly * 4) * .4, b.from.z + Math.cos(b.dir) * b.fly * 11);
        const vx = P.x - R.position.x, vz = P.z - R.position.z; R.rotation.y = Math.atan2(vx, vz); R.position.copy(P); const fl = Math.sin(b.t * (b.kind === 'dove' ? 34 : 46)); B.body.rotation.x = -.25; B.head.rotation.set(.2, 0, 0); B.wings.forEach((w, k) => w.rotation.set(0, 0, (k ? -1 : 1) * (.15 + fl * 1.05))); B.tail.rotation.x = 0; for (const l of B.legs) l.visible = false; });
      if (f.up) { f.up += dt; if (f.next && f.L.every(b => b.fly >= 3.59)) { f.tree = f.next; f.next = null; f.up = 0; f.L.forEach((b, i) => { b.fly = 0; this.spot(f, i, b.p); b.yaw = b.root.rotation.y; }); } else if (!alive) { f.tree = null; f.up = 0; f.wait = 3 + Math.random() * 6; } }
    } return this.out;
  }
  movers() { const L = []; for (const f of this.F) if (f.up) for (const b of f.L) if (b.root.visible) L.push(b.root); return L; }
}
