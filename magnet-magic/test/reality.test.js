// Every hand-made build, every build from the web and the smaller generated ones
// must stand for real: simulated with magnet hinges about as weak as real ones
// (a tile hanging on one hinge holds almost nothing), on a table tipped by under
// two degrees each way. (Run tools/reality.mjs --all for the giant ones.)
import { libraryEntries } from '../src/library.js';
import { realityCheck } from '../tools/reality.mjs';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
for (const e of libraryEntries()) {
  if (e.generated && e.family !== 'web' && e.count() > 60) continue;
  const r = realityCheck(e);
  ok(r.ok, `${e.id} stands (moved ${r.drift.toFixed(2)}, torn ${r.torn}${r.ok ? '' : ': ' + r.tiles.slice(0, 6).join(' ')})`);
}
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
