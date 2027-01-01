// =====================================================================================
// litefx.js : the picture for phones and tablets. One pass, straight to the screen: no effect chain, no extra buffers.
//   It answers to the same names as PostFX, so the game does not know the difference.
// =====================================================================================
import * as THREE from 'three';
import { LOOKS } from './postfx.js';
const EV = { night: 1.15 };
export class LiteFX {
  constructor(renderer, scene, camera) { Object.assign(this, { renderer, scene, camera, frame: 0, dof: { on: 0, focus: 8, range: 2 }, blur: 0, air: 0, sun: null, sunDir: new THREE.Vector3(0, 1, 0), hdr: null, w: 1, h: 1, u: { uB: 0, uT: 0, uF: 0 }, vel: { texture: new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1) } }); this.vel.texture.needsUpdate = true; }
  setSize(w, h, W = w, H = h) { this.w = Math.round(W); this.h = Math.round(H); this.onSize?.(1, 1); }
  setLook(id) { this.renderer.toneMappingExposure = EV[id] || .92; } setTier() { } cut() { }
  // the sky is a heavy drawing, clouds and all. Here it is painted once for each track, onto the inside of a box, and then only looked at
  still() {
    const k = this.sky, S = new THREE.Scene(), C = new THREE.CubeCamera(.1, 900, this.cube ??= new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType })), at = k.position.clone(), home = k.parent; k.position.set(0, 0, 0); S.add(k); k.visible = true; C.update(this.renderer, S); home.add(k); k.position.copy(at); k.material.dispose();
    k.material = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { c: { value: this.cube.texture } }, vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec3 v; uniform samplerCube c; void main(){ gl_FragColor = vec4(textureCube(c, vec3(FLIP v.x, v.yz)).rgb, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'.replace('FLIP ', '') });
  }
  render() { const r = this.renderer; this.sky?.position.setFromMatrixPosition(this.camera.matrixWorld); r.setRenderTarget(null); r.render(this.scene, this.camera); this.frame++; }
}
// Strips a model's materials down to what a phone can shade quickly. Runs before shaders are compiled, once per material
const done = new WeakSet();
export function lighten(root) {
  root.traverse(o => { for (const m of [o.material].flat()) { if (!m || done.has(m)) continue; done.add(m); if (!m.isMeshStandardMaterial) continue;
    for (const k of ['clearcoat', 'sheen', 'anisotropy', 'transmission', 'iridescence']) if (m[k]) m[k] = 0; for (const k of ['normalMap', 'roughnessMap', 'metalnessMap', 'bumpMap', 'clearcoatNormalMap', 'sheenColorMap', 'specularColorMap', 'aoMap']) if (m[k]) m[k] = null; if (m.isMeshPhysicalMaterial) m.defines = { STANDARD: '' }; // the plain version of the same material: far fewer different shaders to prepare
    if (m.transparent && m.roughness < .2 && m.blending === THREE.CustomBlending) { m.roughness = .42; m.envMapIntensity = .5; } // puddles and ponds: no glare
    m.needsUpdate = true; } });
}
