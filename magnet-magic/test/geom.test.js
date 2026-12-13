import { Vector3 } from 'three';
import { World, edgeCandidates, floorCandidate, SHAPES, area } from '../src/geom.js';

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

// ---- Half-magnet slide: a wall can sit half on, half off the edge below (brick pattern)
{
  const w = new World();
  const a = addFloor(w, 'S', 0, 0), b = addFloor(w, 'S', 1, 0);
  const wa = place(w, 'S', edgeCandidates(w, 'S', a, a.edges.findIndex(e => e.mid.z < -0.4)).find(c => up(c) > 0.4));
  const wb = place(w, 'S', edgeCandidates(w, 'S', b, b.edges.findIndex(e => e.mid.z < -0.4)).find(c => up(c) > 0.4));
  const top = wa.edges.findIndex(e => e.a.y > 0.9 && e.b.y > 0.9);
  const strict = edgeCandidates(w, 'S', wa, top);
  const free = edgeCandidates(w, 'S', wa, top, [], { free: true });
  ok(!strict.some(c => Math.abs(c.offset || 0) > 0.1), 'recipes never slide by half');
  const brick = free.find(c => Math.abs(c.normal.y) < 0.05 && up(c) > 1.4 && Math.abs(c.centre.x - 0.5) < 0.05);
  ok(!!brick, 'free building offers a brick that straddles two walls');
  const t = place(w, 'S', brick);
  ok(t.bonds.flat().length === 2, `the straddling brick holds on both walls (${t.bonds.flat().length} magnets)`);
}

// ---- Edges of different lengths: a square on the slanted side of a right triangle
{
  const w = new World();
  const r = addFloor(w, 'R');
  const hyp = r.edges.findIndex(e => e.len > 1.3);
  ok(edgeCandidates(w, 'S', r, hyp).length === 0, 'strict mode needs equal edges');
  const free = edgeCandidates(w, 'S', r, hyp, [], { free: true });
  ok(free.length >= 3, `a square sits on the long side, at either end or the middle (${free.length})`);
  const t = place(w, 'S', free.find(c => up(c) > 0.4));
  ok(w.bondCount(t) >= 1, 'and the magnets hold');
}

// ---- New shapes: a hexagon prism closes; 45 degree leans; the fence top has no magnet
{
  const w = new World();
  const hex = addFloor(w, 'X');
  ok(Math.abs(area('X') - 2.598) < 0.01 && Math.abs(area('P') - 1.720) < 0.01, 'hexagon and pentagon have unit sides');
  for (let i = 0; i < 6; i++) place(w, 'S', edgeCandidates(w, 'S', hex, i).find(c => Math.abs(c.normal.y) < 0.05 && up(c) > 0.4));
  ok(w.tiles.slice(1).every(t => w.bondCount(t) === 3), 'six walls on a hexagon join their neighbours');
  const wall = w.tiles[1];
  const top = wall.edges.findIndex(e => e.a.y > 0.9 && e.b.y > 0.9);
  const lid = edgeCandidates(w, 'X', wall, top).sort((a, b) => b.closures - a.closures)[0];
  ok(lid && lid.closures === 5, `a hexagon lid closes the prism (closures=${lid && lid.closures})`);
  const f = new World();
  const base = addFloor(f, 'S');
  const lean = edgeCandidates(f, 'S', base, 0, [], { free: true }).find(c => Math.abs(Math.abs(c.normal.y) - Math.SQRT1_2) < 0.02);
  ok(!!lean, 'free building offers a 45 degree lean');
  const fence = place(f, 'F', edgeCandidates(f, 'F', base, 0, [], { free: true }).find(c => up(c) > 0.4 && Math.abs(c.normal.y) < 0.05));
  const ftop = fence.edges.findIndex(e => e.a.y > 0.9 && e.b.y > 0.9);
  ok(ftop === 2 && edgeCandidates(f, 'S', fence, ftop, [], { free: true }).length === 0, 'nothing sticks to the top of a fence');
  ok(Object.keys(SHAPES).length === 38, '38 kinds of tile');
}

