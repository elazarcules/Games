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
{ // magnets are as strong as the edge the tiles share: half a magnet holds half
  const w = new World(); const b = addFloor(w, 'S');
  const half = edgeCandidates(w, 'S', b, 0, [], { free: true }).find(c => c.offset && Math.abs(c.normal.y) > 0.95);
  const t = half && w.add('S', 'blue', half.m);
  const sim = t && new Sim(w);
  const j = sim && sim.joints[0];
  ok(j && Math.abs(j.str - 0.5) < 0.05, `a half-magnet bond is half as strong (${j ? j.str.toFixed(2) : 'no bond'})`);
  const w2 = new World(); const b2 = addFloor(w2, 'B'); const c2 = edgeCandidates(w2, 'B', b2, 0).filter(c => Math.abs(c.normal.y) < 0.05 && Math.abs(c.centre.y - 0.5) < 0.1).sort((a, c) => a.centre.clone().setY(0).distanceTo(b2.center) - c.centre.clone().setY(0).distanceTo(b2.center))[0];
  w2.add('B', 'blue', c2.m);
  const tot = new Sim(w2).joints.reduce((a, j) => a + j.str, 0); // a long side is two magnet edges
  ok(Math.abs(tot - 2) < 0.05, `two long sides hold twice as much (${tot.toFixed(2)})`);
}
{ // a tile dropped just above a wall's free top edge: the magnets grab it as it lands
  const w = new World(); const b = addFloor(w, 'S'); const wall = upright(w, 'S', b, 0);
  const c = edgeCandidates(w, 'S', wall, topEdge(wall)).find(c => Math.abs(c.normal.y) < 0.05 && c.centre.y > wall.center.y + 0.3);
  const m = c.m.clone(); m.elements[13] += 0.1; // 0.1 above, not bonded
  const loose = new World(); for (const t of w.tiles) loose.add(t.shape, t.color, t.m);
  const top = loose.tiles[loose.tiles.length - 1];
  const fly = new Sim(loose); // compare: without the third tile nothing grabs
  const w3 = new World(); for (const t of w.tiles) w3.add(t.shape, t.color, t.m);
  const t3 = new (w3.tiles[0].constructor)(99, 'S', 'green', m); w3.tiles.push(t3);
  const sim = new Sim(w3); sim.live = true;
  let k = 0; while (k++ < 120 && sim.step(1 / 60)) {}
  ok(sim.made.length >= 1, `falling edges grab each other (${sim.made.length} grabbed)`);
  sim.commit();
  ok(t3.bonds.some(l => l.length), 'the grabbed bond is kept in the build');
}
{ // a poke on the top of a 3-high wall knocks it over; a cube only rocks
  const w = new World(); const b = addFloor(w, 'S'); let t = upright(w, 'S', b, 0);
  for (let k = 0; k < 2; k++) t = upright(w, 'S', t, topEdge(t));
  const sim = new Sim(w); sim.live = true;
  const n = t.normal.clone();
  sim.poke(t, t.edges[topEdge(t)].mid, n, 7);
  let k = 0; while (k++ < 300 && sim.step(1 / 60)) {}
  ok(sim.drift() > 1, `a poke knocks a 3-high wall down (drift ${sim.drift().toFixed(2)})`);
  const wc = new World(); const bc = addFloor(wc, 'S');
  for (let i = 0; i < 4; i++) upright(wc, 'S', bc, i);
  const wall = wc.tiles[1];
  wc.add('S', 'green', edgeCandidates(wc, 'S', wall, topEdge(wall)).sort((a, c) => c.closures - a.closures)[0].m);
  const sc = new Sim(wc); sc.live = true;
  sc.poke(wall, wall.center, wall.normal.clone().multiplyScalar(-1), 7);
  k = 0; while (k++ < 300 && sc.step(1 / 60)) {}
  ok(sc.broken.length === 0, `a closed cube survives a poke (torn ${sc.broken.length}, drift ${sc.drift().toFixed(2)})`);
}
{ // a hand lifts a flat cross of five squares by the middle: the flaps hang down and grab into an open box
  const w = new World();
  const mid = addFloor(w, 'S');
  for (let i = 0; i < 4; i++) w.add('S', 'blue', edgeCandidates(w, 'S', mid, i).find(c => Math.abs(c.normal.y) > 0.99 && c.centre.distanceTo(mid.center) > 0.9).m);
  const sim = new Sim(w); sim.live = true;
  const p = mid.center.clone();
  sim.grab(mid, p);
  for (let k = 0; k < 180; k++) { sim.handTo(p.clone().setY(Math.min(1.6, k / 60 * 1.6))); sim.step(1 / 60); }
  sim.setDown(); for (let k = 0; k < 300 && sim.hand; k++) sim.step(1 / 60);
  let k = 0; while (k++ < 400 && sim.step(1 / 60)) {}
  sim.commit();
  const bonds = w.tiles.reduce((a, t) => a + t.bonds.reduce((x, l) => x + l.length, 0), 0) / 2;
  ok(bonds === 8, `lifting a flat cross by the middle folds it into a box (${bonds} bonds)`);
}
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
