// Math helpers, noise, procedural PBR textures and a small geometry "kit"
import { LITE } from './device.js';
import * as THREE from 'three';
import { photoreal } from './photo.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const wrapPi = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
export const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

const H = new Float32Array(65536); { const r = rng(7); for (let i = 0; i < 65536; i++) H[i] = r(); }
const hash = (x, y) => H[((x & 255) << 8) | (y & 255)];
const mod = (a, n) => ((a % n) + n) % n;
export function noise(x, y, per = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const x0 = per ? mod(xi, per) : xi, x1 = per ? mod(xi + 1, per) : xi + 1;
  const y0 = per ? mod(yi, per) : yi, y1 = per ? mod(yi + 1, per) : yi + 1;
  return lerp(lerp(hash(x0, y0), hash(x1, y0), u), lerp(hash(x0, y1), hash(x1, y1), u), v);
}
export function fbm(x, y, o = 4, per = 0) { let s = 0, a = .5, n = 0; for (let i = 0; i < o; i++) { s += a * noise(x + i * 17, y + i * 31, per); n += a; a *= .5; x *= 2; y *= 2; per *= 2; } return s / n; }

const texOf = (cv, srgb, rep) => {
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (rep) t.repeat.set(rep[0], rep[1]); return t;
};
// fn(u,v) -> [r,g,b (0..255), height 0..1, alpha 0..1, roughness 0..1]
export function pbr(size, fn, { bump = 2, rep } = {}) {
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = size; return c; };
  const c1 = mk(), c2 = mk(), c3 = mk(), h = new Float32Array(size * size);
  const x1 = c1.getContext('2d'), x2 = c2.getContext('2d'), x3 = c3.getContext('2d');
  const d1 = x1.createImageData(size, size), d2 = x2.createImageData(size, size), d3 = x3.createImageData(size, size);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    const p = fn(x / size, y / size); h[i] = p[3];
    d1.data[i * 4] = p[0]; d1.data[i * 4 + 1] = p[1]; d1.data[i * 4 + 2] = p[2]; d1.data[i * 4 + 3] = (p[4] ?? 1) * 255;
    const r = (p[5] ?? .9) * 255; d3.data[i * 4] = 255; d3.data[i * 4 + 1] = r; d3.data[i * 4 + 2] = 0; d3.data[i * 4 + 3] = 255;
  }
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    const xm = (x + size - 1) % size, xp = (x + 1) % size, ym = (y + size - 1) % size, yp = (y + 1) % size;
    let nx = (h[y * size + xm] - h[y * size + xp]) * bump * size / 64, ny = (h[yp * size + x] - h[ym * size + x]) * bump * size / 64;
    const l = 1 / Math.hypot(nx, ny, 1);
    d2.data[i * 4] = (nx * l * .5 + .5) * 255; d2.data[i * 4 + 1] = (ny * l * .5 + .5) * 255; d2.data[i * 4 + 2] = (l * .5 + .5) * 255; d2.data[i * 4 + 3] = 255;
  }
  x1.putImageData(d1, 0, 0); x2.putImageData(d2, 0, 0); x3.putImageData(d3, 0, 0);
  return { map: texOf(c1, true, rep), normalMap: texOf(c2, false, rep), roughnessMap: texOf(c3, false, rep) };
}
export function canvasTex(w, h, draw, srgb = true) {
  let c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  if (LITE && w * h >= 250000) { const s = document.createElement('canvas'); s.width = w / 2; s.height = h / 2; s.getContext('2d').drawImage(c, 0, 0, w / 2, h / 2); c.width = c.height = 0; c = s; } // a quarter of the memory
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = LITE ? 2 : 8; return t;
}

