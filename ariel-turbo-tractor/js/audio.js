// =====================================================================================
// audio.js : the sound effects (synthesised, with a few CC0 recordings). The recorded soundtrack lives in music.js
//   buses     sfx / music -> compressor -> speakers, plus a small room for echo between buildings
//   engine()  my tractor: firing pulses, diesel knock, turbo whistle, tyre roll and tyre slip, all following the physics
//   traffic() the rivals, panned, with distance and Doppler        sfx.*  one-shots
//   score()   how tense the race is, 0..1. The tune adds and removes instruments, tempo and key on the bar line
//   say()     Hebrew voice of the device; the music steps back while it speaks
// =====================================================================================
import { LITE } from './device.js';
import { initMusic, playing, musicOn } from './music.js';
let ac, master, fxBus, room, eng, others = [], musicG, duck, noiseB, gravelB; const on = { sfx: true, music: true, voice: true, heat: false };
export const audioPrefs = on;
let unlocked = false;
export function startAudio(ctx) {
  if (!ctx && !unlocked && 'speechSynthesis' in window) { unlocked = true; try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) { } } // iPad only speaks after a first word inside a tap
  if (ac) { ac.resume?.(); return; }
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (ctx) ac = ctx; else try { ac = new AC(LITE ? { sampleRate: 32000 } : {}); } catch (e) { ac = new AC(); } // phones: music takes a third less memory
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -15; comp.ratio.value = 5; comp.attack.value = .004; comp.release.value = .18; const out = gain(.8); comp.connect(out); out.connect(ac.destination);
    master = gain(.8, comp); fxBus = master; const cv = ac.createConvolver(); cv.buffer = buffer(.9, 2, (i, n) => (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2)); cv.normalize = true; room = gain(0); master.connect(room); room.connect(cv); cv.connect(comp);
    noiseB = buffer(2, 1, () => Math.random() * 2 - 1); let e = 0; gravelB = buffer(2, 1, () => { if (Math.random() < .004) e = .4 + Math.random() * .6; e *= .985; return (Math.random() * 2 - 1) * e; });
    buildEngine(); if (!ctx) loadRec(); duck = gain(1, comp); musicG = gain(.15, duck); if (!ctx) { initMusic(ac, duck); document.addEventListener('visibilitychange', () => document.hidden ? ac.suspend?.() : ac.resume?.()); } // silent when another app is open
    if (!ctx) setInterval(tuneTick, 100);
  } catch (e) { ac = null; }
}
// ---- recordings (CC0). Until they arrive, or if one is missing, the synthesised version plays
const rec = {}, REC = ['dog-1', 'dog-3', 'dog-4', 'bird-1', 'bird-2', 'bird-3', 'bird-4', 'car_crash-1', 'car_crash-2', 'splash-1', 'splash-3', 'rain']; let rainN;
function loadRec() { for (const n of REC) fetch(`snd/${n}.mp3`).then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(b => new Promise((y, n2) => ac.decodeAudioData(b, y, n2))).then(b => { rec[n] = b; }).catch(() => { }); }
function play(L, v, { rate = 1, at = 0, d } = {}) { const n = L[Math.random() * L.length | 0], b = rec[n]; if (!ac || !b) return false; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = v; s.connect(g); g.connect(master); const t = ac.currentTime + at; if (d) { g.gain.setValueAtTime(v, t + d * .7); g.gain.linearRampToValueAtTime(0, t + d); s.start(t, 0, d * rate); } else s.start(t); return true; }
export function rainSound(k) { if (!ac || !rec.rain) return; if (!rainN) { if (k < .02) return; const g = gain(0, master), s = ac.createBufferSource(); s.buffer = rec.rain; s.loop = true; s.loopStart = .15; s.loopEnd = rec.rain.duration - .15; s.connect(g); s.start(); rainN = g; } set(rainN.gain, on.sfx ? .34 * k : 0, .3); }
// ---- small building blocks
const gain = (v, to) => { const g = ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
const buffer = (sec, ch, f) => { const n = ac.sampleRate * sec | 0, b = ac.createBuffer(ch, n, ac.sampleRate); for (let c = 0; c < ch; c++) { const a = b.getChannelData(c); for (let i = 0; i < n; i++) a[i] = f(i, n); } return b; };
const filter = (type, f, q, to) => { const n = ac.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; if (to) n.connect(to); return n; };
const osc = (type, f, to) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(); return o; };
const loop = (b, to) => { const s = ac.createBufferSource(); s.buffer = b; s.loop = true; s.connect(to); s.start(); return s; };
const set = (p, v, k = .06) => p.setTargetAtTime(v, ac.currentTime, k);

