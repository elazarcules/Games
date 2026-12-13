// Copies the web app (../mabat-pro, the same files GitHub Pages serves) into www/ for the native shell.
// Left out: the install page, docs, and the service worker (assets are already on the device).
import { cpSync, rmSync, existsSync } from 'node:fs';
import { basename } from 'node:path';
const SRC = new URL('../../mabat-pro/', import.meta.url).pathname, OUT = new URL('../www/', import.meta.url).pathname;
const SKIP = new Set(['install', 'README.md', 'DESIGN.md', 'sw.js']);
rmSync(OUT, { recursive: true, force: true });
cpSync(SRC, OUT, { recursive: true, filter: p => !SKIP.has(basename(p)) || p === SRC.replace(/\/$/, '') });
if (!existsSync(OUT + 'index.html')) { console.error('www/index.html missing'); process.exit(1); }
console.log('www ready from', SRC);
