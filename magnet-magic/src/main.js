// Magnet Heroes (גיבורי המגנטים) — free play with snapping magnetic tiles.
import * as THREE from 'three/webgpu';
import { instancedDynamicBufferAttribute, texture, uv, vec2, vec3, vec4, float, uniform, positionLocal, cos, fract, exp, smoothstep, pow, length } from 'three/tsl';
import { World, SHAPES, CORNERS, LEANS, MAX_BONDS, DEAD, WHEELED, edgeCandidates, floorCandidate, placeOnEdge, hingeFrame } from './geom.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Sim } from './physics.js';
import { libraryEntries, entryById, makeEntry, resolveEntry, pieceList, quickPieces, extent, FAMILIES, FAMILY, SIZES, sizeOf, paramsWith, TILE_CM } from './library.js';
import { loadInventory, saveInventory, addPreset, setCount, setColorCount, missing, missingCount, recolor, totalOwned, PRESETS, emptyInventory } from './inventory.js';

const COLORS = { red: '#ff2f4e', orange: '#ff8a00', yellow: '#ffd500', green: '#1fe05f', teal: '#00d8c6', blue: '#1f7aff', purple: '#9a4dff', pink: '#ff43b3' };
const SHAPE_NAMES = {
  S: 'ריבוע', L: 'ריבוע גדול', T: 'משולש', R: 'משולש ישר', I: 'משולש גבוה', J: 'משולש ענק',
  H: 'חצי אריח', B: 'מלבן קצר', M: 'מלבן בינוני', G: 'מלבן ארוך',
  P: 'מחומש', X: 'משושה', Z: 'טרפז', D: 'מעוין', W: 'חלון', O: 'דלת', F: 'גדר', C: 'בסיס עם גלגלים',
  A: 'קשת', N: 'כביש', U: 'רמפה קצרה', Y: 'בסיס משאית', E: 'משולש גדול', K: 'משולש ישר גדול', Q: 'רבע עיגול',
  V: 'חצי גדר', Fr: 'מסגרת', U3: 'רמפה ארוכה', Aw: 'גשר',
  PR: 'מסלול ישר', PK: 'מסלול מעוקל', PP: 'עמודים', PS: 'מגלשה ישרה', PC: 'מגלשה מעוקלת',
  PB: 'חומה', PW: 'חלון קשת', PH: 'אריח עם חור', PD: 'כיפה',
};
// Which makers sell each piece (shown in the inventory).
const SHAPE_BRANDS = {
  S: 'כל המותגים', L: 'כל המותגים', T: 'כל המותגים', R: 'כל המותגים', I: 'כל המותגים',
  H: 'Connetix', B: 'Connetix · Magna-Tiles', M: 'Connetix', G: 'Connetix', W: 'Connetix · Magna-Tiles · Playmags',
  O: 'Connetix · Magna-Tiles · Playmags', F: 'Connetix', X: 'Connetix', E: 'Connetix', K: 'Connetix', Q: 'Connetix · Magna-Tiles',
  P: 'Connetix · Picasso', Z: 'Connetix', D: 'Connetix', A: 'Magna-Tiles · Connetix', N: 'Magna-Tiles · Connetix', U: 'Connetix',
  C: 'Magna-Tiles · Connetix · Playmags', Y: 'Connetix · Playmags', J: 'Picasso',
  V: 'חצי גובה של גדר', Fr: 'Connetix', U3: 'Connetix', Aw: 'קשת רחבה, נערמת',
  PR: 'Playmager (משוער)', PK: 'Playmager (משוער)', PP: 'Playmager (משוער)', PS: 'Playmager (משוער)', PC: 'Playmager (משוער)',
  PB: 'Playmager', PW: 'Playmager', PH: 'Playmager', PD: 'Playmager',
};
// The tray shows one group at a time, so 18 kinds of tile still fit a phone.
// The tray starts with the shapes every brand has, then each maker's own pieces.
const SHAPE_GROUPS = [
  { id: 'basic', he: 'לכולם', shapes: ['S', 'T', 'R', 'I', 'L'] },
  { id: 'connetix', he: 'Connetix', shapes: ['H', 'V', 'Fr', 'B', 'M', 'G', 'W', 'O', 'F'] },
  { id: 'connetix2', he: 'Connetix+', shapes: ['X', 'E', 'K', 'Q', 'P', 'Z', 'D'] },
  { id: 'magna', he: 'Magna-Tiles', shapes: ['W', 'O', 'A', 'B', 'Q', 'N', 'C'] },
  { id: 'playmags', he: 'Playmags', shapes: ['C', 'Y', 'W', 'O'] },
  { id: 'picasso', he: 'Picasso', shapes: ['J', 'L', 'P'] },
  { id: 'roads', he: 'גשרים ורכבים', shapes: ['Aw', 'A', 'N', 'U', 'U3', 'V', 'C', 'Y'] },
  { id: 'playmager', he: 'Playmager', shapes: ['PB', 'PW', 'PH', 'PD', 'PP', 'C'] },
  { id: 'tracks', he: 'מסלולים ומגלשות', shapes: ['PR', 'PK', 'PP', 'U', 'U3', 'PS', 'PC'] },
];
const SHAPE_ORDER = [...new Set(SHAPE_GROUPS.flatMap(g => g.shapes))];
let shapeGroup = 'basic';
const SETTINGS_KEY = 'magnet-magic.settings';
const settings = Object.assign({ physics: false, view: 'iso', bg: 'table', lights: 0 }, (() => { try { return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; } catch { return {}; } })());
function saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch {} }
function physicsOn() { return !!settings.physics && !show; }
// Real physics: after every change the build is checked quietly in the
// background (drawn exactly as placed). Only if it really starts to fall does
// the screen switch to the live simulation, so sturdy builds never wobble.
let sim = null, simState = 'idle', simT = 0, simTorn = 0, simMade = 0;
function buildHeight() { return Math.max(0, ...world.tiles.flatMap(t => t.verts.map(v => v.y))); }
function physicsWake() {
  if (!physicsOn() || !world.tiles.length) { sim = null; simState = 'idle'; return; }
  // the table is never perfectly level: a hair of tilt topples what only balances on a knife edge
  sim = new Sim(world, { tilt: [0.012, 0.008], pinned: livePins() });
  simState = 'verify';
  simT = 0; simTorn = 0; simMade = 0;
}
function physicsSwitched() {
  if (!physicsOn()) clearPins();
  updateButtons();
  if (physicsOn()) physicsWake(); else { if (sim && simState === 'live') physicsCommit(); sim = null; simState = 'idle'; }
}
function physicsGoLive(quiet) {
  simState = 'live';
  sim.live = true; // from now on, edges that meet grab each other
  if (!quiet) sfx.whoosh();
}
function physicsCommit() {
  if (!sim) return;
  const lost = sim.commit();
  for (const t of lost) { world.remove(t); dropMesh(t); }
  for (const t of world.tiles) world.bondTile(t); // magnets that ended up touching snap together
  for (const t of world.tiles) { const g = meshes.get(t); if (g) { g.matrix.copy(t.m); g.matrixWorldNeedsUpdate = true; } }
  sim = null; simState = 'idle';
  updatePins();
  persist();
  dirty = true;
}
function stepPhysics(dt) {
  if (!sim || simState === 'idle') return false;
  if (show || (drag && !lift)) { if (simState === 'live') physicsCommit(); else { sim = null; simState = 'idle'; } return false; }
  const t0 = performance.now();
  if (simState === 'verify') {
    const limit = 0.15 + 0.06 * buildHeight(); // tall builds may sway a little in the simulation
    let moving = true, k = 0;
    while (performance.now() - t0 < 7) {
      moving = sim.step(1 / 60); simT += 1 / 60; k++;
      if (k % 6 === 0 || !moving) {
        if (sim.broken.length || sim.drift() > limit) {
          if (pinTrial) { // a hand can't save it: let go, and down it comes
            pins = pins.filter(x => x !== pinTrial); pinTrial = null;
            physicsWake(); physicsGoLive(); break;
          }
          const t = lastPlaced;
          lastPlaced = null;
          if (t && looseTile(t) && !pins.includes(t)) {
            if (livePins().length < MAX_HANDS) { pins.push(t); pinTrial = t; physicsWake(); return false; } // try holding it
            handsFull();
          }
          physicsGoLive(); break;
        }
        if (!moving || simT > 3.5) { // it stands: keep it exactly as built
          if (pinTrial) { pinTrial = null; sfx.hold(); buzz(8); updatePins(); }
          lastPlaced = null;
          sim = null; simState = 'idle'; return false;
        }
      }
    }
    return false;
  }
  // live: follow the bodies, crackle when a magnet tears
  const moving = sim.step(dt);
  simT += dt;
  const torn = sim.broken.length;
  if (torn > simTorn) {
    for (const j of sim.broken.slice(simTorn)) { burst(j.a.edges[j.ei].mid.clone(), COLORS[j.a.color], 6, 1.4); }
    sfx.pop(); buzz(10);
    simTorn = torn;
  }
  if (sim.made.length > simMade) { // magnets grabbing as pieces meet
    const j = sim.made[sim.made.length - 1];
    burst(sim.vertsNow(j.a).reduce((a, v) => a.add(v), new V3()).multiplyScalar(1 / SHAPES[j.a.shape].length), COLORS[j.a.color], 5, 1);
    sfx.snap(world.tiles.length, false);
    simMade = sim.made.length;
  }
  const m = new THREE.Matrix4();
  for (const t of world.tiles) {
    const g = meshes.get(t);
    if (!g || !sim.bodies.has(t)) continue;
    g.matrix.copy(sim.matrixOf(t, m));
    g.matrixWorldNeedsUpdate = true;
  }
  if (sim.hand) simT = 0; // held up by a hand: wait for it to let go
  // done when everything sleeps, or has only jittered for most of a second
  const calm = sim.speed() < 0.15 && !sim.hand && sim.quake <= 0;
  sim.calmT = calm ? (sim.calmT || 0) + dt : Math.max(0, (sim.calmT || 0) - 2 * dt);
  if (!moving || simT > 8 || sim.calmT > 0.7) { physicsCommit(); if (!physicsOn()) settle(); }
  return true;
}
// ---------------- hands ----------------
// A real tile hanging on one hinge flops over unless a hand holds it: that is
// how children build a pyramid, holding the first triangles until the next one
// closes against them. With real physics on, the app lends two hands. A tile
// that would fall where it was put is held at that angle; the hand lets go by
// itself once a second hinge locks the tile, or when the child taps the hand
// (then gravity takes it). A third tile that needs a hand falls: both are busy.
const MAX_HANDS = 2;
let pins = [], pinTrial = null, lastPlaced = null;
const pinEls = new Map();
function livePins() { return pins.filter(t => world.tiles.includes(t)); }
// a tile whose magnets all lie on one line (or parallel lines) can swing
function looseTile(t) {
  if (!world.tiles.includes(t)) return false;
  const used = t.bonds.map((l, i) => (l.length ? i : -1)).filter(i => i >= 0);
  if (!used.length) return false;
  const dir = (i) => t.edges[i].b.clone().sub(t.edges[i].a).normalize();
  const d0 = dir(used[0]);
  return used.every(i => Math.abs(dir(i).dot(d0)) > 0.99);
}
function clearPins() { pins = []; pinTrial = null; lastPlaced = null; updatePins(); }
function handsFull() {
  for (const el of pinEls.values()) { el.classList.remove('busy'); void el.offsetWidth; el.classList.add('busy'); }
  sfx.nope();
}
// drop hands whose tile is gone; a tile locked by a second hinge needs no hand
function updatePins() {
  const before = pins.length;
  const locked = pins.filter(t => world.tiles.includes(t) && t !== pinTrial && !looseTile(t));
  pins = pins.filter(t => world.tiles.includes(t) && !locked.includes(t));
  for (const t of locked) { glowTile(t, 'lock'); }
  if (locked.length) { sfx.lock(); buzz([8, 30, 8]); }
  for (const [t, el] of pinEls) if (!pins.includes(t) || t === pinTrial) { el.remove(); pinEls.delete(t); }
  for (const t of pins) {
    if (t === pinTrial || pinEls.has(t)) continue;
    const el = document.createElement('button');
    el.className = 'handpin';
    el.setAttribute('aria-label', 'לשחרר את האריח');
    el.innerHTML = HAND_SVG;
    el.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); releasePin(t); });
    document.body.appendChild(el);
    pinEls.set(t, el);
  }
  if (before !== pins.length || pinEls.size) dirty = true;
  placePins();
}
function releasePin(t) {
  pins = pins.filter(x => x !== t);
  updatePins();
  sfx.release(); buzz(10);
  if (physicsOn()) physicsWake(); // gravity takes it: the check sees it fall and lets it swing
}
// each hand sits on the far corner of its tile, away from the hinge
function placePins() {
  for (const [t, el] of pinEls) {
    const h = hingeOf(t);
    let far = t.verts[0];
    if (h) { const e = h.parent.edges[h.pei]; const mid = e.mid; far = t.verts.reduce((a, v) => (v.distanceTo(mid) > a.distanceTo(mid) ? v : a), t.verts[0]); }
    const p = toScreen(far.clone().lerp(t.center, 0.25));
    el.style.transform = `translate(${p.x}px, ${p.y}px)`;
  }
}
const HAND_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12m0-1.5v-2a1.5 1.5 0 0 1 3 0V12m0-1a1.5 1.5 0 0 1 3 0v1.5m0 0a1.5 1.5 0 0 1 3 0V16a6 6 0 0 1-6 6h-1.6a6 6 0 0 1-4.6-2.2L4.2 16.6a1.6 1.6 0 0 1 2.4-2.1L8 16"/></svg>';

// Holding a tile a long time picks up the whole build by that spot. It moves
// with the finger, hangs on loose hinges (a flat net folds up as it rises),
// and when the finger lets go it is set down gently.
let lift = null;
function liftBuild(t, point, x, y) {
  if (sim && simState === 'live') physicsCommit();
  clearPins();
  pushUndo(snapshot());
  sim = new Sim(world);
  simT = 0; simTorn = 0; simMade = 0;
  physicsGoLive(true);
  sim.grab(t, point);
  lift = { point: point.clone(), x0: x, y0: y };
  sfx.whoosh(); buzz([10, 30, 10]);
}
function liftMove(x, y) {
  if (!lift || !sim || !sim.hand) return;
  // a wall through the grab point facing the camera: finger up = build up
  const n = camDir(cam.yaw, Math.min(cam.pitch, 0.6)).setY(0);
  if (n.lengthSq() < 1e-6) n.set(Math.sin(cam.yaw), 0, Math.cos(cam.yaw));
  setRay(x, y);
  const p = ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n.normalize(), lift.point), new V3());
  if (p) sim.handTo(p.setY(Math.max(0.05, Math.min(12, p.y))));
}
function liftEnd() {
  if (!lift) return;
  lift = null;
  if (sim) sim.setDown();
}
function quake() {
  if (!physicsOn() || !world.tiles.length) return;
  if (sim && simState === 'live') physicsCommit();
  pushUndo(snapshot());
  sim = new Sim(world, { pinned: livePins() });
  simT = 0; simTorn = 0; simMade = 0;
  sim.shake(2.6);
  physicsGoLive();
  buzz([30, 40, 30, 40, 30]);
  sfx.thump();
}
// A tap on a tile with physics on pokes it, away from the viewer.
function poke(t, point, flick) {
  if (!physicsOn() || !point) return false;
  if (sim && simState === 'live') physicsCommit();
  pushUndo(snapshot());
  sim = new Sim(world, { pinned: livePins() });
  simT = 0; simTorn = 0; simMade = 0;
  physicsGoLive(true);
  let dir = camDir(cam.yaw).multiplyScalar(-1).setY(0);
  if (flick) { const { x, y } = camAxes(cam.yaw, cam.pitch); dir = x.clone().multiplyScalar(flick.x).addScaledVector(y, -flick.y).setY(0); } // the way the finger flicked
  if (dir.lengthSq() < 1e-6) dir.set(-Math.sin(cam.yaw), 0, -Math.cos(cam.yaw)); // looking straight down
  sim.poke(t, point, dir.normalize().add(new V3(0, 0.15, 0)), flick ? Math.min(11, 5 + flick.speed * 3) : 7);
  sfx.tick(); buzz(12);
  return true;
}
const COLOR_NAMES = { red: 'אדום', orange: 'כתום', yellow: 'צהוב', green: 'ירוק', teal: 'טורקיז', blue: 'כחול', purple: 'סגול', pink: 'ורוד' };
const STORE = 'magnet-magic.v1';
const V3 = THREE.Vector3;
const $ = (id) => document.getElementById(id);

// ---------------- saved state ----------------
let saved = {};
try { saved = JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch (e) { saved = {}; }
let color = COLORS[saved.color] ? saved.color : 'blue';
let muted = !!saved.muted;
let musicWanted = saved.music !== false; // focus music: on unless switched off
const world = new World();
try { if (Array.isArray(saved.tiles)) world.load(saved.tiles); } catch (e) { world.clear(); }
function persist() {
  try { localStorage.setItem(STORE, JSON.stringify({ tiles: world.serialize(), color, muted, music: musicWanted })); } catch (e) { /* storage may be blocked */ }
}

// ---------------- sound ----------------
const sfx = (() => {
  let ctx = null, out = null, wet = null;
  // C major pentatonic: every note sounds good with every other
  const PENTA = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760];
  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      out = ctx.createGain();
      out.gain.value = 0.5;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18; comp.ratio.value = 3;
      out.connect(comp); comp.connect(ctx.destination);
      // a small room: a short, soft reverb under every sound
      const ir = ctx.createBuffer(2, Math.round(ctx.sampleRate * 1.4), ctx.sampleRate);
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2); }
      const verb = ctx.createConvolver(); verb.buffer = ir;
      wet = ctx.createGain(); wet.gain.value = 0.22;
      wet.connect(verb); verb.connect(out);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  function tone(f, t, dur, type = 'sine', vol = 0.2, slide = 0, rev = 0.5) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out);
    if (rev) { const r = ctx.createGain(); r.gain.value = rev; g.connect(r); r.connect(wet); }
    o.start(t); o.stop(t + dur + 0.02);
  }
  let nbuf = null;
  function noise(t, dur, vol, type, f0, f1, q = 1) {
    if (!nbuf) {
      nbuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = nbuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = nbuf; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + dur + 0.02);
  }
  // two hard plastic edges meeting: a short bright click with a little body
  const clack = (t, vol = 0.32) => { noise(t, 0.018, vol, 'bandpass', 4200, 4200, 2.5); tone(1900, t, 0.03, 'triangle', vol * 0.12, 900, 0); };
  const go = (fn) => { if (muted) return; const c = ensure(); if (c) fn(c.currentTime); };
  return {
    ctx: () => ctx,
    ensure,
    unlock: () => ensure(),
    snap: (i, closes) => go((t) => {
      const f = PENTA[i % PENTA.length];
      clack(t);
      tone(f, t + 0.004, 0.42, 'sine', 0.16);
      tone(f * 2, t + 0.004, 0.14, 'triangle', 0.035);
      if (closes) { clack(t + 0.07, 0.24); [2, 4].forEach((k, n) => tone(PENTA[(i + k) % 10], t + 0.09 + n * 0.07, 0.5, 'sine', 0.11)); tone(PENTA[(i + 4) % 10] * 2, t + 0.25, 0.7, 'sine', 0.04); }
    }),
    pick: () => go((t) => tone(440, t, 0.1, 'sine', 0.1, 660)),
    nope: () => go((t) => { tone(220, t, 0.14, 'triangle', 0.12, 165); }),
    poof: () => go((t) => { noise(t, 0.3, 0.18, 'lowpass', 2400, 300); tone(520, t, 0.2, 'sine', 0.06, 200); }),
    tick: () => go((t) => tone(1250, t, 0.03, 'sine', 0.05, 0, 0.2)),
    whoosh: () => go((t) => { noise(t, 0.6, 0.2, 'bandpass', 300, 2400, 1.4); }),
    giggle: () => go((t) => { [660, 784, 880, 1047, 1175].forEach((f, i) => tone(f, t + i * 0.05, 0.08, 'triangle', 0.06, f * 1.06)); }),
    note: (i) => go((t) => { const f = PENTA[i % PENTA.length] * (i >= PENTA.length ? 2 : 1); tone(f, t, 0.26, 'sine', 0.1); }),
    pop: () => go((t) => { clack(t, 0.22); noise(t, 0.12, 0.12, 'highpass', 2200, 900); }),
    chop: (n = 8) => go((t) => { for (let k = 0; k < n; k++) noise(t + k * 0.085, 0.05, 0.12, 'lowpass', 900, 260); }),
    splash: () => go((t) => noise(t, 0.45, 0.12, 'lowpass', 3200, 500)),
    thump: () => go((t) => { tone(130, t, 0.28, 'sine', 0.3, 60, 0.2); noise(t, 0.16, 0.18, 'lowpass', 800, 200); }),
    // a hand takes hold / magnets lock the tile on a second hinge / the hand lets go
    hold: () => go((t) => { tone(523.25, t, 0.16, 'sine', 0.09); tone(659.25, t + 0.06, 0.2, 'sine', 0.08); }),
    lock: () => go((t) => { clack(t, 0.3); clack(t + 0.05, 0.22); [783.99, 1046.5, 1318.51, 1567.98].forEach((f, i) => tone(f, t + 0.04 + i * 0.045, 0.55, 'sine', 0.07)); }),
    release: () => go((t) => { tone(659.25, t, 0.18, 'sine', 0.08, 392); }),
    fanfare: () => go((t) => {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, t + i * 0.11, i === 3 ? 0.8 : 0.24, 'triangle', 0.12));
      [1318.51, 1567.98].forEach((f, i) => tone(f, t + 0.5 + i * 0.06, 0.6, 'sine', 0.06));
    }),
  };
})();
// Background music for focus: a slow, quiet, never-repeating tune made on the
// spot from the same pentatonic notes: soft chords that breathe, and a few
// music-box notes falling now and then. It has its own switch (on at first).
const music = (() => {
  let bus = null, timer = 0, on = false, bar = 0;
  const CHORDS = [[261.63, 329.63, 392, 493.88], [220, 261.63, 329.63, 392], [174.61, 220, 261.63, 329.63], [196, 246.94, 293.66, 392]]; // Cmaj7 Am7 Fmaj7 G
  const BELLS = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];
  const BAR = 4.8; // seconds: about 50 beats a minute, calm
  function pad(ctx, f, t, dur) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'triangle'; o2.type = 'sine'; o.frequency.value = f; o2.frequency.value = f * 1.003;
    lp.type = 'lowpass'; lp.frequency.value = 900;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.03, t + dur * 0.35);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(lp); o2.connect(lp); lp.connect(g); g.connect(bus);
    o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }
  function bell(ctx, f, t) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.045, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + 2.3);
  }
  function schedule() {
    const ctx = sfx.ctx();
    if (!on || !ctx || !bus) return;
    const t = Math.max(ctx.currentTime + 0.05, schedule.next || 0);
    const ch = CHORDS[bar % CHORDS.length];
    ch.forEach((f) => pad(ctx, f / 2, t, BAR * 1.15));
    let k = Math.floor(Math.random() * BELLS.length);
    for (let i = 0; i < 4; i++) if (Math.random() < 0.55) { k = Math.max(0, Math.min(BELLS.length - 1, k + Math.round((Math.random() - 0.5) * 4))); bell(ctx, BELLS[k], t + i * (BAR / 4) + Math.random() * 0.15); }
    schedule.next = t + BAR;
    bar++;
    timer = setTimeout(schedule, (schedule.next - ctx.currentTime - 0.6) * 1000);
  }
  return {
    get on() { return on; },
    set(v) {
      on = !!v;
      const ctx = on ? sfx.ensure() : sfx.ctx();
      if (!ctx) return;
      if (!bus) { bus = ctx.createGain(); bus.gain.value = 0; bus.connect(ctx.destination); }
      bus.gain.cancelScheduledValues(ctx.currentTime);
      bus.gain.setTargetAtTime(on && !muted ? 1 : 0, ctx.currentTime, on ? 0.8 : 0.25);
      clearTimeout(timer);
      if (on) { schedule.next = 0; schedule(); }
    },
  };
})();
const buzz = (ms) => { try { if (!muted && navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* no vibration */ } };

// ---------------- renderer and scene ----------------
const canvas = $('scene');
// WebGPU where the device has it; three.js falls back to WebGL 2 by itself (forced with ?webgl)
const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance', forceWebGL: /[?&]webgl\b/.test(location.search) });
const ready = renderer.init();
const backendName = () => (renderer.backend && renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2');
let dpr = Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(dpr);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // soft edges come from each light's shadow.radius

const scene = new THREE.Scene();
// Two lenses: flat (isometric, top, front, side) and a real 3D one with perspective.
const orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
const perspCam = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
let camera = orthoCam;
const hemi = new THREE.HemisphereLight(0xffffff, 0xe8dccb, 1.7);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 0.5, far: 60 });
sun.shadow.bias = -0.0006;
sun.shadow.radius = 2;
scene.add(sun, sun.target);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowNodeMaterial({ opacity: 0.16 }));
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.03;
ground.receiveShadow = true;
scene.add(ground);
let grid = null, grid2 = null;
// Backgrounds: the light table, plain white paper, or a blueprint.
const BACKGROUNDS = {
  table: { he: 'שולחן' },
  white: { he: 'לבן', floor: 0xffffff },
  blueprint: { he: 'שרטוט', floor: 0x1d4f8f },
};
function bgFloorColor() {
  if (settings.bg === 'white') return 0xffffff;
  if (settings.bg === 'blueprint') return 0x1d4f8f;
  return isDark() ? 0x241a55 : 0xfbf4ff;
}
function isDark() {
  const th = document.documentElement.dataset.theme;
  if (th === 'dark') return true;
  if (th === 'light') return false;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
}
function applyTheme() {
  for (const g of [grid, grid2]) if (g) { scene.remove(g); g.geometry.dispose(); g.material.dispose(); }
  grid = grid2 = null;
  const dark = isDark();
  const bg = BACKGROUNDS[settings.bg] ? settings.bg : 'table';
  document.documentElement.dataset.bg = bg;
  const mk = (n, step, c1, c2, op, y) => {
    const g = new THREE.GridHelper(n * step, n, c1, c2);
    g.position.y = y;
    g.material.dispose();
    g.material = new THREE.LineBasicNodeMaterial({ vertexColors: true, transparent: true, opacity: op, depthWrite: false });
    scene.add(g);
    return g;
  };
  if (bg === 'table') grid = mk(60, 1, dark ? 0x6a5cb0 : 0xcdb8f0, dark ? 0x3a3375 : 0xe7dcfa, dark ? 0.55 : 0.75, -0.025); // sugar-paper lilac
  if (bg === 'blueprint') { // fine lines every tile, strong lines every 5 tiles (37.5 cm)
    grid = mk(80, 1, 0x9cc3ee, 0x6f9fd6, 0.38, -0.025);
    grid2 = mk(16, 5, 0xd8eaff, 0xd8eaff, 0.55, -0.024);
  }
  ground.material.opacity = bg === 'blueprint' ? 0.3 : dark && bg === 'table' ? 0.35 : 0.16;
  ground.material.color.set(bg === 'blueprint' ? 0x06204a : 0x000000);
  applyLights();
  dirty = true;
}

