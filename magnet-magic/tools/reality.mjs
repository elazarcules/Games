// Would each library build really stand? Simulate it with magnet hinges about as
// weak as real ones (a hinge barely holds a tile that leans), on a table tipped a
// little each way, and report the builds that sag, tip over or tear apart.
// usage: node tools/reality.mjs [--all] [id ...]
import { libraryEntries, resolveEntry, entryById } from '../src/library.js';
import { World } from '../src/geom.js';
import { Sim } from '../src/physics.js';
import { Vector3 } from 'three';
export function realityCheck(e, opts = {}) {
  const res = resolveEntry(e);
  let worst = { drift: 0, torn: 0, tiles: [] };
  const H = Math.max(...res.world.tiles.flatMap(t => t.verts.map(v => v.y)));
  for (const tilt of opts.tilts || [[0.03, 0], [-0.03, 0], [0, 0.03], [0, -0.03]]) { // a table tipped by under 2 degrees
    const w = new World();
    for (const t of res.tiles) w.add(t.shape, t.color, t.m);
    for (const t of w.tiles) w.bondTile(t);
    const sim = new Sim(w, { tilt, sleep: false });
    for (let k = 0; k < (opts.steps || 150); k++) sim.step(1 / 60);
    const moved = w.tiles.map((t, i) => {
      const m = sim.matrixOf(t);
      let d = 0;
      for (const v of t.verts) { const local = v.clone().applyMatrix4(t.m.clone().invert()); d = Math.max(d, local.applyMatrix4(m).distanceTo(v)); }
      return { i, s: t.shape, d };
    }).sort((a, b) => b.d - a.d);
    const drift = moved[0] ? moved[0].d : 0;
    if (drift > worst.drift || sim.broken.length > worst.torn) worst = { drift, torn: sim.broken.length, tiles: moved.filter(m => m.d > 0.25).map(m => `${m.s}${m.i}`), tilt };
  }
  worst.H = H;
  worst.ok = worst.torn === 0 && worst.drift < 0.25 + 0.015 * H;
  return worst;
}
if (process.argv[1] && process.argv[1].endsWith('reality.mjs')) {
  const args = process.argv.slice(2);
  const all = args.includes('--all');
  const ids = args.filter(a => !a.startsWith('--'));
  const list = ids.length ? ids.map(entryById) : libraryEntries();
  let bad = 0;
  for (const e of list) {
    if (!ids.length && !all && e.count() > 130) { console.log(`skip  ${e.id} (${e.count()} tiles)`); continue; }
    const t0 = Date.now();
    const r = realityCheck(e);
    if (!r.ok) bad++;
    console.log(`${r.ok ? 'ok   ' : 'FALLS'} ${e.id.padEnd(26)} n=${String(e.count()).padStart(3)} drift=${r.drift.toFixed(2)} torn=${r.torn} ${r.ok ? '' : 'moved: ' + r.tiles.slice(0, 12).join(' ')} ${Date.now() - t0}ms`);
  }
  console.log(`\n${bad} would fall`);
}
