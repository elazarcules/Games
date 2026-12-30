// Vehicle physics, no graphics in here. SI units; forces are per unit of mass (m/s2).
// Plane: power-limited engine, rolling and air drag, slopes, a friction circle per surface, side slip.
// Vertical: a rigid chassis on four independent spring/damper wheels, so bumps, lean, dive and jumps emerge by themselves.
export const G = 9.81, STEP = 1 / 120;
const cl = (x, a, b) => x < a ? a : x > b ? b : x;
// mu = tyre friction, roll = rolling resistance, grip = how fast side slip is scrubbed off (1/s), rough = bumpiness (m)
export const SURF = {
  asphalt: { mu: .95, roll: .25, grip: 11, rough: .003 }, pave: { mu: .85, roll: .4, grip: 9, rough: .012 }, dirt: { mu: .74, roll: .5, grip: 6.5, rough: .02 },
  grass: { mu: .58, roll: 1.5, grip: 4.6, rough: .045 }, sand: { mu: .52, roll: 2, grip: 3.8, rough: .04 }, mud: { mu: .4, roll: 1.7, grip: 2.2, rough: .02 }
};
// What the tyres really stand on. Crossing an edge blends over a metre and a half, spinning digs into soft ground,
// and mud stays in the tread for a while after leaving it. Returns a surface for plane(); no allocation per step.
const SOFT = { dirt: .25, grass: .5, sand: 1, mud: 1 }, KEYS = Object.keys(SURF), nameOf = S => KEYS.find(k => SURF[k] === S);
export const surfName = q => q.gn || 'asphalt';
export function contact(q, S, dt, acc) {
  const v = Math.abs(q.v), m = q.mix ??= { ...S }, f = 1 - Math.exp(-(v / 1.5 + 2.5) * dt); if (q.gs !== S) { q.gs = S; q.gn = nameOf(S); } m.mu += (S.mu - m.mu) * f; m.roll += (S.roll - m.roll) * f; m.grip += (S.grip - m.grip) * f; m.rough = S.rough;
  const soft = SOFT[q.gn] || 0, grip = m.mu * G * cl(q.load, 0, 1.5); q.spin += ((q.air ? 0 : cl(acc / Math.max(1, grip) - .92, 0, 1) * (1 - cl(v / 13, 0, .75))) - q.spin) * Math.min(1, dt * 7);
  q.dig = cl(q.dig + (q.spin * soft * 1.6 - (.25 + v * .16) * q.dig) * dt, 0, 1); q.wet = q.gn === 'mud' ? Math.min(1, q.wet + dt * 3) : Math.max(0, q.wet - v * dt / 26);
  const w = q.gn === 'mud' ? 0 : q.wet, o = q.eff ??= {}; o.mu = m.mu * (1 - .14 * w) * (1 - .1 * q.spin); o.grip = m.grip * (1 - .32 * w); o.roll = m.roll + q.dig * .7 + (soft ? soft * .035 * Math.min(v, 9) : 0); o.rough = m.rough; return o; // soft ground is pushed aside, so it costs more the faster you go
}
const DROOP = .11, WHEELS = [[1, 1.5, 1 / 6], [-1, 1.5, 1 / 6], [1, -.75, 1 / 3], [-1, -.75, 1 / 3]]; // x, z, share of the weight: one third front, two thirds rear
const KP = 1.4, KR = .75; // radii of gyration squared, pitch and roll

export function still(q) { q.vx = q.vz = q.yr = q.v = q.slip = 0; }
export function initBody(q) { still(q); Object.assign(q, { by: null, vy: 0, pit: 0, rol: 0, vp: 0, vr: 0, gp: [0, 0, 0, 0], comp: [0, 0, 0, 0], load: 1, airT: 0, air: 0, lift: 0, spin: 0, dig: 0, wet: 0, mix: null, gs: null, along: 0, side: 0, grade: 0 }); }