// Light: soft daylight from one side (default), or 1 to 4 spotlights, each
// casting its own shadow, set out around the build.
const spotLights = [];
const SPOT_TINT = [0xfff0d8, 0xdfeaff, 0xffe6f0, 0xe6ffe9];
const stage = new THREE.Mesh(new THREE.CircleGeometry(1, 96), new THREE.MeshLambertNodeMaterial({ transparent: true, depthWrite: false }));
stage.rotation.x = -Math.PI / 2;
stage.position.y = -0.03;
stage.receiveShadow = true;
stage.visible = false;
{ // the lit floor fades out at its rim into the background
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, '#fff'); gr.addColorStop(0.55, '#fff'); gr.addColorStop(1, '#000');
  x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  stage.material.alphaMap = new THREE.CanvasTexture(c);
}
scene.add(stage);
function lightCount() { return Math.max(0, Math.min(4, settings.lights | 0)); }
function applyLights() {
  const n = lightCount();
  while (spotLights.length < n) {
    const L = new THREE.SpotLight(0xffffff, 1, 0, 0.5, 0.45, 0);
    L.castShadow = true;
    L.shadow.mapSize.set(1024, 1024);
    L.shadow.bias = -0.0008;
    L.shadow.normalBias = 0.02;
    L.shadow.radius = 2;
    scene.add(L, L.target);
    spotLights.push(L);
  }
  spotLights.forEach((L, i) => { L.visible = i < n; L.color.set(SPOT_TINT[i]); L.intensity = 1.1 / Math.pow(Math.max(1, n), 0.6); });
  sun.visible = n === 0;
  hemi.intensity = n ? 0.75 : 1.7;
  ground.visible = n === 0;
  stage.visible = n > 0;
  stage.material.color.set(bgFloorColor());
  placeLights();
  dirty = true;
}
// Spotlights stay put in the room (rotating the view shows the shadows from
// another side); they aim at the build and widen to cover all of it.
const SPOT_AZ = { 1: [-40], 2: [-60, 60], 3: [-70, 70, 180], 4: [-45, 45, 135, -135] };
function placeLights() {
  const n = lightCount();
  if (!n) return;
  const pts = world.tiles.length ? world.tiles.flatMap(t => t.verts) : [new V3(0, 0, 0)];
  const box = new THREE.Box3().setFromPoints(pts);
  const c = box.getCenter(new V3()), size = box.getSize(new V3());
  const R = Math.max(2.5, size.length() / 2);
  const D = R * 2.6 + 8;
  SPOT_AZ[n].forEach((deg, i) => {
    const L = spotLights[i];
    const az = (45 + deg) * Math.PI / 180, el = (i % 2 ? 50 : 58) * Math.PI / 180;
    L.position.set(c.x + D * Math.cos(el) * Math.sin(az), c.y + D * Math.sin(el), c.z + D * Math.cos(el) * Math.cos(az));
    L.target.position.copy(c);
    L.target.updateMatrixWorld();
    L.angle = Math.min(1.2, Math.atan((R * 1.7) / D));
    L.shadow.camera.near = Math.max(0.5, D - R * 2.5);
    L.shadow.camera.far = D + R * 3;
  });
  stage.scale.setScalar(Math.max(16, R * 5));
  stage.position.x = c.x; stage.position.z = c.z;
}

// ---------------- tile meshes ----------------
function inset(pts, w) {
  const n = pts.length, lines = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy);
    lines.push({ x: a.x - (dy / L) * w, y: a.y + (dx / L) * w, dx, dy });
  }
  return lines.map((l2, i) => {
    const l1 = lines[(i - 1 + n) % n];
    const den = l1.dx * l2.dy - l1.dy * l2.dx;
    if (Math.abs(den) < 1e-9) return new THREE.Vector2(l2.x, l2.y); // a straight run through a mid-edge corner
    const t = ((l2.x - l1.x) * l2.dy - (l2.y - l1.y) * l2.dx) / den;
    return new THREE.Vector2(l1.x + l1.dx * t, l1.y + l1.dy * t);
  });
}
const geos = {};
const V2 = (x, y) => new THREE.Vector2(x, y);
const rect = (x0, y0, x1, y1) => new THREE.Shape([V2(x0, y0), V2(x1, y0), V2(x1, y1), V2(x0, y1)]);
function decoShapes(shape) {
  // extra bars drawn in the frame colour: window panes, door frame, fence pickets
  if (shape === 'W') return [rect(0.47, 0.08, 0.53, 0.92), rect(0.08, 0.47, 0.92, 0.53)];
  if (shape === 'O') {
    const arch = new THREE.Shape();
    arch.moveTo(0.26, 0.085); arch.lineTo(0.26, 0.6); arch.absarc(0.5, 0.6, 0.24, Math.PI, 0, true); arch.lineTo(0.74, 0.085);
    arch.lineTo(0.68, 0.085); arch.lineTo(0.68, 0.6); arch.absarc(0.5, 0.6, 0.18, 0, Math.PI, false); arch.lineTo(0.32, 0.085);
    return [arch, new THREE.Shape([V2(0.6, 0.38), V2(0.64, 0.38), V2(0.64, 0.42), V2(0.6, 0.42)])];
  }
  if (shape === 'A') { // posts, top bar and the arch ring; nothing across the bottom
    const ring = new THREE.Shape();
    ring.moveTo(0.12, 0); ring.lineTo(0.12, 0.45); ring.absarc(0.5, 0.45, 0.38, Math.PI, 0, true); ring.lineTo(0.88, 0);
    ring.lineTo(0.8, 0); ring.lineTo(0.8, 0.45); ring.absarc(0.5, 0.45, 0.3, 0, Math.PI, false); ring.lineTo(0.2, 0);
    return [rect(0, 0, 0.085, 1), rect(0.915, 0, 1, 1), rect(0, 0.915, 1, 1), ring];
  }
  if (shape === 'Aw') { // a wide arch under a road deck; feet and deck all hold magnets
    const ring = new THREE.Shape();
    ring.moveTo(0.18, 0); ring.lineTo(0.18, 0.3); ring.absarc(1, 0.3, 0.82, Math.PI, 0, true); ring.lineTo(1.82, 0);
    ring.lineTo(1.72, 0); ring.lineTo(1.72, 0.3); ring.absarc(1, 0.3, 0.72, 0, Math.PI, false); ring.lineTo(0.28, 0);
    return [rect(0, 0, 0.1, 1), rect(1.9, 0, 2, 1), rect(0, 0.86, 2, 1), rect(0, 0, 0.28, 0.06), rect(1.72, 0, 2, 0.06), ring];
  }
  if (shape === 'V') {
    const out = [rect(0, 0, 1, 0.07), rect(0.05, 0.22, 0.95, 0.28)];
    for (const x of [0, 0.3, 0.6, 0.9]) out.push(new THREE.Shape([V2(x, 0), V2(x + 0.1, 0), V2(x + 0.1, 0.42), V2(x + 0.05, 0.5), V2(x, 0.42)]));
    return out;
  }
  if (shape === 'U3') return [0.15, 0.65, 1.15, 1.65, 2.15, 2.65].map(x => rect(x, 0.46, x + 0.24, 0.54));
  if (shape === 'PR') return [0.12, 0.62, 1.12, 1.62].map(x => rect(x, 0.47, x + 0.26, 0.53)); // dashed middle line
  if (shape === 'PK' || shape === 'PC') { // dashes (road) or rails (chute) round the bend
    const out = [];
    const n = shape === 'PK' ? 6 : 14, r = shape === 'PK' ? [0.97, 1.03] : null;
    for (let k = 0; k < n; k++) {
      const a0 = (k + (shape === 'PK' ? 0.2 : 0)) / n * Math.PI / 2, a1 = (k + (shape === 'PK' ? 0.7 : 1)) / n * Math.PI / 2;
      for (const [ri, ro] of r ? [r] : [[0.5, 0.62], [1.38, 1.5]]) out.push(new THREE.Shape([V2(ri * Math.cos(a0), ri * Math.sin(a0)), V2(ro * Math.cos(a0), ro * Math.sin(a0)), V2(ro * Math.cos(a1), ro * Math.sin(a1)), V2(ri * Math.cos(a1), ri * Math.sin(a1))]));
    }
    return out;
  }
  if (shape === 'PS') return [rect(0, 0, 2, 0.12), rect(0, 0.88, 2, 1)]; // the chute's rails
  if (shape === 'PP') return [rect(0, 0, 0.2, 1), rect(0.8, 0, 1, 1), rect(0, 0.8, 1, 1), rect(0, 0, 0.28, 0.06), rect(0.72, 0, 1, 0.06)]; // two posts and a bar
  if (shape === 'PW') { // an arched window
    const w = new THREE.Shape();
    w.moveTo(0.28, 0.16); w.lineTo(0.28, 0.56); w.absarc(0.5, 0.56, 0.22, Math.PI, 0, true); w.lineTo(0.72, 0.16); w.lineTo(0.66, 0.16); w.lineTo(0.66, 0.56); w.absarc(0.5, 0.56, 0.16, 0, Math.PI, false); w.lineTo(0.34, 0.16);
    return [w, rect(0.47, 0.16, 0.53, 0.72), rect(0.28, 0.46, 0.72, 0.51)];
  }
  if (shape === 'PH') { const ring = new THREE.Shape(); ring.absarc(0.5, 0.5, 0.3, 0, Math.PI * 2, false); const h = new THREE.Path(); h.absarc(0.5, 0.5, 0.23, 0, Math.PI * 2, true); ring.holes.push(h); return [ring]; }
  if (shape === 'N') return [0.08, 0.38, 0.68].map(y => rect(0.46, y, 0.54, y + 0.22)); // lane marks
  if (shape === 'U') return [0.12, 0.62, 1.12, 1.62].map(x => rect(x, 0.46, x + 0.26, 0.54));
  if (shape === 'F') {
    const out = [rect(0, 0, 1, 0.1), rect(0.05, 0.42, 0.95, 0.5)];
    for (const x of [0, 0.3, 0.6, 0.9]) out.push(new THREE.Shape([V2(x, 0), V2(x + 0.1, 0), V2(x + 0.1, 0.9), V2(x + 0.05, 1), V2(x, 0.9)]));
    return out;
  }
  return [];
}
function geoFor(shape) {
  if (geos[shape]) return geos[shape];
  const pts = CORNERS[shape].map(i => new THREE.Vector2(SHAPES[shape][i][0], SHAPES[shape][i][1]));
  const solid = !!WHEELED[shape];
  const open = shape === 'F' || shape === 'V' || shape === 'A' || shape === 'Aw' || shape === 'PP'; // pickets; or a frame round an opening
  const inner = solid ? pts : inset(pts, shape === 'Fr' ? 0.19 : shape === 'L' ? 0.11 : (shape === 'H' || shape === 'G' || shape === 'M' || shape === 'U3' || shape === 'PB') ? 0.06 : (shape === 'PK' || shape === 'PC') ? 0.05 : 0.085);
  const outer = new THREE.Shape(pts);
  if (!solid) outer.holes.push(new THREE.Path(inner));
  // moulded plastic: a frame about 6 mm thick (a tile is 7.5 cm) whose edges are
  // rounded over, inside and out, like a real tile; the bevel stays inside the outline
  const depth = solid ? 0.08 : 0.04;
  const ext = (sh, b = 0.015) => {
    const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: b * 1.15, bevelSize: b, bevelOffset: -b, bevelSegments: b > 0.01 ? 5 : 3, curveSegments: 10 });
    g.translate(0, 0, -depth / 2);
    return g;
  };
  const deco = decoShapes(shape);
  const thin = (sh) => ext(sh, 0.007); // bars and pickets: a finer rounding
  let frame = open ? mergeGeometries(deco.map(thin)) : ext(outer);
  const road = shape === 'N' || shape === 'U' || shape === 'U3';
  if (deco.length && !open) frame = mergeGeometries([frame, ...deco.map(thin)]);
  let faceShape = new THREE.Shape(inner);
  if (shape === 'A') { // the pane fills the arch tile around the opening
    faceShape = new THREE.Shape(inner);
    const hole = new THREE.Path(); hole.moveTo(0.2, 0.08); hole.lineTo(0.2, 0.45); hole.absarc(0.5, 0.45, 0.3, Math.PI, 0, true); hole.lineTo(0.8, 0.08); hole.lineTo(0.2, 0.08);
    faceShape.holes.push(hole);
  }
  if (shape === 'Aw') {
    faceShape = new THREE.Shape(inner);
    const hole = new THREE.Path(); hole.moveTo(0.28, 0.06); hole.lineTo(0.28, 0.3); hole.absarc(1, 0.3, 0.72, Math.PI, 0, true); hole.lineTo(1.72, 0.06); hole.lineTo(0.28, 0.06);
    faceShape.holes.push(hole);
  }
  if (shape === 'PH') { // a round hole a marble can roll through
    const hole = new THREE.Path(); hole.absarc(0.5, 0.5, 0.25, 0, Math.PI * 2, true);
    faceShape = new THREE.Shape(inner); faceShape.holes.push(hole);
  }
  if (shape === 'O') { // the doorway is open
    const hole = new THREE.Path(); hole.moveTo(0.32, 0.085); hole.lineTo(0.32, 0.6); hole.absarc(0.5, 0.6, 0.18, Math.PI, 0, true); hole.lineTo(0.68, 0.085); hole.lineTo(0.32, 0.085);
    faceShape = new THREE.Shape(inner); faceShape.holes.push(hole);
  }
  const face = ((open && shape !== 'A' && shape !== 'Aw') || shape === 'Fr') ? new THREE.BufferGeometry() : new THREE.ShapeGeometry(faceShape, 8); // a frame is all frame
  if (face.attributes.uv) { // the pane's moulded diamonds: about 9 across a square, on the diagonal
    const p = face.attributes.position, u = face.attributes.uv;
    for (let i = 0; i < u.count; i++) { const x = p.getX(i), y = p.getY(i); u.setXY(i, (x + y) * 6.4, (x - y) * 6.4); }
  }
  const line = new THREE.BufferGeometry().setFromPoints([...pts, pts[0]].map(p => new V3(p.x, p.y, 0))); // closed: WebGPU draws no line loops
  // magnets: small dots at the middle of every 1u socket
  const dots = [];
  const V = SHAPES[shape];
  V.forEach((a, i) => {
    if (DEAD[shape] && DEAD[shape].includes(i)) return;
    const b = V[(i + 1) % V.length];
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    const c = pts.reduce((s, p) => s.add(p), new THREE.Vector2()).multiplyScalar(1 / pts.length);
    const d = new THREE.Vector2(c.x - mx, c.y - my).normalize().multiplyScalar(0.045);
    dots.push(mx + d.x, my + d.y);
  });
  return (geos[shape] = { frame, face, line, dots, solid, road });
}
const tyreGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.12, 20);
const roadMat = new THREE.MeshStandardNodeMaterial({ color: 0x3b3d46, roughness: 0.9, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
const hubGeo = new THREE.BoxGeometry(0.22, 0.13, 0.05);
const tyreMat = new THREE.MeshStandardNodeMaterial({ color: 0x2d2b33, roughness: 0.8 });
const hubMat = new THREE.MeshStandardNodeMaterial({ color: 0xd9d6e0, roughness: 0.4 });
// the rivets over the magnets: small domes of polished metal
const magnetMat = new THREE.MeshStandardNodeMaterial({ color: 0xdfe4ee, metalness: 0.92, roughness: 0.22 });
// Plastic catches the room in its gloss: a soft studio environment, used only by
// the tiles (the floor and its shadows stay as they are). Made once the renderer is up.
let envTex = null;
const shiny = [magnetMat];
function shine(m, k) { m.envMapIntensity = k; if (envTex) { m.envMap = envTex; m.needsUpdate = true; } shiny.push(m); return m; }
ready.then(async () => {
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(new RoomEnvironment(), 0.04); // the renderer is ready, so this runs at once
  envTex = rt.texture;
  for (const m of shiny) { m.envMap = envTex; m.needsUpdate = true; }
  magnetMat.envMapIntensity = 1;
  dirty = true;
}).catch((e) => console.warn('no environment', e));
// the diamond relief of a real tile's pane, as a normal map: one little pyramid per texel cell
const paneRelief = (() => {
  const N = 64, d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N - 0.5, v = (y + 0.5) / N - 0.5;
    let nx = 0, ny = 0;
    if (Math.max(Math.abs(u), Math.abs(v)) < 0.44) { if (Math.abs(u) > Math.abs(v)) nx = Math.sign(u) * 0.55; else ny = Math.sign(v) * 0.55; }
    const L = Math.hypot(nx, ny, 1), i = (y * N + x) * 4;
    d[i] = (nx / L * 0.5 + 0.5) * 255; d[i + 1] = (ny / L * 0.5 + 0.5) * 255; d[i + 2] = (1 / L * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
})();
const mats = {};
function matFor(c) {
  if (mats[c]) return mats[c];
  const col = new THREE.Color(COLORS[c]);
  return (mats[c] = {
    // glossy boiled-sweet plastic: a clear coat on the frame, a see-through candy pane
    // the frame: solid, satin plastic under a glossy skin, so its rounded edges catch long highlights
    frame: shine(new THREE.MeshPhysicalNodeMaterial({ color: col, roughness: 0.34, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, specularIntensity: 0.8, emissive: col, emissiveIntensity: 0.2 }), 0.4),
    // the pane: clear coloured plastic with a moulded diamond relief that glints as it turns
    face: shine(new THREE.MeshPhysicalNodeMaterial({ color: col.clone().lerp(new THREE.Color(0xffffff), 0.1), roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, emissive: col, emissiveIntensity: 0.36, normalMap: paneRelief, normalScale: new THREE.Vector2(0.26, 0.26) }), 0.42),
  });
}
const dotGeo = (() => { const g = new THREE.SphereGeometry(0.021, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2); g.rotateX(Math.PI / 2); g.scale(1, 1, 0.45); return g; })(); // a low dome facing +z
function buildMesh(shape, c) {
  const g = geoFor(shape), m = matFor(c);
  const grp = new THREE.Group();
  const frame = new THREE.Mesh(g.frame, m.frame);
  frame.castShadow = true;
  grp.add(frame);
  if (!g.solid) {
    const face = new THREE.Mesh(g.face, g.road ? roadMat : m.face); // roads are dark asphalt

    face.renderOrder = 2;
    grp.add(face);
  } else {
    // four wheels on the sides of the car base, touching the floor
    grp.userData.wheels = [];
    const axles = shape === 'Y' ? [0.4, 1.5, 2.6] : [0.4, 1.6];
    for (const [x, y] of axles.flatMap(ax => [[ax, -0.08], [ax, 1.08]])) {
      const w = new THREE.Group();
      w.position.set(x, y, 0.2 - 0.22);
      const tyre = new THREE.Mesh(tyreGeo, tyreMat);
      tyre.castShadow = true;
      const hub = new THREE.Mesh(hubGeo, hubMat);
      hub.position.y = y < 0.5 ? -0.01 : 0.01;
      w.add(tyre, hub);
      grp.add(w);
      grp.userData.wheels.push(w);
    }
  }
  // all the magnet dots of a tile are one mesh (big builds have hundreds of tiles)
  if (!g.dotMesh && g.dots.length) {
    const parts = [];
    for (let i = 0; i < g.dots.length; i += 2) {
      for (const z of [0.035, -0.035]) { // on the frame's top, either side
        const d = dotGeo.clone();
        if (z < 0) d.rotateY(Math.PI);
        d.translate(g.dots[i], g.dots[i + 1], z);
        parts.push(d);
      }
    }
    g.dotMesh = mergeGeometries(parts);
  }
  if (g.dotMesh) grp.add(new THREE.Mesh(g.dotMesh, magnetMat));
  grp.matrixAutoUpdate = false;
  return grp;
}
const meshes = new Map(); // tile -> group
function addMesh(t, from) {
  const grp = buildMesh(t.shape, t.color);
  grp.userData.tile = t;
  grp.matrix.copy(from || t.m);
  scene.add(grp);
  meshes.set(t, grp);
  if (from) animate(grp, from, t.m, 280);
  return grp;
}
function dropMesh(t) {
  const g = meshes.get(t);
  if (g) { scene.remove(g); meshes.delete(t); }
}
function rebuildMeshes() {
  clearPins();
  for (const [, g] of meshes) scene.remove(g);
  meshes.clear();
  for (const t of world.tiles) addMesh(t);
  dirty = true;
}

// ---------------- ghost preview ----------------
const ghost = new THREE.Group();
ghost.matrixAutoUpdate = false;
ghost.visible = false;
const ghostFace = new THREE.MeshBasicNodeMaterial({ transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
const ghostFrame = new THREE.MeshBasicNodeMaterial({ transparent: true, opacity: 0.8, depthWrite: false });
const ghostLine = new THREE.LineBasicNodeMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthTest: false });
let ghostShape = null;
scene.add(ghost);
function setGhost(shape, c) {
  if (ghostShape !== shape) {
    ghost.clear();
    const g = geoFor(shape);
    const face = new THREE.Mesh(g.face, ghostFace);
    face.renderOrder = 5;
    const rim = new THREE.Mesh(g.frame, ghostFrame);
    rim.renderOrder = 5;
    const loop = new THREE.Line(g.line, ghostLine);
    loop.renderOrder = 6;
    ghost.add(rim, face, loop);
    ghostShape = shape;
  }
  ghostFace.color.set(COLORS[c]);
  ghostFrame.color.set(COLORS[c]);
}

// ---------------- holographic flash ----------------
// When a tile snaps into place a rainbow band sweeps across its pane, its frame
// flares, and a soft halo blooms behind it; all three fade within a second.
// Written in TSL; one material each, driven per tile by object.userData.
const holoP = uniform(0).onObjectUpdate(({ object }) => object.userData.holo ?? 0);   // 0..1 through the flash
const holoA = uniform(1).onObjectUpdate(({ object }) => object.userData.holoA ?? 1);  // strength
const holoC = uniform(new THREE.Color()).onObjectUpdate(({ object }) => object.userData.holoC || new THREE.Color(1, 1, 1));
const holoFade = pow(float(1).sub(holoP), 1.2).mul(smoothstep(0, 0.05, holoP)).mul(holoA);
const rainbowAt = (h) => vec3(0.5).add(vec3(0.5).mul(cos(vec3(h).add(vec3(0, 0.33, 0.67)).mul(6.2832))));
const along = positionLocal.x.add(positionLocal.y.mul(0.65));                        // across the tile's face
const band = exp(along.sub(holoP.mul(4).sub(1)).pow(2).mul(-3.2));                   // a wide line sweeping over
const holoFace = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
holoFace.colorNode = rainbowAt(fract(along.mul(0.9).add(holoP.mul(1.2))));
holoFace.opacityNode = band.mul(1.1).add(0.25).mul(holoFade);
const holoFrame = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
holoFrame.colorNode = holoC.mix(rainbowAt(fract(along.mul(0.9).add(holoP.mul(1.5)))), 0.6).add(0.3);
holoFrame.opacityNode = band.mul(0.7).add(0.7).mul(holoFade);
const haloMat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
{ const d = length(uv().sub(0.5)).mul(2); haloMat.colorNode = holoC.add(0.15); haloMat.opacityNode = pow(float(1).sub(d).max(0), 2).mul(holoFade).mul(0.9); }
const glows = [];
function glowTile(t, kind = 'snap') {
  const g = meshes.get(t);
  if (!g) return;
  const geo = geoFor(t.shape);
  const ud = { holo: kind === 'hover' ? 0.2 : 0, holoA: kind === 'lock' ? 1.3 : kind === 'hover' ? 0.45 : 1, holoC: new THREE.Color(COLORS[t.color]) };
  const ov = new THREE.Group();
  const add = (o, order) => { o.userData = ud; o.renderOrder = order; ov.add(o); return o; };
  add(new THREE.Mesh(geo.frame, holoFrame), 8);
  if (!geo.solid && !geo.road) add(new THREE.Mesh(geo.face, holoFace), 8);
  if (kind !== 'hover') {
    const [cx, cy] = SHAPES[t.shape].reduce((a, [x, y]) => [a[0] + x / SHAPES[t.shape].length, a[1] + y / SHAPES[t.shape].length], [0, 0]);
    const halo = add(new THREE.Sprite(haloMat), 7);
    halo.position.set(cx, cy, 0);
    const r = Math.max(...SHAPES[t.shape].map(([x, y]) => Math.hypot(x - cx, y - cy)));
    halo.scale.setScalar(r * 4);
  }
  ov.userData = ud;
  g.add(ov);
  g.updateMatrixWorld(true);
  const item = { ov, g, ud, t0: performance.now(), ms: kind === 'lock' ? 1700 : 1300, hover: kind === 'hover' };
  glows.push(item);
  dirty = true;
  return item;
}
function stepGlows(now) {
  for (let i = glows.length - 1; i >= 0; i--) {
    const q = glows[i];
    if (q.hover) continue; // a hover glow (or a frozen one) stays as it is
    const p = (now - q.t0) / q.ms;
    if (p >= 1 || !q.g.parent) { q.g.remove(q.ov); glows.splice(i, 1); continue; }
    q.ud.holo = p;
  }
  return glows.some(q => !q.hover);
}

// ---------------- sparkles ----------------
const MAXP = 500;
const pPos = new Float32Array(MAXP * 3), pCol = new Float32Array(MAXP * 3), pSize = new Float32Array(MAXP), pAlpha = new Float32Array(MAXP);
const pVel = new Float32Array(MAXP * 3), pLife = new Float32Array(MAXP), pMax = new Float32Array(MAXP), pBase = new Float32Array(MAXP);
// one instanced quad per star; each attribute is per instance
const pAttr = (arr, n) => new THREE.InstancedBufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage);
const pPosA = pAttr(pPos, 3), pColA = pAttr(pCol, 3), pSizeA = pAttr(pSize, 1), pAlphaA = pAttr(pAlpha, 1);
const starTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  x.translate(32, 32);
  x.fillStyle = '#fff';
  x.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 11 : 30, a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    x.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  x.closePath(); x.fill();
  const t = new THREE.CanvasTexture(c);
  return t;
})();
const pMat = new THREE.PointsNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, sizeAttenuation: false, alphaToCoverage: false, alphaTest: 0.02 });
pMat.positionNode = instancedDynamicBufferAttribute(pPosA);
pMat.sizeNode = instancedDynamicBufferAttribute(pSizeA); // in CSS pixels; the renderer scales by the pixel ratio
pMat.colorNode = vec4(instancedDynamicBufferAttribute(pColA), texture(starTex, uv()).a.mul(instancedDynamicBufferAttribute(pAlphaA)));
const sparks = new THREE.Sprite(pMat);
sparks.count = MAXP;
sparks.frustumCulled = false;
sparks.renderOrder = 10;
scene.add(sparks);
let pNext = 0, pLiveCount = 0;
function burst(at, hex, n = 12, speed = 2.2, up = 1.2) {
  const c = new THREE.Color(hex);
  for (let k = 0; k < n; k++) {
    const i = pNext; pNext = (pNext + 1) % MAXP;
    pPos[i * 3] = at.x; pPos[i * 3 + 1] = at.y; pPos[i * 3 + 2] = at.z;
    const a = Math.random() * Math.PI * 2, e = Math.random() * 0.9 + 0.1;
    pVel[i * 3] = Math.cos(a) * speed * e; pVel[i * 3 + 1] = (Math.random() * up + 0.4) * speed * 0.7; pVel[i * 3 + 2] = Math.sin(a) * speed * e;
    const tint = Math.random() < 0.3 ? new THREE.Color(0xffffff) : c;
    pCol[i * 3] = tint.r; pCol[i * 3 + 1] = tint.g; pCol[i * 3 + 2] = tint.b;
    pMax[i] = pLife[i] = 0.45 + Math.random() * 0.45;
    pBase[i] = 10 + Math.random() * 14;
  }
  pLiveCount = MAXP;
}
function stepSparks(dt) {
  if (!pLiveCount) return false;
  let live = 0;
  for (let i = 0; i < MAXP; i++) {
    if (pLife[i] <= 0) { pAlpha[i] = 0; continue; }
    live++;
    pLife[i] -= dt;
    pVel[i * 3 + 1] -= 4.5 * dt;
    pPos[i * 3] += pVel[i * 3] * dt; pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt; pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
    const f = Math.max(0, pLife[i] / pMax[i]);
    pAlpha[i] = Math.min(1, f * 1.6);
    pSize[i] = pBase[i] * (0.5 + f * 0.6);
  }
  pPosA.needsUpdate = pAlphaA.needsUpdate = pSizeA.needsUpdate = pColA.needsUpdate = true;
  pLiveCount = live;
  return true;
}