function buildEngine() {
  const g = gain(0, master), sh = ac.createWaveShaper(), c = new Float32Array(257); for (let i = 0; i < 257; i++) { const x = i / 128 - 1; c[i] = Math.tanh(x * 2.6 + .25) * .8; } sh.curve = c;
  // the pipe: a load-controlled low-pass with two resonances. Tablet speakers have no real bass, so the character sits at 150-900 Hz
  const lp = filter('lowpass', 400, .8, g), r1 = filter('peaking', 165, 1.4, lp), r2 = filter('peaking', 520, 1.8, r1); r1.gain.value = 8; r2.gain.value = 6; sh.connect(r2); const pre = gain(.5, sh), o1 = osc('sawtooth', 30, pre), o2 = osc('sawtooth', 30, pre), half = gain(.6, pre), o3 = osc('square', 15, half);
  const lump = gain(.12); lump.connect(pre.gain); const lfo = osc('sine', 7, lump); // uneven idle
  const kg = gain(0, g), kb = filter('bandpass', 1500, .9, kg), am = gain(0, kb), pulse = gain(.5); loop(noiseB, am); pulse.connect(am.gain); const o4 = osc('square', 30, pulse); // diesel knock: noise gated by the firing pulse
  const tg = gain(0, g), whistle = osc('sine', 2200, tg);
  const eg = gain(0, master), ef = filter('lowpass', 2600, .5, eg), e1 = osc('sawtooth', 180, ef), e2 = osc('sine', 720, ef); // electric motor
  const rg = gain(0, master), rf = filter('bandpass', 500, .6, rg), roll = loop(noiseB, rf), vg = gain(0, master), vf = filter('bandpass', 1500, .5, vg), grit = loop(gravelB, vf); // tyres
  const sg = gain(0, master), sf = filter('bandpass', 900, 2.2, sg), s1 = osc('sawtooth', 640, sf), s2 = osc('sawtooth', 803, sf), ng = gain(0, master), nf = filter('bandpass', 1100, .7, ng); loop(noiseB, nf); // squeal on asphalt, scrabble on loose ground
  const wg = gain(0, master), wf = filter('bandpass', 700, .4, wg); loop(noiseB, wf);
  eng = { g, lp, o1, o2, o3, o4, lfo, lump, kg, kb, tg, whistle, eg, e1, e2, rg, rf, roll, vg, vf, grit, sg, sf, s1, s2, ng, nf, wg, wf };
  others = [0, 1, 2].map(() => { const p = ac.createStereoPanner ? ac.createStereoPanner() : gain(1), a = gain(0, p), l = filter('lowpass', 420, 2, a); p.connect(master); return { p, a, l, o: osc('sawtooth', 40, l), q: osc('square', 20, l) }; });
}
// how each ground sounds: [roll centre Hz, roll volume, grit volume, grit centre Hz]
const GROUND = { asphalt: [620, .05, .004, 2400], pave: [380, .09, .03, 1900], dirt: [300, .09, .34, 1500], grass: [1500, .05, .08, 3200], sand: [2300, .075, .1, 4200], mud: [210, .2, .16, 700] };
// s: { rpm 0..1, load 0..1, v, electric, slip, spin, ground, air, turbo, size }
export function engine(s) {
  if (!eng) return; const E = eng, live = s && on.sfx; if (!live) { for (const k of ['g', 'eg', 'rg', 'vg', 'sg', 'ng', 'wg']) set(E[k].gain, 0, .1); return; }
  const r = s.rpm, L = s.load, f = (25 + r * 52) / (1 + (s.size - 1) * .35), sp = Math.min(1, Math.abs(s.v) / 15), gr = GROUND[s.ground] || GROUND.asphalt, t = s.air ? .02 : .06;
  set(E.g.gain, s.electric || s.dog ? 0 : .13 + .1 * L + .05 * r); set(E.o1.frequency, f, .035); set(E.o2.frequency, f * 1.011, .035); set(E.o3.frequency, f / 2, .035); set(E.o4.frequency, f, .035); set(E.lp.frequency, 260 + r * 620 + L * 900); set(E.lfo.frequency, 5 + r * 9); set(E.lump.gain, .16 * (1 - r)); set(E.kg.gain, .5 - .2 * r + .25 * L); set(E.kb.frequency, 1300 + 900 * r); set(E.whistle.frequency, 1700 + r * 2600 + (s.turbo ? 900 : 0), .18); set(E.tg.gain, .012 * r * L + (s.turbo ? .03 : 0), .15);
  set(E.eg.gain, s.electric && !s.dog ? .018 + .05 * L * (.4 + sp) + .02 * sp : 0); set(E.e1.frequency, 120 + sp * 520); set(E.e2.frequency, 480 + sp * 2100);
  set(E.rf.frequency, gr[0] * (.7 + .6 * sp), t); set(E.rg.gain, s.air ? 0 : gr[1] * sp, t); set(E.roll.playbackRate, .6 + .7 * sp); set(E.vf.frequency, gr[3], .05); set(E.vg.gain, s.air ? 0 : gr[2] * Math.min(1, sp * 1.5), t); set(E.grit.playbackRate, .35 + 1.1 * sp);
  const hard = s.ground === 'asphalt' || s.ground === 'pave', sl = s.air ? 0 : Math.min(1, Math.max(0, (s.slip - .9) / 3) + s.spin * .5); set(E.sg.gain, hard ? .085 * sl : 0, .05); set(E.s1.frequency, 600 + 130 * sl + 6 * s.v); set(E.s2.frequency, 757 + 150 * sl + 7 * s.v); set(E.sf.frequency, 850 + 500 * sl); set(E.ng.gain, (hard ? .07 : .22) * sl, .05); set(E.nf.frequency, hard ? 2100 : 620);
  set(E.wg.gain, .05 * sp * sp + (s.air ? .09 : 0), .15); set(E.wf.frequency, 450 + 700 * sp);
}
// list: { dist, pan -1..1, closing m/s, rpm, electric }
export function traffic(list) { if (!eng) return; others.forEach((o, i) => { const c = on.sfx && list?.[i]; if (!c) { set(o.a.gain, 0, .1); return; } const d = 343 / (343 - Math.max(-60, Math.min(60, c.closing * 2.2))), f = (c.electric ? 120 + 200 * c.rpm : 28 + 46 * c.rpm) * d; set(o.a.gain, .15 / (1 + (c.dist / 7) ** 2), .08); o.p.pan && set(o.p.pan, c.pan, .08); set(o.o.frequency, f, .05); set(o.q.frequency, f / 2, .05); set(o.l.frequency, 1500 / (1 + c.dist / 14) + 160); }); }
export function setSpace(v) { if (room) set(room.gain, v, .3); } // echo: streets a little, open fields none

