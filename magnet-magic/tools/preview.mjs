// Resolve library builds and print them as saved worlds, for quick screenshots.
import { libraryEntries, entryById, resolveEntry } from '../src/library.js';
const ids = process.argv.slice(2);
const out = {};
const list = ids.length ? ids.map(entryById) : libraryEntries();
for (const e of list) if (e) out[e.id] = resolveEntry(e).world.serialize();
console.log(JSON.stringify(out));