// ---------------- tweens ----------------
const anims = [];
const easeBack = (t) => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
function animate(obj, from, to, ms, fall = false) {
  const a = { obj, t0: performance.now(), ms, fall, p0: new V3(), q0: new THREE.Quaternion(), p1: new V3(), q1: new THREE.Quaternion(), s: new V3() };
  from.decompose(a.p0, a.q0, a.s);
  to.decompose(a.p1, a.q1, a.s);
  a.to = to.clone();
  anims.push(a);
}
function wiggle(obj, t, ms = 420, amp = 0.12, freq = 5) {
  const [cx, cy] = SHAPES[t.shape].reduce((s, p) => [s[0] + p[0] / SHAPES[t.shape].length, s[1] + p[1] / SHAPES[t.shape].length], [0, 0]);
  anims.push({ obj, t0: performance.now(), ms, wig: true, base: t.m.clone(), cx, cy, amp, freq, ph: Math.random() * 6 });
}
// move a whole build together: fn(t) returns a world matrix applied on top of every tile
function clusterAnim(ms, fn, done, tiles = world.tiles, part = null) {
  const list = tiles.map(t => ({ g: meshes.get(t), base: t.m.clone(), tile: t })).filter(e => e.g);
  anims.push({ cluster: true, t0: performance.now(), ms, fn, list, done, part });
}
function bounce(tiles) {
  const c = new V3();
  tiles.forEach(t => c.add(t.center));
  c.multiplyScalar(1 / tiles.length);
  const t0 = performance.now();
  for (const t of tiles) { const g = meshes.get(t); if (g) anims.push({ obj: g, t0, ms: 650, pulse: true, base: t.m.clone(), c }); }
}
const tmpM = new THREE.Matrix4(), tmpM2 = new THREE.Matrix4();
function stepAnims(now) {
  if (!anims.length) return false;
  for (let i = anims.length - 1; i >= 0; i--) {
    const a = anims[i];
    const t = Math.min(1, (now - a.t0) / a.ms);
    if (a.cluster) {
      const M = a.fn(t, now);
      for (const e of a.list) {
        e.g.matrix.copy(M);
        const P = a.part && a.part(t, e.tile);
        if (P) e.g.matrix.multiply(P);
        e.g.matrix.multiply(e.base);
        e.g.matrixWorldNeedsUpdate = true;
      }
      if (t >= 1) {
        for (const e of a.list) e.g.matrix.copy(e.base);
        anims.splice(i, 1);
        if (a.done) a.done();
      }
      continue;
    }
    if (a.wig) {
      const ang = Math.sin(t * Math.PI * a.freq + a.ph) * (1 - t) * a.amp;
      tmpM.makeTranslation(a.cx, a.cy, 0).multiply(tmpM2.makeRotationZ(ang)).multiply(new THREE.Matrix4().makeTranslation(-a.cx, -a.cy, 0));
      a.obj.matrix.copy(a.base).multiply(tmpM);
    } else if (a.pulse) {
      const s = 1 + Math.sin(t * Math.PI) * 0.09 * (1 - t * 0.4);
      tmpM.makeTranslation(a.c.x, a.c.y, a.c.z).multiply(tmpM2.makeScale(s, s, s)).multiply(new THREE.Matrix4().makeTranslation(-a.c.x, -a.c.y, -a.c.z));
      a.obj.matrix.copy(tmpM).multiply(a.base);
    } else {
      const e = a.fall ? t * t : easeBack(t); // falling speeds up like a dropped toy
      const p = a.p0.clone().lerp(a.p1, e);
      const q = a.q0.clone().slerp(a.q1, Math.min(1, e));
      a.obj.matrix.compose(p, q, a.s);
    }
    a.obj.matrixWorldNeedsUpdate = true;
    if (t >= 1) {
      if (a.to) a.obj.matrix.copy(a.to);
      else if (a.base) a.obj.matrix.copy(a.base);
      anims.splice(i, 1);
    }
  }
  return true;
}

// flying tiles (scatter)
const flying = [];
function stepFlying(dt) {
  if (!flying.length) return false;
  for (let i = flying.length - 1; i >= 0; i--) {
    const f = flying[i];
    f.age += dt;
    if (f.collect) { // taken off the top, one by one, and dropped into the toy box
      const u = f.age - f.delay;
      if (u < 0) continue;
      let s = 1;
      if (u < 0.16) { // pop off
        const k = Math.sin(Math.PI * u / 0.16);
        f.p.copy(f.p0).addScaledVector(UPV, 0.35 * k);
        s = 1 + 0.18 * k;
      } else { // arc into the box, spinning and shrinking
        const k = Math.min(1, (u - 0.16) / 0.55), e = k * k * (3 - 2 * k);
        const ctrl = f.p0.clone().lerp(f.home, 0.5).addScaledVector(UPV, 2.2);
        f.p.copy(f.p0).multiplyScalar((1 - e) ** 2).addScaledVector(ctrl, 2 * e * (1 - e)).addScaledVector(f.home, e * e);
        f.q.premultiply(new THREE.Quaternion().setFromAxisAngle(f.axis, f.spin * dt));
        s = Math.max(0.001, 1 - 0.8 * e);
        if (k >= 1) { scene.remove(f.obj); flying.splice(i, 1); sfx.note(f.note % 12); gulp(); continue; }
      }
      f.obj.matrix.compose(f.p, f.q, new V3(s, s, s));
      f.obj.matrixWorldNeedsUpdate = true;
      continue;
    }
    f.q.premultiply(new THREE.Quaternion().setFromAxisAngle(f.axis, f.spin * dt));
    let s = 1;
    const u = (f.age - 0.5 - f.delay) / 0.5;
    if (u <= 0) { // pop: thrown up and out
      f.v.y -= 9 * dt;
      f.p.addScaledVector(f.v, dt);
    } else { // tidy: fly home into the toy box
      if (!f.mid) f.mid = f.p.clone();
      const e = Math.min(1, u) ** 2;
      f.p.copy(f.mid).lerp(f.home, e);
      s = Math.max(0.001, 1 - 0.85 * Math.min(1, u));
    }
    f.obj.matrix.compose(f.p, f.q, new V3(s, s, s));
    f.obj.matrixWorldNeedsUpdate = true;
    if (u >= 1) { scene.remove(f.obj); flying.splice(i, 1); if (f.note >= 0) sfx.note(f.note); }
  }
  return true;
}

// ---------------- camera ----------------
const PITCH = Math.atan(1 / Math.SQRT2); // true isometric elevation, 35.26 degrees
const STEP = Math.PI / 4;
const cam = { yaw: STEP, yawGoal: STEP, pitch: PITCH, pitchGoal: PITCH, ppu: 60, ppuGoal: 60, target: new V3(), goal: new V3() };
// Ways to look at the table. Isometric is the classic flat view; 3D adds
// perspective and free tilting; top, front and side are the drawings of a plan.
const VIEWS = {
  iso: { he: 'איזומטרי', pitch: PITCH, ortho: true, snap: Math.PI / 2, off: STEP }, // only corner-on views are isometric
  '3d': { he: 'תלת־ממד', pitch: 0.45, ortho: false },
  top: { he: 'מלמעלה', pitch: Math.PI / 2, ortho: true, snap: Math.PI / 2 },
  front: { he: 'מלפנים', pitch: 0, ortho: true, yaw: 0 },
  side: { he: 'מהצד', pitch: 0, ortho: true, yaw: Math.PI / 2 },
};
function viewMode() { return VIEWS[settings.view] ? settings.view : 'iso'; }
function setView(mode, instant) {
  const v = VIEWS[mode] || VIEWS.iso;
  settings.view = VIEWS[mode] ? mode : 'iso';
  camera = v.ortho ? orthoCam : perspCam;
  cam.pitchGoal = v.pitch;
  if (v.yaw !== undefined) { // turn the short way round to the drawing's side
    const d = v.yaw - cam.yawGoal;
    cam.yawGoal += Math.atan2(Math.sin(d), Math.cos(d));
  } else if (v.snap) cam.yawGoal = Math.round((cam.yawGoal - (v.off || 0)) / v.snap) * v.snap + (v.off || 0);
  if (instant) { cam.pitch = cam.pitchGoal; cam.yaw = cam.yawGoal; }
  camDirty = true;
  fitView(instant);
}
let view = { w: 1, h: 1, sx: 0, sy: 0, sw: 1, sh: 1 };
function measure() {
  const w = window.innerWidth, h = window.innerHeight;
  const r = $('stage').getBoundingClientRect();
  const side = ($('rotl').getBoundingClientRect().width || 0) + 8;
  view = { w, h, sx: r.left, sy: r.top, sw: Math.max(40, r.width), sh: Math.max(40, r.height) };
  // the free area for the model: turn buttons sit at the bottom corners in portrait, mid-sides in landscape
  const wide = window.innerWidth / window.innerHeight >= 1.2 && document.documentElement.dataset.device !== 'desktop'; // desktop: the view buttons sit in one bottom bar
  view.fx = view.sx + (wide ? side : 0);
  view.fy = view.sy;
  view.fw = Math.max(40, view.sw - (wide ? 2 * side : 0));
  // the reset-view button sits at the bottom middle; in a show, the end buttons do
  const theater = document.body.classList.contains('theater');
  const bottom = theater ? ($('again').getBoundingClientRect().height || 0) + 28 : side;
  view.fh = Math.max(40, view.sh - bottom);
  renderer.setSize(w, h, false);
}
function camDir(yaw, pitch = cam.pitch) { return new V3(Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)); }
function applyCamera() {
  const cx = view.fx + view.fw / 2, cy = view.fy + view.fh / 2;
  const { y: up } = camAxes(cam.yaw, cam.pitch);
  if (camera === perspCam) {
    // as far back as makes one tile at the target cam.ppu pixels wide
    const dist = (view.h / 2) / (cam.ppu * Math.tan(THREE.MathUtils.degToRad(perspCam.fov / 2)));
    perspCam.position.copy(cam.target).addScaledVector(camDir(cam.yaw), dist);
    perspCam.near = Math.max(0.1, dist * 0.15);
    perspCam.far = dist * 4 + 200;
    perspCam.setViewOffset(view.w, view.h, view.w / 2 - cx, view.h / 2 - cy, view.w, view.h);
  } else {
    const far = Math.max(80, 3000 / cam.ppu);
    orthoCam.position.copy(cam.target).addScaledVector(camDir(cam.yaw), far);
    orthoCam.far = far * 2 + 40;
    orthoCam.left = -cx / cam.ppu; orthoCam.right = (view.w - cx) / cam.ppu;
    orthoCam.top = cy / cam.ppu; orthoCam.bottom = -(view.h - cy) / cam.ppu;
  }
  camera.up.copy(up);
  camera.lookAt(cam.target);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  // the shadow box grows with what is on screen, so giant towers cast whole shadows
  const R = Math.max(12, (Math.max(view.w, view.h) / cam.ppu) * 0.7);
  if (Math.abs((sun.shadow.camera.right || 0) - R) > 0.5) {
    Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 0.5, far: 4 * R + 60 });
    sun.shadow.camera.updateProjectionMatrix();
  }
  sun.position.copy(cam.target).add(new V3(4, 12, 6).normalize().multiplyScalar(R + 20));
  sun.target.position.copy(cam.target);
  sun.target.updateMatrixWorld();
}
function stepCamera(dt) {
  const k = 1 - Math.exp(-dt * 9);
  let moving = false;
  const dy = cam.yawGoal - cam.yaw;
  if (Math.abs(dy) > 1e-4) { cam.yaw += dy * k; moving = true; } else cam.yaw = cam.yawGoal;
  const dp = cam.pitchGoal - cam.pitch;
  if (Math.abs(dp) > 1e-4) { cam.pitch += dp * k; moving = true; } else cam.pitch = cam.pitchGoal;
  const dz = cam.ppuGoal / cam.ppu;
  if (Math.abs(dz - 1) > 1e-3) { cam.ppu *= Math.pow(dz, k); moving = true; } else cam.ppu = cam.ppuGoal;
  if (cam.target.distanceTo(cam.goal) > 1e-3) { cam.target.lerp(cam.goal, k); moving = true; } else cam.target.copy(cam.goal);
  if (moving || camDirty) { applyCamera(); camDirty = false; return true; }
  return false;
}
let camDirty = true;
function camAxes(yaw, pitch = cam.pitch) {
  const d = camDir(yaw, pitch);
  const x = new V3(Math.cos(yaw), 0, -Math.sin(yaw)); // screen right stays level, even looking straight down
  const y = new V3().crossVectors(d, x);
  return { d, x, y };
}
function fitView(instant) {
  let pts = show ? show.pts : world.tiles.flatMap(t => t.verts);
  if (!pts.length) pts = [new V3(-1.6, 0, -1.6), new V3(1.6, 0, 1.6), new V3(-1.6, 0, 1.6), new V3(1.6, 0, -1.6), new V3(0, 1.2, 0)];
  const { d, x, y } = camAxes(cam.yawGoal, cam.pitchGoal);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z = 0;
  for (const p of pts) {
    const px = p.dot(x), py = p.dot(y);
    x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); z += p.dot(d);
  }
  z /= pts.length;
  const ex = Math.max(x1 - x0, 2.5), ey = Math.max(y1 - y0, 2.5);
  const maxP = Math.min(view.fw, view.fh) / 3.2;
  cam.ppuGoal = Math.max(show ? 4 : 12, Math.min(maxP, Math.min(view.fw * 0.78 / ex, view.fh * 0.74 / ey))); // giant builds zoom far out
  if (camera === perspCam) cam.ppuGoal *= 0.82; // near parts look bigger in perspective
  cam.goal.copy(x).multiplyScalar((x0 + x1) / 2).addScaledVector(y, (y0 + y1) / 2).addScaledVector(d, z);
  if (instant) { cam.ppu = cam.ppuGoal; cam.target.copy(cam.goal); camDirty = true; }
}
function fitIfNeeded() {
  const mx = view.fw * 0.04, my = view.fh * 0.05;
  for (const t of world.tiles) for (const v of t.verts) {
    const s = toScreen(v);
    if (s.x < view.fx + mx || s.x > view.fx + view.fw - mx || s.y < view.fy + my || s.y > view.fy + view.fh - my) { fitView(); return; }
  }
}
function toScreen(v) {
  const p = v.clone().project(camera);
  return { x: (p.x + 1) / 2 * view.w, y: (1 - p.y) / 2 * view.h };
}
const ray = new THREE.Raycaster();
const floorPlane = new THREE.Plane(new V3(0, 1, 0), 0);
function setRay(x, y) { ray.setFromCamera(new THREE.Vector2(x / view.w * 2 - 1, -(y / view.h) * 2 + 1), camera); }
function floorPoint(x, y) {
  setRay(x, y);
  if (Math.abs(ray.ray.direction.y) > 0.2) return ray.ray.intersectPlane(floorPlane, new V3());
  // the floor is seen edge-on: take the spot under the finger, level with the build's middle
  const n = camDir(cam.yaw).setY(0).normalize();
  const p = ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, cam.target), new V3());
  return p && p.setY(0);
}
function pickTile(x, y) {
  setRay(x, y);
  scene.updateMatrixWorld();
  const hits = ray.intersectObjects([...meshes.values()], true);
  for (const h of hits) { let o = h.object; while (o && !o.userData.tile) o = o.parent; if (o) { pickTile.point = h.point.clone(); return o.userData.tile; } }
  pickTile.point = null;
  return null;
}

