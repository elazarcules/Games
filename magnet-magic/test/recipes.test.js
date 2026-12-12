import { RECIPES, resolveRecipe } from '../src/recipes.js';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const closedExpected = { cube: true, pyramid: true, gem: true, tent: true, house: true, rocket: true, tower: true, sukkah: false, star: false, castle: false };
for (const r of RECIPES) {
  try {
    const res = resolveRecipe(r);
    const w = res.world;
    const closed = w.tiles.every(t => t.bonds.every(Boolean));
    const single = w.cluster(w.tiles[0]).length === w.tiles.length;
    const maxY = Math.max(...w.tiles.flatMap(t => t.verts.map(v => v.y)));
    ok(single && closed === closedExpected[r.id], `${r.id}: ${res.tiles.length} tiles, one piece, ${closed ? 'closed' : 'open'}, height ${maxY.toFixed(2)}`);
  } catch (e) { ok(false, `${r.id}: ${e.message}`); }
}
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
