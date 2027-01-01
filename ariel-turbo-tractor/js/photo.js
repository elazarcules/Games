// =====================================================================================
// photo.js : surfaces and light taken from photographs (all CC0, sources in CREDITS.md)
//   photoreal(material, key, opts)  lays a photographed surface over an existing material, in world space:
//     the photo is used relative to its own average, so the material keeps its colour, lane lines, joints and tint, and gains
//     real grain, relief and gloss. Two scales are mixed so the eye finds no repeat. Walls also get rain streaks and dirt.
//   loadSky(name, sun)              a photographed sky as the light and the reflections, turned so its sun is our sun
// =====================================================================================
import { LITE } from './device.js';
import * as THREE from 'three';
const AVG = { dirt: [.355, .231, .142], grass: [.173, .123, .026], bark: [.128, .105, .061], stone: [.65, .367, .181], wood: [.224, .172, .142], asphalt: [.164, .16, .153], concrete: [.2, .2, .2], plaster: [.3, .3, .3] };
const tex = {}, flat = (r, g, b) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; return t; }; let N0;
export const wet = { value: 0 }; // 0 dry, 1 pouring: shared by every ground surface
function get(key) { return tex[key] ??= { c: { value: null }, n: { value: N0 ??= flat(128, 128, 200) }, on: { value: 0 } }; }
export async function loadPhotos(step = () => { }) {
  if (LITE) return; // the drawn surfaces are enough on a small screen, and this is 80 MB less
  let i = 0; await Promise.all(Object.keys(AVG).map(async k => { const t = get(k); try { const [c, n] = await Promise.all(['c', 'n'].map(async s => { const im = new Image(); im.src = `img/tex/${k}_${s}.webp`; await im.decode(); const x = new THREE.Texture(im); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = 8; if (s === 'c') x.colorSpace = THREE.SRGBColorSpace; x.needsUpdate = true; return x; })); t.c.value = c; t.n.value = n; t.on.value = 1; } catch (e) { t.on.value = 0; } step(++i / 8); })); // a missing photo just leaves the drawn surface
}
const F = v => (+v).toFixed(4);
export function photoreal(m, key, { size = 2, k = .8, n = .8, r = .6, proj = 'world', uv = [1, 1], grime = 0, rain = 0, vary = 0 } = {}) {
  if (LITE) return m; const t = get(key), a = AVG[key], before = m.onBeforeCompile, ck = m.customProgramCacheKey?.() || ''; if (!t.c.value) t.c.value = flat(...a.map(x => 255 * x ** .4545)), t.c.value.colorSpace = THREE.SRGBColorSpace;
  m.onBeforeCompile = (s, R) => { before?.call(m, s, R); Object.assign(s.uniforms, { phC: t.c, phN: t.n, phOn: t.on, phWet: wet });
    s.vertexShader = 'varying vec3 phP, phG; varying vec2 phU; varying float phY, phI;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      { mat4 pm = modelMatrix; phI = 0.;
      #ifdef USE_INSTANCING
        pm = modelMatrix * instanceMatrix; phI = fract(sin(dot(instanceMatrix[3].xz, vec2(12.99, 78.23))) * 437.5);
      #endif
        phP = (pm * vec4(transformed, 1.)).xyz; phG = mat3(pm) * normal; phY = position.y; phU = uv; }`);
    s.fragmentShader = `varying vec3 phP, phG; varying vec2 phU; varying float phY, phI; uniform sampler2D phC, phN; uniform float phOn, phWet; vec3 phT, phB; vec2 phQ; vec4 phS; float phDirt;
      float phh(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 9713.7); } float phn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(phh(i), phh(i+vec2(1,0)), f.x), mix(phh(i+vec2(0,1)), phh(i+vec2(1,1)), f.x), f.y); }\n` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 g = normalize(phG); ${proj === 'uv' ? `phQ = phU * vec2(${F(uv[0])}, ${F(uv[1])}); phT = normalize(cross(vec3(0.,1.,.01), g)); phB = cross(g, phT);` : `if (abs(g.y) > .7) { phT = vec3(1.,0.,0.); phB = vec3(0.,0.,-1.); phQ = phP.xz * vec2(1.,-1.); } else { phT = normalize(cross(vec3(0.,1.,0.), g)); phB = vec3(0.,1.,0.); phQ = vec2(dot(phP, phT), phP.y); } phQ /= ${F(size)};`}
          vec3 av = vec3(${a.map(F).join(',')}), A = texture2D(phC, phQ).rgb / av, B = texture2D(phC, mat2(.31,.11,-.11,.31) * phQ + .37).rgb / av; phS = texture2D(phN, phQ);
          diffuseColor.rgb *= mix(vec3(1.), clamp(A * mix(vec3(1.), B, .55), 0., 2.4), ${F(k)} * phOn); ${vary ? `diffuseColor.rgb *= 1. + (phI - .5) * ${F(vary)};` : ''} phDirt = 0.;
          ${grime ? `if (abs(g.y) < .5) { float u = dot(phP, phT), fl = fract((phY - 1.2) / 3.), st = smoothstep(.5, .85, phn(vec2(u * 2.3, phP.y * .13))) * phn(vec2(u * 11., phP.y * .5)) * smoothstep(.0, .95, fl); // rain has washed dust down from every ledge
            float ft = smoothstep(1.3, 0., phY + .5 * phn(vec2(u * 1.3, 3.))) + .35 * smoothstep(.45, .8, phn(vec2(u * .22, phP.y * .2) + phI * 9.)); phDirt = clamp((st * 1.1 + ft * .55) * ${F(grime)}, 0., .75); diffuseColor.rgb *= mix(vec3(1.), vec3(.50,.45,.38), phDirt); }` : ''}
          ${rain ? `float pw = phWet * smoothstep(.35, .7, phn(phP.xz * .55) * .6 + phn(phP.xz * 1.9) * .25 + .22 * phWet + .1); diffuseColor.rgb *= mix(1., .52, max(pw, phWet * .75) * ${F(rain)});` : ''} }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, clamp(phS.b, .1, 1.), ${F(r)} * phOn); ${rain ? `{ float pw = phWet * smoothstep(.35, .7, phn(phP.xz * .55) * .6 + phn(phP.xz * 1.9) * .25 + .22 * phWet + .1); roughnessFactor = mix(roughnessFactor, mix(.42, .06, pw), phWet * ${F(rain)}); phS.xy = mix(phS.xy, vec2(.502), pw * ${F(rain)}); }` : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n { vec2 d = (phS.xy * 2. - 1.) * ${F(n)} * phOn; normal = normalize(normal + (viewMatrix * vec4(phT * d.x + phB * d.y, 0.)).xyz); }`); };
  m.customProgramCacheKey = () => ck + ['ph', key, size, k, n, r, proj, uv, grime, rain, vary].join(); m.needsUpdate = true; return m;
}
// ---- light from photographed skies. Stored as v = (x / (x + 4)) ^ (1/2.2), so eight bits reach from deep shade to 24
const SKY = {}; let pm;
// warm: turns a low-sun photograph into the golden hour, strongest along the horizon on the sun's side
export async function loadSky(renderer, name, sun, warm = 0) {
  try { const raw = SKY[name] ??= await (async () => { const im = new Image(); im.src = `img/sky/${name}.webp`; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' }); x.drawImage(im, 0, 0); return x.getImageData(0, 0, im.width, im.height); })();
    const w = raw.width, h = raw.height, D = new Float32Array(w * h * 4), S = raw.data, sh = Math.round((Math.atan2(sun.z, sun.x) / (2 * Math.PI) + .5 - .5) * w); // the photographs were stored with their sun in the middle column
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = ((h - 1 - y) * w + (x + sh + w * 2) % w) * 4, i = (y * w + x) * 4; const lo = Math.exp(-(((y / h - .5) / .16) ** 2)) * (.55 + .45 * Math.cos((x / w - .5) * 6.283)) * warm, G = [1 + .95 * lo + .1 * warm, 1 + .3 * lo, 1 - .5 * lo - .06 * warm]; for (let k = 0; k < 3; k++) { const v = (S[i + k] / 255) ** 2.2; D[o + k] = G[k] * 4 * v / Math.max(.02, 1 - v); } D[o + 3] = 1; }
    const t = new THREE.DataTexture(D, w, h, THREE.RGBAFormat, THREE.FloatType); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.LinearSRGBColorSpace; t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; pm ??= new THREE.PMREMGenerator(renderer); const out = pm.fromEquirectangular(t).texture; t.dispose(); return out;
  } catch (e) { return null; }
}
