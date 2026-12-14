import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// one copy of three.js: plain 'three' (used by geom.js, physics.js and the
// addons) resolves to the WebGPU build too, which re-exports the whole core
const WEBGPU = fileURLToPath(new URL('./node_modules/three/build/three.webgpu.js', import.meta.url));
const oneThree = { name: 'one-three', setup(b) { b.onResolve({ filter: /^three$/ }, () => ({ path: WEBGPU })); } };

const res = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['safari15', 'chrome100'],
  write: false,
  legalComments: 'none',
  plugins: [oneThree],
});
const js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
// the title-bar logo rides along inside the page (made by tools/icons.py)
const logo = 'data:image/webp;base64,' + readFileSync('src/logo.webp').toString('base64');
const html = readFileSync('src/template.html', 'utf8').replace('__LOGO__', logo).replace('/*__APP__*/', () => js);
writeFileSync('index.html', html);
console.log('index.html', (html.length / 1024).toFixed(0), 'KB');