// ---------------- finding where a dragged tile would snap ----------------
let cand = null;
function sameCand(a, b) { return a && b && a.centre.distanceTo(b.centre) < 0.01 && Math.abs(a.normal.dot(b.normal)) > 0.999; }
function findCandidate(px, py, shape) {
  const unit = cam.ppu;
  const R = Math.max(1.35 * unit, 70);
  let best = null, bestScore = Infinity, keep = null;
  // only the edges nearest the finger (a giant build seen from far has hundreds in reach)
  const near = [];
  for (const t of world.tiles) {
    t.edges.forEach((e, i) => {
      if (t.bonds[i].length >= MAX_BONDS || (DEAD[t.shape] && DEAD[t.shape].includes(i))) return;
      const m = toScreen(e.mid);
      const dd = Math.hypot(m.x - px, m.y - py);
      if (dd <= R) near.push({ t, i, dd });
    });
  }
  near.sort((a, b) => a.dd - b.dd);
  for (const { t, i } of near.slice(0, 14)) {
    {
      for (const c of edgeCandidates(world, shape, t, i, [], { free: true })) {
        const s = toScreen(c.centre);
        c.dist = Math.hypot(s.x - px, s.y - py);
        const lean = LEANS[shape] && Math.abs(c.normal.y) > 0.05 && Math.abs(c.normal.y) < 0.98;
        // leaning in over the tile it hangs on is how pyramids start: make it the easy pick
        const over = lean && c.centre.distanceTo(t.center) < t.edges[i].mid.distanceTo(t.center) - 0.02;
        c.score = c.dist - 0.5 * unit * c.closures - (over ? 0.3 * unit : lean ? 0.15 * unit : 0) + (c.shared ? 0.25 * unit : 0) + (c.offset ? 0.12 * unit : 0);
        if (c.score < bestScore) { best = c; bestScore = c.score; }
        if (sameCand(c, cand)) keep = c;
      }
    }
  }
  if (keep && keep.score < bestScore + 14) best = keep;
  if (best && best.dist < 1.3 * unit + 26) return best;
  const fp = floorPoint(px, py);
  if (!fp || fp.length() > 40) return null;
  // don't drop a loose floor tile right inside a build
  for (const t of world.tiles) {
    const s = toScreen(t.center);
    if (Math.hypot(s.x - px, s.y - py) < 0.8 * unit) return null;
  }
  return floorCandidate(world, shape, fp);
}

// ---------------- undo ----------------
const undoStack = [];
function snapshot() { return world.serialize(); }
function pushUndo(s) { undoStack.push(s); if (undoStack.length > 60) undoStack.shift(); updateButtons(); }
function undo() {
  if (!undoStack.length) { sfx.nope(); return; }
  if (sim) { sim = null; simState = 'idle'; }
  clearPins();
  world.load(undoStack.pop());
  rebuildMeshes();
  persist();
  sfx.poof();
  updateButtons();
  fitIfNeeded();
  if (held) setTimeout(refreshSpots, 360);
}

// ---------------- drag and drop ----------------
let drag = null, aim = null;
const chip = $('chip');
const tray = $('tray');
function overTray(x, y) {
  const r = tray.getBoundingClientRect();
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}
function startDrag(e, d) {
  sfx.unlock();
  drag = Object.assign({ id: e.pointerId, touch: e.pointerType !== 'mouse', x0: e.clientX, y0: e.clientY, t0: performance.now(), moved: false }, d);
  chip.innerHTML = shapeSVG(drag.shape, drag.color);
  hideHint();
  window.addEventListener('pointermove', onDragMove);
  window.addEventListener('pointerup', onDragEnd);
  window.addEventListener('pointercancel', onDragCancel);
  if (d.kind === 'new') { sfx.pick(); moveChip(e.clientX, e.clientY); chip.classList.add('on'); }
}
function liftTile() {
  const t = drag.tile;
  drag.before = snapshot();
  drag.home = t.m.clone();
  world.remove(t);
  dropMesh(t);
  if (pins.includes(t)) { pins = pins.filter(x => x !== t); updatePins(); }
  tray.classList.add('trash');
  sfx.pick();
  chip.classList.add('on');
}
function moveChip(x, y) {
  const off = drag && drag.touch ? 64 : 0;
  chip.style.transform = `translate(${x}px, ${y - off}px) translate(-50%, -50%)`;
}
function onDragMove(e) {
  if (!drag || e.pointerId !== drag.id) return;
  if (!drag.moved && (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 8 || drag.kind === 'move')) {
    drag.moved = true;
    if (drag.kind === 'move') liftTile();
  }
  if (!drag.moved) return;
  moveChip(e.clientX, e.clientY);
  const x = e.clientX, y = e.clientY - (drag.touch ? 64 : 0);
  // resting the finger in one place turns the tile to its next angle there
  const still = aim && Math.hypot(x - aim.x, y - aim.y) < 14;
  aim = { x, y, over: overTray(e.clientX, e.clientY), fresh: !still, still: still ? aim.still : performance.now(), lock: still ? aim.lock : null };
  tray.classList.toggle('hot', aim.over && drag.kind === 'move');
}
function endListeners() {
  window.removeEventListener('pointermove', onDragMove);
  window.removeEventListener('pointerup', onDragEnd);
  window.removeEventListener('pointercancel', onDragCancel);
}
function finishDrag() {
  endListeners();
  hideRing();
  drag = null; aim = null; cand = null;
  ghost.visible = false;
  chip.classList.remove('on');
  tray.classList.remove('trash', 'hot');
  dirty = true;
  updateButtons();
  maybeHint();
}
function restoreLifted() {
  if (drag && drag.kind === 'move' && drag.moved) {
    const t = world.add(drag.tile.shape, drag.tile.color, drag.home);
    addMesh(t);
  }
}
function onDragCancel(e) {
  if (!drag || e.pointerId !== drag.id) return;
  restoreLifted();
  finishDrag();
}
function onDragEnd(e) {
  if (!drag || e.pointerId !== drag.id) return;
  if (drag.kind === 'move' && !drag.moved) {
    if (poke(drag.tile, drag.point)) { finishDrag(); return; }
    const g = meshes.get(drag.tile);
    if (g) wiggle(g, drag.tile);
    sfx.tick();
    finishDrag();
    return;
  }
  if (drag.kind === 'new' && !drag.moved) { // a tap on a tray tile: pick it up, then tap where it goes
    const sh = drag.shape;
    finishDrag();
    if (held && held.shape === sh) dropHeld(); else holdShape(sh);
    return;
  }
  if (overTray(e.clientX, e.clientY)) {
    if (drag.kind === 'move') { pushUndo(drag.before); sfx.poof(); burst(drag.tile.center, COLORS[drag.tile.color], 10, 1.6); settle(); persist(); }
    finishDrag();
    return;
  }
  if (aim && !aim.lock) cand = findCandidate(aim.x, aim.y, drag.shape);
  if (cand) {
    pushUndo(drag.kind === 'move' ? drag.before : snapshot());
    commit(drag.shape, drag.color, cand);
    if (drag.kind === 'move') { settle(); persist(); }
    finishDrag();
    if (held) refreshSpots();
    return;
  }
  // let go somewhere it can't stick: nothing is lost, it stays in the hand
  // and a tap on one of the glowing spots puts it down
  const sh = drag.shape, wasMove = drag.kind === 'move';
  if (wasMove) { pushUndo(drag.before); settle(); persist(); }
  finishDrag();
  holdShape(sh, true);
}
// ---------------- the tile in the hand: tap a glowing spot to put it there ----------------
// Young children often lose touch in the middle of a drag, so a tile can also
// be picked up with a tap and put down with a second tap.
let held = null, heldTip = 0;
const spotGroup = new THREE.Group();
scene.add(spotGroup);
const spotTex = {};
function spotTexture(c) {
  if (spotTex[c]) return spotTex[c];
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const x = cv.getContext('2d');
  const g = x.createRadialGradient(52, 46, 6, 64, 64, 60);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, COLORS[c]); g.addColorStop(1, COLORS[c]);
  x.globalAlpha = 0.9; x.fillStyle = g;
  x.beginPath(); x.arc(64, 64, 56, 0, Math.PI * 2); x.fill();
  x.globalAlpha = 1; x.lineWidth = 8; x.strokeStyle = '#fff'; x.stroke();
  x.lineCap = 'round'; x.lineWidth = 12;
  x.beginPath(); x.moveTo(64, 38); x.lineTo(64, 90); x.moveTo(38, 64); x.lineTo(90, 64); x.stroke();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return (spotTex[c] = t);
}
let spots = [];
function holdShape(shape, quiet) {
  held = { shape, color };
  sfx.pick();
  updateHeldUI();
  refreshSpots();
  if (!quiet && heldTip < 3) { heldTip++; say($('shapes').querySelector(`[data-shape="${shape}"]`) || $('shapes'), 'עכשיו נוגעים בעיגול שעל השולחן'); }
  else if (quiet) say($('stage'), 'נוגעים בעיגול כדי להניח');
}
function dropHeld() {
  held = null;
  updateHeldUI();
  clearSpots();
}
function updateHeldUI() {
  document.querySelectorAll('#shapes .shape').forEach(b => b.classList.toggle('held', !!held && b.dataset.shape === held.shape));
  document.body.classList.toggle('holding', !!held);
}
function clearSpots() {
  for (const s of spots) { spotGroup.remove(s.sprite); s.sprite.material.dispose(); }
  spots = [];
  dirty = true;
}
// The best way to put the tile on each free edge in view, spaced out so every
// spot is a big target (at least 2 cm for small fingers).
function refreshSpots() {
  clearSpots();
  if (!held) return;
  const shape = held.shape;
  const edges = [];
  for (const t of world.tiles) {
    t.edges.forEach((e, i) => {
      if (t.bonds[i].length >= MAX_BONDS || (DEAD[t.shape] && DEAD[t.shape].includes(i))) return;
      const m = toScreen(e.mid);
      if (m.x < view.fx || m.x > view.fx + view.fw || m.y < view.fy || m.y > view.fy + view.fh) return;
      edges.push({ t, i, d: Math.hypot(m.x - (view.fx + view.fw / 2), m.y - (view.fy + view.fh / 2)) });
    });
  }
  edges.sort((a, b) => a.d - b.d);
  const found = [];
  for (const { t, i } of edges.slice(0, 70)) {
    let best = null, bs = -Infinity;
    for (const c of edgeCandidates(world, shape, t, i, [], { free: true })) {
      if (c.offset || c.flip) continue;
      const upright = Math.abs(c.normal.y) < 0.05 && c.centre.y > t.edges[i].mid.y + 0.2;
      const flatOut = Math.abs(c.normal.y) > 0.99;
      const sc = c.closures * 10 + (upright ? 3 : 0) + (flatOut ? 2 : 0) + (LEANS[shape] && Math.abs(c.normal.y) > 0.05 && Math.abs(c.normal.y) < 0.98 ? 2.5 : 0);
      if (sc > bs) { bs = sc; best = c; }
    }
    if (best) found.push({ c: best, score: bs });
  }
  found.sort((a, b) => b.score - a.score);
  for (const f of found) {
    const sp = toScreen(f.c.centre);
    if (spots.some(o => Math.hypot(o.sx - sp.x, o.sy - sp.y) < 42)) continue;
    const mat = new THREE.SpriteNodeMaterial({ map: spotTexture(held.color), transparent: true, depthTest: false, depthWrite: false });
    const sprite = new THREE.Sprite(mat);
    sprite.position.copy(f.c.centre);
    sprite.renderOrder = 10;
    spotGroup.add(sprite);
    spots.push({ c: f.c, sprite, sx: sp.x, sy: sp.y, ph: Math.random() * 6 });
    if (spots.length >= 40) break;
  }
  sizeSpots(performance.now());
}
function sizeSpots(now) {
  if (!spots.length) return false;
  for (const s of spots) {
    const sp = toScreen(s.c.centre);
    s.sx = sp.x; s.sy = sp.y;
    const px = 44 * (1 + 0.08 * Math.sin(now / 260 + s.ph)); // a gentle heartbeat
    let w = px / cam.ppu;
    if (camera === perspCam) w = px * camera.position.distanceTo(s.c.centre) * 2 * Math.tan(THREE.MathUtils.degToRad(perspCam.fov / 2)) / view.h;
    s.sprite.scale.set(w, w, 1);
  }
  return true;
}
function spotAt(x, y, r = 40) {
  let best = null, bd = r;
  for (const s of spots) { const d = Math.hypot(s.sx - x, s.sy - y); if (d < bd) { bd = d; best = s; } }
  return best;
}
function placeHeld(c) {
  pushUndo(snapshot());
  commit(held.shape, color, c);
  held.color = color;
  refreshSpots();
}
// ---------------- turning a placed tile on its hinge ----------------
// A quick tap on a tile hanging from one edge swings it to its next angle.
function hingeOf(t) {
  if (Math.abs(t.normal.y) > 0.98 && Math.max(...t.verts.map(v => v.y)) < 0.05) return null; // lying on the floor: it's a base, not a flap
  const used = t.bonds.map((l, i) => (l.length ? i : -1)).filter(i => i >= 0);
  if (used.length !== 1) return null;
  const b = t.bonds[used[0]][0];
  return { parent: b.tile, pei: b.edge };
}
function nextAngle(shape, parent, pei, m, exclude) {
  const c0 = worldVertsOf(shape, m);
  const centre = c0.reduce((a, v) => a.add(v), new V3()).multiplyScalar(1 / c0.length);
  const all = edgeCandidates(world, shape, parent, pei, [], { free: true });
  const cur = all.find(c => c.centre.distanceTo(centre) < 0.02);
  const fam = cur ? all.filter(c => c.ej === cur.ej && Math.abs(c.offset - cur.offset) < 1e-6 && c.flip === cur.flip) : all.filter(c => !c.offset && !c.flip);
  if (!fam.length) return null;
  fam.sort((a, b) => a.phi - b.phi);
  const phi = cur ? cur.phi : null;
  const nxt = phi === null ? fam[0] : (fam.find(c => c.phi > phi + 1e-3) || fam[0]);
  return nxt && nxt.centre.distanceTo(centre) > 0.02 ? nxt : null;
}
function worldVertsOf(shape, m) { return SHAPES[shape].map(([x, y]) => new V3(x, y, 0).applyMatrix4(m)); }
function turnTile(t) {
  const h = hingeOf(t);
  if (!h) return false;
  const before = snapshot();
  const old = t.m.clone();
  world.remove(t);
  const nxt = nextAngle(t.shape, h.parent, h.pei, old);
  if (!nxt) { world.add(t.shape, t.color, old); const t2 = world.tiles[world.tiles.length - 1]; meshes.set(t2, meshes.get(t)); meshes.delete(t); meshes.get(t2).userData.tile = t2; world.bondTile(t2); pins = pins.map(x => (x === t ? t2 : x)); for (const [x, el] of pinEls) if (x === t) { pinEls.delete(x); pinEls.set(t2, el); } return false; }
  pushUndo(before);
  dropMesh(t);
  const t2 = world.add(t.shape, t.color, nxt.m);
  addMesh(t2, old);
  pins = pins.map(x => (x === t ? t2 : x));
  for (const [x, el] of pinEls) if (x === t) { pinEls.delete(x); pinEls.set(t2, el); }
  if (!pins.includes(t2)) lastPlaced = t2;
  sfx.snap(world.tiles.length, false);
  buzz(8);
  setTimeout(() => { settle(); persist(); fitIfNeeded(); }, 300);
  if (physicsOn()) setTimeout(physicsWake, 320);
  return true;
}
function commit(shape, c, k) {
  // a simulation running on the build as it was: settle it first, or drop the check
  if (sim && simState === 'live' && !lift) physicsCommit();
  else if (sim && simState === 'verify') { sim = null; simState = 'idle'; if (pinTrial) { pins = pins.filter(x => x !== pinTrial); pinTrial = null; } }
  const swing = Math.sign(k.phi || 0) * Math.min(0.55, Math.abs(k.phi || 0) * 0.5);
  const from = (k.floor || Math.abs(swing) < 0.05)
    ? k.m.clone().premultiply(new THREE.Matrix4().makeTranslation(0, 0.6, 0))
    : placeOnEdge(shape, k.ej, hingeFrame(k.parent, k.ei), k.phi - swing);
  const t = world.add(shape, c, k.m);
  addMesh(t, from);
  lastPlaced = t;
  setTimeout(() => { const g = meshes.get(t); if (g && world.tiles.includes(t)) anims.push({ obj: g, t0: performance.now(), ms: 420, pulse: true, base: t.m.clone(), c: t.center.clone() }); }, 290); // boing
  const bonds = world.bondCount(t);
  const at = k.floor ? t.center : k.parent.edges[k.ei].mid;
  setTimeout(() => {
    sfx.snap(world.tiles.length, bonds > 1);
    burst(at, COLORS[c], bonds > 1 ? 18 : 10);
    buzz(bonds > 1 ? [12, 40, 12] : 10);
    if (world.tiles.includes(t)) glowTile(t, bonds > 1 ? 'lock' : 'snap');
  }, 170);
  const cl = world.cluster(t);
  if (cl.length >= 4 && world.isClosed(cl)) setTimeout(() => celebrate(cl), 320);
  persist();
  setTimeout(fitIfNeeded, 300);
  if (physicsOn()) setTimeout(() => { updatePins(); physicsWake(); }, 300);
  if (held) setTimeout(refreshSpots, 360);
}
// Gravity (easy mode): any group of tiles no longer joined to something on the
// floor drops straight down until it lands, keeping its shape, then sticks.
function settle() {
  if (physicsOn()) { physicsWake(); return; }
  const resting = new Set(); // groups lying on other tiles without a magnet
  for (let guard = 0; guard < 40; guard++) {
    const seen = new Set();
    let lowest = null;
    for (const t of world.tiles) {
      if (seen.has(t)) continue;
      const cl = world.cluster(t);
      cl.forEach(x => seen.add(x));
      if (world.grounded(cl) || cl.some(x => resting.has(x))) continue;
      const y = Math.min(...cl.flatMap(x => x.verts.map(v => v.y)));
      if (!lowest || y < lowest.y) lowest = { cl, y };
    }
    if (!lowest) return;
    const d = world.dropDistance(lowest.cl);
    if (d < 0.005) { lowest.cl.forEach(t => resting.add(t)); continue; }
    const down = new THREE.Matrix4().makeTranslation(0, -d, 0);
    const ms = Math.max(160, Math.sqrt(d) * 260);
    for (const t of lowest.cl) {
      const from = t.m.clone();
      t.m.premultiply(down);
      t.refresh();
      const g = meshes.get(t);
      if (g) animate(g, from, t.m, ms, true);
    }
    for (const t of lowest.cl) world.bondTile(t);
    const cl = lowest.cl;
    setTimeout(() => { sfx.thump(); buzz(14); bounce(cl); }, ms);
  }
}

function celebrate(cl) {
  bounce(cl);
  const c = new V3();
  cl.forEach(t => c.add(t.center));
  c.multiplyScalar(1 / cl.length);
  setTimeout(() => {
    sfx.fanfare();
    buzz([20, 60, 20, 60, 40]);
    const cols = Object.values(COLORS);
    for (let i = 0; i < 6; i++) burst(c.clone().add(new V3(0, 0.3, 0)), cols[i], 14, 3.2, 2.2);
  }, 120);
}

