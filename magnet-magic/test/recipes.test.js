import { RECIPES, resolveRecipe } from '../src/recipes.js';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
for (const r of RECIPES) {
  try {
    const res = resolveRecipe(r);
    const w = res.world;
    const groups = new Set(w.tiles.map(t => Math.min(...w.cluster(t).map(x => w.tiles.indexOf(x))))).size;
    const maxY = Math.max(...w.tiles.flatMap(t => t.verts.map(v => v.y)));
    const span = (k) => { const v = w.tiles.flatMap(t => t.verts.map(p => p[k])); return Math.max(...v) - Math.min(...v); };
    ok(res.tiles.length === r.steps.length, `${r.id}: ${res.tiles.length} tiles, ${groups} piece(s), ${span('x').toFixed(1)} x ${span('z').toFixed(1)} x ${maxY.toFixed(1)}`);
  } catch (e) { ok(false, `${r.id}: ${e.message}`); }
}
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