// ---- geometry kit: add parts by material, get back one merged mesh per material
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();
export const mat4 = (p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) => new THREE.Matrix4().compose(V.set(...p), Q.setFromEuler(E.set(...r)), S.set(...(Array.isArray(s) ? s : [s, s, s])));
export class Kit {
  constructor() { this.m = new Map(); }
  add(mat, geo, p, r, s) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.morphAttributes = {}; g.clearGroups();
    if (p?.isMatrix4) g.applyMatrix4(p); else g.applyMatrix4(mat4(p, r, s));
    if (!this.m.has(mat)) this.m.set(mat, []); this.m.get(mat).push(g); return this;
  }
  mirror(mat, geo, p, r = [0, 0, 0], s) { // no position: reflect the geometry itself
    if (!p) { this.add(mat, geo); const g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of ['position', 'normal']) { const a = g.attributes[k]; for (let i = 0; i < a.count; i++) a.setX(i, -a.getX(i)); } for (const a of Object.values(g.attributes)) { const n = a.itemSize, b = a.array; for (let i = 0; i < a.count; i += 3) for (let q = 0; q < n; q++) { const u = (i + 1) * n + q, v = (i + 2) * n + q, t = b[u]; b[u] = b[v]; b[v] = t; } } return this.add(mat, g); }
    this.add(mat, geo, p, r, s); return this.add(mat, geo, [-p[0], p[1], p[2]], [r[0], -r[1], -r[2]], s); }
  geos() { return [...this.m].map(([mat, gs]) => [mat, mergeGeometries(gs)]); }
  build(cast = true) {
    const g = new THREE.Group();
    for (const [mat, geo] of this.geos()) { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; g.add(m); }
    return g;
  }
}
// Detail level of everything these builders make. hi(): 2.24 times the segments each way, so five times the polygons
export const detail = { k: 1 }; const at = (k, f) => { const o = detail.k; detail.k = k; try { return f(); } finally { detail.k = o; } }; export const FINE = LITE ? 1 : 2.236; export const hi = f => at(LITE ? .78 : FINE, f), lo = f => at(LITE ? .62 : 1, f);
const N = n => Math.max(3, Math.round(n * detail.k));
export const box = (w, h, d) => detail.k > 1 ? new RoundedBoxGeometry(w, h, d, 1, Math.min(.035, w / 4, h / 4, d / 4)) : new THREE.BoxGeometry(w, h, d); // far scenery: no rounded edges
export const rbox = (w, h, d, r = .05, seg = !LITE && r >= .05 ? 2 : 1) => new RoundedBoxGeometry(w, h, d, detail.k > 1 ? seg + 2 : seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
export const cyl = (r1, r2, h, n = 24, open = false, a = 0, b = Math.PI * 2) => new THREE.CylinderGeometry(r1, r2, h, N(n), 1, open, a, b);
export const ball = (r, a = 24, b = 16) => new THREE.SphereGeometry(r, N(a), N(b));
export const caps = (r, l, a = 6, b = 14) => new THREE.CapsuleGeometry(r, l, N(a), N(b));
export const lathe = (pts, n = 32) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), N(n));
export function extrude(pts, depth, bevel = .04, seg = 3) {
  const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
  const g = new THREE.ExtrudeGeometry(s, { depth: depth - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: N(seg), curveSegments: N(12) });
  g.translate(0, 0, -(depth - 2 * bevel) / 2); return bevel > .02 ? toCreasedNormals(g, .62) : g;
}
export function extrudeShape(s, depth, bevel = .03) {
  const g = new THREE.ExtrudeGeometry(s, { depth: depth - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: N(2), curveSegments: N(28) });
  g.translate(0, 0, -(depth - 2 * bevel) / 2); return toCreasedNormals(g, .5);
}
// tube through points between two radii
export function tube(pts, r0, r1 = r0, seg = 12, rad = 7) { seg = N(seg); rad = N(rad);
  const c = new THREE.CatmullRomCurve3(pts.map(p => p.isVector3 ? p : new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(c, seg, 1, rad, false), p = g.attributes.position, o = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) { c.getPointAt(i / seg, o); const r = lerp(r0, r1, i / seg); for (let j = 0; j <= rad; j++) { const k = i * (rad + 1) + j; v.fromBufferAttribute(p, k).sub(o).multiplyScalar(r).add(o); p.setXYZ(k, v.x, v.y, v.z); } }
  return g;
}
// rod between two points
export function rod(a, b, r) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = cyl(r, r, d.length(), 12); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2); return g; }