// ---------------- touching the table ----------------
// On a tile, how long the finger stays down decides what happens:
//   quick tap   -> the tile swings to its next angle (or wiggles)
//   hold ~1/3 s -> a ring fills and the tile comes loose: drag it somewhere
//   hold ~1 s   -> a second ring: the whole build is picked up by that spot
//   quick flick -> (real physics) a push in that direction
// A slow drag on a tile, or anywhere on the empty table, turns the view.
const HOLD1 = 330, HOLD2 = 950;
const ringEl = $('ring');
const pts = new Map();
let orbit = null, pinch = null, press = null;
function showRing(x, y, p, stage) {
  ringEl.style.transform = `translate(${x}px, ${y}px)`;
  ringEl.style.setProperty('--p', p);
  ringEl.dataset.stage = stage;
  ringEl.classList.add('on');
}
function hideRing() { ringEl.classList.remove('on'); }
canvas.addEventListener('pointerdown', (e) => {
  sfx.unlock();
  if (drag || lift) return;
  canvas.setPointerCapture(e.pointerId);
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pts.size === 1) {
    orbit = { x0: e.clientX, y0: e.clientY, yaw0: cam.yawGoal, pitch0: cam.pitchGoal, on: false };
    const t = show ? null : pickTile(e.clientX, e.clientY);
    press = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), tile: held ? null : t, point: pickTile.point, onTile: !!t, stage: 0, e };
  }
  if (pts.size === 2) {
    orbit = null; press = null; hideRing();
    const [a, b] = [...pts.values()];
    pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y), p0: cam.ppuGoal, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, g0: cam.goal.clone() };
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (!pts.has(e.pointerId)) return;
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (lift && press && press.id === e.pointerId) { liftMove(e.clientX, e.clientY); return; }
  if (press && press.id === e.pointerId && !orbit?.on) {
    const d = Math.hypot(e.clientX - press.x0, e.clientY - press.y0);
    const dt = performance.now() - press.t0;
    if (press.tile && press.stage >= 1 && d > 10) { // held long enough: the tile comes loose and follows the finger
      const p = press; press = null; orbit = null; hideRing();
      pts.delete(e.pointerId);
      try { canvas.releasePointerCapture(e.pointerId); } catch {}
      startDrag(p.e, { kind: 'move', tile: p.tile, shape: p.tile.shape, color: p.tile.color, point: p.point });
      drag.x0 = e.clientX; drag.y0 = e.clientY;
      onDragMove(e);
      return;
    }
    if (d > 14) {
      if (press.tile && physicsOn() && dt < 250 && d / dt > 0.35) { // a flick
        const p = press; press = null; hideRing();
        poke(p.tile, p.point, { x: (e.clientX - p.x0) / d, y: (e.clientY - p.y0) / d, speed: d / dt });
        orbit = null;
        return;
      }
      press = null; hideRing();
      if (orbit) orbit.on = true;
    }
  }
  if (orbit && (orbit.on || !press)) {
    orbit.on = true;
    cam.yawGoal = cam.yaw = orbit.yaw0 - (e.clientX - orbit.x0) * 0.009;
    if (viewMode() === '3d') cam.pitchGoal = cam.pitch = Math.max(0.12, Math.min(1.45, orbit.pitch0 + (e.clientY - orbit.y0) * 0.006));
    camDirty = true;
  } else if (pinch && pts.size >= 2) {
    const [a, b] = [...pts.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    cam.ppuGoal = Math.max(8, Math.min(Math.min(view.sw, view.sh) / 1.8, pinch.p0 * d / pinch.d0));
    const { x, y } = camAxes(cam.yaw, cam.pitch);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    cam.goal.copy(pinch.g0).addScaledVector(x, -(mx - pinch.mx) / cam.ppu).addScaledVector(y, (my - pinch.my) / cam.ppu);
  }
});
// held fingers grow the rings (called every frame)
function stepPress(now) {
  if (!press || lift) return false;
  const dt = now - press.t0;
  if (!press.tile || dt < 110) return false;
  if (dt < HOLD1) { showRing(press.x0, press.y0, (dt - 110) / (HOLD1 - 110), 1); return true; }
  if (press.stage === 0) { // ring one is full: this tile is ready to move
    press.stage = 1;
    sfx.pick(); buzz(8);
    const g = meshes.get(press.tile);
    if (g) wiggle(g, press.tile, 300, 0.08, 3);
  }
  if (dt < HOLD2) { showRing(press.x0, press.y0, (dt - HOLD1) / (HOLD2 - HOLD1), 2); return true; }
  if (press.stage === 1) { // ring two: pick up the whole build
    press.stage = 2;
    hideRing();
    liftBuild(press.tile, press.point || press.tile.center.clone(), press.x0, press.y0);
    say({ getBoundingClientRect: () => ({ left: press.x0 - 30, top: press.y0 - 90, width: 60, height: 60 }) }, 'מרימים את כל המבנה');
  }
  return true;
}
function endPointer(e) {
  if (!pts.has(e.pointerId)) return;
  pts.delete(e.pointerId);
  const p = press && press.id === e.pointerId ? press : null;
  press = null;
  hideRing();
  if (lift && p) { liftEnd(); orbit = null; return; }
  if (p && !orbit?.on && e.type === 'pointerup') {
    const quick = performance.now() - p.t0 < HOLD1;
    if (held) { // tap-to-place
      const s = spotAt(e.clientX, e.clientY, p.onTile ? 80 : 40);
      if (s) placeHeld(s.c);
      else if (!p.onTile) {
        const fp = floorPoint(e.clientX, e.clientY);
        const c = fp && fp.length() < 40 ? floorCandidate(world, held.shape, fp) : null;
        if (c) placeHeld(c); else sfx.nope();
      }
    } else if (p.tile && quick) {
      if (!turnTile(p.tile)) { const g = meshes.get(p.tile); if (g) wiggle(g, p.tile); sfx.tick(); }
    }
  }
  if (orbit && pts.size === 0) {
    if (orbit.on) {
      const snapped = viewMode() === '3d' ? cam.yawGoal : Math.round(cam.yawGoal / STEP) * STEP; // 3D turns freely
      if (Math.abs(snapped - orbit.yaw0) > 0.01) sfx.tick();
      cam.yawGoal = snapped;
      if (held) setTimeout(refreshSpots, 450);
    }
    orbit = null;
  }
  if (pts.size < 2) pinch = null;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  cam.ppuGoal = Math.max(8, Math.min(Math.min(view.sw, view.sh) / 1.8, cam.ppuGoal * Math.exp(-e.deltaY * 0.0015)));
}, { passive: false });

