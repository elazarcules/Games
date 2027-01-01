// =====================================================================================
// bake.js : for phones. A street is made of thousands of small things, and every one that is drawn on its own costs time.
//   bakeWorld  melts everything that never moves into a few big pieces, one set for each 60 m square of the map. Plain colours are
//              written into the corners of the triangles, so dozens of materials become one. Squares far away are not drawn at all,
//              and small things disappear sooner than houses.
//   bakeRig    does the same inside each moving part of a tractor or a character.
// =====================================================================================
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
const CELL = 60, FAR = { s: 62, t: 150, b: 235 }, V = new THREE.Vector3(), N = new THREE.Matrix3(), C = new THREE.Color(), C1 = new THREE.Color(), M4 = new THREE.Matrix4(), W = new THREE.Color(1, 1, 1);
export const flatMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78, metalness: 0 }), shinyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: .1 });
const own = m => Object.hasOwn(m, 'onBeforeCompile'), plain = m => !m.map && !m.emissiveMap && m.emissive && (m.emissive.getHex() === 0 || m.emissiveIntensity === 0);
const fits = (o, m) => o.isMesh && o.visible && !Array.isArray(m) && m.isMeshStandardMaterial && !m.transparent && !m.alphaTest && !own(m) && !o.morphTargetInfluences && !o.isSkinnedMesh && !o.geometry.isInstancedBufferGeometry && !o.children.length && o.onBeforeRender === THREE.Object3D.prototype.onBeforeRender;
const welded = new WeakMap(); // shared corners are stored once
function weld(g) { let w = welded.get(g); if (!w) { w = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv', 'color']) if (g.attributes[k]) w.setAttribute(k, g.attributes[k]); if (g.index) w.setIndex(g.index); try { w = mergeVertices(w, 1e-3); } catch (e) { } welded.set(g, w); } return w; }
const drop = a => a.onUpload(function () { this.array = null; }); // once it is on the graphics card, the copy in memory can go
class Bin { // a growing pile of triangles
  constructor(uv) { this.g = []; this.n = this.k = 0; this.uv = uv; }
  add(geo, m, c) { geo = weld(geo); this.g.push([geo, m.clone(), c.clone()]); this.n += geo.attributes.position.count; this.k += geo.index ? geo.index.count : geo.attributes.position.count; }
  build() {
    const P = new Float32Array(this.n * 3), Q = new Int8Array(this.n * 4), K = new Uint8Array(this.n * 4), U = this.uv && new Float32Array(this.n * 2), I = new (this.n > 65535 ? Uint32Array : Uint16Array)(this.k); let o = 0, q = 0;
    for (const [geo, m, c] of this.g) { const p = geo.attributes.position, nr = geo.attributes.normal, u = geo.attributes.uv, vc = geo.attributes.color; N.getNormalMatrix(m); const flip = m.determinant() < 0;
      for (let i = 0; i < p.count; i++) { const a = o + i; V.fromBufferAttribute(p, i).applyMatrix4(m); P[a * 3] = V.x; P[a * 3 + 1] = V.y; P[a * 3 + 2] = V.z; if (nr) V.fromBufferAttribute(nr, i).applyMatrix3(N).normalize(); else V.set(0, 1, 0); Q[a * 4] = V.x * 127; Q[a * 4 + 1] = V.y * 127; Q[a * 4 + 2] = V.z * 127; const e = i * 1, s = vc ? [vc.getX(e), vc.getY(e), vc.getZ(e)] : [1, 1, 1]; K[a * 4] = Math.min(255, Math.sqrt(c.r * s[0]) * 255); K[a * 4 + 1] = Math.min(255, Math.sqrt(c.g * s[1]) * 255); K[a * 4 + 2] = Math.min(255, Math.sqrt(c.b * s[2]) * 255); K[a * 4 + 3] = 255; if (U && u) { U[a * 2] = u.getX(i); U[a * 2 + 1] = u.getY(i); } }
      const ix = geo.index, n = ix ? ix.count : p.count; for (let i = 0; i < n; i += 3) { const a = ix ? ix.getX(i) : i, b = ix ? ix.getX(i + 1) : i + 1, d = ix ? ix.getX(i + 2) : i + 2; I[q++] = o + a; I[q++] = o + (flip ? d : b); I[q++] = o + (flip ? b : d); } o += p.count; }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.BufferAttribute(Q, 4, true)); G.setAttribute('color', new THREE.BufferAttribute(K, 4, true)); if (U) G.setAttribute('uv', new THREE.BufferAttribute(U, 2)); G.setIndex(new THREE.BufferAttribute(I, 1)); G.computeBoundingSphere(); for (const k in G.attributes) drop(G.attributes[k]); drop(G.index); this.g = null; return G;
  }
}
// colours are stored as square roots, so that dark ones keep their steps in eight bits; this undoes it
const sq = m => { m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n vColor.rgb *= vColor.rgb;'); }; m.customProgramCacheKey = () => 'sq'; return m; }; sq(flatMat); sq(shinyMat);

export function bakeWorld(g, skip, keep) {
  g.updateMatrixWorld(true); const bins = new Map(), gone = [], clones = new Map(), still = [];
  const put = (o, m, mw, tint) => { const geo = o.geometry; if (!geo.boundingSphere) geo.computeBoundingSphere(); const bs = geo.boundingSphere, e = mw.elements, sc = mw.getMaxScaleOnAxis(), r = bs.radius * sc; V.copy(bs.center).applyMatrix4(mw); const fl = plain(m), size = r < .9 ? 's' : r < 5 ? 't' : 'b', k = [Math.floor(V.x / CELL), Math.floor(V.z / CELL), fl ? 'f' : m.uuid, size, o.castShadow && r > .45 ? 1 : 0].join(); let b = bins.get(k); if (!b) { b = new Bin(!fl); b.mat = m; b.fl = fl; b.size = size; b.cast = o.castShadow && r > .45; bins.set(k, b); } C.copy(fl ? m.color : W); if (tint) C.multiply(tint); b.add(geo, mw, C); };
  (function walk(o) { if (skip.has(o)) return; if (fits(o, o.material) && !(o.material.vertexColors && !o.isInstancedMesh)) { if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) { if (o.geometry.boundingSphere && o.geometry.boundingSphere.radius * 1.5 < .1) break; o.getMatrixAt(i, M4); M4.premultiply(o.matrixWorld); if (o.instanceColor) o.getColorAt(i, C1); put(o, o.material, M4, o.instanceColor && C1); } else put(o, o.material, o.matrixWorld, null); gone.push(o); return; } for (const c of o.children) walk(c); })(g);
  for (const o of gone) { o.removeFromParent(); if (o.isInstancedMesh) o.dispose(); }
  const root = new THREE.Group(); root.name = 'baked'; for (const b of bins.values()) { let m = flatMat; if (!b.fl) { m = clones.get(b.mat); if (!m) { m = sq(b.mat.clone()); m.vertexColors = true; clones.set(b.mat, m); keep.push(m); } } const G = b.build(), o = new THREE.Mesh(G, m); o.castShadow = b.cast; o.receiveShadow = true; o.userData.far = FAR[b.size]; root.add(o); keep.push(G); } g.add(root);
  g.traverse(o => { if (!o.isMesh || skip.has(o)) return; if (o.geometry.isInstancedBufferGeometry) return; if (!o.boundingSphere && !o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); const s = (o.boundingSphere || o.geometry.boundingSphere).clone().applyMatrix4(o.matrixWorld); still.push([o, s.center.x, s.center.z, s.radius, o.userData.far || (o.isInstancedMesh ? (o.geometry.boundingSphere?.radius || 9) < .5 ? 50 : 170 : 260)]); });
  let t = 0; return (x, z, now) => { if (!now && t++ % 6) return; for (const [o, cx, cz, r, far] of still) o.visible = Math.hypot(cx - x, cz - z) - r < far; };
}
// keep: materials that change colour during the game
export function bakeRig(root, keep = new Set()) {
  const todo = []; root.traverse(p => { const L = p.children.filter(o => fits(o, o.material) && plain(o.material) && !keep.has(o.material) && (o.updateMatrix(), isId(o.matrix))); if (L.length > 1) todo.push([p, L]); });
  for (const [p, L] of todo) for (const shiny of [0, 1]) { const S = L.filter(o => (o.material.metalness > .4 || o.material.roughness < .45 ? 1 : 0) === shiny); if (!S.length) continue; const b = new Bin(false); let cast = false; for (const o of S) { b.add(o.geometry, o.matrix, o.material.color); cast ||= o.castShadow; o.removeFromParent(); } const m = new THREE.Mesh(b.build(), shiny ? shinyMat : flatMat); m.castShadow = cast; m.receiveShadow = true; p.add(m); }
  return root;
}
const isId = m => m.elements.every((v, i) => Math.abs(v - (i % 5 ? 0 : 1)) < 1e-6);
