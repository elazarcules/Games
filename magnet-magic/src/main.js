// Magnet Magic — stage 1 prototype: free play with snapping magnetic tiles.
import * as THREE from 'three';
import { World, SHAPES, CORNERS, LEANS, edgeCandidates, floorCandidate, placeOnEdge, hingeFrame } from './geom.js';

const COLORS = { red: '#ff4b4b', orange: '#ff9a1f', yellow: '#ffd21f', green: '#36c95a', blue: '#2f8bff', purple: '#a45bff' };
const SHAPE_ORDER = ['S', 'T', 'R', 'I', 'L'];
const SHAPE_NAMES = { S: 'ריבוע', T: 'משולש', R: 'משולש ישר', I: 'משולש גבוה', L: 'ריבוע גדול' };
const COLOR_NAMES = { red: 'אדום', orange: 'כתום', yellow: 'צהוב', green: 'ירוק', blue: 'כחול', purple: 'סגול' };
const STORE = 'magnet-magic.v1';
const V3 = THREE.Vector3;
const $ = (id) => document.getElementById(id);

// ---------------- saved state ----------------
let saved = {};
try { saved = JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch (e) { saved = {}; }
let color = COLORS[saved.color] ? saved.color : 'blue';
let muted = !!saved.muted;
const world = new World();
try { if (Array.isArray(saved.tiles)) world.load(saved.tiles); } catch (e) { world.clear(); }
function persist() {
  try { localStorage.setItem(STORE, JSON.stringify({ tiles: world.serialize(), color, muted })); } catch (e) { /* storage may be blocked */ }
}

// ---------------- sound ----------------
const sfx = (() => {
  let ctx = null, out = null;
  const PENTA = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760];
  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      out = ctx.createGain();
      out.gain.value = 0.55;
      const comp = ctx.createDynamicsCompressor();
      out.connect(comp); comp.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  function tone(f, t, dur, type = 'sine', vol = 0.2, slide = 0) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
  }
  let nbuf = null;
  function noise(t, dur, vol, type, f0, f1) {
    if (!nbuf) {
      nbuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = nbuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = nbuf; f.type = type; f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + dur + 0.02);
  }
  const go = (fn) => { if (muted) return; const c = ensure(); if (c) fn(c.currentTime); };
  return {
    unlock: () => ensure(),
    snap: (i, closes) => go((t) => {
      const f = PENTA[i % PENTA.length];
      noise(t, 0.03, 0.4, 'highpass', 3500, 3500);
      tone(f, t + 0.004, 0.38, 'sine', 0.22);
      tone(f * 2.01, t + 0.004, 0.16, 'triangle', 0.05);
      if (closes) { noise(t + 0.08, 0.03, 0.3, 'highpass', 3500, 3500); tone(PENTA[(i + 2) % 10], t + 0.09, 0.45, 'sine', 0.16); }
    }),
    pick: () => go((t) => tone(420, t, 0.09, 'sine', 0.14, 660)),
    nope: () => go((t) => tone(210, t, 0.16, 'triangle', 0.2, 130)),
    poof: () => go((t) => { noise(t, 0.35, 0.28, 'lowpass', 2600, 280); tone(520, t, 0.22, 'sine', 0.08, 170); }),
    tick: () => go((t) => tone(1100, t, 0.035, 'triangle', 0.05)),
    whoosh: () => go((t) => {
      noise(t, 0.7, 0.32, 'bandpass', 300, 2600);
      for (let i = 0; i < 6; i++) tone(700 + Math.random() * 900, t + 0.25 + i * 0.07, 0.08, 'sine', 0.07, 300);
    }),
    fanfare: () => go((t) => {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, t + i * 0.11, i === 3 ? 0.7 : 0.22, 'triangle', 0.16));
      [1318.51, 1567.98].forEach((f, i) => tone(f, t + 0.5 + i * 0.06, 0.5, 'sine', 0.08));
    }),
  };
})();
const buzz = (ms) => { try { if (!muted && navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* no vibration */ } };

// ---------------- renderer and scene ----------------
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
let dpr = Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(dpr);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
scene.add(new THREE.HemisphereLight(0xffffff, 0xe8dccb, 1.7));
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 0.5, far: 60 });
sun.shadow.bias = -0.0006;
scene.add(sun, sun.target);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: 0.16 }));
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.03;
ground.receiveShadow = true;
scene.add(ground);
let grid = null;
function isDark() {
  const th = document.documentElement.dataset.theme;
  if (th === 'dark') return true;
  if (th === 'light') return false;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
}
function applyTheme() {
  if (grid) { scene.remove(grid); grid.geometry.dispose(); grid.material.dispose(); }
  const dark = isDark();
  grid = new THREE.GridHelper(60, 60, dark ? 0x56608f : 0xcbb999, dark ? 0x323a63 : 0xe2d5bf);
  grid.position.y = -0.025;
  grid.material.transparent = true;
  grid.material.opacity = dark ? 0.55 : 0.7;
  grid.material.depthWrite = false;
  scene.add(grid);
  ground.material.opacity = dark ? 0.35 : 0.16;
  dirty = true;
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
    const t = ((l2.x - l1.x) * l2.dy - (l2.y - l1.y) * l2.dx) / den;
    return new THREE.Vector2(l1.x + l1.dx * t, l1.y + l1.dy * t);
  });
}
const geos = {};
function geoFor(shape) {
  if (geos[shape]) return geos[shape];
  const pts = CORNERS[shape].map(i => new THREE.Vector2(SHAPES[shape][i][0], SHAPES[shape][i][1]));
  const inner = inset(pts, shape === 'L' ? 0.11 : 0.085);
  const outer = new THREE.Shape(pts);
  outer.holes.push(new THREE.Path(inner));
  const frame = new THREE.ExtrudeGeometry(outer, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 1, curveSegments: 1 });
  frame.translate(0, 0, -0.02);
  const face = new THREE.ShapeGeometry(new THREE.Shape(inner));
  const line = new THREE.BufferGeometry().setFromPoints(pts.map(p => new V3(p.x, p.y, 0)));
  // magnets: small dots at the middle of every 1u socket
  const dots = [];
  const V = SHAPES[shape];
  V.forEach((a, i) => {
    const b = V[(i + 1) % V.length];
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    const c = pts.reduce((s, p) => s.add(p), new THREE.Vector2()).multiplyScalar(1 / pts.length);
    const d = new THREE.Vector2(c.x - mx, c.y - my).normalize().multiplyScalar(0.045);
    dots.push(mx + d.x, my + d.y);
  });
  return (geos[shape] = { frame, face, line, dots });
}
const magnetMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
const mats = {};
function matFor(c) {
  if (mats[c]) return mats[c];
  const col = new THREE.Color(COLORS[c]);
  return (mats[c] = {
    frame: new THREE.MeshStandardMaterial({ color: col, roughness: 0.32, metalness: 0, emissive: col, emissiveIntensity: 0.1 }),
    face: new THREE.MeshStandardMaterial({ color: col.clone().lerp(new THREE.Color(0xffffff), 0.12), roughness: 0.12, transparent: true, opacity: 0.44, side: THREE.DoubleSide, depthWrite: false, emissive: col, emissiveIntensity: 0.22 }),
  });
}
const dotGeo = new THREE.CircleGeometry(0.028, 10);
function buildMesh(shape, c) {
  const g = geoFor(shape), m = matFor(c);
  const grp = new THREE.Group();
  const frame = new THREE.Mesh(g.frame, m.frame);
  frame.castShadow = true;
  const face = new THREE.Mesh(g.face, m.face);
  face.renderOrder = 2;
  grp.add(frame, face);
  for (let i = 0; i < g.dots.length; i += 2) {
    for (const z of [0.031, -0.031]) {
      const d = new THREE.Mesh(dotGeo, magnetMat);
      d.position.set(g.dots[i], g.dots[i + 1], z);
      if (z < 0) d.rotation.y = Math.PI;
      grp.add(d);
    }
  }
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
  for (const [, g] of meshes) scene.remove(g);
  meshes.clear();
  for (const t of world.tiles) addMesh(t);
  dirty = true;
}

