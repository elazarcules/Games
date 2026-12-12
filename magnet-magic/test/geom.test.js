import { Vector3 } from 'three';
import { World, edgeCandidates, floorCandidate } from '../src/geom.js';

let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const up = c => c.centre.y;

function addFloor(w, shape, x = 0, z = 0) {
  const c = floorCandidate(w, shape, new Vector3(x, 0, z));
  return w.add(shape, 'red', c.m);
}
// all candidates on every free edge of tile t
function cands(w, shape, t) {
  return t.edges.flatMap((_, i) => edgeCandidates(w, shape, t, i).map(c => ({ ...c })));
}
function place(w, shape, c) { return w.add(shape, 'blue', c.m); }

// ---- Cube: floor square, four walls standing up, lid closes on all four
{
  const w = new World();
  const base = addFloor(w, 'S');
  for (let i = 0; i < 4; i++) {
    const cs = edgeCandidates(w, 'S', base, i).filter(c => Math.abs(c.normal.y) < 0.01 && up(c) > 0.4);
    ok(cs.length >= 1, `cube wall ${i} has an upright candidate`);
    place(w, 'S', cs[0]);
  }
  const wall = w.tiles[1];
  const top = wall.edges.findIndex((e, k) => !wall.bonds[k].length && e.a.y > 0.9 && e.b.y > 0.9);
  const lids = edgeCandidates(w, 'S', wall, top);
  const best = lids.sort((a, b) => b.closures - a.closures)[0];
  ok(best && best.closures === 3, `lid closes on the other three walls (closures=${best && best.closures})`);
  const lid = place(w, 'S', best);
  ok(lid.bonds.every(b => b.length), 'lid has 4 bonds');
  ok(w.tiles.every(t => t.bonds.every(b => b.length)), 'closed cube: every edge bonded');
  const stack = lids.find(c => up(c) > 1.4);
  ok(!!stack, 'stacking upward was also offered on the wall top');
}

// ---- Square pyramid: four triangles lean in and close
{
  const w = new World();
  const base = addFloor(w, 'S');
  const lean = edgeCandidates(w, 'T', base, 0).filter(c => Math.abs(c.normal.y) > 0.05 && Math.abs(c.normal.y) < 0.99 && up(c) > 0.2);
  ok(lean.length >= 1, 'triangle on a square offers a leaning pose');
  place(w, 'T', lean[0]);
  let lastClosures = 0;
  for (let i = 1; i < 4; i++) {
    const cs = edgeCandidates(w, 'T', base, i).sort((a, b) => b.closures - a.closures);
    lastClosures = cs[0].closures;
    place(w, 'T', cs[0]);
  }
  ok(lastClosures === 2, `last pyramid face closes on both neighbours (closures=${lastClosures})`);
  ok(w.tiles.every(t => t.bonds.every(b => b.length)), 'closed pyramid: every edge bonded');
  const apexes = w.tiles.slice(1).map(t => t.verts.reduce((m, v) => v.y > m.y ? v : m));
  ok(apexes.every(a => a.distanceTo(apexes[0]) < 0.01), 'all four tips meet at one apex');
}

// ---- Tetrahedron from four triangles
{
  const w = new World();
  const base = addFloor(w, 'T');
  for (let i = 0; i < 3; i++) {
    const cs = edgeCandidates(w, 'T', base, i).filter(c => up(c) > 0.1).sort((a, b) => b.closures - a.closures || up(b) - up(a));
    const pick = i === 0 ? cs.find(c => Math.abs(c.normal.y) > 0.05 && Math.abs(c.normal.y) < 0.99) : cs[0];
    place(w, 'T', pick);
  }
  ok(w.tiles.every(t => t.bonds.every(b => b.length)), 'tetrahedron closes');
}