// c: steer -1..1 (right +), tv wanted speed, acc / dec limits
export function plane(q, dt, c, S) {
  const N = cl(q.load, 0, 1.5), D = q.def; let sh = Math.sin(q.h), ch = Math.cos(q.h), vf = q.vx * sh + q.vz * ch; const vl0 = -q.vx * ch + q.vz * sh;
  // steering: wanted yaw rate, limited by what the tyres can hold (understeer), reached through yaw inertia
  const nose = cl(1 + ((q.comp[0] + q.comp[1]) - (q.comp[2] + q.comp[3])) * 1.1, .82, 1.15); // weight on the front wheels: brake into a bend and it bites, accelerate and it runs wide
  const cap = S.mu * G * N * .96 * nose / Math.max(3, Math.abs(vf)), want = cl(c.steer * D.turn * .84 * cl(vf / 4.5, -1, 1), -cap, cap);
  q.yr += (want - q.yr) * Math.min(1, (N > .05 ? 20 / D.mass ** .6 : .4) * dt); q.h -= q.yr * dt; sh = Math.sin(q.h); ch = Math.cos(q.h); vf = q.vx * sh + q.vz * ch; let vl = -q.vx * ch + q.vz * sh;
  // along the wheels
  let a = 0; const mg = S.mu * G * N, e = c.tv - vf; if (N > .05) { if (e > 0) a = Math.min(c.acc, D.power / Math.max(1.5, Math.abs(vf)), e * 5); else a = Math.max(-c.dec, e * (c.tv <= 0 && vf > 0 ? 12 : 3)); a = cl(a, -mg, mg); }
  const res = (S.roll * N + .0065 * vf * vf) * Math.sign(vf) * Math.min(1, Math.abs(vf) * 2), slope = N > .05 ? G * Math.sin(Math.atan(q.grade)) * .85 : 0; const hold = c.tv === 0 && Math.abs(vf) < .5; if (hold) a = -vf * 10;
  const af = a - (hold ? 0 : res + slope); vf += af * dt;
  // across the wheels: whatever friction is left in the circle
  const mlat = Math.sqrt(Math.max(.05, mg * mg - a * a * .8)) * (N > .05 ? 1 : 0), al = cl(-vl * S.grip, -mlat, mlat); vl += al * dt;
  q.vx = sh * vf - ch * vl; q.vz = ch * vf + sh * vl; q.x += q.vx * dt; q.z += q.vz * dt; q.v = vf; q.slip = Math.abs(vl); q.along = af; q.side = vf * q.yr; return vl0;
}
// ground(lx, lz) -> height under a wheel
export function suspension(q, dt, ground, first) {
  const s = q.size, sinp = Math.sin(q.pit), sinr = Math.sin(q.rol), com = (.85 + q.top) * s; let F = 0, tp = 0, tr = 0, touch = 0;
  if (q.by === null) { let m = 0; const g = WHEELS.map(w => ground(w[0] * s, w[1] * s)); q.gp = g; for (let i = 0; i < 4; i++) m += g[i] * WHEELS[i][2]; q.by = m; q.pit = Math.atan2((g[2] + g[3] - g[0] - g[1]) / 2, 2.25 * s); q.rol = Math.atan2((g[0] + g[2] - g[1] - g[3]) / 2, 2 * s); }
  for (let i = 0; i < 4; i++) { const w = WHEELS[i], lx = w[0] * s, lz = w[1] * s; let g = ground(lx, lz); const up = (6 + Math.abs(q.v)) * dt; if (g > q.gp[i] + up) g = q.gp[i] + up; // a tyre climbs an edge, it does not teleport up it
    const vg = cl((g - q.gp[i]) / dt, -8, 8), yi = q.by - sinp * lz + sinr * lx, vyi = q.vy - q.vp * lz + q.vr * lx, x = g - yi; q.gp[i] = g; q.comp[i] = x; if (x <= -DROOP) continue; const k = G * w[2] / DROOP, d = 2 * .42 * Math.sqrt(G / DROOP) * w[2]; let f = k * (x + DROOP) + d * (vg - vyi); if (x > .15) f += k * 9 * (x - .15); f = cl(f, 0, G * 5 * w[2]); F += f; tp -= f * w[1]; tr += f * w[0]; touch++; }
  q.load += (F / G - q.load) * Math.min(1, dt * 30); q.vy += (F - G) * dt; q.vp += tp / KP / s * dt; q.vr += tr / KR / s * dt;
  if (touch) { q.vp -= q.along * com / KP / s * dt; q.vr -= q.side * com / KR / s * dt; } // weight transfer: squat, dive and lean
  else { const f = cl(-Math.atan2(q.vy, Math.max(4, q.v)) * .55, -.3, .3); q.vp += ((f - q.pit) * 16 - q.vp * 6) * dt; q.vr += (-q.rol * 14 - q.vr * 6) * dt; } // in the air the driver levels it out for a safe landing
  q.by += q.vy * dt; q.pit = cl(q.pit + q.vp * dt, -.62, .62); q.rol = cl(q.rol + q.vr * dt, -.42, .42);
  const deep = Math.max(...q.comp) - .34; if (touch && deep > 0) { q.by += deep; if (q.vy < 0) q.vy = 0; }
  if (touch) { if (q.airT > .3) q.landT = q.airT; q.airT = 0; } else q.airT += dt; q.air = q.airT > .09 ? q.airT : 0; q.grade = (q.gp[0] + q.gp[1] - q.gp[2] - q.gp[3]) / (4.5 * s);
}