// ---- Bridges and ramps: arches stack, a long ramp climbs one floor, a half fence has no top magnet
{
  const w = new World();
  const road = addFloor(w, 'N');
  const arch = place(w, 'Aw', edgeCandidates(w, 'Aw', road, 0, [], { free: true }).find(c => Math.abs(c.normal.y) < 0.05 && up(c) > 0.4 && Math.abs(c.centre.y - 0.5) < 0.05));
  ok(!!arch, 'a bridge stands on a road');
  const atop = arch.edges.findIndex(e => e.a.y > 0.9 && e.b.y > 0.9);
  const two = edgeCandidates(w, 'Aw', arch, atop, [], { free: true }).find(c => Math.abs(c.normal.y) < 0.05 && Math.abs(c.centre.y - 1.5) < 0.05);
  ok(!!two, 'a second bridge stacks on top of the first (feet have magnets)');
  const a2 = new World(); const b2 = addFloor(a2, 'S');
  const sa = place(a2, 'A', edgeCandidates(a2, 'A', b2, 0, [], { free: true }).find(c => Math.abs(c.normal.y) < 0.05 && up(c) > 0.4));
  const satop = sa.edges.findIndex(e => e.a.y > 0.9 && e.b.y > 0.9);
  ok(edgeCandidates(a2, 'A', sa, satop, [], { free: true }).some(c => Math.abs(c.normal.y) < 0.05 && c.centre.y > 1.2), 'arches stack too');
  // a deck one floor up: a long ramp from its edge comes down to rest on the floor
  const d = new World(); const f0 = addFloor(d, 'S');
  const post = place(d, 'S', edgeCandidates(d, 'S', f0, 0).find(c => Math.abs(c.normal.y) < 0.05 && up(c) > 0.4));
  const ptop = post.edges.findIndex(e => e.a.y > 0.9 && e.b.y > 0.9);
  const deck = place(d, 'N', edgeCandidates(d, 'N', post, ptop, [], { free: true }).find(c => Math.abs(c.normal.y) > 0.99 && c.centre.distanceTo(f0.center) > 0.9));
  const free = deck.edges.map((e, i) => i).filter(i => !deck.bonds[i].length && Math.abs(deck.edges[i].a.y - 1) < 0.01);
  const ramp = free.flatMap(i => edgeCandidates(d, 'U3', deck, i, [], { free: true })).find(c => Math.min(...c.verts.map(v => v.y)) < 0.01 && Math.abs(c.normal.y) > 0.9);
  ok(!!ramp && Math.abs(Math.asin(Math.sqrt(1 - ramp.normal.y ** 2)) - Math.asin(1 / 3)) < 0.01, `a long ramp from a deck one floor up rests on the floor (${ramp ? (Math.acos(Math.abs(ramp.normal.y)) * 180 / Math.PI).toFixed(1) + ' degrees' : 'none'})`);
  const h = new World(); const hb = addFloor(h, 'S');
  const hf = place(h, 'V', edgeCandidates(h, 'V', hb, 0, [], { free: true }).find(c => Math.abs(c.normal.y) < 0.05 && up(c) > 0.2));
  const htop = hf.edges.findIndex(e => e.a.y > 0.4 && e.b.y > 0.4);
  ok(htop >= 0 && edgeCandidates(h, 'S', hf, htop, [], { free: true }).length === 0, 'nothing sticks to the top of a half fence');
  // tall triangles hang from either long side: a fan of three round one tip
  const t = new World(); const j1 = addFloor(t, 'J');
  const apex = j1.verts.reduce((a, v) => v.distanceTo(j1.edges[0].mid) > a.distanceTo(j1.edges[0].mid) ? v : a);
  const fan = [1, 2].map(i => edgeCandidates(t, 'J', j1, i, [], { free: true }).find(c => Math.abs(c.normal.y) > 0.99 && new Vector3(0.5, 1.83, 0).applyMatrix4(c.m).distanceTo(apex) < 0.01));
  ok(fan.every(Boolean), 'tall triangles fan out round a shared tip');
}

// ---- Gravity: a loose roof drops onto what is below it
{
  const w = new World();
  const base = addFloor(w, 'S');
  for (let i = 0; i < 4; i++) place(w, 'S', edgeCandidates(w, 'S', base, i).find(c => up(c) > 0.4));
  const wall = w.tiles[1];
  const top = wall.edges.findIndex((e, k) => !wall.bonds[k].length && e.a.y > 0.9);
  const lidC = edgeCandidates(w, 'S', wall, top).sort((a, b) => b.closures - a.closures)[0];
  const stack = edgeCandidates(w, 'S', wall, top).find(c => up(c) > 1.4);
  const hat = place(w, 'S', stack);
  ok(w.grounded(w.cluster(hat)), 'the hat stands while its wall stands');
  w.remove(wall);
  const loose = w.cluster(hat);
  ok(!w.grounded(loose), 'take the wall away and the hat is loose');
  const d = w.dropDistance(loose);
  ok(Math.abs(d - 1) < 0.02, `it drops one square onto the floor (${d.toFixed(2)})`);
  ok(!!lidC, 'lid was available');
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
