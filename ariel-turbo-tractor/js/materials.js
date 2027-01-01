// =====================================================================================
// materials.js : weathering for the tractors, and refracting glass
//   weather(material, U, mode)  patches a standard/physical material in place. All patterns are 3-D noise in the
//   part's own space, so there are no textures and no UV seams. U is shared by every part of one tractor:
//     mud 0..1  wet mud, builds up from the ground     dust 0..1  dry film on upward faces
//     wear 0..1 chipped paint: primer rim, bare steel inside
// =====================================================================================
import { LITE } from './device.js';
import * as THREE from 'three';
export const weatherUniforms = (wear = .3) => ({ mud: { value: 0 }, dust: { value: .1 }, wear: { value: wear }, soil: { value: new THREE.Color(0x3a2415) } });
const NOISE = `
float wh(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float wn(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(wh(i),wh(i+vec3(1,0,0)),f.x),mix(wh(i+vec3(0,1,0)),wh(i+vec3(1,1,0)),f.x),f.y),mix(mix(wh(i+vec3(0,0,1)),wh(i+vec3(1,0,1)),f.x),mix(wh(i+vec3(0,1,1)),wh(i+vec3(1,1,1)),f.x),f.y),f.z); }
float wf(vec3 p){ return wn(p)*.55 + wn(p*2.1+7.)*.28 + wn(p*4.3+3.)*.17; }
`;
export function weather(m, U, mode = 'body') {
  if (LITE) return m; const wheel = mode === 'wheel';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uMud: U.mud, uDust: U.dust, uWear: U.wear, uSoil: U.soil });
    s.vertexShader = 'varying vec3 vOP, vON;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vOP = position; vON = normal;');
    s.fragmentShader = 'varying vec3 vOP, vON; uniform float uMud, uDust, uWear; uniform vec3 uSoil; float wMud, wDust, wChip, wRim;\n' + NOISE + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        { float a = wf(vOP * ${wheel ? '4.' : '2.4'}), b = wn(vOP * 17.);
          float low = ${wheel ? '.9' : '1. - smoothstep(.45, 2.1, vOP.y)'};
          float k = uMud * (.25 + low);                                   // mud: solid low down, breaking into splashes higher up
          wMud = max(smoothstep(1. - k, 1. - k + .22, a + .28), smoothstep(1.03 - k * .34, 1.06 - k * .34, b * .8 + a * .3)) * step(.004, uMud);
          wDust = uDust * (${wheel ? '.75' : '.18 + .82 * smoothstep(.2, .95, vON.y)'}) * (.55 + .7 * a);
          ${wheel ? 'wChip = 0.; wRim = 0.;' : `float c = wf(vOP * 5.6 + 11.) + .2 * (1. - smoothstep(.6, 1.5, vOP.y)) + .06 * b, t = 1.02 - uWear * .5;
          wChip = smoothstep(t, t + .025, c) * (1. - wMud); wRim = smoothstep(t - .035, t - .01, c) * (1. - wChip) * (1. - wMud);`}
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.21,.075,.035), wRim); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42,.40,.38) * (.7 + .5 * b), wChip);
          diffuseColor.rgb = mix(diffuseColor.rgb, uSoil * 1.9 + .05, clamp(wDust, 0., .8)); diffuseColor.rgb = mix(diffuseColor.rgb, uSoil * (.55 + .8 * a), wMud); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, .42, wChip); roughnessFactor = mix(roughnessFactor, .95, max(clamp(wDust, 0., 1.) * .8, wRim * .8)); roughnessFactor = mix(roughnessFactor, .3 + .5 * wn(vOP * 6.), wMud);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, .85, wChip) * (1. - wMud);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n #ifdef USE_CLEARCOAT\n material.clearcoat *= (1. - max(wMud, wChip)) * (1. - clamp(wDust * .9 + wRim, 0., 1.));\n #endif');
  };
  m.customProgramCacheKey = () => 'weather-' + mode; return m;
}

// ---- glass: grabs what has been drawn so far and bends it. One copy per frame, shared by all panes
export const grab = { tex: null, res: { value: new THREE.Vector2(4, 4) }, map: { value: null }, ok: { value: 0 }, frame: -1, enabled: true, checked: false };
export function resizeGrab(w, h) { grab.tex?.dispose(); const t = grab.tex = new THREE.FramebufferTexture(w, h); t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; grab.map.value = t; grab.res.value.set(w, h); }
export function glassPane(U) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0x0a0f10, roughness: .04, metalness: 0, transparent: true, opacity: .26, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false });
  if (LITE) return m; m.onBeforeCompile = s => { Object.assign(s.uniforms, { uGrab: grab.map, uRes: grab.res, uOk: grab.ok, uMud: U.mud, uDust: U.dust, uSoil: U.soil }); s.vertexShader = 'varying vec3 vOP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vOP = position;');
    s.fragmentShader = 'varying vec3 vOP; uniform sampler2D uGrab; uniform vec2 uRes; uniform float uOk, uMud, uDust; uniform vec3 uSoil;\n' + NOISE + s.fragmentShader.replace('#include <opaque_fragment>', `
      float edge = smoothstep(.38, .5, abs(vOP.x)) + smoothstep(.36, .46, abs(vOP.y)), w1 = wn(vOP * 7.) - .5, w2 = wn(vOP * 7. + 31.) - .5; vec2 bend = (vec2(w1, w2) * .006 + vOP.xy * edge * .03);
      float spot = smoothstep(.9 - uMud * .2, .94 - uMud * .2, wn(vOP * 26.) * .75 + wn(vOP * 9.) * .3), film = clamp(uDust * .5 + uMud * .25, 0., .6) * (.4 + .7 * wn(vOP * 3.)) * smoothstep(-.1, .5, abs(vOP.x) + abs(vOP.y) * .5);
      if (uOk > .5) { vec3 through = texture2D(uGrab, gl_FragCoord.xy / uRes + bend).rgb * vec3(.9, .97, .95); outgoingLight = through + outgoingLight * .55; outgoingLight = mix(outgoingLight, uSoil * 1.3, film * .7); outgoingLight = mix(outgoingLight, uSoil * .8, spot); diffuseColor.a = 1.; }
      else { outgoingLight = mix(outgoingLight, uSoil * 1.4, max(film, spot)); diffuseColor.a = max(diffuseColor.a, max(film, spot)); }
      #include <opaque_fragment>`); };
  m.customProgramCacheKey = () => 'glass'; return m;
}
// call from the pane's onBeforeRender
export function grabNow(renderer, frame) {
  if (LITE || !grab.enabled || !grab.tex || !renderer.getRenderTarget()) { grab.ok.value = 0; return; } if (grab.frame === frame) return; grab.frame = frame;
  try { renderer.copyFramebufferToTexture(grab.tex); if (!grab.checked) { grab.checked = true; const e = renderer.getContext().getError(); if (e) grab.enabled = false; } } catch (e) { grab.enabled = false; } grab.ok.value = grab.enabled ? 1 : 0; // plain tinted glass if the device refuses
}
