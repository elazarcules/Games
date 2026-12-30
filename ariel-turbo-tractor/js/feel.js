// =====================================================================================
// feel.js : how driving feels. No physics is changed here, it only reads the vehicle.
//   ChaseCam  spring arm behind the tractor: yaw, length, height and lens are damped springs, so it hangs back when
//             you pull away, closes up when you brake, swings wide in bends and dips when you land
//   Gearbox   turns speed into engine revs with real gear changes, for the sound, the exhaust and a nod of the camera
// =====================================================================================
import * as THREE from 'three';
const cl = (x, a, b) => x < a ? a : x > b ? b : x, ss = (a, b, x) => { x = cl((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
// exact step of a damped spring (under- or critically damped), the same at 30, 60 and 120 fps
class Spring { constructor(x, w, z) { this.x = x; this.v = 0; this.w = w; this.z = Math.min(z, .999); } to(t, dt) { const { w, z } = this, d = w * Math.sqrt(1 - z * z), e = Math.exp(-z * w * dt), c = Math.cos(d * dt), s = Math.sin(d * dt), y = this.x - t, B = (this.v + z * w * y) / d; this.x = t + e * (y * c + B * s); this.v = e * ((B * d - z * w * y) * c - (y * d + z * w * B) * s); return this.x; } snap(x) { this.x = x; this.v = 0; } }
const noise = (t, k) => (Math.sin(t * 31.7 + k * 1.7) + Math.sin(t * 47.3 + k * 4.1) * .7 + Math.sin(t * 73.1 + k * 2.3) * .4) / 2.1;

export class ChaseCam {
  constructor() { this.yaw = new Spring(0, 5.8, .86); this.arm = new Spring(0, 4.8, .6); this.y = new Spring(0, 8.5, .95); this.dip = new Spring(0, 13, .42); this.lens = new Spring(56, 4.6, .8); this.roll = new Spring(0, 5, .8); this.clear = 1; this.trauma = 0; this.t = 0; this.shakes = true; this.eye = new THREE.Vector3(); this.look = new THREE.Vector3(); this.fov = 56; this.rot = [0, 0, 0]; }
  reset(q, fov) { this.yaw.snap(q.h); this.arm.snap(0); this.y.snap(q.y); this.dip.snap(0); this.lens.snap(fov); this.roll.snap(0); this.trauma = 0; this.clear = 1; }
  hit(k, push = 0, side = 0) { this.trauma = Math.min(1, this.trauma + k); this.arm.v -= push; this.yaw.v += side; } // a knock shoves the camera as well
  drop(k) { this.dip.v -= k; }
  // o: { base lens, low screen, solids, ground, rough, boost }
  update(dt, q, o) {
    this.t += dt; const v = Math.max(0, q.v), z = q.size, sh = Math.sin, ch = Math.cos; this.yaw.to(this.yaw.x + wrap(q.h - this.yaw.x), dt); const a = this.yaw.x;
    const pull = this.arm.to(cl(q.accel * .24, -1.25, 1.1) + (o.boost ? .9 : 0), dt), y = this.y.to(q.y, dt), dip = this.dip.to(0, dt); let L = (8.6 + v * .13) * (.5 + .5 * z) + q.lift * .7 + pull;
    // the arm shortens when something big stands between the lens and the tractor
    const off = o.high ? 1.25 : 0, ex = -sh(a), ez = -ch(a); let free = 1; for (const s of o.solids) { if (s.r < 1.8) continue; const dx = s.x - q.x, dz = s.z - q.z; if (dx * dx + dz * dz > 400) continue; const t = dx * ex + dz * ez; if (t < 3 || t > L + s.r) continue; const d = Math.abs(dx * ez - dz * ex); if (d < s.r + .3) free = Math.min(free, Math.max(.5, (t - s.r - .4) / L)); }
    this.clear += (free - this.clear) * (1 - Math.exp(-(free < this.clear ? 9 : 1.8) * dt)); L *= this.clear;
    this.eye.set(q.x + ex * L - ez * off, y + (o.high ? 5.5 : 4.35) * (.5 + .5 * z) - Math.min(q.lift, 2.6) * .45 + (1 - this.clear) * 1.6 + dip * .5, q.z + ez * L + ex * off); // a little to the side for the sled, so the corgi is not hidden behind the driver
    for (const f of [1, .66]) { const g = o.ground(q.x + ex * L * f, q.z + ez * L * f) + (f === 1 ? .9 : .4 - (1 - f) * 2); if (this.eye.y < g) this.eye.y = g; } // stays above hills
    const la = a - q.yr * .09; const F = o.high ? 7.6 : 6.5; this.look.set(q.x + sh(la) * F, y + (o.low ? .6 : o.high ? 1.95 : 1.5) + q.lift * .75 + dip * .2, q.z + ch(la) * F); // looks a little into the bend
    this.fov = this.lens.to(o.base - 3 + 11 * ss(3, 15.5, v) + (o.boost ? 8 : 0) + cl(q.accel, -3, 3) * .5, dt); const lean = this.roll.to(cl(q.side, -7, 7) * -.0042, dt);
    // shake: strength is trauma squared, so small knocks stay small. Rough ground and hard acceleration add a faint tremble
    this.trauma = Math.max(0, this.trauma - dt * 1.35); const hum = q.air ? 0 : Math.min(.0016, o.rough * v * .0021) + Math.max(0, q.accel - 2.2) * .00034 + (o.boost ? .0011 : 0), s = this.shakes ? this.trauma * this.trauma * .05 + hum : 0; this.rot[0] = noise(this.t, 1) * s; this.rot[1] = noise(this.t, 5) * s * .7; this.rot[2] = noise(this.t, 9) * s * .8 + (this.shakes ? lean : 0);
  }
  apply(cam) { cam.rotateX(this.rot[0]); cam.rotateY(this.rot[1]); cam.rotateZ(this.rot[2]); }
}

const TOP = [2.8, 5.6, 9.2, 15.5];
export class Gearbox {
  constructor() { this.reset(); }
  reset() { this.g = 0; this.rpm = .12; this.cut = 0; this.load = 0; }
  // returns 1 on an up-shift, -1 on a down-shift, 0 otherwise
  update(dt, q, gas) {
    const v = Math.abs(q.v); let ev = 0; this.cut = Math.max(0, this.cut - dt); if (!this.cut && !q.air) { if (this.g < 3 && v > TOP[this.g] * .96) { this.g++; this.cut = .22; ev = 1; } else if (this.g && v < TOP[this.g - 1] * .72) { this.g--; this.cut = .16; ev = -1; } }
    const low = this.g ? TOP[this.g - 1] * .35 : 0, r = cl(.12 + .8 * (v - low * .4) / (TOP[this.g] - low * .4), .12, 1); const want = q.air ? (gas ? 1 : .4) : cl(r + (q.spin || 0) * .35 + (q.turbo > 0 ? .12 : 0), .12, 1.1); this.rpm += (want - this.rpm) * (1 - Math.exp(-(this.cut ? 14 : 8) * dt));
    const ld = gas && !this.cut ? cl(.3 + q.accel * .16 + Math.max(0, q.grade || 0) * 2.5, .22, 1) : .05; this.load += (ld - this.load) * (1 - Math.exp(-10 * dt)); return ev;
  }
}
