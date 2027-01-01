// =====================================================================================
// lod.js : five times the geometry, only where it can be seen.
//   Every repeated thing (trees, houses, cars, lamps, crops, fences) exists twice: a light version in big static batches,
//   and a detailed one. The nearest few swap to the detailed model; the light copy underneath is folded to nothing.
// =====================================================================================
import { LITE } from './device.js';
import * as THREE from 'three';
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), W = new THREE.Color(1, 1, 1);
export class Lod {
  constructor(group) { this.g = group; this.f = []; this.on = true; this.n = 0; this.x = this.z = 1e9; }
  // parts: [{ geo, mat, depth, cast, tint }]   ents: [{ m: Matrix4, c: Color|null, lows: [[InstancedMesh, index], ...] }]
  add(parts, ents, cap, radius) {
    if (LITE) return;
    if (!ents.length) return; cap = Math.min(cap, ents.length); const I = parts.map(p => { const i = new THREE.InstancedMesh(p.geo, p.mat, cap); i.castShadow = p.cast !== false; i.receiveShadow = true; if (p.depth) i.customDepthMaterial = p.depth; if (p.tint) i.setColorAt(0, W); i.frustumCulled = false; i.count = 0; i.visible = false; i.userData.tint = !!p.tint; this.g.add(i); return i; });
    for (const e of ents) { e.x = e.m.elements[12]; e.z = e.m.elements[14]; e.near = false; } this.f.push({ I, ents, cap, r: radius });
  }
  // x, z: a point a little ahead of the tractor. Cheap enough to call every frame, works a few times a second
  update(x, z, force) {
    if (!force && ((this.n = (this.n + 1) % 8) || !this.on || Math.hypot(x - this.x, z - this.z) < 1.2)) return; this.x = x; this.z = z;
    for (const f of this.f) {
      let want = []; if (this.on) for (const e of f.ents) { const dx = e.x - x, dz = e.z - z; e.d = dx * dx + dz * dz; const r = e.near ? f.r * 1.12 : f.r; if (e.d < r * r) want.push(e); } if (want.length > f.cap) { want.sort((a, b) => (a.near ? a.d * .8 : a.d) - (b.near ? b.d * .8 : b.d)); want.length = f.cap; }
      const S = new Set(want); let ch = false; for (const e of f.ents) { const n = S.has(e); if (n === e.near) continue; ch = true; e.near = n; for (const [I, i] of e.lows) { I.setMatrixAt(i, n ? ZERO : e.m); I.instanceMatrix.needsUpdate = true; } } if (!ch) continue;
      for (const I of f.I) { want.forEach((e, i) => { I.setMatrixAt(i, e.m); if (I.userData.tint) I.setColorAt(i, e.c || W); }); I.count = want.length; I.visible = !!want.length; I.instanceMatrix.needsUpdate = true; if (I.instanceColor) I.instanceColor.needsUpdate = true; }
    }
  }
  off() { this.on = false; this.update(0, 0, true); }
  dispose() { for (const f of this.f) for (const I of f.I) I.dispose(); this.f = []; }
}
// Two builds of one model with the same structure: every mesh remembers both shapes and shows the one it is told to
export function pairDetail(lo, hi, startsFine = false) { if (startsFine) { const A = [], B = []; lo.traverse(o => o.isMesh && A.push([o, o.geometry])); hi.traverse(o => o.isMesh && B.push(o.geometry)); return near => { if (A.length === B.length) A.forEach(([m, a], i) => m.geometry = near ? a : B[i]); }; } const A = [], B = []; lo.traverse(o => o.isMesh && A.push(o)); hi.traverse(o => o.isMesh && B.push(o)); if (A.length !== B.length) return () => { }; const L = A.map((m, i) => [m, m.geometry, B[i].geometry]); let cur = false; return near => { if (near === cur) return; cur = near; for (const [m, a, b] of L) m.geometry = near ? b : a; }; }
