// Every library build: lays out without overlaps, holds together, and solids close.
import { libraryEntries, resolveEntry, pieceList, extent, sizeOf, makeEntry } from '../src/library.js';
import { platesIntersect } from '../src/geom.js';

let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const t0 = Date.now();
const list = libraryEntries();
console.log(`library: ${list.length} builds in ${Date.now() - t0} ms`);
const sizes = {};
for (const e of list) {
  const t1 = Date.now();
  const res = resolveEntry(e);
  const w = res.world;
  const n = w.tiles.length;
  sizes[sizeOf(n)] = (sizes[sizeOf(n)] || 0) + 1;
  // overlaps (only check near pairs)
  let hits = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = w.tiles[i], b = w.tiles[j];
    if (a.center.distanceTo(b.center) > 3) continue;
    if (platesIntersect(a.verts, b.verts)) hits++;
  }
  // pieces held: every tile bonded unless the build is a single tile
  const loose = w.tiles.filter(t => w.bondCount(t) === 0).length;
  const seen = new Set(); let groups = 0;
  for (const t of w.tiles) if (!seen.has(t)) { groups++; w.cluster(t).forEach(x => seen.add(x)); }
  const ex = extent(e);
  const pl = pieceList(e);
  const good = hits === 0 && (n === 1 || loose === 0) && pl.total === n;
  ok(good, `${e.id}: ${n} tiles, ${groups} group(s), ${ex.w.toFixed(1)}x${ex.d.toFixed(1)}x${ex.h.toFixed(1)}, overlaps ${hits}, loose ${loose} (${Date.now() - t1} ms)`);
  if (e.family === 'ball') ok(w.isClosed(), `${e.id}: closed solid`);
}
console.log('by size', JSON.stringify(sizes));
const big = makeEntry('tower', { base: 'sq2', h: 40 });
ok(big.count() > 300, `a giant tower has ${big.count()} tiles`);
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