// ---- Rocket nose: tall triangles on a 2-square tower top close into a spire
{
  const w = new World();
  const base = addFloor(w, 'S');
  for (let i = 0; i < 4; i++) place(w, 'S', edgeCandidates(w, 'S', base, i).find(c => Math.abs(c.normal.y) < 0.01 && up(c) > 0.4));
  const walls = w.tiles.slice(1);
  for (const wall of walls) {
    const top = wall.edges.findIndex((e, k) => !wall.bonds[k].length && e.a.y > 0.9 && e.b.y > 0.9);
    const cs = edgeCandidates(w, 'I', wall, top).sort((a, b) => b.closures - a.closures || up(b) - up(a));
    const lean = cs.filter(c => c.closures > 0 || (Math.abs(c.normal.y) > 0.05 && up(c) > 1));
    place(w, 'I', lean[0] || cs[0]);
  }
  const spires = w.tiles.slice(5);
  ok(spires.every(t => t.bonds.every(b => b.length)), 'tall-triangle spire closes on a square tower');
}

// ---- Large square: two small squares stand on one big side
{
  const w = new World();
  const big = addFloor(w, 'L');
  const c0 = edgeCandidates(w, 'S', big, 0).find(c => up(c) > 0.4);
  place(w, 'S', c0);
  const c1 = edgeCandidates(w, 'S', big, 1).find(c => up(c) > 0.4);
  ok(!!c1, 'second socket on the same big side still free');
  place(w, 'S', c1);
  ok(w.tiles[1].bonds.filter(b => b.length).length === 2, 'two small walls bond to each other along the shared side');
}

// ---- No overlaps: a square folded back onto its parent is refused
{
  const w = new World();
  const base = addFloor(w, 'S');
  const cs = edgeCandidates(w, 'S', base, 0);
  ok(cs.every(c => c.centre.distanceTo(base.center) > 0.2), 'no candidate overlaps its parent');
  const again = floorCandidate(w, 'S', base.center.clone());
  ok(again === null, 'a second floor tile on the same spot is refused');
}

// ---- Save and load keep the bonds
{
  const w = new World();
  const base = addFloor(w, 'S');
  for (let i = 0; i < 4; i++) place(w, 'S', edgeCandidates(w, 'S', base, i).find(c => up(c) > 0.4));
  const w2 = new World();
  w2.load(JSON.parse(JSON.stringify(w.serialize())));
  const bonds = t => w.bondCount(t);
  ok(w2.tiles.map(t => w2.bondCount(t)).join() === w.tiles.map(bonds).join(), 'reloaded world has the same bonds');
}

// ---- Fins: a right triangle on a tower's corner edge points straight out
{
  const w = new World();
  const base = addFloor(w, 'S');
  for (let i = 0; i < 4; i++) place(w, 'S', edgeCandidates(w, 'S', base, i).find(c => up(c) > 0.4));
  const wall = w.tiles[1];
  const corner = wall.edges.findIndex((e, k) => wall.bonds[k].length === 1 && Math.abs(e.a.y - e.b.y) > 0.9);
  const fins = edgeCandidates(w, 'R', wall, corner).filter(c => Math.abs(c.normal.y) < 0.05);
  const c0 = base.center;
  const out = fins.filter(c => c.centre.clone().setY(0).distanceTo(c0.clone().setY(0)) > 0.75);
  ok(out.length >= 1, `a fin can stand out from the corner (${out.length} poses)`);
  const fin = place(w, 'R', out[0]);
  ok(w.bondCount(fin) === 2 && wall.bonds[corner].length === 2, 'fin joins both walls on the shared edge');
  const more = edgeCandidates(w, 'R', wall, corner);
  ok(more.length === 0, 'a full edge (three tiles) takes no more');
}

// ---- Car base: rides on wheels, only on the floor, and two bases couple end to end
{
  const w = new World();
  const a = floorCandidate(w, 'C', new Vector3(0, 0, 0));
  ok(Math.abs(a.centre.y - 0.22) < 0.01, 'car base rides above the floor');
  const car = w.add('C', 'red', a.m);
  ok(edgeCandidates(w, 'C', car, 0).length === 0, 'a car base never hangs off an edge');
  const b = floorCandidate(w, 'C', new Vector3(2, 0, 0));
  const car2 = w.add('C', 'blue', b.m);
  ok(w.bondCount(car2) === 1, 'two car bases couple into a train');
  const wall = edgeCandidates(w, 'S', car, 0).find(c => Math.abs(c.normal.y) < 0.05 && c.centre.y > 0.5);
  ok(!!wall, 'a wall stands on the car base');
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