function tone(f, d = .15, { type = 'sine', v = .25, at = 0, to, out } = {}) {
  if (!ac) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .008); g.gain.exponentialRampToValueAtTime(.0008, t + d); o.connect(g); g.connect(out || master); o.start(t); o.stop(t + d + .03);
}
function hiss(d, f, v, at = 0, out) {
  if (!ac) return; const t = ac.currentTime + at, s = ac.createBufferSource(), q = filter('bandpass', f, 1), g = ac.createGain(); s.buffer = noiseB; q.connect(g); s.connect(q); g.connect(out || master); g.gain.setValueAtTime(v, t); g.gain.linearRampToValueAtTime(0, t + d); s.start(t, Math.random() * 1.2, d + .02);
}
const metal = (v, base = 1) => [311, 547, 893, 1327, 2210].forEach((f, i) => tone(f * base * (1 + Math.random() * .02), .5 - i * .07, { type: i ? 'sine' : 'triangle', v: v * (.16 - i * .024) })); // sheet metal: partials that do not form a chord
let combo = 0, last = 0, lastFw = -9;
export const sfx = {
  coin() { const n = performance.now(); combo = n - last < 900 ? Math.min(combo + 1, 9) : 0; last = n; const f = 880 * Math.pow(2, [0, 2, 4, 5, 7, 9, 11, 12, 14, 16][combo] / 12); tone(f, .16, { v: .2 }); tone(f * 1.5, .25, { v: .13, at: .05 }); },
  item() { [523, 659, 784].forEach((f, i) => tone(f, .2, { type: 'triangle', v: .26, at: i * .06 })); hiss(.18, 900, .25); },
  part() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, .3, { type: 'triangle', v: .26, at: i * .07 })); },
  splash() { play(['splash-1', 'splash-3'], .7); hiss(.55, 700, .8); hiss(.3, 2200, .3, .08); for (let i = 0; i < 5; i++) tone(300 + Math.random() * 500, .07, { to: 900, v: .07, at: .1 + Math.random() * .3 }); },
  // a knock, by speed: body thud, then sheet metal, then bits rattling
  bump(v = 4) { const k = Math.min(1, v / 9); if (k > .55) play(['car_crash-1', 'car_crash-2'], .55 * k, { d: .5 + .7 * k }); tone(130, .16 + .16 * k, { to: 38, v: .35 + .45 * k }); hiss(.06 + .1 * k, 420, .35 + .4 * k); if (k > .25) metal(k, .9 + Math.random() * .25); if (k > .5) for (let i = 0; i < 6; i++) hiss(.03, 2500 + Math.random() * 2500, .12 * k, .12 + Math.random() * .4); },
  clunk(k) { tone(95, .1, { to: 50, v: .3 * k }); hiss(.04, 700, .16 * k); }, // suspension reaching its stops
  shift() { hiss(.05, 1100, .1); tone(210, .05, { to: 120, type: 'triangle', v: .1 }); hiss(.16, 3400, .045, .05); }, // lever and a breath of air
  pass(up) { (up ? [659, 880, 1109] : [494, 392]).forEach((f, i) => tone(f, .16, { type: 'triangle', v: .17, at: i * .07 })); if (up) hiss(.4, 1600, .1); },
  // the corgi: bark, paws on the ground with harness bells, teeth on thin air
  bark(p = 1) { if (play(['dog-1', 'dog-3', 'dog-4'], .75, { rate: 1.12 * p })) { play(['dog-1', 'dog-3', 'dog-4'], .6, { rate: 1.16 * p, at: .27 }); return; } [0, .19].forEach((at, i) => { tone((430 + 40 * i) * p, .13, { type: 'sawtooth', to: 210 * p, v: .2, at }); tone(860 * p, .09, { type: 'triangle', to: 380 * p, v: .22, at }); hiss(.08, 1400 * p, .3, at); }); },
  paw(k, soft) { hiss(.035, soft ? 420 : 1250, .1 * k); if (Math.random() < .5) [2637, 3322].forEach((f, i) => tone(f * (1 + Math.random() * .03), .1, { v: .016 * k, at: i * .015 })); }, chomp() { hiss(.03, 2600, .4); tone(240, .05, { to: 110, type: 'square', v: .12 }); }, flap() { for (let i = 0; i < 12; i++) hiss(.04, 700 + 300 * (i % 2), .22, i * .075); },
  chirp(f, k) { if (play(f < 900 ? ['bird-3'] : ['bird-1', 'bird-2', 'bird-4'], .5 * k, { d: 1.7, rate: .95 + Math.random() * .2 })) return; const n = f < 900 ? 3 : 2 + Math.random() * 3 | 0; for (let i = 0; i < n; i++) f < 900 ? tone(f, .16, { to: f * .82, v: .09 * k, at: i * .24 }) : tone(f * (1 + Math.random() * .12), .07, { to: f * (i % 2 ? 1.3 : .8), v: .06 * k, at: i * .1 }); }, flutter(k) { for (let i = 0; i < 14; i++) hiss(.035, 900 + 500 * (i % 2), .22 * k * (1 - i / 16), i * .055); },
  hyd() { tone(180, .45, { type: 'sawtooth', to: 320, v: .05 }); hiss(.4, 1800, .08); },
  horn() { [311, 392].forEach(f => { tone(f, .22, { type: 'square', v: .1 }); tone(f, .42, { type: 'square', v: .1, at: .28 }); }); },
  giggle() { for (let i = 0; i < 7; i++) tone(760 + Math.random() * 260 - i * 22, .09, { type: 'triangle', to: 980 - i * 30, v: .2, at: i * .105 }); },
  beep(hi) { tone(hi ? 1046 : 523, hi ? .55 : .2, { type: 'triangle', v: .35 }); }, tick() { tone(660, .05, { v: .12 }); }, tap() { tone(420, .07, { type: 'triangle', v: .22, to: 640 }); },
  // Avigail is coming up: a friendly bell, twice and quicker when she is close
  ahead(close) { (close ? [988, 1319, 988, 1319] : [784, 988, 1319]).forEach((f, i) => { const at = i * (close ? .11 : .15); tone(f, .5, { type: 'triangle', v: .3, at }); tone(f * 2, .3, { v: .1, at }); }); },
  whoosh() { hiss(.9, 900, .35); hiss(.6, 2400, .2, .1); },
  land(t = .8) { const k = Math.min(1, .35 + t * .55); tone(95, .25 + .15 * k, { to: 30, v: .95 * k }); hiss(.22, 260, .7 * k); metal(.6 * k, .7); hiss(.35, 2600, .12 * k, .06); },
  scrape() { hiss(.3, 3600, .16); }, knock(v) { const k = Math.min(1, v / 9); tone(190, .12, { to: 85, type: 'triangle', v: .35 * k + .1 }); hiss(.07, 1500, .3 * k + .08); }, firework() { const t = ac?.currentTime ?? 0; if (!ac || t - lastFw < .85) return; lastFw = t; // far away and soft: a breath of air, a round thump, and a few twinkling bells in tune with each other. Never more than one a second, however many are in the sky
    const v = .7 + Math.random() * .3, k = Math.random() * 3 | 0; tone(82, .4, { to: 46, v: .1 * v, at: .1 }); hiss(.5, 240, .05 * v, .1); for (let n = 0; n < 4; n++) tone([1047, 1175, 1319, 1568, 1760, 2093][k + n - (n > 2 ? 1 : 0)], .35, { v: .016 * v, at: .22 + n * .07 + Math.random() * .04 }); },
  mega() { [131, 196, 262, 330, 392, 523, 659, 784].forEach((f, i) => { tone(f, .7, { type: 'sawtooth', v: .13, at: i * .075 }); tone(f * 2, .5, { type: 'triangle', v: .16, at: i * .075 }); }); tone(60, 1.1, { to: 28, v: 1, at: .6 }); hiss(.9, 300, .7, .6); },
  win() { if (playing()) return; /* the recorded finish tune says it better */ [523, 523, 523, 698, 880, 1047, 880, 1047].forEach((f, i) => tone(f, i > 6 ? .7 : .2, { type: 'triangle', v: .28, at: [0, .13, .26, .39, .55, .71, .9, 1.05][i] })); }
};
for (const k in sfx) { const f = sfx[k]; sfx[k] = (...a) => { if (on.sfx) f(...a); }; }