// ---------------- ghost preview ----------------
const ghost = new THREE.Group();
ghost.matrixAutoUpdate = false;
ghost.visible = false;
const ghostFace = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
const ghostFrame = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false });
const ghostLine = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthTest: false });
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
    const loop = new THREE.LineLoop(g.line, ghostLine);
    loop.renderOrder = 6;
    ghost.add(rim, face, loop);
    ghostShape = shape;
  }
  ghostFace.color.set(COLORS[c]);
  ghostFrame.color.set(COLORS[c]);
}

// ---------------- sparkles ----------------
const MAXP = 500;
const pPos = new Float32Array(MAXP * 3), pCol = new Float32Array(MAXP * 3), pSize = new Float32Array(MAXP), pAlpha = new Float32Array(MAXP);
const pVel = new Float32Array(MAXP * 3), pLife = new Float32Array(MAXP), pMax = new Float32Array(MAXP), pBase = new Float32Array(MAXP);
const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
pGeo.setAttribute('size', new THREE.BufferAttribute(pSize, 1));
pGeo.setAttribute('alpha', new THREE.BufferAttribute(pAlpha, 1));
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
const pMat = new THREE.ShaderMaterial({
  uniforms: { map: { value: starTex }, dpr: { value: dpr } },
  vertexShader: 'attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA; uniform float dpr; void main(){ vC = color; vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * dpr; }',
  fragmentShader: 'uniform sampler2D map; varying vec3 vC; varying float vA; void main(){ vec4 t = texture2D(map, gl_PointCoord); float a = t.a * vA; if (a < 0.02) discard; gl_FragColor = vec4(vC, a); }',
  transparent: true, depthWrite: false, depthTest: false,
});
const sparks = new THREE.Points(pGeo, pMat);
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
  pGeo.attributes.position.needsUpdate = pGeo.attributes.alpha.needsUpdate = pGeo.attributes.size.needsUpdate = pGeo.attributes.color.needsUpdate = true;
  pLiveCount = live;
  return true;
}