// ---------------- tray and buttons ----------------
function polyPoints(shape) {
  const V = CORNERS[shape].map(i => SHAPES[shape][i]);
  const xs = V.map(p => p[0]), ys = V.map(p => p[1]);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  const s = ({ L: 86, I: 86, J: 90, S: 70, W: 70, O: 70, F: 70, G: 92, M: 90, A: 70, N: 70, E: 88, K: 84, Q: 78, Y: 92, Fr: 70, V: 76, U3: 92, Aw: 90, PR: 90, PS: 90, PK: 84, PC: 84, PB: 70, PW: 70, PH: 70, PP: 70, PD: 90 }[shape] || 76) / Math.max(w, h);
  const ox = 50 - (w * s) / 2 - Math.min(...xs) * s, oy = 50 + (h * s) / 2 + Math.min(...ys) * s;
  return V.map(([x, y]) => `${(ox + x * s).toFixed(1)},${(oy - y * s).toFixed(1)}`).join(' ');
}
function shapeSVG(shape, c) {
  const col = COLORS[c];
  const extra = shape === 'L' ? '<path d="M50 8v84M8 50h84" stroke="rgba(255,255,255,.55)" stroke-width="3"/>'
    : (shape === 'B' || shape === 'M' || shape === 'G') ? (() => { const n = { B: 2, M: 3, G: 4 }[shape]; let d = ''; for (let k = 1; k < n; k++) { const x = 4 + 92 * k / n; d += `M${x.toFixed(1)} ${50 - 46 / n}v${(92 / n).toFixed(1)}`; } return `<path d="${d}" stroke="rgba(255,255,255,.55)" stroke-width="3"/>`; })()
    : shape === 'C' ? '<circle cx="27" cy="74" r="11" fill="#2d2b33"/><circle cx="73" cy="74" r="11" fill="#2d2b33"/><circle cx="27" cy="74" r="4" fill="#ddd"/><circle cx="73" cy="74" r="4" fill="#ddd"/>'
    : shape === 'W' ? `<path d="M50 15v70M15 50h70" stroke="${col}" stroke-width="7"/>`
    : shape === 'O' ? `<path d="M36 85V52a14 14 0 0 1 28 0v33" fill="#fff" fill-opacity=".85" stroke="${col}" stroke-width="6"/>`
    : shape === 'A' ? `<path d="M29 88V60a21 21 0 0 1 42 0v28z" fill="#fff" stroke="${col}" stroke-width="6"/>`
    : shape === 'N' ? '<path d="M50 20v14M50 44v12M50 66v14" stroke="#fff" stroke-width="5"/>'
    : shape === 'U' ? '<path d="M12 50h14M36 50h12M58 50h12M80 50h8" stroke="#fff" stroke-width="5"/>'
    : shape === 'U3' ? '<path d="M10 50h9M27 50h9M44 50h9M61 50h9M78 50h9" stroke="#fff" stroke-width="5"/>'
    : shape === 'Aw' ? `<path d="M17 72V60a33 33 0 0 1 66 0v12z" fill="#fff" stroke="${col}" stroke-width="6"/><path d="M8 29h84" stroke="#3b3d46" stroke-width="6"/>`
    : shape === 'Fr' ? `<rect x="31" y="31" width="38" height="38" rx="3" fill="#fff" fill-opacity=".9" stroke="${col}" stroke-width="5"/>`
    : shape === 'PR' ? '<path d="M12 50h12M34 50h12M56 50h12M78 50h10" stroke="#fff" stroke-width="5"/>'
    : shape === 'PK' ? '<path d="M50 90A42 42 0 0 1 92 48" fill="none" stroke="#fff" stroke-width="5" stroke-dasharray="9 9" transform="translate(-34 -2)"/>'
    : shape === 'PS' ? `<path d="M6 34h88M6 66h88" stroke="${col}" stroke-width="7"/>`
    : shape === 'PW' ? `<path d="M38 74V48a12 12 0 0 1 24 0v26z" fill="#fff" fill-opacity=".9" stroke="${col}" stroke-width="5"/>`
    : shape === 'PH' ? `<circle cx="50" cy="50" r="17" fill="#fff" stroke="${col}" stroke-width="6"/>`
    : shape === 'PP' ? `<path d="M22 86V18h56v68M22 30h56" fill="none" stroke="${col}" stroke-width="12"/>`
    : shape === 'Y' ? [20, 50, 80].map(x => `<circle cx="${x}" cy="70" r="9" fill="#2d2b33"/><circle cx="${x}" cy="70" r="3.5" fill="#ddd"/>`).join('')
    : '';
  if (shape === 'F') return `<svg viewBox="0 0 100 100" aria-hidden="true"><g fill="${col}" fill-opacity=".9">${[15, 37, 59, 81].map(x => `<path d="M${x - 5} 85V25l5-9 5 9v60z"/>`).join('')}<rect x="10" y="78" width="80" height="8" rx="2"/><rect x="10" y="44" width="80" height="7" rx="2"/></g></svg>`;
  if (shape === 'PP') return `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M24 88V16h52v72" fill="none" stroke="${col}" stroke-width="13" stroke-linejoin="round"/></svg>`;
  if (shape === 'V') return `<svg viewBox="0 0 100 100" aria-hidden="true"><g fill="${col}" fill-opacity=".9">${[15, 37, 59, 81].map(x => `<path d="M${x - 5} 72V44l5-8 5 8v28z"/>`).join('')}<rect x="10" y="66" width="80" height="7" rx="2"/><rect x="10" y="52" width="80" height="6" rx="2"/></g></svg>`;
  const fill = shape === 'N' || shape === 'U' || shape === 'U3' ? '#3b3d46' : col;
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><polygon points="${polyPoints(shape)}" fill="${fill}" fill-opacity="${fill === col ? '.55' : '.9'}" stroke="${col}" stroke-width="7" stroke-linejoin="round"/>${extra}</svg>`;
}
function renderTray() {
  const owned = (sh) => !(settings.mine && inv && inv.enabled) || (inv.shapes[sh] || 0) > 0;
  const groupsShown = SHAPE_GROUPS.map(g => ({ ...g, shapes: g.shapes.filter(owned) })).filter(g => g.shapes.length);
  const grp = groupsShown.find(g => g.id === shapeGroup) || groupsShown[0] || SHAPE_GROUPS[0];
  $('groups').innerHTML = groupsShown.map(g => `<button class="sgrp" data-group="${g.id}" aria-pressed="${g.id === grp.id}">${g.he}</button>`).join('');
  $('shapes').style.setProperty('--sc', COLORS[color]);
  $('shapes').innerHTML = grp.shapes.map(s => `<button class="shape" data-shape="${s}" aria-label="${SHAPE_NAMES[s]}">${shapeSVG(s, color)}<span class="sname">${SHAPE_NAMES[s]}</span></button>`).join('');
  $('colors').innerHTML = Object.keys(COLORS).map(c => `<button class="dot" data-color="${c}" aria-label="${COLOR_NAMES[c]}" aria-pressed="${c === color}" style="--c:${COLORS[c]}"></button>`).join('');
}
renderTray();
$('shapes').addEventListener('pointerdown', (e) => {
  const b = e.target.closest('.shape');
  if (!b || drag) return;
  e.preventDefault();
  startDrag(e, { kind: 'new', shape: b.dataset.shape, color });
});
$('groups').addEventListener('click', (e) => {
  const b = e.target.closest('.sgrp');
  if (!b) return;
  shapeGroup = b.dataset.group;
  renderTray();
  updateHeldUI();
  sfx.unlock(); sfx.tick();
});
$('colors').addEventListener('click', (e) => {
  const b = e.target.closest('.dot');
  if (!b) return;
  color = b.dataset.color;
  renderTray();
  if (held) { held.color = color; updateHeldUI(); refreshSpots(); }
  sfx.unlock(); sfx.tick();
  persist();
});
$('undo').addEventListener('click', () => { sfx.unlock(); undo(); });
$('rotl').addEventListener('click', () => { sfx.unlock(); sfx.tick(); cam.yawGoal -= STEP; });
$('rotr').addEventListener('click', () => { sfx.unlock(); sfx.tick(); cam.yawGoal += STEP; });
$('fit').addEventListener('click', () => { sfx.unlock(); sfx.tick(); fitView(); });

// ---------------- quick view panel: lens, background, light ----------------
const vpanel = $('vpanel');
const BULB = '<svg viewBox="0 0 24 24"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/></svg>';
const LIGHT_OPTS = [[0, 'רך'], [1, BULB + '1'], [2, BULB + '2'], [3, BULB + '3'], [4, BULB + '4']];
function renderViewPanel() {
  const row = (lab, key, opts) => `<div class="vrow"><span class="vlab">${lab}</span>${opts.map(([v, he]) =>
    `<button class="vp" data-k="${key}" data-v="${v}" aria-pressed="${String(settings[key]) === String(v)}"${key === 'lights' && v ? ` aria-label="${v === 1 ? 'זרקור אחד' : v + ' זרקורים'}"` : ''}>${he}</button>`).join('')}</div>`;
  vpanel.innerHTML = row('מבט', 'view', Object.entries(VIEWS).map(([k, v]) => [k, v.he]))
    + row('רקע', 'bg', Object.entries(BACKGROUNDS).map(([k, v]) => [k, v.he]))
    + row('אור', 'lights', LIGHT_OPTS);
}
function openViewPanel(on) {
  vpanel.hidden = !on;
  $('view').setAttribute('aria-expanded', String(on));
  if (on) renderViewPanel();
}
$('view').addEventListener('click', () => { sfx.unlock(); sfx.tick(); openViewPanel(vpanel.hidden); });
vpanel.addEventListener('click', (e) => {
  const b = e.target.closest('.vp');
  if (!b) return;
  sfx.tick();
  const k = b.dataset.k, v = b.dataset.v;
  if (k === 'view') setView(v);
  else if (k === 'bg') { settings.bg = v; applyTheme(); }
  else if (k === 'lights') { settings.lights = +v; applyLights(); }
  saveSettings();
  renderViewPanel();
});
canvas.addEventListener('pointerdown', () => { if (!vpanel.hidden) openViewPanel(false); }, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !vpanel.hidden) openViewPanel(false); });
$('sound').addEventListener('click', () => { muted = !muted; sfx.unlock(); sfx.tick(); music.set(musicWanted); updateButtons(); persist(); });
$('music').addEventListener('click', () => { musicWanted = !musicWanted; music.set(musicWanted); sfx.tick(); updateButtons(); persist(); });
// browsers start sound only after a touch: the music begins with the first one
window.addEventListener('pointerdown', () => { if (musicWanted && !music.on) music.set(true); }, { capture: true, once: true });
function updateButtons() {
  $('undo').disabled = !undoStack.length;
  $('sound').setAttribute('aria-pressed', String(!muted));
  $('sound').innerHTML = (muted ? ICONS.mute : ICONS.sound) + '<span class="lbl">צלילים</span>';
  $('music').setAttribute('aria-pressed', String(musicWanted));
  $('music').innerHTML = (musicWanted ? ICONS.music : ICONS.musicOff) + '<span class="lbl">מוזיקה</span>';
  $('scatter').disabled = !world.tiles.length;
  $('quake').hidden = !settings.physics;
  $('quake').disabled = !world.tiles.length;
}
$('quake').addEventListener('click', () => { sfx.unlock(); quake(); });
const ICONS = {
  sound: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="m16.5 9.5 5 5m0-5-5 5"/></svg>',
  music: '<svg viewBox="0 0 24 24"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>',
  musicOff: '<svg viewBox="0 0 24 24"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/><path d="M3 3l18 18"/></svg>',
};

// hold to scatter
let hold = null;
const scatterBtn = $('scatter');
scatterBtn.addEventListener('pointerdown', (e) => {
  if (!world.tiles.length) return;
  sfx.unlock();
  scatterBtn.setPointerCapture(e.pointerId);
  hold = { t0: performance.now(), id: e.pointerId };
});
function endHold() { if (hold) { hold = null; scatterBtn.style.setProperty('--p', 0); } }
scatterBtn.addEventListener('pointerup', () => {
  if (hold && performance.now() - hold.t0 < 650) { // a quick tap: show that it needs holding
    scatterBtn.classList.remove('shake'); void scatterBtn.offsetWidth; scatterBtn.classList.add('shake'); sfx.tick();
    say(scatterBtn, 'להחזיק כדי לאסוף הכול');
  }
  endHold();
});
scatterBtn.addEventListener('pointercancel', endHold);
function stepHold(now) {
  if (!hold) return;
  const p = Math.min(1, (now - hold.t0) / 650);
  scatterBtn.style.setProperty('--p', p);
  if (p >= 1) { endHold(); collect(); }
}
function trayHome() {
  // where scattered tiles fly home to: the tray, or below the screen in theater mode
  const r = $('shapes').getBoundingClientRect();
  const x = r.width ? r.left + r.width / 2 : view.w / 2;
  const y = r.width ? r.top + r.height / 2 : view.h + 60;
  setRay(x, y);
  const n = camDir(cam.yaw);
  const t = cam.target.clone().sub(ray.ray.origin).dot(n) / ray.ray.direction.dot(n);
  return ray.ray.at(t, new V3());
}
// The toy box: a long press takes the build apart from the top down and
// drops every tile into the box (undo puts it all back).
const UPV = new V3(0, 1, 0);
function boxHome() {
  const r = scatterBtn.getBoundingClientRect();
  if (!r.width) return trayHome();
  setRay(r.left + r.width / 2, r.top + r.height / 2);
  const n = camDir(cam.yaw);
  const t = cam.target.clone().sub(ray.ray.origin).dot(n) / ray.ray.direction.dot(n);
  return ray.ray.at(t, new V3());
}
function gulp() {
  scatterBtn.classList.remove('gulp'); void scatterBtn.offsetWidth; scatterBtn.classList.add('gulp');
  const n = +(scatterBtn.dataset.n || 0) + 1;
  scatterBtn.dataset.n = n;
  scatterBtn.style.setProperty('--n', `"${n}"`);
}
function collect() {
  const list = world.tiles.map(t => ({ t, g: meshes.get(t) })).filter(e => e.g);
  if (!list.length) return;
  pushUndo(snapshot());
  const top = (t) => Math.max(...t.verts.map(v => v.y)) + t.center.y * 0.01;
  list.sort((a, b) => top(b.t) - top(a.t) || b.t.id - a.t.id); // top first, like taking a tower apart
  clearPins();
  meshes.clear();
  world.clear();
  persist();
  updateButtons();
  scatterBtn.dataset.n = 0;
  scatterBtn.classList.add('eating');
  const home = boxHome();
  const gap = Math.min(0.11, 2.4 / list.length);
  list.forEach((e, i) => {
    const p = new V3(), q = new THREE.Quaternion(), sc = new V3();
    e.g.matrix.decompose(p, q, sc);
    flying.push({ collect: true, obj: e.g, p, p0: p.clone(), q, home, age: 0, delay: i * gap, note: i, axis: new V3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), spin: 6 + Math.random() * 6 });
    if (i % 3 === 0) setTimeout(() => burst(e.t.center, COLORS[e.t.color], 5, 1.2, 1), i * gap * 1000);
  });
  sfx.giggle();
  const total = (list.length - 1) * gap + 0.75;
  setTimeout(() => {
    scatterBtn.classList.remove('eating');
    sfx.fanfare();
    const cols = Object.values(COLORS);
    for (let i = 0; i < 4; i++) burst(home, cols[(i * 2) % cols.length], 10, 2.4, 1.5);
    fitView(); maybeHint();
  }, total * 1000 + 150);
}
function scatter(opts = {}) {
  const list = world.tiles.map(t => ({ t, g: meshes.get(t) })).filter(e => e.g);
  if (!list.length) { if (opts.after) opts.after(); return; }
  if (!opts.noUndo) pushUndo(snapshot());
  clearPins();
  const c = new V3();
  list.forEach(e => c.add(e.t.center));
  c.multiplyScalar(1 / list.length);
  meshes.clear();
  world.clear();
  if (!opts.noSave) persist();
  updateButtons();
  // 1. tickle
  list.forEach(e => wiggle(e.g, e.t, 420, 0.16, 9));
  sfx.giggle();
  // 2. pop, then 3. tidy into the toy box
  setTimeout(() => {
    const home = trayHome();
    list.forEach((e, i) => {
      const p = new V3(), q = new THREE.Quaternion(), sc = new V3();
      e.g.matrix.decompose(p, q, sc);
      const out = e.t.center.clone().sub(c).setY(0);
      if (out.lengthSq() < 1e-4) out.set(Math.random() - 0.5, 0, Math.random() - 0.5);
      out.normalize().multiplyScalar(2 + Math.random() * 2.5);
      flying.push({ obj: e.g, p, q, v: out.setY(3 + Math.random() * 3), axis: new V3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), spin: 5 + Math.random() * 8, age: 0, delay: Math.min(0.45, i * 0.03), home, note: i < 12 ? i : -1 });
    });
    sfx.whoosh();
    buzz([30, 40, 30]);
    const cols = Object.values(COLORS);
    for (let i = 0; i < 6; i++) burst(c, cols[i], 12, 3.5, 2);
  }, 430);
  setTimeout(() => { if (opts.after) opts.after(); else { fitView(); maybeHint(); } }, 430 + 1300);
}

// every button squashes and springs back when touched
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest && e.target.closest('.b,.shape,.dot,.sgrp,.vp,.chip,.tog,.pbtn,.card');
  if (!b) return;
  b.classList.remove('boing'); void b.offsetWidth; b.classList.add('boing');
}, true);
document.addEventListener('animationend', (e) => { if (e.animationName === 'boing') e.target.classList.remove('boing'); });
// ---------------- little speech bubbles that explain a gesture ----------------
const bubble = $('bubble');
let bubbleT = 0;
function say(el, text, ms = 2200) {
  const r = el.getBoundingClientRect();
  bubble.textContent = text;
  const bw = Math.min(260, window.innerWidth - 24);
  bubble.style.maxWidth = `${bw}px`;
  const below = r.top + r.height / 2 < window.innerHeight / 2;
  const x = Math.max(12 + bw / 2, Math.min(window.innerWidth - 12 - bw / 2, r.left + r.width / 2));
  bubble.style.left = `${x}px`;
  bubble.style.top = below ? `${r.top + r.height + 10}px` : `${r.top - 10}px`;
  bubble.dataset.side = below ? 'below' : 'above';
  bubble.classList.remove('on'); void bubble.offsetWidth; bubble.classList.add('on');
  clearTimeout(bubbleT);
  bubbleT = setTimeout(() => bubble.classList.remove('on'), ms);
}
// ---------------- first-time hint: a hand drags a square to the table ----------------
const hand = $('hand');
let hintTimer = 0;
function showHint(now) {
  const b = document.querySelector('.shape[data-shape="S"]');
  if (!b || drag) return;
  const r = b.getBoundingClientRect();
  hand.style.setProperty('--x0', `${r.left + r.width / 2}px`);
  hand.style.setProperty('--y0', `${r.top + r.height / 2}px`);
  hand.style.setProperty('--x1', `${view.fx + view.fw / 2}px`);
  hand.style.setProperty('--y1', `${view.fy + view.fh / 2}px`);
  hand.classList.remove('on'); void hand.offsetWidth; hand.classList.add('on');
  if (now) setTimeout(hideHint, 2600);
}
function hideHint() { clearTimeout(hintTimer); hand.classList.remove('on'); }
function maybeHint() { clearTimeout(hintTimer); if (!world.tiles.length) hintTimer = setTimeout(() => showHint(false), 1600); }

// ---------------- install (outside the Claude viewer) ----------------
let installEvt = null;
const framed = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();
const standalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('install').hidden = false; });
if (!framed && !standalone && isIOS) $('install').hidden = false;
$('install').addEventListener('click', async () => {
  if (installEvt) { installEvt.prompt(); try { await installEvt.userChoice; } catch (e) { /* dismissed */ } installEvt = null; $('install').hidden = true; }
  else $('sheet').hidden = false;
});
$('sheet').addEventListener('click', () => { $('sheet').hidden = true; });
if (!framed && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}

// ---------------- mouse: the tile under the pointer, and keys ----------------
// With a mouse the tile under the pointer glows softly; R (or space) swings it
// to its next angle, Delete puts it back in the box.
let hoverT = null, hoverGlow = null, hoverXY = null;
function setHover(t) {
  if (t && !world.tiles.includes(t)) t = null;
  if (hoverT === t) return;
  if (hoverGlow) { const i = glows.indexOf(hoverGlow); if (i >= 0) glows.splice(i, 1); hoverGlow.g.remove(hoverGlow.ov); hoverGlow = null; dirty = true; }
  hoverT = t;
  if (hoverT) hoverGlow = glowTile(hoverT, 'hover') || null;
  canvas.classList.toggle('over', !!hoverT);
}
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || e.buttons || drag || show || lift || held) { if (hoverT) setHover(null); hoverXY = null; return; }
  hoverXY = { x: e.clientX, y: e.clientY };
});
canvas.addEventListener('pointerleave', () => { hoverXY = null; setHover(null); });
canvas.addEventListener('pointerdown', () => { hoverXY = null; setHover(null); });
function removeTile(t) {
  pushUndo(snapshot());
  const at = t.center.clone();
  setHover(null);
  world.remove(t);
  dropMesh(t);
  if (pins.includes(t)) { pins = pins.filter(x => x !== t); updatePins(); }
  burst(at, COLORS[t.color], 8, 1.2);
  sfx.poof();
  settle(); persist(); updateButtons();
}
window.addEventListener('keydown', (e) => {
  if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (e.metaKey || e.ctrlKey) { if ((e.key === 'z' || e.key === 'Z') && !show) { e.preventDefault(); undo(); } return; }
  if (e.key === 'ArrowLeft') cam.yawGoal -= STEP;
  else if (e.key === 'ArrowRight') cam.yawGoal += STEP;
  else if ((e.key === 'z' || e.key === 'Z') && !e.altKey && !show) undo();
  else if (e.key === 'Escape' && drag) { restoreLifted(); finishDrag(); }
  else if ((e.key === 'r' || e.key === 'R' || e.key === ' ') && hoverT && !show) { e.preventDefault(); const t = hoverT; setHover(null); if (!turnTile(t)) sfx.tick(); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && hoverT && !show) { e.preventDefault(); removeTile(hoverT); }
  else if ((e.key === 'f' || e.key === 'F') && !show) $('fit').click();
  else if ((e.key === 'm' || e.key === 'M') && !show) $('magic').click();
});

// ---------------- layout changes: rotation, resize, theme ----------------
// Three layouts: a phone (short side under 600px), a tablet (touch), and a
// desktop (a mouse with a big window). ?ui=phone|tablet|desktop forces one.
function applyDevice() {
  const forced = new URLSearchParams(location.search).get('ui');
  const fine = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const w = window.innerWidth, h = window.innerHeight;
  const dev = ['phone', 'tablet', 'desktop'].includes(forced) ? forced : (fine && w >= 1024 && h >= 600) ? 'desktop' : Math.min(w, h) < 600 ? 'phone' : 'tablet';
  const root = document.documentElement;
  const changed = root.dataset.device !== dev;
  root.dataset.device = dev;
  root.dataset.orient = w / h >= 1.2 ? 'landscape' : 'portrait';
  if (changed) for (const b of document.querySelectorAll('.b[aria-label]')) { if (dev === 'desktop') b.title = b.getAttribute('aria-label') + (KEYS[b.id] ? ` (${KEYS[b.id]})` : ''); else b.removeAttribute('title'); }
}
const KEYS = { undo: 'Z', rotl: '←', rotr: '→', fit: 'F', magic: 'M' };
applyDevice();
let resizeQueued = false;
function onResize() {
  if (resizeQueued) return;
  resizeQueued = true;
  requestAnimationFrame(() => {
    resizeQueued = false;
    if (drag) { restoreLifted(); finishDrag(); }
    applyDevice();
    measure();
    fitView();
    camDirty = true;
    dirty = true;
  });
}
window.addEventListener('resize', onResize);
new ResizeObserver(onResize).observe($('stage'));
if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });

// ---------------- main loop ----------------
let dirty = true, last = performance.now(), slow = 0, rendered = 0, lightTick = 0, lightTiles = -1;
let gpuBusy = false;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const camMoved = stepCamera(dt);
  let active = camMoved;
  stepHold(now);
  active = stepPress(now) || active;
  if (spots.length) { sizeSpots(now); active = true; }
  if (drag && drag.moved && aim) {
    if (aim.over) { cand = null; aim.lock = null; hideRing(); }
    else if (aim.lock) cand = aim.lock;
    else if (aim.fresh || camMoved) {
      aim.fresh = false;
      const next = findCandidate(aim.x, aim.y, drag.shape);
      if (next && !sameCand(next, cand)) sfx.tick();
      cand = next;
    }
    // a finger resting on a spot turns the tile there, one angle after another
    if (cand && !cand.floor && !aim.over) {
      const held = now - aim.still;
      if (held > 250) showRing(aim.x, aim.y + (drag.touch ? 64 : 0), Math.min(1, (held - 250) / 550), 3);
      if (held > 800) {
        const nxt = nextAngle(drag.shape, cand.parent, cand.ei, cand.m);
        if (nxt) { aim.lock = Object.assign(nxt, { parent: cand.parent, ei: cand.ei }); cand = aim.lock; sfx.tick(); buzz(6); }
        aim.still = now;
      }
    } else if (!press) hideRing();
    if (cand) {
      setGhost(drag.shape, drag.color);
      ghost.matrix.copy(cand.m);
      ghost.matrixWorldNeedsUpdate = true;
      ghost.visible = true;
      ghostFace.opacity = 0.32 + 0.16 * Math.sin(now / 160);
      ghostFrame.opacity = 0.62 + 0.3 * Math.sin(now / 160);
      chip.classList.add('dim');
    } else { ghost.visible = false; chip.classList.remove('dim'); }
    active = true;
  }
  active = stepAnims(now) || active;
  if (hoverXY) { setHover(pickTile(hoverXY.x, hoverXY.y)); hoverXY = null; }
  active = stepGlows(now) || active;
  if (pinEls.size) placePins();
  active = stepSparks(dt) || active;
  active = stepFlying(dt) || active;
  active = stepFlights(now) || active;
  active = stepShow(now) || active;
  active = stepPhysics(dt) || active;
  // On WebGPU nothing makes the page wait for the GPU, so a slow GPU would pile
  // up frames and lag behind the finger: keep one frame in flight at a time.
  if ((dirty || active) && !gpuBusy) {
    // spotlights follow the build as it grows (and during a show)
    if (lightCount() && (++lightTick % 20 === 0 || world.tiles.length !== lightTiles)) { lightTiles = world.tiles.length; placeLights(); }
    renderer.render(scene, camera);
    dirty = false;
    const dev = renderer.backend.device;
    if (dev) {
      gpuBusy = true;
      const t0 = performance.now();
      dev.queue.onSubmittedWorkDone().then(() => { gpuBusy = false; if (performance.now() - t0 > 24) slow++; }, () => { gpuBusy = false; });
    }
    // adaptive resolution: step down when frames (or the GPU) run long
    rendered++;
    if (dt > 0.024) slow++;
    if (rendered >= 60) {
      if (slow > 30 && dpr > 1) { dpr = Math.max(1, dpr - 0.25); renderer.setPixelRatio(dpr); measure(); }
      rendered = 0; slow = 0;
    }
  }
  requestAnimationFrame(frame);
}

// ---------------- voice (device Hebrew voice, if there is one) ----------------
// No voice: the game speaks with sounds and pictures, never a talking narrator.

// ---------------- Watch Magic: shows that build themselves ----------------
let show = null;
const flights = [];
// The show and the guide play a library entry; when colours are free, the
// build is repainted with the colours you own.
function resolvedFor(e) {
  const res = resolveEntry(e);
  if (!inv.enabled || inv.colorsRequired) return res;
  const specs = recolor(inv, res.tiles.map(t => ({ s: t.shape, c: t.color, m: t.m })));
  return { ...res, tiles: res.tiles.map((t, i) => ({ ...t, color: specs[i].c })) };
}
const LEVEL = { 1: '#36c95a', 2: '#2f8bff', 3: '#a45bff', 4: '#ff9a1f', 5: '#e8b100' };
const easeIO = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

function setTheater(on) {
  document.body.classList.toggle('theater', on);
  $('showbar').classList.remove('on');
  measure();
  fitView();
  camDirty = true;
}
function startShow(id, mode = 'build') {
  hideSheet();
  hidePanel();
  clearPins();
  if (drag) { restoreLifted(); finishDrag(); }
  const r = typeof id === 'string' ? entryById(id) : id;
  if (!r) { sfx.nope(); return; }
  let res;
  try { res = resolvedFor(r); } catch (e) { console.error(e); sfx.nope(); return; }
  sfx.unlock();
  hideHint();
  const saved = show ? show.saved : snapshot();
  cancelFlights();
  $('guidebar').classList.remove('on');
  const begin = () => {
    show = { r, res, saved, i: 0, next: performance.now() + 450, phase: mode, mode, inflight: 0, pts: res.world.tiles.flatMap(t => t.verts) };
    setTheater(true);
    if (mode === 'guide') startGuide();
  };
  if (show) show.phase = 'switching';
  if (world.tiles.length) scatter({ noUndo: true, noSave: true, after: begin });
  else begin();
}
function cancelFlights() {
  for (const f of flights) scene.remove(f.g);
  flights.length = 0;
}
function launchTile(tt, i) {
  const g = buildMesh(tt.shape, tt.color);
  scene.add(g);
  const p1 = new V3(), q1 = new THREE.Quaternion(), sc = new V3();
  tt.m.decompose(p1, q1, sc);
  const ang = Math.random() * Math.PI * 2, R = 5 + Math.random() * 2;
  const p0 = cam.target.clone().add(new V3(Math.cos(ang) * R, 3 + Math.random() * 2.5, Math.sin(ang) * R));
  const ctrl = p0.clone().lerp(p1, 0.5);
  ctrl.y = Math.max(p0.y, p1.y) + 1.5 + Math.random() * 1.5;
  const q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3));
  flights.push({ g, tt, i, p0, p1, ctrl, q0, q1, t0: performance.now(), dur: 520 + Math.random() * 180, axis: new V3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), spins: (1 + Math.random()) * Math.PI * 2 });
  show.inflight++;
}
function stepFlights(now) {
  if (!flights.length) return false;
  for (let k = flights.length - 1; k >= 0; k--) {
    const f = flights[k];
    const u = Math.min(1, (now - f.t0) / f.dur);
    const e = 1 - (1 - u) ** 3;
    const a = f.p0.clone().lerp(f.ctrl, e), b = f.ctrl.clone().lerp(f.p1, e);
    const pos = a.lerp(b, e);
    const q = f.q0.clone().slerp(f.q1, easeIO(u));
    q.premultiply(new THREE.Quaternion().setFromAxisAngle(f.axis, f.spins * (1 - e)));
    f.g.matrix.compose(pos, q, new V3(1, 1, 1));
    f.g.matrixWorldNeedsUpdate = true;
    if (u >= 1) { flights.splice(k, 1); land(f); }
  }
  return true;
}
function land(f) {
  if (!show) { scene.remove(f.g); return; }
  const t = world.add(f.tt.shape, f.tt.color, f.tt.m);
  f.g.matrix.copy(t.m);
  f.g.userData.tile = t;
  meshes.set(t, f.g);
  anims.push({ obj: f.g, t0: performance.now(), ms: 260, pulse: true, base: t.m.clone(), c: t.center.clone() });
  const bonds = world.bondCount(t);
  sfx.snap(f.i, bonds > 1);
  burst(f.tt.seam, COLORS[f.tt.color], bonds > 1 ? 14 : 9);
  buzz(8);
  show.inflight--;
}
function stepShow(now) {
  if (!show || show.phase !== 'build') return false;
  const n = show.res.tiles.length;
  if (show.i < n && now >= show.next) {
    launchTile(show.res.tiles[show.i], show.i);
    show.i++;
    const base = Math.max(28, Math.min(320, 16000 / n)); // big builds fly in faster
    show.next = now + base - base * 0.55 * (show.i / Math.max(1, n - 1));
  }
  if (show.i >= n && show.inflight === 0) { show.phase = 'finale'; setTimeout(finale, 250); }
  return true;
}
// Victory dances for the generated families. Each one uses the build's own colours.
function familyFinale(r, c, done, about, M4) {
  const tiles = world.tiles;
  const cols = [...new Set(tiles.map(t => t.color))].map(k => COLORS[k]);
  const pickCol = () => cols[Math.floor(Math.random() * cols.length)] || COLORS.yellow;
  const top = Math.max(...tiles.flatMap(t => t.verts.map(v => v.y)));
  const finish = () => { bounce(tiles); done(); };
  const bump = (x) => (x > 0 && x < 1 ? Math.sin(Math.PI * x) : 0);
  const doors = tiles.filter(t => t.shape === 'O');
  const doorPart = (t, tile, amt) => {
    // a door swings open on its hinge side and closes again
    const a = tile.verts[0], b = tile.verts[3];
    return about(a, M4().makeRotationAxis(b.clone().sub(a).normalize(), -amt));
  };
  if (r.finale === 'tower') {
    widenUp(top * 0.35 + 2);
    sfx.fanfare();
    const axis = new V3(1, 0, -1).normalize();
    const base = new V3(c.x, 0, c.z);
    for (let k = 0; k < 7; k++) setTimeout(() => { if (!show) return; burst(new V3(c.x + (Math.random() - 0.5) * 2, top + 1.5 + Math.random() * 2, c.z + (Math.random() - 0.5) * 2), pickCol(), 26, 3.4, 1.5); sfx.pop(); }, 250 + k * 420);
    clusterAnim(3400, (t) => about(base, M4().makeRotationAxis(axis, Math.min(0.08, 1.2 / (top + 4)) * Math.sin(t * Math.PI * 5) * (1 - t))), finish);
  } else if (r.finale === 'pyramid') {
    // a wave of light climbs the pyramid, then the tip sparkles like the sun
    sfx.fanfare();
    setTimeout(() => { if (show) for (let k = 0; k < 5; k++) burst(new V3(c.x, top + 0.2, c.z), k % 2 ? '#ffd21f' : '#ff9a1f', 20, 3, 2.5); }, 1900);
    clusterAnim(2600, () => M4(), finish, tiles, (t, tile) => M4().makeTranslation(0, 0.3 * bump(t * 1.8 - (tile.center.y / Math.max(1, top)) * 0.8), 0));
  } else if (r.finale === 'castle') {
    sfx.fanfare();
    const towers = tiles.filter(t => t.shape === 'I');
    const tips = towers.map(t => t.verts.reduce((m, v) => (v.y > m.y ? v : m)));
    for (let k = 0; k < 8; k++) setTimeout(() => { if (!show || !tips.length) return; const tp = tips[k % tips.length]; burst(tp.clone().add(new V3(0, 1.2, 0)), pickCol(), 24, 3, 1.6); }, 300 + k * 330);
    widenUp(2);
    clusterAnim(3200, () => M4(), finish, tiles, (t, tile) => (doors.includes(tile) ? doorPart(t, tile, 1.8 * bump(t)) : null));
  } else if (r.finale === 'house') {
    const wins = tiles.filter(t => t.shape === 'W');
    sfx.giggle();
    for (let k = 0; k < 6; k++) setTimeout(() => { if (!show) return; wins.forEach(w => burst(w.center, '#ffe066', 4, 0.6, 0.4)); }, 300 + k * 380);
    setTimeout(() => { if (show) for (let k = 0; k < 3; k++) burst(new V3(c.x, top + 0.3, c.z), '#ffffff', 10, 0.8, 2); }, 1200);
    clusterAnim(2800, () => M4(), finish, tiles, (t, tile) => (doors.includes(tile) ? doorPart(t, tile, 1.6 * bump(t)) : null));
  } else if (r.finale === 'roll') {
    // the ball hops, spins in the air and lands with a rainbow splash
    const axis = new V3(0.4, 1, 0.3).normalize();
    const ctr = c.clone();
    sfx.whoosh();
    setTimeout(() => { if (show) { sfx.thump(); for (let k = 0; k < 6; k++) burst(new V3(c.x, 0.1, c.z), pickCol(), 12, 2.6, 1); } }, 1500);
    widenUp(2.2);
    clusterAnim(2200, (t) => {
      const h = 2.2 * bump(Math.min(1, t / 0.68)) + 0.35 * bump((t - 0.68) / 0.32);
      return M4().makeTranslation(0, h, 0).multiply(about(ctr, M4().makeRotationAxis(axis, easeIO(Math.min(1, t / 0.68)) * Math.PI * 2)));
    }, finish);
  } else {
    // city: a ripple runs out from the middle, then fireworks over the rooftops
    let R = 0;
    tiles.forEach(t => { R = Math.max(R, Math.hypot(t.center.x - c.x, t.center.z - c.z)); });
    sfx.fanfare();
    for (let k = 0; k < 10; k++) setTimeout(() => { if (show) burst(new V3(c.x + (Math.random() - 0.5) * R * 1.6, top + 1 + Math.random() * 2, c.z + (Math.random() - 0.5) * R * 1.6), pickCol(), 22, 3, 1.4); }, 600 + k * 300);
    widenUp(2.5);
    clusterAnim(3600, () => M4(), finish, tiles, (t, tile) => M4().makeTranslation(0, 0.45 * bump(t * 2 - Math.hypot(tile.center.x - c.x, tile.center.z - c.z) / Math.max(1, R)), 0));
  }
}
// A ball rolls down the zig-zag ramps of the marble tower and out onto the floor.
const ballGeo = new THREE.SphereGeometry(0.22, 20, 14);
const ballMat = new THREE.MeshStandardNodeMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.1 });
function marbleRun(done) {
  const ramps = world.tiles.filter(t => (t.shape === 'B' || t.shape === 'PS') && Math.abs(t.normal.y) < 0.99).sort((a, b) => b.center.y - a.center.y);
  if (!ramps.length) { done(); return; }
  const pts = [];
  ramps.forEach((t, k) => {
    // the two short ends of the ramp, high then low, lifted by the ball's radius
    const ends = t.edges.filter(e => Math.abs(e.len - 1) < 0.01 && Math.abs(e.a.y - e.b.y) < 0.01).map(e => e.mid.clone());
    ends.sort((a, b) => b.y - a.y);
    const lift = t.normal.clone().multiplyScalar(Math.sign(t.normal.y) * 0.24);
    const hi = ends[0].clone().add(lift), lo = ends[ends.length - 1].clone().add(lift);
    if (k === 0) pts.push(hi.clone().add(new V3(0, 0.9, 0)));
    pts.push(hi, lo);
  });
  const last = pts[pts.length - 1];
  pts.push(new V3(last.x, 0.22, last.z), new V3(last.x, 0.22, last.z + 3));
  const lens = pts.slice(1).map((p, i) => p.distanceTo(pts[i]));
  const total = lens.reduce((a, b) => a + b, 0);
  const ball = new THREE.Mesh(ballGeo, ballMat);
  ball.castShadow = true;
  scene.add(ball);
  const ms = 4200;
  const t0 = performance.now();
  let seg = -1;
  const step = () => {
    if (!show) { scene.remove(ball); return; }
    const t = Math.min(1, (performance.now() - t0) / ms);
    let d = total * (t * t * 0.35 + t * 0.65), i = 0; // speeds up as it goes down
    while (i < lens.length - 1 && d > lens[i]) { d -= lens[i]; i++; }
    if (i !== seg) { seg = i; sfx.snap(i, false); }
    ball.position.copy(pts[i]).lerp(pts[i + 1], Math.min(1, d / lens[i]));
    ball.rotation.z -= 0.25;
    dirty = true;
    if (t < 1) requestAnimationFrame(step);
    else { sfx.thump(); burst(ball.position, '#ffffff', 10, 1.4); setTimeout(() => { scene.remove(ball); dirty = true; bounce(world.tiles); done(); }, 500); }
  };
  sfx.tick();
  requestAnimationFrame(step);
}
// The little car drives up the ramp, over the bridge and down the other side.
// The car drives along its lane, following whichever road surface (deck or
// ramp) carries on from the height it is at: up one floor, up another, down.
function bridgeDrive(r, done) {
  const car = world.cluster(world.tiles[r.car]);
  const roads = world.tiles.filter(t => ['N', 'U', 'U3', 'PR', 'PK'].includes(t.shape));
  if (!car.length || !roads.length) { done(); return; }
  const z = car.reduce((a, t) => a + t.center.z, 0) / car.length;
  const surf = (x) => { // every road height under (x, z)
    const ys = [];
    for (const t of roads) {
      const V = t.verts;
      let inside = false;
      for (let i = 0, j = V.length - 1; i < V.length; j = i++) {
        if ((V[i].z > z) !== (V[j].z > z) && x < (V[j].x - V[i].x) * (z - V[i].z) / (V[j].z - V[i].z) + V[i].x) inside = !inside;
      }
      if (!inside || Math.abs(t.normal.y) < 0.2) continue;
      const n = t.normal, p = t.center;
      ys.push(p.y - (n.x * (x - p.x) + n.z * (z - p.z)) / n.y);
    }
    return ys;
  };
  const x0 = Math.min(...roads.flatMap(t => t.verts.map(v => v.x))), x1 = Math.max(...roads.flatMap(t => t.verts.map(v => v.x)));
  const cx = car.reduce((a, t) => a + t.center.x, 0) / car.length;
  const start = cx, end = x1 + 2.2;
  const path = [];
  let y = 0;
  for (let x = Math.min(start, x0 - 1); x <= end + 0.05; x += 0.05) {
    const ys = surf(x).filter(h => Math.abs(h - y) < 0.3);
    y = ys.length ? ys.reduce((a, h) => (Math.abs(h - y) < Math.abs(a - y) ? h : a)) : (surf(x).length ? y : 0);
    path.push({ x, y });
  }
  const at = (x) => {
    const i = Math.max(0, Math.min(path.length - 2, Math.floor((x - path[0].x) / 0.05)));
    const a = path[i], b = path[i + 1], f = Math.max(0, Math.min(1, (x - a.x) / 0.05));
    return { y: a.y + (b.y - a.y) * f, slope: Math.atan2(path[Math.min(path.length - 1, i + 4)].y - path[Math.max(0, i - 4)].y, 0.4) };
  };
  const wheels = car.filter(t => WHEELED[t.shape]).flatMap(t => (meshes.get(t)?.userData.wheels || []));
  const pivot = new V3(cx, 0, z);
  const ms = Math.max(4400, (end - start) * 330);
  sfx.whoosh();
  setTimeout(() => sfx.giggle(), ms * 0.4);
  clusterAnim(ms, (t) => {
    const x = start + (end - start) * easeIO(t);
    const p = at(x);
    wheels.forEach(w => { w.rotation.y = -(x - start) / 0.2; });
    return M4().makeTranslation(x - start, p.y, 0).multiply(about(pivot, M4().makeRotationZ(p.slope)));
  }, () => { bounce(car); done(); }, car);
  widenUp(1);
}
// The flat fan rises by its tip: the triangles swing up, click shut into a
// spike standing on three corners, and then it takes off.
function foldUp(r, done) {
  const to = r.fold();
  const list = world.tiles.slice(0, to.length).map((t, i) => ({ t, to: to[i] }));
  sfx.whoosh();
  for (const e of list) { const g = meshes.get(e.t); if (g) animate(g, e.t.m.clone(), e.to, 1500); }
  setTimeout(() => {
    for (const e of list) { e.t.m.copy(e.to); e.t.refresh(); }
    for (const e of list) world.bondTile(e.t);
    const tip = list[0].t.verts.reduce((a, v) => (v.y > a.y ? v : a));
    sfx.snap(6, true); buzz([12, 40, 12]);
    burst(tip, COLORS.yellow, 18, 2);
    bounce(world.tiles);
    show.pts = world.tiles.flatMap(t => t.verts);
    fitView();
    setTimeout(() => {
      const part = world.tiles, H = 14;
      const pc = new V3(); part.forEach(t => pc.add(t.center)); pc.multiplyScalar(1 / part.length);
      sfx.whoosh(); setTimeout(() => sfx.thump(), 2350);
      clusterAnim(2600, (t) => {
        let yy;
        if (t < 0.4) { yy = H * (t / 0.4) ** 2; burst(new V3(pc.x, yy, pc.z), Math.random() < 0.5 ? COLORS.orange : COLORS.yellow, 3, 1.4, -1); }
        else if (t < 0.55) yy = H;
        else yy = H * (1 - (t - 0.55) / 0.45) ** 3;
        return M4().makeTranslation(0, yy, 0);
      }, () => { bounce(part); done(); }, part);
    }, 900);
  }, 1550);
}
function M4() { return new THREE.Matrix4(); }
function about(p, R) { return new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(R).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z)); }

// make room above the build for fireworks
function widenUp(h) {
  if (!show) return;
  const base = world.tiles.flatMap(t => t.verts);
  const topY = Math.max(...base.map(v => v.y));
  const c = base.reduce((a, v) => a.add(v), new V3()).multiplyScalar(1 / base.length);
  show.pts = base.concat([new V3(c.x, topY + h, c.z)]);
  show.wide = true;
  fitView();
}

function finale() {
  if (!show || show.phase !== 'finale') return;
  const r = show.r;
  const tiles = world.tiles;
  const c = new V3();
  tiles.forEach(t => c.add(t.center));
  c.multiplyScalar(1 / tiles.length);
  const done = () => {
    if (!show || show.phase !== 'finale') return;
    show.phase = 'done';
    if (show.wide) { show.wide = false; show.pts = show.res.world.tiles.flatMap(t => t.verts); fitView(); }
    $('showbar').classList.add('on');
    cam.yawGoal += 2 * STEP; // a quarter turn keeps the view isometric
  };
  sfx.fanfare();
  buzz([20, 60, 20, 60, 40]);
  const cols = Object.values(COLORS);
  for (let i = 0; i < 6; i++) burst(c.clone().add(new V3(0, 0.3, 0)), cols[i], 14, 3.2, 2.2);
  const M4 = () => new THREE.Matrix4();
  const about = (p, R) => M4().makeTranslation(p.x, p.y, p.z).multiply(R).multiply(M4().makeTranslation(-p.x, -p.y, -p.z));
  // parts that move on their own: rotors and sails spin, wings flap
  const parts = [];
  const ramp = (t) => t - Math.sin(2 * Math.PI * t) / (2 * Math.PI); // 0..1, starts and stops gently
  for (const sp of r.spin || []) {
    const piv = world.tiles[sp.about].center.clone();
    const ax = new V3(...sp.axis).normalize();
    parts.push({ set: new Set(sp.tiles.map(i => world.tiles[i])), f: (t) => about(piv, M4().makeRotationAxis(ax, sp.turns * 2 * Math.PI * ramp(t))) });
  }
  const front = new V3(0, 0, 1).applyAxisAngle(new V3(0, 1, 0), (r.turn || 0) * Math.PI / 180);
  for (const fl of r.flap || []) {
    const rt = show.res.tiles[fl.hinge];
    const e = world.tiles[rt.parent].edges[rt.ei];
    const o = world.tiles[fl.hinge].center.clone().sub(e.mid).normalize();
    const ax = e.b.clone().sub(e.a).normalize();
    // pick the turning direction so both wings lift (or, on an upright hinge, both swing forward)
    const moved = o.clone().applyAxisAngle(ax, 0.1).sub(o);
    if ((Math.abs(ax.y) < 0.9 ? moved.y : moved.dot(front)) < 0) ax.negate();
    const amp = THREE.MathUtils.degToRad(fl.amp || 42);
    parts.push({ set: new Set(fl.tiles.map(i => world.tiles[i])), f: (t) => about(e.mid, M4().makeRotationAxis(ax, amp * Math.sin(t * Math.PI * 2 * (fl.beats || 7)) * Math.min(1, t * 10, (1 - t) * 10))) });
  }
  if (r.spinAll) { // the whole thing turns round its middle tile (a carousel)
    const piv = world.tiles[0].center.clone();
    parts.push({ set: new Set(world.tiles), f: (t) => about(piv, M4().makeRotationY(r.spinAll.turns * 2 * Math.PI * ramp(t))) });
  }
  const part = parts.length ? (t, tile) => { const p = parts.find(q => q.set.has(tile)); return p ? p.f(t) : null; } : null;
  // pull the camera back so a flight stays on screen
  const widen = (move) => {
    const base = world.tiles.flatMap(t => t.verts);
    show.pts = base.concat(move(base));
    show.wide = true;
    fitView();
  };
  if (r.finale === 'parts') {
    // the build stays put while its parts turn (windmill sails, crane jib)
    const n = Math.round((r.ms || 4000) / 600);
    for (let k = 0; k < n; k++) setTimeout(() => sfx.tick(), 300 + k * 600);
    clusterAnim(r.ms || 4000, () => M4(), () => { bounce(world.tiles); done(); }, world.tiles, part);
  } else if (r.finale === 'heli') {
    // rotor spins up, lift off, hover with a little turn, land, rotor winds down
    const ms = 5200, H = 3.2;
    widen(vs => vs.map(v => v.clone().add(new V3(0, H + 0.3, 0))));
    for (let k = 0; k < 7; k++) setTimeout(() => sfx.chop(8), 200 + k * 700);
    clusterAnim(ms, (t) => {
      const up = t < 0.25 ? 0 : t < 0.45 ? easeIO((t - 0.25) / 0.2) : t < 0.72 ? 1 : t < 0.92 ? 1 - easeIO((t - 0.72) / 0.2) : 0;
      const y = H * up + (up === 1 ? 0.18 * Math.sin((t - 0.45) * Math.PI * 8) : 0);
      if (t > 0.2 && t < 0.3 && Math.random() < 0.6) burst(new V3(c.x + (Math.random() - 0.5) * 3, 0.05, c.z + (Math.random() - 0.5) * 3), '#d8cbb4', 2, 1.6, 0.4);
      const yaw = up * 0.5 * Math.sin(Math.min(1, Math.max(0, (t - 0.45) / 0.27)) * Math.PI);
      return M4().makeTranslation(0, y, 0).multiply(about(c, M4().makeRotationY(yaw)));
    }, () => { bounce(world.tiles); done(); }, world.tiles, part);
  } else if (r.finale === 'sail') {
    // sail ahead over the waves and back, rocking
    sfx.splash();
    setTimeout(() => sfx.splash(), 1400);
    setTimeout(() => sfx.splash(), 2800);
    const keel = new V3(c.x, 0, c.z);
    clusterAnim(4200, (t) => {
      const x = 2.4 * Math.sin(Math.PI * easeIO(t));
      const roll = 0.16 * Math.sin(t * Math.PI * 6) * Math.sin(Math.PI * t);
      const bob = 0.12 * Math.abs(Math.sin(t * Math.PI * 8)) * Math.sin(Math.PI * t);
      if (Math.random() < 0.35) burst(new V3(c.x + x + 2, 0.05, c.z + (Math.random() < 0.5 ? 0.8 : -0.8)), Math.random() < 0.5 ? '#7cc7ff' : '#ffffff', 2, 1.2, 1.4);
      return M4().makeTranslation(x, bob, 0).multiply(about(keel, M4().makeRotationX(roll)));
    }, () => { bounce(world.tiles); done(); }, world.tiles, part);
  } else if (r.finale === 'walk' || r.finale === 'swim') {
    // the dog trots ahead and back wagging its tail; the fish swims with a wiggle
    const fwd = new V3(1, 0, 0);
    const swim = r.finale === 'swim';
    if (!swim) { sfx.giggle(); setTimeout(() => sfx.giggle(), 1500); }
    clusterAnim(3400, (t) => {
      const x = 1.8 * Math.sin(Math.PI * easeIO(t));
      const hop = swim ? 0.15 * Math.sin(t * Math.PI * 4) : 0.3 * Math.abs(Math.sin(t * Math.PI * 8)) * Math.sin(Math.PI * t);
      const yaw = swim ? 0.25 * Math.sin(t * Math.PI * 10) * Math.sin(Math.PI * t) : 0;
      if (swim && Math.random() < 0.25) burst(c.clone().add(new V3(x + 1.5, 0.8, 0)), '#bfe6ff', 2, 0.5, 1.5);
      return M4().makeTranslation(fwd.x * x, hop, 0).multiply(about(c, M4().makeRotationY(yaw)));
    }, () => { bounce(world.tiles); done(); }, world.tiles, part);
  } else if (r.finale === 'marble') {
    marbleRun(done);
  } else if (r.finale === 'bridge') {
    bridgeDrive(r, done);
  } else if (r.finale === 'fold') {
    foldUp(r, done);
  } else if (['tower', 'pyramid', 'castle', 'house', 'roll', 'city'].includes(r.finale)) {
    familyFinale(r, c, done, about, M4);
  } else if (r.finale === 'spin') {
    clusterAnim(1500, (t) => about(c, M4().makeRotationY(easeIO(t) * Math.PI * 2)), done);
  } else if (r.finale === 'launch') {
    const part = r.launch !== undefined ? world.cluster(world.tiles[r.launch]) : world.tiles;
    const pc = new V3();
    part.forEach(t => pc.add(t.center));
    pc.multiplyScalar(1 / part.length);
    const H = 16;
    sfx.whoosh();
    setTimeout(() => sfx.thump(), 2350);
    clusterAnim(2600, (t) => {
      let y;
      if (t < 0.4) { y = H * (t / 0.4) ** 2; burst(new V3(pc.x, y, pc.z), Math.random() < 0.5 ? COLORS.orange : COLORS.yellow, 3, 1.4, -1); }
      else if (t < 0.55) y = H;
      else y = H * (1 - (t - 0.55) / 0.45) ** 3; // slow, gentle landing
      return M4().makeTranslation(0, y, 0);
    }, () => { bounce(part); done(); }, part);
  } else if (r.finale === 'drive') {
    // roll forward, toot, roll back; wheels turn; a train puffs smoke
    const D = 2.6;
    widen(vs => vs.map(v => v.clone().add(new V3(D, 0, 0)))); // keep the whole drive on screen
    const smokeTile = r.smoke !== undefined ? world.tiles[r.smoke] : null;
    const wheels = world.tiles.filter(t => WHEELED[t.shape]).flatMap(t => (meshes.get(t)?.userData.wheels || []));
    sfx.whoosh();
    setTimeout(() => sfx.giggle(), 1200);
    clusterAnim(3000, (t) => {
      const x = D * Math.sin(Math.PI * easeIO(t));
      wheels.forEach(w => { w.rotation.y = -x / 0.2; });
      if (smokeTile && Math.random() < 0.5) {
        const tip = smokeTile.verts.reduce((m, v) => (v.y > m.y ? v : m));
        burst(new V3(tip.x + x, tip.y + 0.1, tip.z), Math.random() < 0.5 ? '#ffffff' : '#c9c3d6', 1, 0.6, 2);
      }
      return M4().makeTranslation(x, 0, 0);
    }, () => { bounce(world.tiles); done(); });
  } else if (r.finale === 'fly') {
    // take off, fly one circle round the table, land
    const pivot = c.clone().add(new V3(0, 0, -2.6));
    if (r.flap) widen(vs => [Math.PI / 2, Math.PI, Math.PI * 1.5].flatMap(a => vs.map(v => v.clone().sub(pivot).applyAxisAngle(new V3(0, 1, 0), a).add(pivot).add(new V3(0, 3.4, 0))))
      .concat(vs.map(v => v.clone().add(new V3(0, 4, 0)))));
    sfx.whoosh();
    setTimeout(() => sfx.whoosh(), 1700);
    clusterAnim(4200, (t) => {
      const h = 2.6 * Math.sin(Math.PI * t) ** 0.6;
      return M4().makeTranslation(0, h, 0).multiply(about(pivot, M4().makeRotationY(easeIO(t) * Math.PI * 2)));
    }, () => { bounce(world.tiles); done(); }, world.tiles, part);
  } else if (r.finale === 'wobble') {
    // a little robot dance
    clusterAnim(2400, (t) => {
      const a = 0.35 * Math.sin(t * Math.PI * 6) * (1 - t * 0.6);
      const hop = 0.35 * Math.abs(Math.sin(t * Math.PI * 6)) * (1 - t);
      return M4().makeTranslation(0, hop, 0).multiply(about(c, M4().makeRotationY(a)));
    }, () => { bounce(world.tiles); done(); });
  } else {
    bounce(tiles);
    setTimeout(done, 700);
  }
}
function showAgain() { if (show) startShow(show.r, show.mode || 'build'); }
function showKeep() {
  if (!show) return;
  pushUndo(show.saved);
  show = null;
  persist();
  setTheater(false);
  sfx.tick();
  if (physicsOn()) setTimeout(physicsWake, 400); // the kept build now has to stand on its own
}
function showExit() {
  if (!show) return;
  const saved = show.saved;
  show.phase = 'closing';
  show.guide = null;
  $('guidebar').classList.remove('on');
  show.i = show.res.tiles.length;
  cancelFlights();
  scatter({ noUndo: true, noSave: true, after: () => {
    show = null;
    world.load(saved);
    for (const [, g] of meshes) scene.remove(g);
    meshes.clear();
    for (const t of world.tiles) addMesh(t, t.m.clone().premultiply(new THREE.Matrix4().makeTranslation(0, 0.6, 0)));
    persist();
    setTheater(false);
    updateButtons();
    maybeHint();
  } });
}
$('exit').addEventListener('click', () => { sfx.unlock(); showExit(); });
$('again').addEventListener('click', () => { sfx.unlock(); showAgain(); });
$('keep').addEventListener('click', () => { sfx.unlock(); showKeep(); });

// ---------------- the build library ----------------
let inv = loadInventory();
let lastSurprise = null;
const lib = { size: 'all', fam: 'all', fit: false };
const piecesOf = (e) => (e.recipe ? quickPieces(e) : pieceList(e));
const countOf = (e) => (e.recipe ? e.recipe.steps.length : e.count());
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function cmText(h) {
  const cm = Math.round(h * TILE_CM);
  return cm >= 100 ? `${(cm / 100).toFixed(cm >= 1000 ? 0 : 1)} מטר` : `${cm} ס"מ`;
}