// ---- shared materials
export const T = {}, MT = {};
export function initMaterials() {
  T.grass = pbr(512, (u, v) => { const a = fbm(u * 8, v * 8, 4, 8), b = noise(u * 128, v * 64, 64 * 2), k = .72 + .4 * a * (.6 + .6 * b); return [205 * k, 215 * k, 190 * k, a * .5 + b * .5]; }, { bump: .9 });
  T.road = pbr(512, (u, v) => {
    const edge = Math.min(u, 1 - u), e = edge + (fbm(u * 6, v * 6, 4, 6) - .5) * .16, al = smooth(.015, .1, e);
    const rut = Math.max(0, 1 - Math.abs(Math.abs(u - .5) - .21) / .07), g = fbm(u * 10, v * 10, 5, 10), st = noise(u * 70, v * 70, 70), st2 = noise(u * 33 + 5, v * 33, 33);
    const stone = smooth(.8, .97, st) * (1 - rut * .9) * .7 + smooth(.86, 1, st2) * (1 - rut) * .8;
    const tread = rut * (Math.sin((v * 40 + Math.abs(((u * 7) % 1) - .5) * 2) * Math.PI * 2) * .5 + .5);
    let k = .66 + .42 * g - rut * .13 - tread * .07; const m = stone * .42;
    return [lerp(186 * k, 200, m), lerp(140 * k, 190, m), lerp(96 * k, 172, m), .5 * g + stone * .55 - rut * .3 + tread * .16, al, lerp(.95, .78, rut)];
  }, { bump: .55 });
  T.wood = pbr(256, (u, v) => { const p = Math.floor(u * 4), e = Math.min((u * 4) % 1, 1 - (u * 4) % 1), g = fbm(u * 24 + p * 3, v * 3 + p, 3), k = (.7 + .4 * g + .08 * (p % 2)) * smooth(0, .05, e); return [255 * k, 255 * k, 255 * k, smooth(0, .08, e) * .7 + g * .3]; }, { bump: 1.6 });
  T.bark = pbr(256, (u, v) => { const g = fbm(u * 10, v * 3, 4, 0), r = Math.abs(noise(u * 12, v * 2.4, 12) - .5) * 2, k = .4 + .7 * r * g + .25 * g; return [150 * k, 112 * k, 82 * k, r]; }, { bump: 2.4 });
  T.straw = pbr(256, (u, v) => { const a = noise(u * 90, v * 7), b = noise(u * 7, v * 90), g = Math.max(a, b * .9), k = .55 + .6 * g; return [238 * k, 190 * k, 92 * k, g]; }, { bump: 2 });
  T.plaid = pbr(128, (u, v) => { const a = (u * 4) % 1 < .5, b = (v * 4) % 1 < .5, l = Math.abs((u * 4) % 1 - .25) < .03 || Math.abs((v * 4) % 1 - .25) < .03, w = .92 + .08 * noise(u * 64, v * 64); const c = a && b ? [178, 24, 24] : a || b ? [120, 16, 22] : [246, 236, 220]; return [...(l ? [255, 205, 80] : c).map(x => x * w), noise(u * 64, v * 64)]; }, { bump: .5, rep: [3, 2] });
  T.denim = pbr(128, (u, v) => { const w = Math.sin((u + v) * 128 * Math.PI / 2) * .5 + .5, k = .75 + .2 * w + .2 * noise(u * 32, v * 32); return [52 * k, 84 * k, 142 * k, w]; }, { bump: .5, rep: [2, 2] });
  T.dots = pbr(256, (u, v) => { const row = Math.floor(v * 6), x = ((u * 10 + (row % 2) * .5) % 1) - .5, y = (v * 6) % 1 - .5, d = Math.hypot(x, y * 1.4) < .19; const k = .92 + .1 * noise(u * 90, v * 90); return d ? [250, 232, 255, .6] : [142 * k, 74 * k, 200 * k, .3]; }, { bump: .3 });
  T.stucco = pbr(256, (u, v) => { const g = fbm(u * 16, v * 16, 4, 16), k = .82 + .22 * g; return [255 * k, 250 * k, 240 * k, g]; }, { bump: 1 });
  T.tiles = pbr(256, (u, v) => { const row = Math.floor(v * 8), x = (u * 8 + (row % 2) * .5) % 1, y = (v * 8) % 1, h = Math.sin(x * Math.PI) * .7 + (1 - y) * .5, k = .5 + .45 * h + .12 * hash(Math.floor(u * 8 + (row % 2) * .5), row); return [205 * k, 92 * k, 62 * k, h]; }, { bump: 2.2 });
  T.water = pbr(256, (u, v) => { const g = fbm(u * 6, v * 6, 5, 6); return [128, 128, 128, g]; }, { bump: 1.4 });
  T.rubber = pbr(128, (u, v) => { const g = noise(u * 40, v * 40, 40); return [34 + g * 14, 33 + g * 13, 33 + g * 12, g, 1, .82 + g * .15]; }, { bump: .5 });
  T.soft = canvasTex(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.4, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); });

  const std = o => new THREE.MeshStandardMaterial(o);
  Object.assign(MT, {
    softTex: T.soft,
    rubber: std({ ...T.rubber }), dark: std({ color: 0x23252a, roughness: .55, metalness: .5 }),
    steel: std({ color: 0xb9c0c6, roughness: .28, metalness: .95 }), chrome: std({ color: 0xf2f5f7, roughness: .08, metalness: 1 }),
    seat: std({ color: 0x1b1b1e, roughness: .55 }), glass: new THREE.MeshPhysicalMaterial({ color: 0xbfe3ee, roughness: .05, transparent: true, opacity: .3, clearcoat: 1 }),
    lamp: std({ color: 0xffffff, emissive: 0xfff0c0, emissiveIntensity: 2.6, roughness: .2 }), tail: std({ color: 0xff2211, emissive: 0xff1a08, emissiveIntensity: 1.6 }), amber: std({ color: 0xffa000, emissive: 0xff8800, emissiveIntensity: 2 }),
    wood: std({ ...T.wood, color: 0x9a6b42 }), woodW: std({ ...T.wood, color: 0xf4efe4 }), woodR: std({ ...T.wood, color: 0xa8281c }), bark: std({ ...T.bark }), straw: std({ ...T.straw }), rope: std({ color: 0xb23a2a, roughness: .9 }),
    stucco: std({ ...T.stucco, color: 0xfff1da }), tiles: std({ ...T.tiles }), stone: std({ ...T.stucco, color: 0x9a948a }), tin: std({ color: 0xaeb6bb, roughness: .42, metalness: .75 }),
    gold: std({ color: 0xffb300, roughness: .2, metalness: 1, emissive: 0xff8a00, emissiveIntensity: .35 }), pumpkin: std({ color: 0xf07a12, roughness: .45 }), stem: std({ color: 0x4d7a2a, roughness: .8 }), corn: std({ color: 0xffcf33, roughness: .4 }), carrot: std({ color: 0xff7a1c, roughness: .5 }),
    red: std({ color: 0xd8281a, roughness: .35 }), white: std({ color: 0xf7f4ee, roughness: .6 }), black: std({ color: 0x15130f, roughness: .7 }), pink: std({ color: 0xffa7bd, roughness: .6 }), purple: std({ color: 0x8b45c9, roughness: .6 }), sack: std({ color: 0xc9a878, roughness: .95, normalMap: T.denim.normalMap }), wool: std({ color: 0xfbf6ea, roughness: 1, normalMap: T.stucco.normalMap }), brown: std({ color: 0x7a4a28, roughness: .8 }),
    skin: std({ color: 0xf2b48c, roughness: .55, emissive: 0x6a2410, emissiveIntensity: .2 }), earIn: std({ color: 0xdf8f72, roughness: .7 }), plaid: std({ ...T.plaid }), denim: std({ ...T.denim }), dots: std({ ...T.dots }), blue: std({ color: 0x1f6fd0, roughness: .4 })
  });
  photoreal(MT.bark, 'bark', { proj: 'uv', uv: [1.4, 2], k: .85, n: 1.1 }); for (const m of [MT.wood, MT.woodW, MT.woodR]) photoreal(m, 'wood', { proj: 'uv', uv: [1, 1], k: .6, n: .7 });
}
