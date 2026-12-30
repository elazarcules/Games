// Three steering methods. Default: large floating joystick with automatic gas.
import { clamp } from './util.js';
export const input = { steer: 0, gas: 0, brake: 0, scoop: false, horn: false, mode: 'joy', tiltOK: false, tiltRaw: 0, zero: null };
const $ = id => document.getElementById(id), keys = {};
let joyId = null, L = 0, R = 0, joy = 0, onTilt = 0, sm = 0;

function press(el, down, up) {
  const ids = new Set();
  el.addEventListener('pointerdown', e => { e.preventDefault(); ids.add(e.pointerId); try { el.setPointerCapture(e.pointerId); } catch (_) { } el.classList.add('on'); down(); });
  const end = e => { if (ids.delete(e.pointerId) && !ids.size) { el.classList.remove('on'); up?.(); } };
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(n => el.addEventListener(n, end));
}
export function initInput() {
  const zone = $('joyzone'), base = $('joy'), knob = $('knob'); let cx = 0;
  const mv = e => { const r = base.offsetWidth * .36, d = clamp((SCREEN.point(e).x - cx) / r, -1, 1); joy = Math.sign(d) * Math.max(0, (Math.abs(d) - .1) / .9); knob.style.transform = `translate(${d * r}px,0)`; };
  zone.addEventListener('pointerdown', e => { if (joyId !== null) return; e.preventDefault(); joyId = e.pointerId; try { zone.setPointerCapture(joyId); } catch (_) { } const z = SCREEN.rect(zone), w = base.offsetWidth / 2; cx = clamp(SCREEN.point(e).x, z.left + w * .7, z.right - w * .5); base.style.left = cx - z.left + 'px'; base.classList.add('on'); mv(e); });
  zone.addEventListener('pointermove', e => { if (e.pointerId === joyId) mv(e); });
  const end = e => { if (e.pointerId !== joyId) return; joyId = null; joy = 0; knob.style.transform = ''; base.style.left = ''; base.classList.remove('on'); };
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(n => zone.addEventListener(n, end));
  press($('bL'), () => L = 1, () => L = 0); press($('bR'), () => R = 1, () => R = 0);
  press($('bBrake'), () => input.brake = 1, () => input.brake = 0); press($('bGas'), () => input.gas = 1, () => input.gas = 0);
  press($('bScoop'), () => input.scoop = true); press($('bHorn'), () => input.horn = true);
  addEventListener('keydown', e => { keys[e.code] = 1; if (e.repeat) return; if (e.code === 'Space') { input.scoop = true; e.preventDefault(); } if (e.code === 'KeyH') input.horn = true; });
  addEventListener('keyup', e => { keys[e.code] = 0; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = 0; L = R = joy = 0; input.brake = input.gas = 0; });
  addEventListener('contextmenu', e => e.preventDefault());
}
// signed roll of the device around the screen's viewing axis, from the gravity direction
function orient(e) {
  if (e.beta == null || e.gamma == null) return;
  const b = e.beta * Math.PI / 180, g = e.gamma * Math.PI / 180, gx = Math.cos(b) * Math.sin(g), gy = -Math.sin(b);
  const a = (screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI / 180 + (SCREEN.rot ? Math.PI / 2 : 0);
  const sx = gx * Math.cos(a) - gy * Math.sin(a);
  input.tiltRaw = Math.asin(clamp(sx, -1, 1)); onTilt = performance.now(); input.tiltOK = true;
}
let perm = null, permState = ''; try { window.claude?.use?.('permissions').then(async p => { perm = p; if (p?.state) permState = await p.state('motion'); }).catch(() => { }); } catch (e) { } // only inside a hosted page
// ---- gamepad (standard mapping). Polled every frame, also while paused, so menus work
export const pad = { on: false, steer: 0, gas: 0, brake: 0, ps: false, rumble: true }; let was = [], rep = 0, dirWas = '';
const getPad = () => { try { return [...(navigator.getGamepads?.() || [])].find(p => p && p.connected && p.buttons.length >= 10) || null; } catch (e) { return null; } }; // may be forbidden inside a frame
export function pollPad(now) { // -> what was pressed this frame: {a,b,x,y,start} and a repeating {dx,dy}
  const p = getPad(), ev = { dx: 0, dy: 0 }; if (!p) { if (pad.on) Object.assign(pad, { on: false, steer: 0, gas: 0, brake: 0 }); return ev; } pad.on = true; pad.ps = !/xbox|xinput|045e/i.test(p.id);
  const B = p.buttons.map(b => b.value ?? +b.pressed), ax = p.axes[0] || 0, ay = p.axes[1] || 0, dz = Math.abs(ax) < .12 ? 0 : (Math.abs(ax) - .12) / .88; pad.steer = Math.sign(ax) * dz ** 1.35 + (B[15] > .5 ? 1 : 0) - (B[14] > .5 ? 1 : 0); pad.steer = clamp(pad.steer, -1, 1); pad.gas = B[7] || 0; pad.brake = B[6] || 0;
  const edge = i => B[i] > .5 && !(was[i] > .5); ev.a = edge(0); ev.b = edge(1); ev.x = edge(2); ev.y = edge(3); ev.start = edge(9); was = B;
  const dx = B[15] > .5 || ax > .6 ? 1 : B[14] > .5 || ax < -.6 ? -1 : 0, dy = B[13] > .5 || ay > .6 ? 1 : B[12] > .5 || ay < -.6 ? -1 : 0, k = dx + ',' + dy; if (k !== dirWas) { dirWas = k; rep = now + 420; ev.dx = dx; ev.dy = dy; } else if ((dx || dy) && now > rep) { rep = now + 130; ev.dx = dx; ev.dy = dy; } return ev;
}
export function rumble(strong, weak, ms) { if (!pad.rumble) return; try { const p = getPad(); if (p) { const h = p.vibrationActuator; if (h?.playEffect) h.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: clamp(strong), weakMagnitude: clamp(weak) }).catch?.(() => { }); else (p.hapticActuators?.[0])?.pulse?.(clamp(Math.max(strong, weak)), ms); } else if (strong > .35) navigator.vibrate?.(Math.min(60, ms)); } catch (e) { } }
export async function enableTilt() {
  if (perm && permState !== 'granted') try { await perm.request(['motion']); } catch (e) { }
  try { const D = window.DeviceOrientationEvent; if (D?.requestPermission) { if (await D.requestPermission() !== 'granted') return false; } } catch (e) { return false; }
  removeEventListener('deviceorientation', orient); addEventListener('deviceorientation', orient); input.tiltOK = false;
  await new Promise(r => setTimeout(r, 1100)); return input.tiltOK;
}
export const calibrate = () => { input.zero = input.tiltRaw; };
export function readInput(dt) {
  let s = 0;
  if (input.mode === 'joy') s = joy; else if (input.mode === 'btn') s = R - L;
  else if (input.tiltOK) { if (input.zero == null) calibrate(); const d = (input.tiltRaw - input.zero) * 180 / Math.PI, a = Math.abs(d); s = Math.sign(d) * clamp((a - 3) / 19, 0, 1); }
  const k = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0); if (k) s = k; if (Math.abs(pad.steer) > .02) s = pad.steer;
  sm += (s - sm) * (1 - Math.exp(-(input.mode === 'joy' ? 14 : 8) * dt)); if (Math.abs(sm) < .01 && !s) sm = 0;
  input.steer = sm; input.kGas = keys.ArrowUp || keys.KeyW || pad.gas > .1 ? 1 : 0; input.kBrake = keys.ArrowDown || keys.KeyS || pad.brake > .1 ? 1 : 0;
}
export const take = k => { const v = input[k]; input[k] = false; return v; };
