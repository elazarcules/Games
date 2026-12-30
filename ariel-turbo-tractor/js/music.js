// =====================================================================================
// music.js : the soundtrack. Recorded music by MintoDog (CC0, see CREDITS.md), a different tune for every track.
//   Each tune has a faster version for the last stretch of the race; there are also tunes for the menu and the finish.
//   Files hold a little of the loop's end before it and of its start after it, so looping is seamless whatever padding the codec adds.
//   Only what is playing and what comes next is kept in memory. Until a tune is there, the synthesised one in audio.js plays.
// =====================================================================================
const LEN = { sunny: 80, 'sunny-fast': 71.11109, raceway: 96, 'raceway-fast': 87.77143, city: 108.3871, 'city-fast': 96, blossom: 102.85714, 'blossom-fast': 92.90322, jungle: 85.71431, 'jungle-fast': 77.41937, sky: 116.36365, 'sky-fast': 106.66667, fever: 85.81819, 'fever-fast': 78.66921, menu: 59.99998, win: 41.81819, done: 40.61537 }, PRE = .2, LEVEL = .5;
const OF = { green: 'sunny', arim: 'city', kfarsaba: 'raceway', park: 'blossom', farm: 'jungle', forest: 'sky', night: 'fever' };
export const tuneOf = (track, last) => (OF[track] || 'sunny') + (last ? '-fast' : '');
let ac, bus, tone, cur = null, on = true, wanted = ''; const got = {}, failed = {};
export function initMusic(ctx, out) { ac = ctx; tone = ac.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 18000; tone.Q.value = .3; bus = ac.createGain(); bus.gain.value = LEVEL; tone.connect(bus); bus.connect(out); if (wanted) load(wanted); }
function load(n) { if (!ac || got[n] || failed[n] > 2) return; got[n] = 'loading'; fetch(`mus/${n}.mp3`).then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(b => new Promise((y, x) => ac.decodeAudioData(b, y, x))).then(b => { got[n] = b; }).catch(() => { delete got[n]; failed[n] = (failed[n] || 0) + 1; }); }
export const prepare = n => { if (n !== cur?.n) load(n); };
function start(n, fade) {
  const t = ac.currentTime, s = ac.createBufferSource(), g = ac.createGain(); s.buffer = got[n]; s.loop = true; s.loopStart = PRE; s.loopEnd = PRE + LEN[n]; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + fade); s.connect(g); g.connect(tone); s.start(t, PRE);
  if (cur) { const o = cur; o.g.gain.cancelScheduledValues(t); o.g.gain.setValueAtTime(o.g.gain.value, t); o.g.gain.linearRampToValueAtTime(0, t + fade * 1.4); o.s.stop(t + fade * 1.4 + .05); } cur = { n, s, g };
}
// called all the time. n: which tune. calm: step back (pause, picking Avigail up). boost: the mega tractor
export function music(n, { calm = 0, boost = false } = {}) {
  if (n !== wanted) { wanted = n; for (const k in got) if (k !== n && k !== cur?.n && got[k] !== 'loading' && !k.startsWith(n)) delete got[k]; } if (!ac) return false; load(n);
  if (cur?.n !== n && got[n] && got[n] !== 'loading') start(n, n.endsWith('-fast') ? .25 : .7);
  const t = ac.currentTime, set = (p, v, k) => p.setTargetAtTime(v, t, k); set(bus.gain, on ? LEVEL * (1 - .45 * calm) : 0, .15); set(tone.frequency, 18000 * Math.pow(.05, calm), .2); if (cur) set(cur.s.playbackRate, boost ? 1.0595 : 1, .12); return true;
}
export const musicOn = v => { on = v; };
export const playing = () => cur ? cur.n : null; // null: nothing recorded is playing yet