// Thumbnails are drawn lazily, one at a time, by the main renderer into a small
// render target and read back (a WebGPU canvas can't be copied after the frame).
const thumbCache = new Map();
let thumbScene = null, thumbCam = null, thumbRT = null;
const thumbQueue = [];
let thumbPumping = false;
function thumbSetup() {
  if (thumbScene) return;
  thumbScene = new THREE.Scene();
  thumbScene.add(new THREE.HemisphereLight(0xffffff, 0xe8dccb, 1.8));
  const dl = new THREE.DirectionalLight(0xffffff, 1.4);
  dl.position.set(4, 12, 6);
  thumbScene.add(dl);
  thumbCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
}
// linear light -> sRGB bytes, through a table
const SRGB = new Uint8Array(4097).map((_, i) => { const v = i / 4096; return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); });
function thumbPNG(px, size, flip) {
  // px: half floats, linear and premultiplied; rows run bottom-up on WebGL
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d', { willReadFrequently: true }); // a plain CPU canvas: no GPU round trip to make a PNG
  const img = x.createImageData(size, size), d = img.data, f = THREE.DataUtils.fromHalfFloat;
  for (let row = 0; row < size; row++) {
    const src = (flip ? size - 1 - row : row) * size * 4, dst = row * size * 4;
    for (let i = 0; i < size * 4; i += 4) {
      const a = Math.min(1, f(px[src + i + 3]));
      if (!(a > 0.002)) continue;
      for (let k = 0; k < 3; k++) d[dst + i + k] = SRGB[Math.round(Math.min(1, Math.max(0, f(px[src + i + k]) / a)) * 4096)];
      d[dst + i + 3] = Math.round(a * 255);
    }
  }
  x.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}
async function drawThumb(specs, size) {
  await ready;
  thumbSetup();
  if (!thumbRT || thumbRT.width !== size) {
    if (thumbRT) thumbRT.dispose();
    thumbRT = new THREE.RenderTarget(size, size, { type: THREE.HalfFloatType, samples: 4 });
  }
  const grp = new THREE.Group();
  const { d, x, y } = camAxes(STEP, PITCH);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z = 0, n = 0;
  const p = new V3();
  for (const tt of specs) {
    const g = buildMesh(tt.s, tt.c, true);
    g.matrix.copy(tt.m);
    grp.add(g);
    for (const [a, b] of SHAPES[tt.s]) { p.set(a, b, 0).applyMatrix4(tt.m); const px = p.dot(x), py = p.dot(y); x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); z += p.dot(d); n++; }
  }
  thumbScene.add(grp);
  const half = Math.max(x1 - x0, y1 - y0, 1.6) / 2 * 1.1;
  const centre = x.clone().multiplyScalar((x0 + x1) / 2).addScaledVector(y, (y0 + y1) / 2).addScaledVector(d, z / Math.max(1, n));
  thumbCam.position.copy(centre).addScaledVector(d, 150);
  thumbCam.lookAt(centre);
  Object.assign(thumbCam, { left: -half, right: half, top: half, bottom: -half });
  thumbCam.updateProjectionMatrix();
  const prevRT = renderer.getRenderTarget(), prevClear = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
  renderer.setRenderTarget(thumbRT);
  renderer.setClearColor(0x000000, 0);
  renderer.render(thumbScene, thumbCam);
  renderer.setRenderTarget(prevRT);
  renderer.setClearColor(prevClear, prevAlpha);
  thumbScene.remove(grp);
  const px = await renderer.readRenderTargetPixelsAsync(thumbRT, 0, 0, size, size);
  return thumbPNG(px, size, backendName() !== 'webgpu');
}
async function thumbFor(e, size = 256) {
  const key = e.id + '@' + size + (inv.enabled && !inv.colorsRequired ? '~' + (inv.sets || []).join() : '');
  if (thumbCache.has(key)) return thumbCache.get(key);
  let specs = e.specs();
  specs = recolor(inv, specs);
  const url = await drawThumb(specs, size);
  thumbCache.set(key, url);
  return url;
}
function queueThumb(img) {
  if (thumbQueue.includes(img)) return;
  thumbQueue.push(img);
  if (thumbPumping) return;
  thumbPumping = true;
  const pump = async () => {
    const img2 = thumbQueue.shift();
    if (!img2) { thumbPumping = false; return; }
    const e = entryById(img2.dataset.thumb);
    if (e && img2.isConnected) { try { img2.src = await thumbFor(e, Number(img2.dataset.size) || 256); } catch (err) { console.error(err); } }
    setTimeout(pump, 0); // the read-back already gave the page its frame
  };
  requestAnimationFrame(pump);
}
const thumbWatch = 'IntersectionObserver' in window
  ? new IntersectionObserver((ents) => ents.forEach(en => { if (en.isIntersecting) { queueThumb(en.target); thumbWatch.unobserve(en.target); } }), { rootMargin: '200px' })
  : null;
function watchThumbs(root) {
  root.querySelectorAll('img[data-thumb]').forEach(img => {
    const key = img.dataset.thumb + '@' + (img.dataset.size || 256) + (inv.enabled && !inv.colorsRequired ? '~' + (inv.sets || []).join() : '');
    if (thumbCache.has(key)) img.src = thumbCache.get(key);
    else if (thumbWatch) thumbWatch.observe(img);
    else queueThumb(img);
  });
}

const GIFT = '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="10" y="26" width="44" height="30" rx="5" fill="#ff7a1a"/><rect x="6" y="18" width="52" height="12" rx="4" fill="#ffb347"/><rect x="28" y="18" width="8" height="38" fill="#fff4"/><path d="M32 18c-6-10-18-10-16-2 1 4 10 3 16 2zm0 0c6-10 18-10 16-2-1 4-10 3-16 2z" fill="#ff4b4b"/></svg>';
const DIAL = '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="6" y="6" width="52" height="52" rx="14" fill="#ffe2b8"/><path d="M18 46V18M32 46V18M46 46V18" stroke="#c9884a" stroke-width="4" stroke-linecap="round"/><circle cx="18" cy="36" r="6" fill="#ff7a1a"/><circle cx="32" cy="24" r="6" fill="#2f8bff"/><circle cx="46" cy="40" r="6" fill="#36c95a"/></svg>';

