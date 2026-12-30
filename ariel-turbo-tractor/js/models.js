// Tractors, characters, collectibles. Model space: +Z forward, +Y up.
import * as THREE from 'three';
import { Kit, MT, T, rbox, cyl, ball, caps, lathe, extrude, extrudeShape, tube, rod, mat4, canvasTex, clamp, lerp, smooth, noise, rng, damp } from './util.js';
import { hi, detail } from './util.js';
import { weather, weatherUniforms, glassPane } from './materials.js';
const PI = Math.PI;

export const TRACTORS = [
  { id: 'corgi', dog: true, wear: .18, name: 'מזחלת הקורגי', tag: 'בלי מנוע, עם כלבה אלופה', paint: 0x101012, accent: 0xc8141a, rim: 0xc8141a, rearR: .84, frontR: .42, rearW: .46, len: 1, nose: 'sled', canopy: 'none', top: 14.9, turn: 1.12, mass: 2.0, power: 74, acc: 8.2, stats: [5, 5, 3] },
  { id: 'raam', wear: .3, name: 'רעם', tag: 'חזק ומהיר', paint: 0xc81a12, accent: 0xf4f1ea, rim: 0xf0ede4, rearR: .92, frontR: .6, rearW: .56, len: 1, nose: 'modern', canopy: 'roof', top: 14.2, turn: 1.0, mass: 3.2, power: 42, acc: 4.8, stats: [4, 4, 4] },
  { id: 'saba', wear: .62, name: 'סבא זעירא', tag: 'קטן וזריז', paint: 0x1d6fc4, accent: 0xf3c64a, rim: 0xe8412b, rearR: .86, frontR: .46, rearW: .42, len: .92, nose: 'classic', canopy: 'none', top: 13.2, turn: 1.2, mass: 2.1, power: 34, acc: 4.4, stats: [3, 5, 3] },
  { id: 'mifletzet', wear: .42, name: 'המפלצת', tag: 'גלגלים ענקיים', paint: 0xf07a0c, accent: 0x23252a, rim: 0x2b2d33, rearR: 1.12, frontR: .84, rearW: .62, len: 1.08, nose: 'modern', canopy: 'roof', dual: true, top: 13.8, turn: .92, mass: 4.8, power: 46, acc: 5.0, stats: [4, 2, 5] },
  { id: 'barak', wear: .16, name: 'ברק חשמלי', tag: 'שקט ומהיר כברק', paint: 0xeef3f4, accent: 0x12c7b2, rim: 0x14181c, rearR: .9, frontR: .66, rearW: .54, len: 1, nose: 'electric', canopy: 'roof', glow: 0x19ffe0, top: 14.8, turn: 1.02, mass: 3.0, power: 44, acc: 6.4, stats: [5, 4, 2] }
];

const wheelCache = {};
function wheelGeo(R, W, rimMat, tyre = MT.rubber) {
  const key = [R, W, rimMat.uuid, detail.k].join(); if (wheelCache[key]) return wheelCache[key];
  const k = new Kit(), rot = [0, 0, PI / 2], h = W / 2, r = R * .56;
  k.add(tyre, lathe([[r, -h * .8], [r * 1.12, -h * .96], [R * .8, -h], [R * .93, -h * .88], [R * .965, -h * .6], [R * .97, 0], [R * .965, h * .6], [R * .93, h * .88], [R * .8, h], [r * 1.12, h * .96], [r, h * .8]], 48), [0, 0, 0], rot);
  const n = Math.round(R * 24), lug = new THREE.BoxGeometry(h * 1.25, R * .1, R * .12);
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const a = (i + (s > 0 ? .5 : 0)) / n * 2 * PI, m = new THREE.Matrix4().makeRotationX(a).multiply(mat4([s * h * .5, R * .965, 0], [0, s * .55, 0])); k.add(tyre, lug, m); }
  k.add(rimMat, lathe([[.001, h * .1], [r * .32, h * .12], [r * .4, h * .3], [r * .55, h * .25], [r * .8, -h * .1], [r * .9, h * .5], [r * 1.02, h * .8], [r * 1.03, -h * .8], [r * .85, -h * .6], [.001, -h * .3]].reverse(), 40), [0, 0, 0], rot);
  k.add(MT.steel, cyl(r * .2, r * .24, h * .5, 20), [h * .3, 0, 0], [0, 0, -PI / 2]);
  for (let i = 0; i < 8; i++) { const a = i / 8 * 2 * PI; k.add(MT.steel, cyl(r * .05, r * .05, .04, 6), [h * .3, Math.cos(a) * r * .5, Math.sin(a) * r * .5], rot); }
  return wheelCache[key] = k.geos();
}
const meshes = geos => { const g = new THREE.Group(); for (const [m, geo] of geos) { const x = new THREE.Mesh(geo, m); x.castShadow = x.receiveShadow = true; g.add(x); } return g; };

function fender(R, w, th = .06) { const s = new THREE.Shape(), a0 = -.1, a1 = PI * .86; s.absarc(0, 0, R + th, a0, a1, false); s.absarc(0, 0, R, a1, a0, true); const g = extrudeShape(s, w, .022); g.rotateY(-PI / 2); return g; }