// ---- the tune. Same melody as always; the race decides who plays along
const MEL = [0, 4, 7, 9, 7, 4, 2, 4, 0, 4, 7, 12, 9, 7, 9, -1, 5, 9, 12, 9, 7, 4, 2, 4, 7, 5, 4, 2, 0, 2, 0, -1], BASS = [0, 0, 0, 7, 5, 0, 7, 0], M = { want: .1, cur: .1, key: 0, wantKey: 0, i: 0, next: 0 };
export function score(tension, final) { M.want = tension; M.wantKey = final ? 2 : 0; }
export const scoreNow = () => ({ ...M });
export function tuneTick() {
  if (!ac || !musicG) return; musicOn(on.music); if (playing() || !on.music || (ac.state !== 'running' && !ac.startRendering) || document.hidden) { M.next = ac.currentTime + .2; return; } if (M.next < ac.currentTime) M.next = ac.currentTime + .1;
  while (M.next < ac.currentTime + .4) { const i = M.i, at = M.next - ac.currentTime, st = i % 8, out = musicG;
    if (st === 0) { const w = on.heat ? 1 : M.want; M.cur += Math.max(-.3, Math.min(.45, w - M.cur)); M.key = M.wantKey; } // instruments enter fast, leave gently, and only on the bar line
    const x = M.cur, n = (b, s) => b * Math.pow(2, (s + M.key) / 12), m = MEL[i % 32], b = BASS[(i >> 2) % 8], fade = (a, z) => Math.max(0, Math.min(1, (x - a) / (z - a)));
    if (m >= 0 && (i % 64 < 48 || i % 2 === 0)) { tone(n(392, m), .26, { type: 'triangle', v: .5, at, out }); if (x > .8) tone(n(784, m), .16, { type: 'square', v: .09, at, out }); }
    if (i % 4 === 0) tone(n(98, b), .3, { type: 'triangle', v: .9, at, out }); if (i % 4 === 2) [4, 7, 12].forEach(s => tone(n(196, b + s), .1, { type: 'square', v: .09, at, out }));
    if (st === 0 && x < .3) [0, 7, 16].forEach(s => tone(n(196, b + s), 1.3, { v: .22, at, out })); // calm: a soft held chord
    const dr = fade(.2, .45), hat = fade(.35, .6), arp = fade(.5, .75), brass = fade(.72, .95);
    if (dr && (st === 0 || (x > .55 && st === 4))) tone(125, .16, { to: 42, v: 1 + 1.2 * dr, at, out }); if (dr && st === 4) hiss(.12, 1700, 1.1 * dr, at, out); if (hat) hiss(.03, 7500, (i % 2 ? .35 : .6) * hat, at, out);
    if (arp) tone(n(98, b) * (i % 2 ? 2 : 1), .15, { type: 'sawtooth', v: .5 * arp, at, out }); if (brass && (st === 0 || st === 3)) [0, 7, 12, 16].forEach(s => tone(n(196, b + s), st ? .2 : .55, { type: 'sawtooth', v: .19 * brass, at, out })); if (x > .5 && i % 32 > 27) hiss(.07, 1900, .5 + (i % 4) * .25, at, out); // roll into the next phrase
    M.i++; M.next += .198 - .034 * x; }
}
let voice, said = 0;
const pick = () => { try { voice = speechSynthesis.getVoices().find(v => /^(he|iw)/i.test(v.lang)); } catch (e) { } };
if (typeof window !== 'undefined' && 'speechSynthesis' in window) { pick(); speechSynthesis.addEventListener?.('voiceschanged', pick); }
export function say(text, urgent = true) {
  if (!on.voice || !('speechSynthesis' in window)) return; if (!voice) pick(); if (!voice) return; const n = performance.now(); if (!urgent && n - said < 2500) return; said = n;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = 'he-IL'; u.voice = voice; u.rate = 1; u.pitch = 1.15; if (duck) { const t = ac.currentTime, d = Math.min(4, .5 + text.length * .07); duck.gain.cancelScheduledValues(t); duck.gain.setTargetAtTime(.4, t, .08); duck.gain.setTargetAtTime(1, t + d, .35); } speechSynthesis.speak(u); } catch (e) { }
}