// ---------------- tweens ----------------
const anims = [];
const easeBack = (t) => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
function animate(obj, from, to, ms) {
  const a = { obj, t0: performance.now(), ms, p0: new V3(), q0: new THREE.Quaternion(), p1: new V3(), q1: new THREE.Quaternion(), s: new V3() };
  from.decompose(a.p0, a.q0, a.s);
  to.decompose(a.p1, a.q1, a.s);
  a.to = to.clone();
  anims.push(a);
}
function wiggle(obj, t) {
  const [cx, cy] = SHAPES[t.shape].reduce((s, p) => [s[0] + p[0] / SHAPES[t.shape].length, s[1] + p[1] / SHAPES[t.shape].length], [0, 0]);
  anims.push({ obj, t0: performance.now(), ms: 420, wig: true, base: t.m.clone(), cx, cy });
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
    if (a.wig) {
      const ang = Math.sin(t * Math.PI * 5) * (1 - t) * 0.12;
      tmpM.makeTranslation(a.cx, a.cy, 0).multiply(tmpM2.makeRotationZ(ang)).multiply(new THREE.Matrix4().makeTranslation(-a.cx, -a.cy, 0));
      a.obj.matrix.copy(a.base).multiply(tmpM);
    } else if (a.pulse) {
      const s = 1 + Math.sin(t * Math.PI) * 0.09 * (1 - t * 0.4);
      tmpM.makeTranslation(a.c.x, a.c.y, a.c.z).multiply(tmpM2.makeScale(s, s, s)).multiply(new THREE.Matrix4().makeTranslation(-a.c.x, -a.c.y, -a.c.z));
      a.obj.matrix.copy(tmpM).multiply(a.base);
    } else {
      const e = easeBack(t);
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
    f.v.y -= 9 * dt;
    f.p.addScaledVector(f.v, dt);
    f.q.premultiply(new THREE.Quaternion().setFromAxisAngle(f.axis, f.spin * dt));
    const s = f.age < 0.55 ? 1 : Math.max(0.001, 1 - (f.age - 0.55) / 0.45);
    f.obj.matrix.compose(f.p, f.q, new V3(s, s, s));
    f.obj.matrixWorldNeedsUpdate = true;
    if (f.age > 1) { scene.remove(f.obj); flying.splice(i, 1); }
  }
  return true;
}