export function makeTractor(d) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const paint = new THREE.MeshPhysicalMaterial({ color: d.paint, roughness: .3, clearcoat: 1, clearcoatRoughness: .09, envMapIntensity: 1.35, specularIntensity: 1, sheen: .25, sheenRoughness: .4, sheenColor: new THREE.Color(d.paint).lerp(new THREE.Color(0xffffff), .35) }), accent = new THREE.MeshPhysicalMaterial({ color: d.accent, roughness: .4, clearcoat: .8, clearcoatRoughness: .1 }), rim = new THREE.MeshPhysicalMaterial({ color: d.rim, roughness: .4, clearcoat: .7 });
  const dirt = weatherUniforms(d.wear ?? .3), tyre = MT.rubber.clone(); weather(paint, dirt); weather(accent, dirt); weather(rim, dirt, 'wheel'); weather(tyre, dirt, 'wheel');
  const glow = d.glow && new THREE.MeshStandardMaterial({ color: d.glow, emissive: d.glow, emissiveIntensity: 2.6 });
  const k = new Kit(), L = d.len, lift = (d.rearR - .9) * .8, zF = 1.5 * L, zR = -.75;
  const side = (pts, w, b = .07) => { const g = extrude(pts, w, b, 4); g.rotateY(-PI / 2); return g; }; // pts are [z,y]
  // chassis
  k.add(MT.dark, rbox(.5, .4, 2.9 * L, .06), [0, .82 + lift, .35]); k.add(MT.dark, rbox(.62, .5, .9, .1), [0, .9 + lift, zR + .1]);
  k.add(MT.dark, cyl(.09, .09, 1.7), [0, d.frontR, zF], [0, 0, PI / 2]); k.add(MT.dark, cyl(.13, .13, 1.6), [0, d.rearR, zR], [0, 0, PI / 2]);
  k.mirror(MT.dark, rbox(.3, .32, .7, .06), [.5, .72 + lift, .35]); k.mirror(MT.steel, rbox(.34, .04, .3, .015), [.55, .52 + lift, .35]);
  // hood
  const y = lift, z1 = 2.02 * L;
  if (d.dog) { // no engine: a sled frame, a plank deck, and her water bowl where the engine used to be
    k.mirror(accent, tube([[.4, .82, -.2], [.4, .84, 1.2], [.38, .9, 1.9], [.3, 1.12, 2.25], [.16, 1.34, 2.3], [0, 1.38, 2.3]], .05, .045, 40, 10)); k.mirror(paint, tube([[.42, 1.2, .3], [.42, 1.18, 1.1], [.38, 1.1, 1.8], [.3, 1.12, 2.22]], .035, .035, 30, 10)); for (const z of [.5, 1.1, 1.7]) k.mirror(MT.dark, rod([.4, .84, z], [.42, 1.17 - (z > 1.5 ? .05 : 0), z], .022));
    for (let i = 0; i < 6; i++) k.add(MT.wood, rbox(.78, .045, .22, .02), [0, .9, .35 + i * .25]); k.add(MT.steel, lathe([[.001, .02], [.15, .02], [.17, .13], [.2, .14], [.24, 0], [.001, 0]], 32), [0, .925, .95]); k.add(MT.blue, cyl(.155, .155, .01, 28), [0, 1.03, .95]);
    for (const [x, z] of [[-.13, 0], [.13, 0]]) for (const e of [-1, 1]) k.add(MT.white, ball(.055, 16, 12), [x, 1.5 + e * .04, 2.3]); k.add(MT.white, rod([-.13, 1.5, 2.3], [.13, 1.5, 2.3], .035)); k.add(MT.chrome, cyl(.02, .02, .1), [0, 1.42, 2.3]);
    k.add(accent, cyl(.11, .11, .7, 20), [0, 1.02, 1.62], [0, 0, PI / 2]); k.mirror(MT.sack, cyl(.114, .114, .05, 20), [.2, 1.02, 1.62], [0, 0, PI / 2]); k.mirror(MT.chrome, ball(.085), [.42, 1.24, 1.95]); k.mirror(MT.lamp, ball(.07), [.42, 1.24, 1.985]);
  } else if (d.nose === 'classic') {
    k.add(paint, side([[.1, 1.0], [z1 - .1, 1.0], [z1, 1.12], [z1 - .02, 1.42], [z1 - .16, 1.58], [.1, 1.62]], .66, .13));
    k.add(MT.chrome, rbox(.5, .5, .06, .06), [0, 1.24, z1 + .11]); for (let i = -4; i <= 4; i++) k.add(MT.dark, rbox(.018, .42, .03, .005), [i * .05, 1.24, z1 + .145]);
    k.mirror(accent, rbox(.012, .05, 1.5, .005), [.4, 1.42, 1.05]); k.mirror(MT.chrome, ball(.15), [.4, 1.42, z1 - .06], [0, 0, 0], [1, 1, 1.1]); k.mirror(MT.lamp, ball(.122), [.4, 1.42, z1 + .04]);
    k.add(MT.chrome, cyl(.035, .035, .85), [.17, 2.05, 1.3]); k.add(MT.chrome, lathe([[.05, 0], [.055, .3], [.035, .36]], 16), [.17, 1.8, 1.3]); k.add(MT.chrome, cyl(.05, .07, .06), [0, 1.78, z1 - .25]);
  } else {
    const e = d.nose === 'electric';
    k.add(paint, side(e ? [[.1, 1.02 + y], [z1, 1.02 + y], [z1 + .16, 1.14 + y], [z1 - .1, 1.42 + y], [.5, 1.74 + y], [.1, 1.76 + y]] : [[.1, 1.0 + y], [z1, 1.0 + y], [z1 + .06, 1.36 + y], [z1 - .1, 1.52 + y], [.7, 1.72 + y], [.1, 1.76 + y]], .74, .08));
    k.add(accent, rbox(.3, .02, 1.5 * L, .01), [0, (e ? 1.66 : 1.7) + y, 1.06 * L], [e ? .19 : .1, 0, 0]);
    k.mirror(MT.dark, rbox(.03, .22, .72, .012), [.375, 1.27 + y, 1.25 * L]); for (let i = 0; i < 7; i++) k.mirror(paint, rbox(.03, .03, .72, .008), [.392, 1.18 + y + i * .03, 1.25 * L], [0, 0, .5]);
    if (e) { k.add(glow, rbox(.68, .035, .03, .01), [0, 1.24 + y, z1 + .17], [-.55, 0, 0]); k.mirror(glow, rbox(.02, .03, 1.7, .008), [.385, 1.08 + y, 1.1]); k.mirror(MT.lamp, rbox(.2, .05, .04, .015), [.24, 1.17 + y, z1 + .19]); }
    else {
      k.add(MT.dark, rbox(.56, .34, .06, .04), [0, 1.2 + y, z1 + .1]); for (let i = 0; i < 6; i++) k.add(MT.steel, rbox(.5, .016, .03, .005), [0, 1.08 + y + i * .05, z1 + .14]);
      k.mirror(MT.chrome, rbox(.2, .12, .06, .03), [.25, 1.43 + y, z1 + .03], [-.35, 0, 0]); k.mirror(MT.lamp, rbox(.16, .085, .05, .02), [.25, 1.435 + y, z1 + .055], [-.35, 0, 0]);
      k.add(MT.steel, cyl(.055, .055, .7), [-.42, 2.0 + y, .55]); k.add(MT.dark, cyl(.085, .085, .42), [-.42, 1.86 + y, .55]); k.add(MT.steel, cyl(.05, .05, .16), [-.42, 2.4 + y, .5], [-.5, 0, 0]);
    }
  }
  k.add(MT.dark, rbox(.7, .5, .12, .05), [0, 1.5 + y, .06]); k.add(MT.dark, rbox(1.3, .07, .9, .03), [0, 1.0 + y, -.3]);
  // fenders, seat
  const fx = d.dual ? .98 : .94; k.mirror(paint, fender(d.rearR + .1, d.rearW + .1), [fx, d.rearR, zR]); k.mirror(paint, rbox(.1, .62, .95, .04), [fx - d.rearW / 2 - .04, 1.18 + y, zR]);
  k.add(MT.seat, rbox(.56, .16, .5, .07), [0, 1.24 + y, -.62]); k.add(MT.seat, rbox(.54, .36, .14, .07), [0, 1.42 + y, -.9], [-.15, 0, 0]);
  k.mirror(MT.tail, rbox(.14, .07, .04, .015), [fx, d.rearR + .4, zR - d.rearR - .02]); k.mirror(MT.amber, rbox(.05, .05, .1, .02), [fx, d.rearR * 2 + .18, zR]);
  if (d.canopy === 'roof') {
    const yt = 2.92 + y; for (const s of [-1, 1]) { k.add(MT.dark, rod([s * .56, 1.3 + y, -1.12], [s * .56, yt, -1.05], .04)); k.add(MT.dark, rod([s * .5, 1.7 + y, .08], [s * .54, yt, -.02], .032)); }
    k.add(paint, rbox(1.36, .13, 1.5, .06), [0, yt + .04, -.52]); k.add(accent, rbox(1.12, .06, 1.24, .03), [0, yt + .13, -.52]); k.mirror(MT.lamp, rbox(.18, .1, .05, .02), [.45, yt + .02, .24]); k.add(MT.amber, cyl(.07, .08, .12, 16), [.0, yt + .22, -.9]);
    if (glow) k.add(glow, rbox(1.2, .025, .02, .008), [0, yt + .02, .24]);
  } else { k.add(MT.chrome, tube([[-.42, 1.2, -1.1], [-.42, 2.1, -1.12], [0, 2.2, -1.12], [.42, 2.1, -1.12], [.42, 1.2, -1.1]], .035, .035, 40, 10)); }
  k.mirror(MT.dark, rod([.5, 1.7 + y, .1], [.98, 1.95 + y, .22], .018)); k.mirror(MT.chrome, rbox(.2, .28, .04, .03), [1.02, 2.03 + y, .22]);
  k.mirror(accent, rbox(.14, .5, .16, .04), [.5, 1.2 + y, .42]);
  // small parts: hydraulic hoses, bolts, mud flaps, a toolbox, steps, number plate
  k.mirror(MT.black, tube([[.5, 1.05 + y, .3], [.62, 1.3 + y, .5], [.6, 1.42 + y, .7], [.56, 1.35 + y, 1]], .018, .018, 16, 7)); k.mirror(MT.black, tube([[.47, 1.02 + y, .34], [.68, 1.2 + y, .56], [.64, 1.36 + y, .8], [.56, 1.3 + y, 1.05]], .018, .018, 16, 7));
  for (let i = 0; i < 7; i++) { const a = .25 + i * .33; k.mirror(MT.steel, ball(.02, 8, 6), [fx + d.rearW / 2 + .04, d.rearR + Math.sin(a) * (d.rearR + .16), zR - Math.cos(a) * (d.rearR + .16)]); } k.mirror(MT.black, rbox(d.rearW, .34, .025, .01), [fx, d.rearR * .72 + .1, zR - d.rearR - .1], [.12, 0, 0]);
  k.add(accent, rbox(.5, .22, .24, .03), [0, 1.02 + y, zR - .62]).add(MT.chrome, rbox(.08, .05, .02, .008), [0, 1.04 + y, zR - .75]).add(MT.gold, rbox(.42, .12, .02, .01), [0, .82 + y, zR - .58]); k.add(MT.steel, cyl(.05, .05, .3, 14), [0, .62 + y, zR - .62]).add(MT.steel, ball(.06, 16, 12), [0, .8 + y * .5, zR - .66]);
  for (const h of [.42, .62]) k.mirror(MT.steel, rbox(.26, .025, .16, .01), [.62, h + lift, .02]); k.mirror(MT.dark, rbox(.03, .5, .03, .01), [.74, .6 + lift, .02]);
  body.add(k.build());
  let pane = null; if (d.canopy === 'roof') { pane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 1, 1), glassPane(dirt)); pane.scale.set(1.0, 1.08, 1); pane.position.set(0, 2.32 + y, .045); pane.rotation.x = -.09; pane.renderOrder = 12; body.add(pane); const f = new Kit(); f.add(MT.dark, rbox(1.06, .05, .05, .015), [0, 1.79 + y, .1]); body.add(f.build()); }
  // name badge
  const badge = new THREE.MeshStandardMaterial({ roughness: .5, transparent: true, map: canvasTex(512, 128, c => { c.direction = 'rtl'; c.font = '700 96px Fredoka, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 14; c.strokeStyle = 'rgba(0,0,0,.75)'; c.lineJoin = 'round'; c.fillStyle = '#ffd23a'; c.strokeText(d.name, 256, 66); c.fillText(d.name, 256, 66); }) });
  for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(.8, .2), badge); if (d.dog) { m.position.set(s * .53, 1.02, .95); m.rotation.y = s * PI / 2; m.add(new THREE.Mesh(rbox(.86, .24, .03, .012).translate(0, 0, -.022), paint)); body.add(m); continue; } m.position.set(s * (d.nose === 'classic' ? .335 : .376) + s * .012, 1.52 + y - (d.nose === 'classic' ? .3 : 0), .62); m.rotation.y = s * PI / 2; body.add(m); }
  // steering wheel
  const sw = new THREE.Group(); { const q = new Kit(); q.add(MT.dark, new THREE.TorusGeometry(.2, .024, 10, 32)); for (let i = 0; i < 3; i++) q.add(MT.steel, cyl(.012, .012, .2, 8), [Math.sin(i * 2.094) * .1, Math.cos(i * 2.094) * .1, 0], [0, 0, -i * 2.094]); q.add(MT.dark, ball(.045)); sw.add(q.build()); }
  const swp = new THREE.Group(); swp.position.set(0, 1.78 + y, -.12); swp.rotation.x = .95; swp.add(sw); body.add(swp); const col = new THREE.Mesh(rod([0, 1.78 + y, -.12], [0, 1.5 + y, .08], .025), MT.dark); body.add(col);
  // wheels
  const wheels = []; const addW = (x, z, R, W, front, sgn) => { const hub = new THREE.Group(), spin = new THREE.Group(); hub.position.set(x, R, z); spin.add(meshes(wheelGeo(R, W, rim, tyre))); if (sgn < 0) spin.children[0].rotation.y = PI; hub.add(spin); root.add(hub); wheels.push({ hub, spin, R, front, x, z, y: R }); };
  for (const s of [-1, 1]) { addW(s * fx, zR, d.rearR, d.rearW, false, s); if (d.dual) addW(s * (fx + d.rearW + .04), zR, d.rearR * .97, d.rearW * .8, false, s); if (d.dog) { const hub = new THREE.Group(), q = new Kit(), R = d.frontR, g = extrude([[-.85, -R + .02], [.62, -R + .02], [.9, -R + .1], [1.06, -R + .28], [1.02, -R + .32], [.84, -R + .16], [.58, -R + .08], [-.85, -R + .08]], .2, .012, 2); g.rotateY(-PI / 2); q.add(accent, g); q.add(MT.steel, rbox(.05, .025, 1.45, .01), [0, -R + .012, -.12]); for (const z of [-.3, .3]) q.add(MT.dark, rod([0, -R + .07, z], [-s * .1, .04, z * .3], .035)); q.add(MT.dark, ball(.09), [-s * .1, .04, 0]); hub.add(q.build()); hub.position.set(s * .84, R, zF); root.add(hub); wheels.push({ hub, spin: new THREE.Group(), R, front: true, x: s * .84, z: zF, y: R }); } else addW(s * .84, zF, d.frontR, d.rearW * .68, true, s); }
  // loader: arms pivot on body, bucket stays level
  const arms = new THREE.Group(), PY = 1.42 + y, PZ = .42; arms.position.set(0, PY, PZ); body.add(arms);
  const AZ = 2.35 + (L - 1) * .8 + Math.max(0, d.frontR - .6) * .9, AY = -1.05 - y; { const q = new Kit(), ax = .56; for (const s of [-1, 1]) { const g = extrude([[-.1, -.09], [AZ * .62, -.12], [AZ * .98, AY - .05], [AZ * 1.03, AY + .09], [AZ * .68, .1], [-.1, .09]], .1, .02, 2); g.rotateY(-PI / 2); q.add(accent, g, [s * ax, 0, 0]); q.add(MT.steel, rod([s * ax, -.42, .2], [s * ax, -.16, AZ * .5], .035)); q.add(MT.dark, rod([s * ax, -.5, .05], [s * ax, -.3, AZ * .26], .055)); q.add(MT.steel, cyl(.07, .07, .16), [s * ax, AY, AZ], [0, 0, PI / 2]); } q.add(accent, rod([-ax, AY * .55, AZ * .82], [ax, AY * .55, AZ * .82], .05)); arms.add(q.build()); }
  const bucket = new THREE.Group(); bucket.position.set(0, AY, AZ); arms.add(bucket);
  { const q = new Kit(), bw = d.dog ? 1.4 : d.dual ? 2.3 : 2.0; const sideS = extrude([[0, -.28], [.95, -.3], [.8, .1], [.1, .42], [0, .4]], .05, .015, 2); sideS.rotateY(-PI / 2); q.mirror(paint, sideS, [bw / 2, 0, 0]); q.add(paint, rbox(bw, .72, .05, .02), [0, .06, .02]); q.add(paint, rbox(bw, .05, .95, .02), [0, -.28, .48]); q.add(paint, rbox(bw, .06, .16, .02), [0, .42, .06]); q.add(MT.steel, rbox(bw + .06, .035, .14, .012), [0, -.295, .98]); for (let i = 0; i < 7; i++) q.add(MT.steel, extrude([[-.045, 0], [.045, 0], [.02, .2], [-.02, .2]], .035, .006, 1), [lerp(-bw / 2 + .1, bw / 2 - .1, i / 6), -.295, 1.02], [PI / 2, 0, 0]); q.mirror(MT.steel, rbox(.08, .3, .1, .02), [.56, 0, -.05]); bucket.add(q.build()); }
  const load = new THREE.Group(); load.position.set(0, -.24, .48); bucket.add(load);
  const ang = { cur: .5, target: .5, UP: .62, CARRY: .3, LOW: .0 }; if (d.dog) { ang.UP = .36; ang.CARRY = .1; } ang.cur = ang.target = ang.CARRY; // carried low, so the corgi stays in sight
  const seat = new THREE.Group(); seat.position.set(0, 1.32 + y, -.58); body.add(seat);
  const base = paint.color.clone(), gold = new THREE.Color(0xffc21a); const st = { pitch: 0, roll: 0, vy: 0, heave: 0, hv: 0, jelly: 0 }; let t = Math.random() * 9;
  const api = {
    def: d, root, body, dirt, pane, mega(k) { paint.color.copy(base).lerp(gold, k); paint.metalness = k * .7; paint.roughness = .34 - k * .14; paint.emissive.set(0xffa010); paint.emissiveIntensity = k * .34; for (const w of wheels) { const s = 1 + k * .1; w.spin.scale.set(1 + k * .25, s, s); } }, bucket, load, seat, wheels, ang, st, sw, paint, exhaust: d.nose === 'electric' || d.dog ? null : new THREE.Vector3(d.nose === 'classic' ? .17 : -.42, (d.nose === 'classic' ? 2.5 : 2.5) + y, d.nose === 'classic' ? 1.3 : .48), frontZ: PZ + AZ + 1.05, reach: d.dog ? 6.95 : PZ + AZ + 1.05,
    // jelly = squash & stretch pulse, dist = metres rolled this frame
    update(dt, { dist = 0, steer = 0, accel = 0, speed = 0, turnG = 0, idle = 1 } = {}) {
      t += dt; for (const w of wheels) { w.spin.rotation.x += dist / w.R; if (w.front) w.hub.rotation.y = damp(w.hub.rotation.y, -steer * .5, 12, dt); }
      sw.rotation.z = damp(sw.rotation.z, steer * 1.7, 12, dt);
      const f = -st.heave * 90 - st.hv * 9; st.hv += f * dt; st.heave = clamp(st.heave + st.hv * dt, -.18, .22);
      st.pitch = damp(st.pitch, clamp(-accel * .012, -.08, .08), 6, dt); st.roll = damp(st.roll, clamp(turnG * .012, -.1, .1), 5, dt); st.jelly = damp(st.jelly, 0, 4, dt);
      const j = Math.sin(t * 22) * st.jelly; body.position.y = st.heave + Math.sin(t * 38) * .0035 * idle; body.rotation.set(st.pitch + st.hv * .01, 0, st.roll); body.scale.set(1 - j * .5, 1 + j, 1 - j * .5);
      for (const w of wheels) { const sq = (w.sq ?? 1) - Math.abs(st.jelly) * .1; w.hub.scale.y = sq; w.hub.position.y = w.y * sq + (w.off || 0); }
      ang.cur = damp(ang.cur, ang.target, 5.5, dt); arms.rotation.x = -ang.cur; bucket.rotation.x = ang.cur - (ang.tilt = damp(ang.tilt || 0, ang.target > .1 ? .28 : 0, 5, dt));
    }
  };
  api.update(0); return api;
}

// ---------- faces with real morph targets ----------
const headPt = (dx, dy, dz, m, o, girl) => {
  let r = 1; const front = smooth(.1, .8, dz), low = smooth(.15, -.7, dy);
  let x = dx * .3, y = dy * .315, z = dz * .285; if (girl) x *= 1 + low * .035; else { x *= .945 - low * .1; y *= 1.05; } z *= 1 - low * .03;
  const ck = Math.exp(-((Math.abs(dx) - .52) ** 2 + (dy + .28) ** 2) / .07) * front; r += ck * (girl ? .085 : .03); // cheeks
  r += Math.exp(-((dx) ** 2 + (dy + .72) ** 2) / .03) * front * .025; // chin
  if (m === 'smile') { const c = Math.exp(-((Math.abs(dx) - .56) ** 2 + (dy + .16) ** 2) / .05) * front; r += c * .062; y += c * .022; }
  if (m === 'open') { const c = smooth(-.25, -.8, dy) * front; y -= c * .035; r -= Math.exp(-((Math.abs(dx) - .6) ** 2 + (dy + .3) ** 2) / .05) * front * .03; }
  return [x * r, y * r, z * r];
};
const surf = (x, y) => { const q = 1 - (x / .3) ** 2 - (y / .315) ** 2; return .285 * Math.sqrt(Math.max(.02, q)); };
function irisTex(girl, tone = 0x8a4a20) { const T3 = new THREE.Color(tone), sh = k => '#' + T3.clone().multiplyScalar(k).getHexString(); return canvasTex(512, 256, (c, w, h) => { c.fillStyle = '#fffdf8'; c.fillRect(0, 0, w, h); const x = w * .25, y = h * .5, R = girl ? 47 : 51; c.shadowColor = 'rgba(120,60,30,.5)'; c.shadowBlur = 10; c.fillStyle = '#2b1206'; c.beginPath(); c.arc(x, y, R, 0, 7); c.fill(); c.shadowBlur = 0; const g = c.createRadialGradient(x, y + 12, 6, x, y, R - 4); g.addColorStop(0, girl ? '#d98a3c' : sh(1.9)); g.addColorStop(.5, girl ? '#96501c' : sh(.95)); g.addColorStop(1, girl ? '#4a2009' : sh(.3)); c.fillStyle = g; c.beginPath(); c.arc(x, y, R - 4, 0, 7); c.fill(); c.strokeStyle = 'rgba(255,190,110,.35)'; c.lineWidth = 1.4; for (let i = 0; i < 46; i++) { const a = i / 46 * 6.283; c.beginPath(); c.moveTo(x + Math.cos(a) * 22, y + Math.sin(a) * 22); c.lineTo(x + Math.cos(a) * 41, y + Math.sin(a) * 41); c.stroke(); } c.fillStyle = '#0a0402'; c.beginPath(); c.arc(x, y, 21, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(x - 16, y - 18, 11, 0, 7); c.fill(); c.globalAlpha = .75; c.beginPath(); c.arc(x + 17, y + 17, 5.5, 0, 7); c.fill(); }); }

const detailBuild = f => f();
let boySk = null, boyEar = null; const boySkin = () => { if (!boySk) { boySk = MT.skin.clone(); boyEar = MT.earIn.clone(); } return boySk; };
export function makeHead(girl) {
  const surfZ = (x, y) => surf(x / (girl ? 1 : .93), y / (girl ? 1 : 1.05));
  const root = new THREE.Group(), R = rng(girl ? 21 : 5);
  const g = new THREE.SphereGeometry(1, 56, 44), p = g.attributes.position, n = p.count, A = new Float32Array(n * 3), B = new Float32Array(n * 3), C = new Float32Array(n * 3), col = new Float32Array(n * 3);
  const base = new THREE.Color(girl ? 0xf8ba90 : 0xfac2a0), blush = new THREE.Color(girl ? 0xe8765f : 0xee7f6e), tc = new THREE.Color();
  for (let i = 0; i < n; i++) { const d = [p.getX(i), p.getY(i), p.getZ(i)], a = headPt(...d, '', 0, girl), b = headPt(...d, 'smile', 0, girl), c = headPt(...d, 'open', 0, girl); A.set(a, i * 3); B.set(b, i * 3); C.set(c, i * 3); const k = Math.exp(-((Math.abs(d[0]) - .56) ** 2 + (d[1] + .2) ** 2) / .045) * smooth(.2, .7, d[2]) * .5 + Math.exp(-(d[0] ** 2 + (d[1] + .1) ** 2) / .01) * .25 * smooth(.5, .9, d[2]); tc.copy(base).lerp(blush, clamp(k)); col.set([tc.r, tc.g, tc.b], i * 3); }
  const norm = arr => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(arr, 3)); q.setIndex(g.index); q.computeVertexNormals(); return q.attributes.normal; };
  const geo = new THREE.BufferGeometry(); geo.setIndex(g.index); geo.setAttribute('position', new THREE.BufferAttribute(A, 3)); geo.setAttribute('normal', norm(A)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('uv', g.attributes.uv);
  geo.morphAttributes.position = [new THREE.BufferAttribute(B, 3), new THREE.BufferAttribute(C, 3)]; geo.morphAttributes.normal = [norm(B), norm(C)];
  const skin = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .52, sheen: .5, sheenColor: new THREE.Color(0xff9a7a), sheenRoughness: .5, emissive: 0x6a2410, emissiveIntensity: .2 });
  const face = new THREE.Mesh(geo, skin); face.castShadow = face.receiveShadow = true; root.add(face);
  // mouth: morphs closed smile -> laugh / "oh"
  const nx = 24, ny = 8, mk = (w, up, dn, k) => { const a = []; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const u = i / nx * 2 - 1, v = j / ny * 2 - 1, x = u * w, env = Math.sqrt(Math.max(0, 1 - u * u)), yy = -.125 + k * u * u + env * (v > 0 ? v * up : v * dn); a.push(x, yy, surfZ(x, yy) + .016 + .004 * env); } return new Float32Array(a); };
  const mg = new THREE.BufferGeometry(), idx = [], mc = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; idx.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1); }
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const u = Math.abs(i / nx * 2 - 1), v = j / ny * 2 - 1; tc.set(v > .3 && v < .98 && u < .84 ? 0xfffaf2 : v < -.35 && u < .7 && v > -.95 ? 0xe2505a : 0x5a0f14); if (Math.abs(v) >= .98) tc.set(0xb8483f); mc.push(tc.r, tc.g, tc.b); }
  mg.setIndex(idx); mg.setAttribute('position', new THREE.BufferAttribute(mk(.085, .006, .012, .028), 3)); mg.setAttribute('color', new THREE.Float32BufferAttribute(mc, 3)); mg.morphAttributes.position = [new THREE.BufferAttribute(girl ? mk(.112, .02, .075, .05) : mk(.104, .014, .056, .046), 3), new THREE.BufferAttribute(mk(.045, .035, .055, 0), 3)]; mg.computeVertexNormals();
  const mouth = new THREE.Mesh(mg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .35, side: THREE.DoubleSide })); root.add(mouth);
  // eyes
  const it = irisTex(girl), er = girl ? .076 : .076, eg = ball(er, 32, 24), em = new THREE.MeshPhysicalMaterial({ map: it, roughness: .06, clearcoat: 1, clearcoatRoughness: .02, emissive: 0xffffff, emissiveMap: it, emissiveIntensity: .16 }), eyes = [], lids = [], hairMat = new THREE.MeshPhysicalMaterial({ color: girl ? 0x4a2a16 : 0x2b1810, roughness: girl ? .42 : .6, sheen: 1, sheenColor: new THREE.Color(girl ? 0x9a5a30 : 0x5a3a28), sheenRoughness: .35, clearcoat: girl ? .25 : .1, clearcoatRoughness: .4 });
  const lidMat = new THREE.MeshStandardMaterial({ color: 0xefaa82, roughness: .55, emissive: 0x6a2410, emissiveIntensity: .2 }), lidG = new THREE.SphereGeometry(er * 1.07, 24, 10, 0, 2 * PI, 0, PI / 2);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(eg, em); e.position.set(s * .106, .03, .212); e.rotation.y = s * .06; root.add(e); eyes.push(e); const l = new THREE.Group(); l.position.copy(e.position); l.add(new THREE.Mesh(lidG, lidMat)); const lash = new THREE.Mesh(new THREE.TorusGeometry(er * 1.08, girl ? .0065 : .0052, 6, 24, PI), hairMat); lash.rotation.x = PI / 2; l.add(lash); for (let i = 0; i < (girl ? 4 : 0); i++) { const a = PI / 2 - s * (.25 + i * .28), la = new THREE.Mesh(tube([[Math.cos(a) * er, 0, Math.sin(a) * er], [Math.cos(a) * er * 1.25, .008, Math.sin(a) * er * 1.25], [Math.cos(a) * er * 1.45, .026, Math.sin(a) * er * 1.4]], .004, .001, 5, 5), hairMat); l.add(la); } root.add(l); lids.push(l); }
  // brows, nose, ears
  const brows = []; for (const s of [-1, 1]) { const b = new THREE.Mesh(girl ? tube([[-.05, -.008, 0], [0, .008, .006], [.05, -.008, 0]], .011, .008, 8, 7) : tube([[-s * .056, -.004, .004], [-s * .01, .007, .008], [s * .034, .005, .002], [s * .068, -.014, -.016]], .0125, .005, 12, 7), hairMat); b.position.set(s * .108, .148, .235); b.rotation.set(-.35, s * .35, -s * .06); root.add(b); brows.push(b); }
  const SKN = girl ? MT.skin : boySkin(), EAR = girl ? MT.earIn : boyEar; const fk = new Kit(); fk.add(SKN, ball(.034, 16, 12), [0, -.045, .285], [0, 0, 0], [1.05, .9, .8]); if (girl) fk.mirror(SKN, ball(.062, 16, 12), [.288, .0, -.01], [0, 0, 0], [.45, 1.05, .75]); else { fk.mirror(SKN, ball(.074, 20, 16), [.302, -.03, .0], [0, -.62, -.12], [.36, 1.1, .74]); fk.mirror(EAR, ball(.044, 16, 12), [.316, -.022, .016], [0, -.62, -.12], [.3, 1.1, .7]); for (const [x, y] of [[-.178, -.062], [.128, -.092]]) fk.add(MT.brown, ball(.0075, 8, 6), [x, y, surfZ(x, y) + .014], [0, 0, 0], [1, 1, .7]); } root.add(fk.build());
  // hair
  const hk = new Kit(); const pony = new THREE.Group();
  // scalp follows a natural hairline: high over the forehead, down to the ears, low at the nape
  const hairline = z => girl ? lerp(-.42, .7, smooth(-.3, .82, z)) : lerp(-.3, .64, smooth(-.12, .7, z));
  { const c = new THREE.SphereGeometry(1, 56, 44), q = c.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i), h = hairline(z), k = smooth(h - .07, h + .07, y), r = lerp(.86, 1.02, k); q.setXYZ(i, x * .315 * r, y * .33 * r, z * .302 * r); } c.computeVertexNormals(); hk.add(hairMat, c); }
  const dir = (yaw, el, r = 1) => new THREE.Vector3(Math.sin(yaw) * Math.cos(el) * .315 * r, Math.sin(el) * .33 * r, Math.cos(yaw) * Math.cos(el) * .302 * r);
  const styles = {}; let setStyle = null; const hair2 = girl ? hairMat : hairMat.clone();
  if (!girl) {
    const nape = (k, top) => { for (let i = 0; i < 620; i++) { const y = lerp(-.42, top, R()), yaw = i * 2.399963, el = Math.asin(y), fz = Math.cos(yaw) * Math.cos(el), fx = Math.abs(Math.sin(yaw) * Math.cos(el)); if (y < hairline(fz) + .03 || (fx > .78 && y < .24 && fz > -.34 && fz < .5)) continue; const pts = [], tw = (R() - .5) * .16; for (let q = 0; q <= 3; q++) { const f = q / 3; pts.push(dir(yaw + tw * f, el - f * .17, 1.016 + .014 * Math.sin(f * PI))); } k.add(i % 4 ? hairMat : hair2, tube(pts, .0145, .006, 4, 5)); } };
    const MAKE = {
      wavy(k) { nape(k, .66); // clipped sides and nape, a long wavy top that tumbles over the forehead
        for (let i = 0; i < 330; i++) { const y = lerp(.5, .995, Math.sqrt(R())), yaw = i * 2.399963, el = Math.asin(y), L = .4 + R() * .32, lock = i % 55, ph = lock * 1.7 + R() * .7, pts = [], sw = .55 + (lock % 7) * .07; for (let q = 0; q <= 9; q++) { const f = q / 9, yw = yaw + sw * f + Math.sin(ph + f * 8.5) * .15; pts.push(dir(yw, Math.max(el - f * L * .8, lerp(-.05, .57, smooth(.0, .6, Math.cos(yw))) + .07 * Math.sin(ph + q)), 1.05 + .15 * Math.sin(f * PI * .8) + .045 * Math.cos(ph + f * 8.5) + (R() - .5) * .02)); } k.add(i % 5 === 0 ? hair2 : hairMat, tube(pts, .017 + R() * .008, .004, 14, 5)); }
        for (let i = 0; i < 46; i++) { const s = i / 45 * 2 - 1, g = i / 2 | 0, ln = [.5, .36, .56, .42, .6, .38, .52][g % 7], pts = [], o = (i % 2) * .5; for (let q = 0; q <= 12; q++) { const f = q / 12, cu = Math.max(0, f - .6) * 2.5; pts.push(dir(s * .78 + f * .12 + Math.sin(f * 8.5 + g * 1.9 + o) * .12 + cu * .13 * (g % 2 ? 1 : -1), 1.12 - f * ln * .8, 1.055 + .14 * Math.sin(f * PI * .85) + .05 * Math.cos(f * 8.5 + g * 1.9 + o))); } k.add(i % 5 === 2 ? hair2 : hairMat, tube(pts, .019, .004, 20, 5)); } },
      short(k) { nape(k, .72); for (let i = 0; i < 640; i++) { const y = lerp(.56, .998, Math.sqrt(R())), yaw = i * 2.399963, el = Math.asin(y), fz = Math.cos(yaw) * Math.cos(el); if (y < hairline(fz) + .02) continue; const pts = [], up = smooth(-.2, .8, fz) * .1; for (let q = 0; q <= 4; q++) { const f = q / 4; pts.push(dir(yaw + f * .1, el - f * .13 + up * f, 1.02 + f * (.05 + up))); } k.add(i % 4 ? hairMat : hair2, tube(pts, .016, .004, 5, 5)); } },
      curly(k) { nape(k, .4); for (let i = 0; i < 250; i++) { const y = lerp(.1, .99, Math.sqrt(R())), yaw = i * 2.399963, el = Math.asin(y), fz = Math.cos(yaw) * Math.cos(el), fx = Math.abs(Math.sin(yaw) * Math.cos(el)); if (y < hairline(fz) - .06 || (fx > .78 && y < .22 && fz > -.34 && fz < .5)) continue; const c = dir(yaw, el, 1.0), n = c.clone().normalize(), a = new THREE.Vector3(-n.z, .2, n.x).normalize(), b = n.clone().cross(a), pts = [], ph = R() * 6, cr = .034 + R() * .016; for (let q = 0; q <= 18; q++) { const f = q / 18, w = ph + f * 12.5; pts.push(c.clone().addScaledVector(n, .015 + f * .1).addScaledVector(a, Math.cos(w) * cr).addScaledVector(b, Math.sin(w) * cr)); } k.add(i % 4 ? hairMat : hair2, tube(pts, .0125, .008, 24, 5)); } },
      long(k) { MAKE.wavy(k); for (let i = 0; i < 230; i++) { const yaw = lerp(1.4, 2 * PI - 1.4, (i + R()) / 230), pts = [], ph = (i % 40) * 1.3, L = .5 + R() * .1; for (let q = 0; q <= 12; q++) { const f = q / 12, v = dir(yaw, .62 - f * .5, 1.07 + .03 * Math.sin(f * 9 + ph)); v.y = .18 - f * L; const out = 1.12 - .16 * f + .035 * Math.sin(f * 8 + ph); v.x = Math.sin(yaw) * .33 * out; v.z = Math.cos(yaw) * .31 * out - .015; pts.push(v); } k.add(i % 5 ? hairMat : hair2, tube(pts, .0165, .005, 18, 5)); } }
    };
    setStyle = id => { if (!styles[id]) { const k = new Kit(); detailBuild(() => MAKE[id](k)); root.add(styles[id] = k.build()); } for (const q in styles) styles[q].visible = q === id; };
  } else {
    for (let i = 0; i < 72; i++) { const yaw = i / 72 * 2 * PI, front = Math.cos(yaw), e0 = Math.asin(hairline(front * .8)) + .02, pts = []; for (let q = 0; q <= 6; q++) { const f = q / 6; pts.push(dir(yaw + Math.sin(f * 9 + i) * .05, lerp(e0, 1.42, f), 1.02 + .045 * Math.sin(f * 11 + i * 2))); } hk.add(hairMat, tube(pts, .027, .02, 10, 6)); }
    pony.position.set(0, .335, -.03);
    const pk = new Kit(); pk.add(hairMat, ball(.075), [0, .045, 0]); pk.add(MT.purple, new THREE.TorusGeometry(.062, .028, 10, 24), [0, .012, 0], [PI / 2, 0, 0]);
    for (let i = 0; i < 40; i++) { const a = i * 2.4, out = .1 + R() * .15, up = .1 + R() * .17, ph = R() * 6, pts = [], tw = 2.3 + R(); for (let q = 0; q <= 16; q++) { const f = q / 16, c = Math.sin(f * PI * .62), r = out * f * 1.15, hh = .04 + up * Math.sin(f * PI * .72) * 1.35 - f * f * .13, cr = .03 * Math.min(1, f * 5) * (1 - f * .35); pts.push(new THREE.Vector3(Math.sin(a) * r + Math.cos(ph + f * tw * 6.28) * cr, hh + Math.sin(ph + f * tw * 6.28) * cr * .5, Math.cos(a) * r + Math.sin(ph + f * tw * 6.28) * cr)); } pk.add(hairMat, tube(pts, .021, .008, 26, 5)); }
    pony.add(pk.build()); root.add(pony);
    for (let i = 0; i < 8; i++) { const s = i < 5 ? (i - 2) * .27 : 0, side = i >= 5 ? (i === 5 ? 1.35 : i === 6 ? -1.35 : 1.5) : 0, pts = []; for (let q = 0; q <= 14; q++) { const f = q / 14, v = dir((side || s) + Math.cos(f * 13 + i) * .07, (side ? .35 : .86) - f * (side ? .62 : .34), 1.05 + .05 * Math.sin(f * 13 + i)); pts.push(v); } hk.add(hairMat, tube(pts, .019, .008, 24, 6)); } // ringlets
    const ck = new Kit(); ck.add(MT.white, ball(.042), [0, 0, 0], [0, 0, 0], [1.05, .9, .7]); ck.mirror(MT.white, caps(.015, .055), [.02, .065, 0], [0, 0, -.22]); ck.mirror(MT.pink, caps(.008, .045), [.0205, .066, .011], [0, 0, -.22]); ck.mirror(MT.black, ball(.0065, 8, 8), [.015, .006, .028]); ck.add(MT.pink, ball(.007, 8, 8), [0, -.007, .031]); const clip = ck.build(); clip.position.set(.1, .285, .165); clip.rotation.set(-.75, .3, -.25); clip.scale.setScalar(1.35); root.add(clip); // bunny hair clip
  }
  root.add(hk.build());
  let t = R() * 5, nb = 2, bl = 0, sm = .4, op = 0; const mood = { smile: .4, open: 0 };
  return { root, mood, pony, eyes, setStyle, skin, lidMat, hairMat, hair2, em, girl, look: 0, update(dt) {
    t += dt; nb -= dt; if (nb < 0) { bl = 1; nb = 1.6 + Math.random() * 3; } bl = Math.max(0, bl - dt * 6.5);
    sm = damp(sm, mood.smile, 9, dt); op = damp(op, mood.open, 11, dt); face.morphTargetInfluences[0] = sm; face.morphTargetInfluences[1] = op; mouth.morphTargetInfluences[0] = sm * (1 - op); mouth.morphTargetInfluences[1] = op;
    const c = Math.sin(bl * PI); for (const l of lids) l.rotation.x = lerp((girl ? -.86 : -1.08) + sm * .12 - op * .12, 1.35, c); for (const e of eyes) { e.rotation.y = damp(e.rotation.y, this.look * .35, 8, dt); }
    brows.forEach((b, i) => { b.position.y = .148 + op * .025 + sm * .006; }); pony.rotation.z = Math.sin(t * 3.1) * .06; pony.rotation.x = Math.sin(t * 2.3) * .05;
  } };
}