// ---- contacts. A tractor is two discs: engine/loader in front, axle behind
export const discs = q => { const sh = Math.sin(q.h), ch = Math.cos(q.h), w = (q.def.dual ? 1.75 : 1.3) * q.size, f = 2.15 * q.size; const D = [[q.x - sh * .35 * q.size, q.z - ch * .35 * q.size, w, -.35 * q.size], [q.x + sh * f, q.z + ch * f, 1.05 * q.size, f]]; if (q.dog && !q.dogAside) { const g = 5.5 * q.size; D.push([q.x + sh * g, q.z + ch * g, .8 * q.size, f]); } return D; }; // the corgi is part of the vehicle, so nobody drives through her
const kick = (q, nx, nz, j, arm) => { const sh = Math.sin(q.h), ch = Math.cos(q.h), side = -nx * ch + nz * sh; q.yr = cl(q.yr + side * j * arm * .32, -2.2, 2.2); }; // an off-centre knock also turns it
export function hitStatic(q, x, z, r) {
  let hit = 0; for (const d of discs(q)) { const dx = d[0] - x, dz = d[1] - z, R = r + d[2], l2 = dx * dx + dz * dz; if (l2 >= R * R || l2 < 1e-6) continue; const l = Math.sqrt(l2), nx = dx / l, nz = dz / l; q.x += nx * (R - l); q.z += nz * (R - l); const vn = q.vx * nx + q.vz * nz; if (vn < 0) { q.vx -= nx * vn * 1.28; q.vz -= nz * vn * 1.28; q.vx *= .96; q.vz *= .96; kick(q, nx, nz, -vn, d[3]); hit = Math.max(hit, -vn); } } return hit;
}
export function hitPair(a, b, wa, wb) { // wa, wb: inverse masses, 0 = immovable
  if (Math.abs(a.by - b.by) > 1.5 * Math.max(a.size, b.size)) return 0; let hit = 0; const W = wa + wb; if (!W) return 0; for (const p of discs(a)) for (const s of discs(b)) { const dx = p[0] - s[0], dz = p[1] - s[1], R = p[2] + s[2], l2 = dx * dx + dz * dz; if (l2 >= R * R || l2 < 1e-6) continue; const l = Math.sqrt(l2), nx = dx / l, nz = dz / l, pen = (R - l) * .6; a.x += nx * pen * wa / W; a.z += nz * pen * wa / W; b.x -= nx * pen * wb / W; b.z -= nz * pen * wb / W;
    const vn = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz; if (vn < 0) { const j = -1.2 * vn / W; a.vx += nx * j * wa; a.vz += nz * j * wa; b.vx -= nx * j * wb; b.vz -= nz * j * wb; kick(a, nx, nz, j * wa * .5, p[3]); kick(b, -nx, -nz, j * wb * .5, s[3]); hit = Math.max(hit, -vn); } } return hit;
}
// ---- loose things on the verge: cones, barrels, pumpkins, bales
export function stepLoose(L, dt, cars, ground, keep) {
  let hits = 0; for (const o of L) { for (const q of cars) { if (Math.abs(q.x - o.x) > 6 * q.size || Math.abs(q.z - o.z) > 6 * q.size || q.by - o.y > 1.6) continue; for (const d of discs(q)) { const dx = o.x - d[0], dz = o.z - d[1], R = o.r + d[2] * .95, l = Math.hypot(dx, dz) || .01; if (l >= R) continue; const nx = dx / l, nz = dz / l, vn = (q.vx - o.vx) * nx + (q.vz - o.vz) * nz; o.x += nx * (R - l); o.z += nz * (R - l); o.awake = 3; if (vn > .2) { const j = vn * (1.25 + o.e * .4); o.vx += nx * j; o.vz += nz * j; o.vy += Math.min(6, vn * (.28 + o.e * .3)); q.vx -= nx * vn * o.m / (q.def.mass + o.m); q.vz -= nz * vn * o.m / (q.def.mass + o.m); if (vn > 2.5) hits = Math.max(hits, vn); } } }
    if (!(o.awake > 0)) continue; if (keep) { const dx = o.x - keep.x, dz = o.z - keep.z, l = Math.hypot(dx, dz) || .01; if (l < 2.2) { o.x = keep.x + dx / l * 2.2; o.z = keep.z + dz / l * 2.2; const vn = o.vx * dx / l + o.vz * dz / l; if (vn < 0) { o.vx -= 1.6 * vn * dx / l; o.vz -= 1.6 * vn * dz / l; } } } // nothing ever rolls into Avigail
    const n = Math.max(1, Math.ceil(dt / STEP / 2)), h = dt / n; for (let i = 0; i < n; i++) { o.vy -= G * h; o.x += o.vx * h; o.y += o.vy * h; o.z += o.vz * h; const f = ground(o.x, o.z) + o.r; if (o.y <= f) { o.y = f; if (o.vy < -1) o.vy *= -o.e; else o.vy = 0; const s = Math.exp(-o.f * h); o.vx *= s; o.vz *= s; const t = 1 - Math.exp(-14 * h); o.wx += (o.vz / o.r - o.wx) * t; o.wz += (-o.vx / o.r - o.wz) * t; } }
    const sp = Math.hypot(o.vx, o.vy, o.vz); o.awake = sp > .25 ? 3 : o.awake - dt * 4; } return hits;
}