// ---------------- camera ----------------
const PITCH = Math.atan(1 / Math.SQRT2); // true isometric elevation, 35.26 degrees
const STEP = Math.PI / 4;
const cam = { yaw: STEP, yawGoal: STEP, ppu: 60, ppuGoal: 60, target: new V3(), goal: new V3() };
let view = { w: 1, h: 1, sx: 0, sy: 0, sw: 1, sh: 1 };
function measure() {
  const w = window.innerWidth, h = window.innerHeight;
  const r = $('stage').getBoundingClientRect();
  const side = ($('rotl').getBoundingClientRect().width || 0) + 8;
  view = { w, h, sx: r.left, sy: r.top, sw: Math.max(40, r.width), sh: Math.max(40, r.height) };
  // the free area for the model: turn buttons sit at the bottom corners in portrait, mid-sides in landscape
  const wide = window.innerWidth / window.innerHeight >= 1.2;
  view.fx = view.sx + (wide ? side : 0);
  view.fy = view.sy;
  view.fw = Math.max(40, view.sw - (wide ? 2 * side : 0));
  view.fh = Math.max(40, view.sh - (wide ? 0 : side));
  renderer.setSize(w, h, false);
}
function camDir(yaw) { return new V3(Math.cos(PITCH) * Math.sin(yaw), Math.sin(PITCH), Math.cos(PITCH) * Math.cos(yaw)); }
function applyCamera() {
  const cx = view.fx + view.fw / 2, cy = view.fy + view.fh / 2;
  camera.position.copy(cam.target).addScaledVector(camDir(cam.yaw), 80);
  camera.up.set(0, 1, 0);
  camera.lookAt(cam.target);
  camera.left = -cx / cam.ppu; camera.right = (view.w - cx) / cam.ppu;
  camera.top = cy / cam.ppu; camera.bottom = -(view.h - cy) / cam.ppu;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  sun.position.copy(cam.target).add(new V3(4, 12, 6));
  sun.target.position.copy(cam.target);
  sun.target.updateMatrixWorld();
}
function stepCamera(dt) {
  const k = 1 - Math.exp(-dt * 9);
  let moving = false;
  const dy = cam.yawGoal - cam.yaw;
  if (Math.abs(dy) > 1e-4) { cam.yaw += dy * k; moving = true; } else cam.yaw = cam.yawGoal;
  const dz = cam.ppuGoal / cam.ppu;
  if (Math.abs(dz - 1) > 1e-3) { cam.ppu *= Math.pow(dz, k); moving = true; } else cam.ppu = cam.ppuGoal;
  if (cam.target.distanceTo(cam.goal) > 1e-3) { cam.target.lerp(cam.goal, k); moving = true; } else cam.target.copy(cam.goal);
  if (moving || camDirty) { applyCamera(); camDirty = false; return true; }
  return false;
}
let camDirty = true;
function camAxes(yaw) {
  const d = camDir(yaw);
  const x = new V3(0, 1, 0).cross(d).normalize();
  const y = new V3().crossVectors(d, x);
  return { d, x, y };
}
function fitView(instant) {
  let pts = world.tiles.flatMap(t => t.verts);
  if (!pts.length) pts = [new V3(-1.6, 0, -1.6), new V3(1.6, 0, 1.6), new V3(-1.6, 0, 1.6), new V3(1.6, 0, -1.6), new V3(0, 1.2, 0)];
  const { d, x, y } = camAxes(cam.yawGoal);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z = 0;
  for (const p of pts) {
    const px = p.dot(x), py = p.dot(y);
    x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); z += p.dot(d);
  }
  z /= pts.length;
  const ex = Math.max(x1 - x0, 2.5), ey = Math.max(y1 - y0, 2.5);
  const maxP = Math.min(view.fw, view.fh) / 3.2;
  cam.ppuGoal = Math.max(28, Math.min(maxP, Math.min(view.fw * 0.78 / ex, view.fh * 0.74 / ey)));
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
function floorPoint(x, y) { setRay(x, y); return ray.ray.intersectPlane(floorPlane, new V3()); }
function pickTile(x, y) {
  setRay(x, y);
  scene.updateMatrixWorld();
  const hits = ray.intersectObjects([...meshes.values()], true);
  for (const h of hits) { let o = h.object; while (o && !o.userData.tile) o = o.parent; if (o) return o.userData.tile; }
  return null;
}