function entryCard(e) {
  const n = countOf(e);
  const miss = missingCount(missing(inv, piecesOf(e)));
  const stars = e.stars || 1;
  return `<button class="card" data-id="${esc(e.id)}" style="--lv:${LEVEL[stars]}" aria-label="${esc(e.he)}"><img alt="" data-thumb="${esc(e.id)}"><span class="cname">${esc(e.he)}</span><span class="cstars">${'★'.repeat(stars)} <small>${n} אריחים</small></span>${inv.enabled ? (miss ? `<span class="badge no">חסרים ${miss}</span>` : '<span class="badge yes">יש לי הכל</span>') : ''}</button>`;
}
function renderLibrary() {
  $('fsize').innerHTML = [['all', 'כל הגדלים'], ...SIZES.map(z => [z.id, z.he])].map(([id, he]) => `<button class="chip" data-size="${id}" aria-pressed="${lib.size === id}">${he}</button>`).join('');
  $('ffam').innerHTML = [['all', 'הכל'], ...FAMILIES.map(f => [f.id, f.he])].map(([id, he]) => `<button class="chip" data-fam="${id}" aria-pressed="${lib.fam === id}">${he}</button>`).join('');
  $('ffit').hidden = !inv.enabled;
  $('ffit').setAttribute('aria-pressed', String(lib.fit));
  const list = libraryEntries().filter(e => {
    if (lib.fam !== 'all' && e.family !== lib.fam) return false;
    const n = countOf(e);
    if (lib.size !== 'all' && sizeOf(n) !== lib.size) return false;
    if (lib.fit && inv.enabled && missingCount(missing(inv, piecesOf(e)))) return false;
    return true;
  }).sort((a, b) => countOf(a) - countOf(b));
  let html = '';
  if (lib.fam === 'all') html += `<button class="card gift" data-id="surprise" aria-label="הפתעה">${GIFT}<span class="cname">הפתעה!</span></button>`;
  const gens = lib.fam === 'all' ? [] : FAMILIES.filter(f => f.id === lib.fam && f.make);
  for (const f of gens) html += `<button class="card gen" data-gen="${f.id}" aria-label="בנו ${esc(f.he)} בגודל שלכם">${DIAL}<span class="cname">בגודל שלכם</span><span class="cstars"><small>${esc(f.he)}</small></span></button>`;
  html += list.map(entryCard).join('');
  if (!list.length) html += `<p class="empty">${lib.fit ? 'אין מבנה בגודל הזה שאפשר לבנות מהמלאי שלכם. נסו גודל אחר או הוסיפו אריחים במלאי.' : 'אין מבנים כאן.'}</p>`;
  $('cards').innerHTML = html;
  $('mcount').textContent = `${list.length} מבנים`;
  watchThumbs($('cards'));
}
function showSheet() {
  if (drag) { restoreLifted(); finishDrag(); }
  hideHint();
  renderLibrary();
  $('msheet').hidden = false;
  sfx.unlock(); sfx.pick();
}
function hideSheet() { $('msheet').hidden = true; }
$('magic').addEventListener('click', showSheet);
$('mclose').addEventListener('click', () => { hideSheet(); sfx.tick(); maybeHint(); });
$('fsize').addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (!b) return; lib.size = b.dataset.size; sfx.tick(); renderLibrary(); $('cards').scrollTop = 0; });
$('ffam').addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (!b) return; lib.fam = b.dataset.fam; sfx.tick(); renderLibrary(); $('cards').scrollTop = 0; });
$('ffit').addEventListener('click', () => { lib.fit = !lib.fit; sfx.tick(); renderLibrary(); });
$('cards').addEventListener('click', (e) => {
  const b = e.target.closest('.card');
  if (!b) return;
  sfx.unlock(); sfx.tick();
  if (b.dataset.gen) { openGenerator(b.dataset.gen); return; }
  let id = b.dataset.id;
  if (id === 'surprise') {
    const pool = libraryEntries().filter(x => countOf(x) <= 60 && x.id !== lastSurprise);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    lastSurprise = pick.id;
    startShow(pick);
    return;
  }
  openDetail(entryById(id));
});

// ---------------- the panel: build details, size builder, inventory, settings ----------------
let panel = null;
function showPanel(kind, html) {
  panel = panel || {};
  panel.kind = kind;
  $('pbody').innerHTML = html;
  $('psheet').hidden = false;
  watchThumbs($('pbody'));
}
function hidePanel() { $('psheet').hidden = true; panel = null; }
$('pclose').addEventListener('click', () => { sfx.tick(); hidePanel(); });
$('psheet').addEventListener('click', (e) => { if (e.target.id === 'psheet') { sfx.tick(); hidePanel(); } });

function piecesHTML(e) {
  const pc = piecesOf(e);
  const miss = missing(inv, pc);
  const rows = Object.entries(pc.byShape).sort((a, b) => b[1] - a[1]).map(([sh, n]) => {
    const colors = Object.entries(pc.byColor).filter(([k]) => k.startsWith(sh + '|')).map(([k, m]) => [k.split('|')[1], m]);
    const short = inv.enabled && !inv.colorsRequired ? miss[sh] || 0 : colors.reduce((a, [c]) => a + (miss[sh + '|' + c] || 0), 0);
    const have = inv.enabled ? (inv.colorsRequired ? null : inv.shapes[sh] || 0) : null;
    const dots = colors.map(([c, m]) => `<span class="pdot${inv.enabled && inv.colorsRequired && miss[sh + '|' + c] ? ' short' : ''}" style="--c:${COLORS[c]}" title="${COLOR_NAMES[c]}">${m}</span>`).join('');
    return `<div class="prow${short ? ' short' : ''}"><span class="picon">${shapeSVG(sh, colors[0] ? colors[0][0] : 'blue')}</span><span class="pname">${SHAPE_NAMES[sh]}</span><b class="pnum">×${n}</b>${have !== null ? `<span class="phave">יש ${have}</span>` : ''}${short ? `<span class="pshort">חסרים ${short}</span>` : ''}<span class="pdots">${dots}</span></div>`;
  }).join('');
  return `<div class="plist">${rows}</div>`;
}
function detailHTML(e, gen) {
  const n = countOf(e);
  let ex = { w: 0, d: 0, h: 0 };
  try { ex = extent(e); } catch (err) { /* hand-made recipes solve on demand */ }
  const miss = missingCount(missing(inv, piecesOf(e)));
  const fam = FAMILY[e.family];
  let ctrl = '';
  if (gen) {
    ctrl = '<div class="gctrl">' + fam.params.map(q => {
      const v = gen.params[q.key];
      if (q.options) return `<div class="grow"><span class="glabel">${q.he}</span><div class="seg">${q.options.map(([k, he]) => `<button class="chip" data-p="${q.key}" data-v="${k}" aria-pressed="${String(v) === String(k)}">${he}</button>`).join('')}</div></div>`;
      return `<div class="grow"><span class="glabel">${q.he}</span><button class="b sm" data-p="${q.key}" data-d="-1" aria-label="פחות">−</button><input type="range" min="${q.min}" max="${q.max}" value="${v}" data-p="${q.key}" aria-label="${q.he}"><button class="b sm" data-p="${q.key}" data-d="1" aria-label="יותר">+</button><b class="gval">${v}</b></div>`;
    }).join('') + '</div>';
  }
  return `<div class="dtop"><img class="dimg" alt="" data-thumb="${esc(e.id)}" data-size="420">
    <div class="dinfo"><h2>${esc(e.he)}</h2><div class="dstars" style="color:${LEVEL[e.stars || 1]}">${'★'.repeat(e.stars || 1)}</div>
    <div class="dfacts"><span><b>${n}</b> אריחים</span><span>גובה <b>${cmText(ex.h)}</b></span><span>${fam ? esc(fam.he) : ''}</span></div>
    ${e.credit ? `<div class="credit">השראה: ${esc(e.credit)}</div>` : ''}
    ${ex.h / Math.max(0.5, Math.min(ex.w, ex.d)) > 13 ? '<div class="badge no big">גבוה וצר מדי: במציאות זה יתנדנד וייפול. בסיס רחב יותר יעזור.</div>' : ''}
    ${inv.enabled ? (miss ? `<div class="badge no big">חסרים ${miss} אריחים במלאי</div>` : '<div class="badge yes big">יש לכם את כל האריחים</div>') : ''}
    <div class="dbtns"><button class="pbtn watch" id="dwatch"><svg viewBox="0 0 24 24"><path d="m4 20 11-11"/><path d="m13 7 4 4"/><path d="M18 2.5v3M16.5 4h3"/></svg>צפו בקסם</button><button class="pbtn" id="dguide"><svg viewBox="0 0 24 24"><path d="M4 5h7v14H4zM13 5h7v14h-7z"/></svg>בנו בעצמכם</button></div></div></div>
    ${ctrl}<h3>מה צריך</h3>${piecesHTML(e)}`;
}
function openDetail(e) {
  if (!e) return;
  panel = { kind: 'detail', e };
  showPanel('detail', detailHTML(e));
  panel.e = e;
}
function openGenerator(famId) {
  const fam = FAMILY[famId];
  const params = paramsWith(fam, {}); // each family starts from its everyday size
  panel = { kind: 'gen', gen: { fam: famId, params } };
  refreshGenerator();
}
function refreshGenerator() {
  const g = panel.gen;
  const e = makeEntry(g.fam, g.params);
  panel.e = e;
  const keep = panel;
  showPanel('gen', detailHTML(e, g));
  panel = keep;
}
let genTimer = 0;
$('pbody').addEventListener('input', (ev) => {
  const r = ev.target.closest('input[type=range]');
  if (!r || !panel || !panel.gen) return;
  panel.gen.params[r.dataset.p] = Number(r.value);
  r.parentElement.querySelector('.gval').textContent = r.value;
  clearTimeout(genTimer);
  genTimer = setTimeout(refreshGenerator, 160);
});
$('pbody').addEventListener('click', (ev) => {
  const t = ev.target.closest('button');
  if (!t || !panel) return;
  sfx.unlock();
  if (t.id === 'dwatch') { startShow(panel.e, 'build'); return; }
  if (t.id === 'dguide') { startShow(panel.e, 'guide'); return; }
  if (panel.gen && t.dataset.p) {
    const fam = FAMILY[panel.gen.fam];
    const q = fam.params.find(x => x.key === t.dataset.p);
    if (t.dataset.v !== undefined) panel.gen.params[q.key] = t.dataset.v;
    else panel.gen.params[q.key] = Math.max(q.min, Math.min(q.max, Number(panel.gen.params[q.key]) + Number(t.dataset.d)));
    sfx.tick();
    refreshGenerator();
    return;
  }
  if (panel.kind === 'inv') invClick(t);
  if (panel.kind === 'settings') settingsClick(t);
});

// ---------------- inventory ----------------
const INV_SHAPES = SHAPE_ORDER;
function invHTML() {
  const total = totalOwned(inv);
  const rows = INV_SHAPES.map(sh => {
    const n = inv.shapes[sh] || 0;
    const colors = inv.colorsRequired ? `<div class="icolors">${Object.keys(COLORS).map(c => `<span class="icol"><span class="pdot" style="--c:${COLORS[c]}"></span><button class="b xs" data-s="${sh}" data-c="${c}" data-d="-1" aria-label="פחות ${COLOR_NAMES[c]}">−</button><b>${(inv.colors[sh] && inv.colors[sh][c]) || 0}</b><button class="b xs" data-s="${sh}" data-c="${c}" data-d="1" aria-label="עוד ${COLOR_NAMES[c]}">+</button></span>`).join('')}</div>` : '';
    return `<div class="irow"><span class="picon">${shapeSVG(sh, color)}</span><span class="pname">${SHAPE_NAMES[sh]}<small class="brand">${SHAPE_BRANDS[sh] || ''}</small></span><span class="istep"><button class="b sm" data-s="${sh}" data-d="-1" aria-label="פחות">−</button><b class="inum">${n}</b><button class="b sm" data-s="${sh}" data-d="1" aria-label="יותר">+</button><button class="b sm" data-s="${sh}" data-d="10" aria-label="עוד עשרה">+10</button></span>${colors}</div>`;
  }).join('');
  return `<h2>המלאי שלי</h2>
    <p class="hint2">לא חובה. אם תרשמו כמה אריחים יש לכם בבית, הספרייה תסמן מה אפשר לבנות ומה חסר.</p>
    <div class="itoggles"><button class="tog" id="ion" aria-pressed="${inv.enabled}">להשתמש במלאי</button><button class="tog" id="icol" aria-pressed="${inv.colorsRequired}">צבעים חובה</button></div>
    <p class="hint2">${inv.colorsRequired ? 'צבעים חובה: מבנה מתאים רק אם יש לכם את האריחים בדיוק בצבעים שלו.' : 'צבעים לא חובה: סופרים רק צורות. ההוראות ייצבעו בצבעים שיש לכם.'}</p>
    <h3>הוספת סט</h3><div class="seg wrap">${PRESETS.map(p => `<button class="chip" data-preset="${p.id}">${p.he}</button>`).join('')}<button class="chip" id="iclear">לאפס</button></div>
    <h3>סך הכל: ${total} אריחים</h3><div class="ilist">${rows}</div>`;
}
function openInventory() { panel = { kind: 'inv' }; showPanel('inv', invHTML()); panel.kind = 'inv'; }
function invChanged() {
  saveInventory(inv);
  thumbCache.clear();
  const top = $('pbody').scrollTop;
  showPanel('inv', invHTML());
  $('pbody').scrollTop = top;
  if (!$('msheet').hidden) renderLibrary();
  renderTray();
}
function invClick(t) {
  if (t.id === 'ion') { inv.enabled = !inv.enabled; }
  else if (t.id === 'icol') { inv.colorsRequired = !inv.colorsRequired; }
  else if (t.id === 'iclear') { inv = emptyInventory(); }
  else if (t.dataset.preset) { addPreset(inv, t.dataset.preset); }
  else if (t.dataset.s && t.dataset.c) { setColorCount(inv, t.dataset.s, t.dataset.c, ((inv.colors[t.dataset.s] || {})[t.dataset.c] || 0) + Number(t.dataset.d)); }
  else if (t.dataset.s) { setCount(inv, t.dataset.s, (inv.shapes[t.dataset.s] || 0) + Number(t.dataset.d)); }
  else return;
  sfx.tick();
  invChanged();
}
$('invbtn').addEventListener('click', () => { sfx.unlock(); sfx.tick(); openInventory(); });

// ---------------- settings ----------------
function settingsHTML() {
  return `<h2>הגדרות</h2>
    <div class="srow"><div><b>פיזיקה אמיתית</b><p class="hint2">כבידה ומגנטים כמו בבית: מבנה לא יציב מתנדנד ונופל, ומגנט עמוס נתלש. במצב הקל (ברירת המחדל) שום דבר לא קורס מעצמו, ואריח בלי תמיכה רק נופל למטה.</p></div><button class="tog" id="sphys" aria-pressed="${!!settings.physics}">${settings.physics ? 'פועל' : 'כבוי'}</button></div>
    <div class="srow"><div><b>במגש רק אריחים שיש לי</b><p class="hint2">לפי המלאי שרשמתם.</p></div><button class="tog" id="smine" aria-pressed="${!!settings.mine}">${settings.mine ? 'פועל' : 'כבוי'}</button></div>`;
}
function openSettings() { panel = { kind: 'settings' }; showPanel('settings', settingsHTML()); panel.kind = 'settings'; }
function settingsClick(t) {
  if (t.id === 'sphys') { settings.physics = !settings.physics; physicsSwitched(); }
  else if (t.id === 'smine') { settings.mine = !settings.mine; renderTray(); }
  else return;
  saveSettings();
  sfx.tick();
  showPanel('settings', settingsHTML());
  panel.kind = 'settings';
}
$('setbtn').addEventListener('click', () => { sfx.unlock(); sfx.tick(); openSettings(); });

// ---------------- step-by-step instructions ----------------
// The guide groups the build into small steps (same tile, same colour, up to 4),
// shows what is already built, and bounces the tiles to add now.
function startGuide() {
  const tiles = show.res.tiles;
  const groups = [];
  for (let i = 0; i < tiles.length; i++) {
    const g = groups[groups.length - 1];
    const t = tiles[i];
    if (g && g.length < 4 && tiles[g[0]].shape === t.shape && tiles[g[0]].color === t.color && tiles.length > 12) g.push(i);
    else groups.push([i]);
  }
  show.guide = { groups, step: -1 };
  show.mode = 'guide';
  $('guidebar').classList.add('on');
  guideGo(0);
}
function guideLabel() {
  const g = show.guide;
  const idx = g.groups[g.step] || [];
  const t = show.res.tiles[idx[0]];
  if (!t) return '';
  // דלת and גדר are feminine: the colour agrees with them
  const fem = (t.shape === 'O' || t.shape === 'F') && t.color !== 'teal';
  const colorName = (COLOR_NAMES[t.color] || '') + (fem ? 'ה' : '');
  return `<span class="gstep">שלב ${g.step + 1} מתוך ${g.groups.length}</span><span class="gwhat"><span class="picon">${shapeSVG(t.shape, t.color)}</span>${idx.length > 1 ? `${idx.length} × ` : ''}${SHAPE_NAMES[t.shape]} ${colorName}</span>`;
}
function guideGo(step) {
  const g = show.guide;
  if (!g) return;
  step = Math.max(0, Math.min(g.groups.length - 1, step));
  const want = g.groups.slice(0, step + 1).flat().length;
  // add or take away tiles to match the step
  while (world.tiles.length > want) {
    const t = world.tiles[world.tiles.length - 1];
    world.remove(t);
    dropMesh(t);
  }
  const tiles = show.res.tiles;
  while (world.tiles.length < want) {
    const i = world.tiles.length;
    const tt = tiles[i];
    const t = world.add(tt.shape, tt.color, tt.m);
    addMesh(t, tt.m.clone().premultiply(new THREE.Matrix4().makeTranslation(0, 0.9, 0)));
  }
  const fresh = g.step < step;
  g.step = step;
  g.current = g.groups[step].map(i => world.tiles[i]);
  if (fresh) {
    sfx.snap(step, false);
    const t0 = g.current[0];
    if (t0) burst(tiles[g.groups[step][0]].seam || t0.center, COLORS[t0.color], 10);
  }
  $('glabel').innerHTML = guideLabel();
  $('gprev').disabled = step === 0;
  $('gnext').classList.toggle('done', step === g.groups.length - 1);
  $('gnext').setAttribute('aria-label', step === g.groups.length - 1 ? 'סיימתי' : 'הבא');
  persist();
}
function guideFinish() {
  $('guidebar').classList.remove('on');
  show.guide = null;
  show.phase = 'finale';
  setTimeout(finale, 200);
}
// the tiles of the current step keep bouncing gently so they're easy to find
setInterval(() => {
  if (!show || !show.guide || !show.guide.current) return;
  for (const t of show.guide.current) {
    const g = meshes.get(t);
    if (g && !anims.some(a => a.obj === g)) anims.push({ obj: g, t0: performance.now(), ms: 520, pulse: true, base: t.m.clone(), c: t.center.clone() });
  }
}, 900);
$('gprev').addEventListener('click', () => { if (show && show.guide) { sfx.tick(); guideGo(show.guide.step - 1); } });
$('gnext').addEventListener('click', () => {
  if (!show || !show.guide) return;
  sfx.unlock();
  if (show.guide.step >= show.guide.groups.length - 1) guideFinish();
  else guideGo(show.guide.step + 1);
});

// ---------------- start ----------------
applyTheme();
measure();
rebuildMeshes();
setView(viewMode(), true);
applyCamera();
updateButtons();
maybeHint();
// the renderer picks WebGPU or WebGL 2 asynchronously, then the loop starts
ready.then(() => requestAnimationFrame(frame), (err) => { console.error('no WebGPU or WebGL 2', err); document.body.classList.add('nogpu'); });

// test hooks
window.__mm = {
  backend: backendName,
  pins: () => livePins().map(t => world.tiles.indexOf(t)),
  flash: (ti, p) => { const q = glowTile(world.tiles[ti], 'lock'); if (q) { q.hover = true; q.ud.holo = p; } }, // a flash frozen at p, to look at
  // put a tile on edge ei of tile ti at the angle whose normal has this y, leaning in towards the tile
  placeOn: (shape, ti, ei, ny) => {
    const parent = world.tiles[ti];
    const all = edgeCandidates(world, shape, parent, ei, [], { free: true }).filter(c => !c.offset && !c.flip && Math.abs(c.normal.y - ny) < 0.03);
    all.sort((a, b) => a.centre.distanceTo(parent.center) - b.centre.distanceTo(parent.center));
    if (!all.length) return -1;
    pushUndo(snapshot()); commit(shape, color, all[0]);
    return world.tiles.length - 1;
  },
  floor: (shape, x, z) => { const c = floorCandidate(world, shape, new V3(x, 0, z)); if (!c) return -1; pushUndo(snapshot()); commit(shape, color, c); return world.tiles.length - 1; },
  physics: (on) => { settings.physics = !!on; saveSettings(); physicsSwitched(); return physicsOn(); },
  settled: () => !sim || simState === 'idle',
  gpu: () => ({ glows: glows.map(q => +q.ud.holo.toFixed(2)), renders: renderer.info.render.calls, draws: renderer.info.render.drawCalls, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, busy: gpuBusy }),
  thumb: (id, size = 256) => thumbFor(entryById(id), size), // a data: URL, drawn on the GPU and read back
  startShow: (id) => startShow(id),
  showPhase: () => (show ? show.phase : 'none'),
  recipes: () => libraryEntries().filter(e => !e.generated).map(e => e.id),
  library: () => libraryEntries().map(e => e.id),
  web: () => libraryEntries().filter(e => e.family === 'web').map(e => e.id),
  recipeSize: (id) => entryById(id).count(),
  guide: () => (show && show.guide ? { step: show.guide.step, steps: show.guide.groups.length } : null),
  inv: () => inv,
  physicsCheck: () => physicsWake(),
  physicsState: () => simState,
  world, cam,
  view: (m) => { if (m) { setView(m, true); applyCamera(); } return { mode: viewMode(), persp: camera === perspCam, pitch: cam.pitch, yaw: cam.yaw }; },
  look: (bg, lights) => { if (bg) settings.bg = bg; if (lights !== undefined) settings.lights = lights; applyTheme(); return { bg: document.documentElement.dataset.bg, spots: spotLights.filter(l => l.visible).length }; },
  screen: (v) => toScreen(v),
  at: (x, y, z) => toScreen(new V3(x, y, z)),
  centre: (ti) => { const c = world.tiles[ti].center; return { x: c.x, y: c.y, z: c.z }; },
  edgeMid: (ti, ei) => toScreen(world.tiles[ti].edges[ei].mid),
  count: () => world.tiles.length,
  held: () => (held ? held.shape : null),
  spots: () => spots.map(s => ({ x: s.sx, y: s.sy })),
  lifting: () => !!lift || !!(sim && sim.hand),
  matrix: (ti) => world.tiles[ti].m.toArray(),
  turn: (ti) => turnTile(world.tiles[ti]),
  pick: (x, y) => { const t = pickTile(x, y); return t ? world.tiles.indexOf(t) : -1; },
  closed: () => world.isClosed(),
  stage: () => ({ ...view }),
};