// ---------- wardrobe ----------
const cloth = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .82, normalMap: T.denim.normalMap, normalScale: new THREE.Vector2(.35, .35), ...o });
// shirt texture: the front of the body is centred at 25% of the width, the back at 75%
const shirt = draw => new THREE.MeshStandardMaterial({ map: canvasTex(1024, 512, draw), roughness: .8, normalMap: T.denim.normalMap, normalScale: new THREE.Vector2(.3, .3) });
const num = (c, n, x, y, size, fill, edge) => { c.font = `700 ${size}px Fredoka, Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; if (edge) { c.lineWidth = size * .14; c.strokeStyle = edge; c.strokeText(n, x, y); } c.fillStyle = fill; c.fillText(n, x, y); };
// ---- "my character": every list is one tab in the picker. c = swatch colour
export const STYLE = {
  collar: [{ name: 'אדום', c: 0xc8141a }, { name: 'כחול', c: 0x1c5fd0 }, { name: 'ירוק', c: 0x1f8a45 }, { name: 'סגול', c: 0x7a34c0 }, { name: 'ורוד', c: 0xe8589c }, { name: 'צהוב', c: 0xf0b010 }],
  dog: [{ id: '', name: 'קולר בלבד' }, { id: 'bandana', name: 'בנדנה' }, { id: 'bow', name: 'פפיון' }, { id: 'shades', name: 'משקפי שמש' }, { id: 'flower', name: 'פרח' }]
};
export function makeSister() {
  const root = new THREE.Group(), hips = new THREE.Group(); root.add(hips); hips.position.y = .27;
  const k = new Kit(); k.add(MT.dots, lathe([[.001, -.03], [.235, -.03], [.245, 0], [.2, .1], [.15, .2], [.125, .3], [.07, .355], [.001, .36]], 36)); k.add(MT.white, new THREE.TorusGeometry(.238, .016, 8, 40), [0, -.02, 0], [PI / 2, 0, 0]); k.add(MT.white, new THREE.TorusGeometry(.066, .02, 8, 24), [0, .35, 0], [PI / 2, 0, 0]); k.add(MT.skin, cyl(.045, .05, .08), [0, .38, 0]); hips.add(k.build());
  const limb = (s, leg) => { const g = new THREE.Group(), q = new Kit(); if (leg) { q.add(MT.skin, caps(.05, .12), [0, -.1, 0]); q.add(MT.white, cyl(.052, .052, .06, 16), [0, -.185, 0]); q.add(MT.purple, ball(.066), [0, -.225, .025], [0, 0, 0], [.85, .62, 1.3]); g.position.set(s * .08, .0, 0); } else { q.add(MT.dots, ball(.066), [0, 0, 0]); q.add(MT.skin, tube([[0, 0, 0], [s * .05, -.1, .02], [s * .06, -.2, .05]], .036, .029, 8, 10)); q.add(MT.skin, ball(.037), [s * .062, -.215, .055]); g.position.set(s * .125, .28, 0); } g.add(q.build()); hips.add(g); return g; };
  const legs = [limb(-1, true), limb(1, true)], arms = [limb(-1, false), limb(1, false)], head = makeHead(true); head.root.position.set(0, .66, .01); head.root.scale.setScalar(.92); hips.add(head.root);
  let t = 0; const api = { root, head, pose: 'walk', walk: 1, joy: 0, update(dt) {
    this.joy = Math.max(0, this.joy - dt); if (this.pose === 'sit' && this.ride) { head.mood.open = this.joy > 0 ? .45 + .45 * Math.sin(t * 13) : 0; head.mood.smile = 1; }
    t += dt; const w = this.walk, sit = this.pose === 'sit', wave = this.pose === 'wave' || this.pose === 'cheer', c = Math.sin(t * 9);
    legs.forEach((l, i) => l.rotation.x = damp(l.rotation.x, sit ? -1.45 + Math.sin(t * 6 + i * 2) * .14 : (i ? c : -c) * .65 * w, 12, dt)); arms.forEach((a, i) => { const s = i ? 1 : -1, up = this.pose === 'cheer' || (sit && (this.joy > 0 || !this.ride)) || (wave && i); a.rotation.z = damp(a.rotation.z, up ? s * (2.35 + Math.sin(t * 12 + i) * .3) : s * .25, 10, dt); a.rotation.x = damp(a.rotation.x, up ? -.25 : (i ? -c : c) * .6 * w, 10, dt); });
    hips.position.y = damp(hips.position.y, sit ? .05 : .27, 12, dt) + Math.abs(c) * .012 * w; hips.rotation.z = c * .05 * w; head.root.rotation.z = Math.sin(t * 2.2) * .08; head.update(dt);
  } }; return api;
}
export function makeAnimalDriver(kind) {
  const k = new Kit(), root = new THREE.Group(), body = { cow: MT.white, sheep: MT.wool, dog: MT.brown, cat: MT.carrot }[kind], h = .62;
  k.add(kind === 'sheep' ? MT.wool : MT.blue, lathe([[.001, 0], [.2, .02], [.21, .16], [.15, .38], [.001, .44]], 24), [0, .02, 0]); k.mirror(body, tube([[.17, .33, 0], [.24, .22, .16], [.1, .3, .36]], .055, .045, 10, 9)); k.mirror(MT.black, ball(.05), [.1, .3, .37]); k.mirror(kind === 'sheep' ? MT.black : MT.blue, tube([[.1, .06, .02], [.13, .08, .3], [.13, -.16, .4]], .075, .06, 10, 10));
  if (kind === 'sheep') { k.add(MT.black, ball(.2), [0, h, .06], [0, 0, 0], [.85, 1, 1]); for (let i = 0; i < 26; i++) { const a = i * 2.4, y = 1 - i / 26 * 1.1, r = Math.sqrt(1 - y * y); k.add(MT.wool, ball(.075, 10, 8), [Math.cos(a) * r * .19, h + .06 + y * .19, Math.sin(a) * r * .17 - .05]); } k.mirror(MT.black, ball(.07, 12, 8), [.22, h, 0], [0, 0, -.5], [1.2, .45, .7]); }
  else { k.add(body, ball(.22), [0, h, 0], [0, 0, 0], [.95, 1, .95]); k.add(kind === 'cow' ? MT.pink : MT.sack, ball(.13), [0, h - .07, .17], [0, 0, 0], [1.15, .8, .9]); k.mirror(MT.black, ball(.02, 8, 8), [.05, h - .03, .28]); if (kind === 'cow') { k.add(MT.black, ball(.11), [.1, h + .08, .1], [0, 0, 0], [1, 1.1, 1]); k.mirror(MT.sack, tube([[.1, h + .17, 0], [.17, h + .24, 0], [.17, h + .33, 0]], .03, .008, 6, 7)); } else { k.add(MT.black, ball(.04, 10, 8), [0, h, .29]); } if (kind === 'cat') { k.mirror(body, new THREE.ConeGeometry(.08, .17, 12), [.14, h + .25, .02], [0, 0, -.25]); for (const q of [-.03, 0, .03]) k.mirror(MT.white, cyl(.004, .004, .2, 5), [.17, h - .06 + q, .24], [0, 0, 1.5 + q * 4]); } else k.mirror(kind === 'cow' ? MT.black : MT.brown, ball(.085, 12, 8), [.23, h + .04, 0], [0, 0, kind === 'cow' ? -.3 : -1.1], [1.25, .5, .8]); }
  const ez = kind === 'sheep' ? .235 : .19; k.mirror(MT.white, ball(.042, 12, 10), [.075, h + .07, ez]); k.mirror(MT.black, ball(.024, 10, 8), [.075, h + .075, ez + .03]); k.add(MT.red, cyl(.2, .22, .06, 24), [0, h + .2, -.02]); k.add(MT.red, ball(.17), [0, h + .22, -.02], [0, 0, 0], [1, .6, 1]); k.add(MT.red, rbox(.22, .02, .16, .01), [0, h + .19, .22], [.15, 0, 0]);
  root.add(k.build()); return { root, update() { }, cheer: 0 };
}

// ---------- collectibles ----------
export const PARTS = ['wrench', 'gear', 'tire', 'fuel', 'battery', 'toolbox'];
export const CROPS = ['wheat', 'hay', 'pumpkin', 'corn', 'carrot', 'milk'];
export const NAMES = { wrench: 'מפתח ברגים', gear: 'גלגל שיניים', tire: 'צמיג', fuel: 'מכל דלק', battery: 'מצבר', toolbox: 'ארגז כלים', wheat: 'אלומת חיטה', hay: 'חבילת חציר', pumpkin: 'דלעת', corn: 'תירס', carrot: 'גזר', milk: 'כד חלב' };
const itemGeo = {};
export function itemGeos(kind) { return itemGeo[kind] ??= hi(() => shapeItem(kind)); }
function shapeItem(kind) { const k = new Kit();
  switch (kind) {
    case 'coin': { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * 2 * PI + PI / 2, r = i % 2 ? .2 : .42; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } const g = new THREE.ExtrudeGeometry(s, { depth: .1, bevelEnabled: true, bevelSize: .06, bevelThickness: .06, bevelSegments: 7 }); g.translate(0, 0, -.05); k.add(MT.gold, g); break; }
    case 'wrench': { const s = new THREE.Shape(); s.absarc(0, .52, .24, -.5 * PI + .35, .5 * PI - .5 + 0, false); s.lineTo(.09, .52); s.lineTo(-.09, .52); s.lineTo(-.11, .74); s.absarc(0, .52, .24, .5 * PI + .5, 1.5 * PI - .35, false); s.lineTo(-.08, -.45); s.absarc(0, -.52, .2, .66 * PI, 2.34 * PI, false); s.lineTo(.08, .3); k.add(MT.chrome, extrudeShape(s, .14, .025)); k.add(MT.red, rbox(.13, .5, .16, .03), [0, -.05, 0]); break; }
    case 'gear': { const s = new THREE.Shape(), n = 10; for (let i = 0; i < n * 4; i++) { const a = i / (n * 4) * 2 * PI, r = i % 4 < 2 ? .5 : .38; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } const h = new THREE.Path(); h.absarc(0, 0, .16, 0, 2 * PI, true); s.holes.push(h); k.add(MT.steel, extrudeShape(s, .2, .03)); k.add(MT.gold, new THREE.TorusGeometry(.26, .035, 8, 32), [0, 0, .1]); k.add(MT.gold, new THREE.TorusGeometry(.26, .035, 8, 32), [0, 0, -.1]); break; }
    case 'tire': for (const [m, g] of wheelGeo(.55, .34, MT.red)) k.add(m, g, [0, 0, 0], [0, PI / 2, 0]); break;
    case 'fuel': k.add(MT.red, rbox(.62, .74, .28, .07), [0, -.05, 0]); k.add(MT.red, tube([[-.2, .3, 0], [-.18, .46, 0], [.05, .46, 0], [.08, .3, 0]], .04, .04, 14, 8)); k.add(MT.black, cyl(.07, .07, .2), [.24, .4, 0], [0, 0, -.5]); k.add(MT.gold, rbox(.32, .32, .3, .04), [0, -.08, 0], [0, 0, PI / 4]); break;
    case 'battery': k.add(MT.black, rbox(.8, .5, .46, .05), [0, -.08, 0]); k.add(MT.stem, rbox(.82, .14, .48, .04), [0, .15, 0]); k.add(MT.red, cyl(.07, .07, .16), [.25, .28, 0]); k.add(MT.steel, cyl(.07, .07, .16), [-.25, .28, 0]); k.add(MT.gold, extrude([[.02, .2], [-.13, -.02], [-.01, -.02], [-.04, -.2], [.13, .04], [.01, .04]], .03, .004, 1), [0, -.1, .24]); break;
    case 'toolbox': k.add(MT.blue, rbox(.9, .4, .42, .05), [0, -.14, 0]); k.add(MT.blue, extrude([[-.21, 0], [.21, 0], [.1, .17], [-.1, .17]], .9, .03, 2), [0, .08, 0], [0, PI / 2, 0]); k.add(MT.steel, tube([[-.2, .22, 0], [-.18, .38, 0], [.18, .38, 0], [.2, .22, 0]], .03, .03, 16, 8)); k.mirror(MT.gold, rbox(.1, .14, .04, .015), [.25, .06, .22]); break;
    case 'wheat': for (let i = 0; i < 26; i++) { const a = i * 2.4, r = .03 + .17 * Math.sqrt(i / 26), x = Math.cos(a) * r, z = Math.sin(a) * r; k.add(MT.straw, tube([[x * 1.3, -.5, z * 1.3], [x * .6, 0, z * .6], [x * 1.7, .4, z * 1.7]], .014, .012, 5, 5)); k.add(MT.corn, ball(.045, 8, 8), [x * 1.95, .52, z * 1.95], [z * .6, 0, -x * .6], [1, 3, 1]); } k.add(MT.red, new THREE.TorusGeometry(.12, .035, 8, 20), [0, 0, 0], [PI / 2, 0, 0]); break;
    case 'hay': k.add(MT.straw, rbox(1.0, .62, .64, .06)); k.mirror(MT.rope, rbox(.035, .64, .66, .01), [.25, 0, 0]); break;
    case 'pumpkin': for (let i = 0; i < 9; i++) { const a = i / 9 * 2 * PI; k.add(MT.pumpkin, ball(.27, 14, 12), [Math.cos(a) * .19, 0, Math.sin(a) * .19], [0, 0, 0], [1, 1.22, 1]); } k.add(MT.stem, tube([[0, .26, 0], [.02, .4, 0], [.1, .48, .02]], .055, .035, 8, 8)); break;
    case 'corn': k.add(MT.corn, caps(.16, .5, 8, 16), [0, .05, 0]); for (let j = 0; j < 9; j++) for (let i = 0; i < 12; i++) k.add(MT.corn, ball(.036, 6, 5), [Math.cos(i / 12 * 2 * PI) * .165, -.2 + j * .066, Math.sin(i / 12 * 2 * PI) * .165]); for (let i = 0; i < 4; i++) { const a = i / 4 * 2 * PI; k.add(MT.stem, ball(.16, 12, 10), [Math.cos(a) * .13, -.2, Math.sin(a) * .13], [Math.sin(a) * .35, 0, -Math.cos(a) * .35], [.75, 2.1, .75]); } break;
    case 'carrot': k.add(MT.carrot, lathe([[.001, -.58], [.05, -.48], [.12, -.1], [.17, .18], [.13, .28], [.001, .3]], 20)); for (let i = 0; i < 6; i++) { const a = i; k.add(MT.stem, tube([[0, .28, 0], [Math.cos(a) * .07, .46, Math.sin(a) * .07], [Math.cos(a) * .18, .6, Math.sin(a) * .18]], .028, .008, 6, 6)); } break;
    case 'milk': k.add(MT.tin, lathe([[.001, -.5], [.27, -.5], [.29, -.46], [.29, .1], [.18, .28], [.17, .38], [.24, .44], [.24, .5], [.001, .52]], 32)); k.mirror(MT.steel, new THREE.TorusGeometry(.09, .022, 8, 18), [.27, .15, 0]); k.add(MT.white, ball(.13), [0, -.12, .235], [0, 0, 0], [.8, 1.1, .35]); break;
  }
  return itemGeo[kind] = k.geos();
}
export const makeItem = kind => meshes(itemGeos(kind));
export { meshes };