// ---------------- finding where a dragged tile would snap ----------------
let cand = null;
function sameCand(a, b) { return a && b && a.centre.distanceTo(b.centre) < 0.01 && Math.abs(a.normal.dot(b.normal)) > 0.999; }
function findCandidate(px, py, shape) {
  const unit = cam.ppu;
  const R = Math.max(1.35 * unit, 70);
  let best = null, bestScore = Infinity, keep = null;
  for (const t of world.tiles) {
    t.edges.forEach((e, i) => {
      if (t.bonds[i]) return;
      const m = toScreen(e.mid);
      if (Math.hypot(m.x - px, m.y - py) > R) return;
      for (const c of edgeCandidates(world, shape, t, i)) {
        const s = toScreen(c.centre);
        c.dist = Math.hypot(s.x - px, s.y - py);
        const lean = LEANS[shape] && Math.abs(c.normal.y) > 0.05 && Math.abs(c.normal.y) < 0.98;
        c.score = c.dist - 0.5 * unit * c.closures - (lean ? 0.15 * unit : 0);
        if (c.score < bestScore) { best = c; bestScore = c.score; }
        if (sameCand(c, cand)) keep = c;
      }
    });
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
  world.load(undoStack.pop());
  rebuildMeshes();
  persist();
  sfx.poof();
  updateButtons();
  fitIfNeeded();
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
  drag = Object.assign({ id: e.pointerId, touch: e.pointerType !== 'mouse', x0: e.clientX, y0: e.clientY, moved: false }, d);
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
  if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 8) {
    drag.moved = true;
    if (drag.kind === 'move') liftTile();
  }
  if (!drag.moved) return;
  moveChip(e.clientX, e.clientY);
  aim = { x: e.clientX, y: e.clientY - (drag.touch ? 64 : 0), over: overTray(e.clientX, e.clientY), fresh: true };
  tray.classList.toggle('hot', aim.over && drag.kind === 'move');
}
function endListeners() {
  window.removeEventListener('pointermove', onDragMove);
  window.removeEventListener('pointerup', onDragEnd);
  window.removeEventListener('pointercancel', onDragCancel);
}
function finishDrag() {
  endListeners();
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
    const g = meshes.get(drag.tile);
    if (g) wiggle(g, drag.tile);
    sfx.tick();
    finishDrag();
    return;
  }
  if (drag.kind === 'new' && !drag.moved) { // a tap on a tray tile: show how to drag
    finishDrag();
    showHint(true);
    return;
  }
  if (overTray(e.clientX, e.clientY)) {
    if (drag.kind === 'move') { pushUndo(drag.before); persist(); sfx.poof(); burst(drag.tile.center, COLORS[drag.tile.color], 10, 1.6); }
    finishDrag();
    return;
  }
  if (aim) cand = findCandidate(aim.x, aim.y, drag.shape);
  if (cand) {
    pushUndo(drag.kind === 'move' ? drag.before : snapshot());
    commit(drag.shape, drag.color, cand);
  } else {
    restoreLifted();
    sfx.nope();
  }
  finishDrag();
}
function commit(shape, c, k) {
  const swing = Math.sign(k.phi || 0) * Math.min(0.55, Math.abs(k.phi || 0) * 0.5);
  const from = (k.floor || Math.abs(swing) < 0.05)
    ? k.m.clone().premultiply(new THREE.Matrix4().makeTranslation(0, 0.6, 0))
    : placeOnEdge(shape, k.ej, hingeFrame(k.parent, k.ei), k.phi - swing);
  const t = world.add(shape, c, k.m);
  addMesh(t, from);
  const bonds = t.bonds.filter(Boolean).length;
  const at = k.floor ? t.center : k.parent.edges[k.ei].mid;
  setTimeout(() => {
    sfx.snap(world.tiles.length, bonds > 1);
    burst(at, COLORS[c], bonds > 1 ? 18 : 10);
    buzz(bonds > 1 ? [12, 40, 12] : 10);
  }, 170);
  const cl = world.cluster(t);
  if (cl.length >= 4 && cl.every(x => x.bonds.every(Boolean))) setTimeout(() => celebrate(cl), 320);
  persist();
  setTimeout(fitIfNeeded, 300);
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

// ---------------- camera gestures on the empty table ----------------
const pts = new Map();
let orbit = null, pinch = null;
canvas.addEventListener('pointerdown', (e) => {
  sfx.unlock();
  if (drag) return;
  if (pts.size === 0) {
    const t = pickTile(e.clientX, e.clientY);
    if (t) { startDrag(e, { kind: 'move', tile: t, shape: t.shape, color: t.color }); return; }
  }
  canvas.setPointerCapture(e.pointerId);
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pts.size === 1) orbit = { x0: e.clientX, yaw0: cam.yawGoal };
  if (pts.size === 2) {
    orbit = null;
    const [a, b] = [...pts.values()];
    pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y), p0: cam.ppuGoal, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, g0: cam.goal.clone() };
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (!pts.has(e.pointerId)) return;
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (orbit) {
    cam.yawGoal = cam.yaw = orbit.yaw0 - (e.clientX - orbit.x0) * 0.009;
    camDirty = true;
  } else if (pinch && pts.size >= 2) {
    const [a, b] = [...pts.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    cam.ppuGoal = Math.max(24, Math.min(Math.min(view.sw, view.sh) / 1.8, pinch.p0 * d / pinch.d0));
    const { x, y } = camAxes(cam.yaw);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    cam.goal.copy(pinch.g0).addScaledVector(x, -(mx - pinch.mx) / cam.ppu).addScaledVector(y, (my - pinch.my) / cam.ppu);
  }
});
function endPointer(e) {
  if (!pts.has(e.pointerId)) return;
  pts.delete(e.pointerId);
  if (orbit && pts.size === 0) {
    const snapped = Math.round(cam.yawGoal / STEP) * STEP;
    if (Math.abs(snapped - orbit.yaw0) > 0.01) sfx.tick();
    cam.yawGoal = snapped;
    orbit = null;
  }
  if (pts.size < 2) pinch = null;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  cam.ppuGoal = Math.max(24, Math.min(Math.min(view.sw, view.sh) / 1.8, cam.ppuGoal * Math.exp(-e.deltaY * 0.0015)));
}, { passive: false });

