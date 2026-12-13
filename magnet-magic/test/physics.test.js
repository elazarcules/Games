// Real physics: sturdy builds stand, flimsy ones fall, overloaded magnets tear.
import { Vector3 } from 'three';
import { World, floorCandidate, edgeCandidates } from '../src/geom.js';
import { Sim } from '../src/physics.js';
import { entryById, resolveEntry } from '../src/library.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
function run(w, secs = 3) {
  const sim = new Sim(w);
  let t = 0, moving = true;
  const t0 = Date.now();
  while (t < secs && moving) { moving = sim.step(1 / 60); t += 1 / 60; }
  return { sim, drift: sim.drift(), broken: sim.broken.length, t, ms: Date.now() - t0, settled: !moving };
}
const addFloor = (w, s, x = 0, z = 0) => w.add(s, 'red', floorCandidate(w, s, new Vector3(x, 0, z)).m);
const upright = (w, s, t, i) => { const c = edgeCandidates(w, s, t, i).find(c => Math.abs(c.normal.y) < 0.05 && c.centre.y > t.center.y + 0.3); return c && w.add(s, 'blue', c.m); };
const topEdge = (t) => t.edges.findIndex((e, k) => !t.bonds[k].length && Math.abs(e.a.y - e.b.y) < 0.01 && e.a.y > t.center.y + 0.3);

{ // a cube stands
  const w = new World(); const b = addFloor(w, 'S');
  for (let i = 0; i < 4; i++) upright(w, 'S', b, i);
  const wall = w.tiles[1];
  w.add('S', 'green', edgeCandidates(w, 'S', wall, topEdge(wall)).sort((a, c) => c.closures - a.closures)[0].m);
  const r = run(w);
  ok(r.drift < 0.05 && r.broken === 0, `cube stands (drift ${r.drift.toFixed(3)}, ${r.ms} ms)`);
}
{ // a single wall on a floor square stands
  const w = new World(); const b = addFloor(w, 'S'); upright(w, 'S', b, 0);
  const r = run(w);
  ok(r.drift < 0.05, `a lone wall stands (drift ${r.drift.toFixed(3)})`);
}
{ // a tall single-thickness column of squares topples
  const w = new World(); const b = addFloor(w, 'S'); let t = upright(w, 'S', b, 0);
  for (let k = 0; k < 7; k++) t = upright(w, 'S', t, topEdge(t));
  const r = run(w, 4);
  ok(r.drift > 1, `an 8-high single wall topples (drift ${r.drift.toFixed(2)}, torn ${r.broken})`);
}
{ // a long arm sticking out sideways sags or tears
  const w = new World(); const b = addFloor(w, 'S'); const wall = upright(w, 'S', b, 0);
  let arm = edgeCandidates(w, 'S', wall, topEdge(wall)).find(c => Math.abs(c.normal.y) > 0.95 && c.centre.distanceTo(b.center) > 1);
  let t = w.add('S', 'red', arm.m);
  for (let k = 0; k < 3; k++) { const e = t.edges.findIndex((e, i) => !t.bonds[i].length && e.mid.distanceTo(b.center) > t.center.distanceTo(b.center)); const c = edgeCandidates(w, 'S', t, e).find(c => Math.abs(c.normal.y) > 0.95); t = w.add('S', 'red', c.m); }
  const r = run(w, 4);
  ok(r.drift > 0.3, `a 4-square arm can't hold itself up (drift ${r.drift.toFixed(2)}, torn ${r.broken})`);
}
for (const id of ['tower:sq1-10-pyr-rainbow', 'pyramid:4', 'castle:4-2', 'house:2-2-2', 'ball:icosa', 'tower:sq2-20-pyr-sea', 'racer']) {
  const e = entryById(id);
  const w = new World(); w.load(resolveEntry(e).world.serialize());
  const r = run(w, 3.5);
  const H = Math.max(...w.tiles.flatMap(t => t.verts.map(v => v.y)));
  const limit = 0.15 + 0.06 * H; // the app own test for "it stands"
  ok(r.drift < limit && r.broken === 0, `${id} stands (${w.tiles.length} tiles, drift ${r.drift.toFixed(3)}, torn ${r.broken}, ${r.ms} ms for ${r.t.toFixed(1)} s)`);
}
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