// ---------------- tray and buttons ----------------
function polyPoints(shape) {
  const V = CORNERS[shape].map(i => SHAPES[shape][i]);
  const xs = V.map(p => p[0]), ys = V.map(p => p[1]);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  const s = (shape === 'L' ? 86 : shape === 'I' ? 86 : shape === 'S' ? 70 : 76) / Math.max(w, h);
  const ox = 50 - (w * s) / 2 - Math.min(...xs) * s, oy = 50 + (h * s) / 2 + Math.min(...ys) * s;
  return V.map(([x, y]) => `${(ox + x * s).toFixed(1)},${(oy - y * s).toFixed(1)}`).join(' ');
}
function shapeSVG(shape, c) {
  const extra = shape === 'L' ? '<path d="M50 8v84M8 50h84" stroke="rgba(255,255,255,.55)" stroke-width="3"/>' : '';
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><polygon points="${polyPoints(shape)}" fill="${COLORS[c]}" fill-opacity=".55" stroke="${COLORS[c]}" stroke-width="7" stroke-linejoin="round"/>${extra}</svg>`;
}
function renderTray() {
  $('shapes').innerHTML = SHAPE_ORDER.map(s => `<button class="shape" data-shape="${s}" aria-label="${SHAPE_NAMES[s]}">${shapeSVG(s, color)}</button>`).join('');
  $('colors').innerHTML = Object.keys(COLORS).map(c => `<button class="dot" data-color="${c}" aria-label="${COLOR_NAMES[c]}" aria-pressed="${c === color}" style="--c:${COLORS[c]}"></button>`).join('');
}
renderTray();
$('shapes').addEventListener('pointerdown', (e) => {
  const b = e.target.closest('.shape');
  if (!b || drag) return;
  e.preventDefault();
  startDrag(e, { kind: 'new', shape: b.dataset.shape, color });
});
$('colors').addEventListener('click', (e) => {
  const b = e.target.closest('.dot');
  if (!b) return;
  color = b.dataset.color;
  renderTray();
  sfx.unlock(); sfx.tick();
  persist();
});
$('undo').addEventListener('click', () => { sfx.unlock(); undo(); });
$('rotl').addEventListener('click', () => { sfx.unlock(); sfx.tick(); cam.yawGoal -= STEP; });
$('rotr').addEventListener('click', () => { sfx.unlock(); sfx.tick(); cam.yawGoal += STEP; });
$('fit').addEventListener('click', () => { sfx.unlock(); sfx.tick(); fitView(); });
$('sound').addEventListener('click', () => { muted = !muted; sfx.unlock(); sfx.tick(); updateButtons(); persist(); });
function updateButtons() {
  $('undo').disabled = !undoStack.length;
  $('sound').setAttribute('aria-pressed', String(!muted));
  $('sound').innerHTML = muted ? ICONS.mute : ICONS.sound;
  $('scatter').disabled = !world.tiles.length;
}
const ICONS = {
  sound: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="m16.5 9.5 5 5m0-5-5 5"/></svg>',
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
  if (hold && performance.now() - hold.t0 < 650) { scatterBtn.classList.remove('shake'); void scatterBtn.offsetWidth; scatterBtn.classList.add('shake'); sfx.tick(); }
  endHold();
});
scatterBtn.addEventListener('pointercancel', endHold);
function stepHold(now) {
  if (!hold) return;
  const p = Math.min(1, (now - hold.t0) / 650);
  scatterBtn.style.setProperty('--p', p);
  if (p >= 1) { endHold(); scatter(); }
}
function scatter() {
  if (!world.tiles.length) return;
  pushUndo(snapshot());
  const c = new V3();
  world.tiles.forEach(t => c.add(t.center));
  c.multiplyScalar(1 / world.tiles.length);
  for (const t of world.tiles) {
    const g = meshes.get(t);
    if (!g) continue;
    const p = new V3(), q = new THREE.Quaternion(), s = new V3();
    g.matrix.decompose(p, q, s);
    const out = t.center.clone().sub(c).setY(0);
    if (out.lengthSq() < 1e-4) out.set(Math.random() - 0.5, 0, Math.random() - 0.5);
    out.normalize().multiplyScalar(2.5 + Math.random() * 3);
    flying.push({ obj: g, p, q, v: out.setY(3.5 + Math.random() * 4), axis: new V3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), spin: 5 + Math.random() * 8, age: 0 });
  }
  meshes.clear();
  world.clear();
  sfx.whoosh();
  buzz([30, 40, 30]);
  const cols = Object.values(COLORS);
  for (let i = 0; i < 6; i++) burst(c, cols[i], 12, 3.5, 2);
  persist();
  updateButtons();
  setTimeout(() => { fitView(); maybeHint(); }, 700);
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

// ---------------- keyboard (for parents) ----------------
window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') cam.yawGoal -= STEP;
  else if (e.key === 'ArrowRight') cam.yawGoal += STEP;
  else if ((e.key === 'z' || e.key === 'Z') && !e.altKey) undo();
  else if (e.key === 'Escape' && drag) { restoreLifted(); finishDrag(); }
});

// ---------------- layout changes: rotation, resize, theme ----------------
let resizeQueued = false;
function onResize() {
  if (resizeQueued) return;
  resizeQueued = true;
  requestAnimationFrame(() => {
    resizeQueued = false;
    if (drag) { restoreLifted(); finishDrag(); }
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
let dirty = true, last = performance.now(), slow = 0, rendered = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const camMoved = stepCamera(dt);
  let active = camMoved;
  stepHold(now);
  if (drag && drag.moved && aim) {
    if (aim.over) { cand = null; }
    else if (aim.fresh || camMoved) {
      aim.fresh = false;
      const next = findCandidate(aim.x, aim.y, drag.shape);
      if (next && !sameCand(next, cand)) sfx.tick();
      cand = next;
    }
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
  active = stepSparks(dt) || active;
  active = stepFlying(dt) || active;
  if (dirty || active) {
    renderer.render(scene, camera);
    dirty = false;
    // adaptive resolution: step down when frames run long
    rendered++;
    if (dt > 0.024) slow++;
    if (rendered >= 60) {
      if (slow > 30 && dpr > 1) { dpr = Math.max(1, dpr - 0.25); renderer.setPixelRatio(dpr); pMat.uniforms.dpr.value = dpr; measure(); }
      rendered = 0; slow = 0;
    }
  }
  requestAnimationFrame(frame);
}

// ---------------- start ----------------
applyTheme();
measure();
rebuildMeshes();
fitView(true);
applyCamera();
updateButtons();
maybeHint();
requestAnimationFrame(frame);

// test hooks
window.__mm = {
  world, cam,
  screen: (v) => toScreen(v),
  at: (x, y, z) => toScreen(new V3(x, y, z)),
  centre: (ti) => { const c = world.tiles[ti].center; return { x: c.x, y: c.y, z: c.z }; },
  edgeMid: (ti, ei) => toScreen(world.tiles[ti].edges[ei].mid),
  count: () => world.tiles.length,
  closed: () => world.tiles.length > 0 && world.tiles.every(t => t.bonds.every(Boolean)),
  stage: () => ({ ...view }),
};
