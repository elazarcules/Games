// =====================================================================================
// postfx.js : HDR post-processing on three.js r188's EffectComposer.
//
//   ScenePass        (RenderPass)  the jittered scene -> hdr + depth, then per-pixel velocity
//   LightPass        half-res: AO, contact shadows, sun shafts, reflections, one bounce of light
//   TemporalPass     TAA: reproject, clip history to the neighbourhood
//   LensPass         depth of field, for menus and cinematic shots
//   MotionBlurPass   tile max, neighbour max, depth-aware reconstruction (McGuire 2012)
//   ExposurePass     meters the frame, one adapting pixel
//   UnrealBloomPass  the official pass, with a soft knee so that glints do not pop
//   GradePass        sharpen, chromatic aberration, exposure, three's own ACES or AgX, split-tone grade, vignette -> sRGB
//   UpscalePass      AMD FidelityFX Super Resolution 1 (EASU): rebuilds a full-resolution picture from the smaller one, edge by edge
//   SharpenPass      the second half of FSR 1 (RCAS), then film grain at the screen's own resolution
//
// Everything before GradePass is scene-linear half float. GradePass stands in for OutputPass: tone mapping, colour space and film look
// share one full-screen draw, which matters on a tablet. Each pass can be switched off alone; setTier() does it for slow devices.
// The HUD is DOM, so none of this touches it.
// =====================================================================================
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// ---- film looks, one per track. tone: 'aces' | 'agx', wb: white balance, sh / hi: shadow and highlight tint, ev: exposure bias,
// bloom: strength, knee: where glow begins (scene-linear)
const LOOK = { tone: 'aces', ev: 0, wb: [1, 1, 1], sh: [0, 0, 0], hi: [0, 0, 0], sat: 1.16, contrast: 1.07, bloom: .16, knee: 1.1, ca: 1, grain: .022, vig: .34 };
// the golden hour: warm highlights, and shadows that still hold the blue of the sky
const GOLDEN = { wb: [1.045, 1, .945], sh: [.006, .002, .006], hi: [.036, .012, -.03], sat: 1.17, contrast: 1.08, bloom: .2 };
export const LOOKS = {
  green: GOLDEN, arim: GOLDEN, kfarsaba: GOLDEN, park: GOLDEN, farm: { ...GOLDEN, sat: 1.2 }, forest: { ...GOLDEN, wb: [1.055, 1, .93], contrast: 1.1, bloom: .23 },
  night: { ev: .05, wb: [.97, 1, 1.05], sh: [-.006, .0, .02], hi: [.03, .012, -.01], sat: 1.2, contrast: 1.05, bloom: .3, knee: .8, grain: .035, ca: 1.25, vig: .45 }
};

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const pass = (fragmentShader, uniforms, o = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, v]) => [k, { value: v }])), depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, ...o });
const V2 = () => new THREE.Vector2(), M4 = () => new THREE.Matrix4();
const SAFE = 'vec3 safe(vec3 c){ return vec3(c.r >= 0. ? min(c.r, 6e4) : 0., c.g >= 0. ? min(c.g, 6e4) : 0., c.b >= 0. ? min(c.b, 6e4) : 0.); }\n'; // one broken pixel (NaN) would spread through TAA and bloom and black out the frame; an infinitely bright one is just very bright
const LUMA = 'float luma(vec3 c){ return dot(c, vec3(.2126,.7152,.0722)); }\n';

// ---- 1. velocity: motion of every pixel since the last frame
const objectVelocity = () => new THREE.ShaderMaterial({ // drawn with each moving mesh; its previous matrix arrives per object
  uniforms: { prevMVP: { value: M4() }, curMVP: { value: M4() }, puff: { value: 0 } }, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4, toneMapped: false,
  vertexShader: 'uniform mat4 prevMVP, curMVP; uniform float puff; varying vec4 a, b; void main(){ vec4 q = vec4(position + normal * puff, 1.); a = curMVP * q; b = prevMVP * q; gl_Position = projectionMatrix * modelViewMatrix * q; }',
  fragmentShader: 'varying vec4 a, b; void main(){ gl_FragColor = vec4((a.xy/a.w - b.xy/b.w) * .5, 0., 1.); }'
});
const VELOCITY = `varying vec2 vUv; uniform sampler2D tDepth, tObj; uniform mat4 invVP, curVP, prevVP; uniform vec2 nf;
void main(){ float d = texture2D(tDepth, vUv).x; vec4 w = invVP * vec4(vec3(vUv, d) * 2. - 1., 1.); w /= w.w; vec4 o = texture2D(tObj, vUv);
  vec4 a = curVP * w, b = prevVP * w; vec2 v = (a.xy / a.w - b.xy / b.w) * .5; if (o.a > .5) v = o.xy;
  gl_FragColor = vec4(v, nf.x * nf.y / (nf.y - d * (nf.y - nf.x)), o.a); }`;

// ---- 1b. screen-space light. View position comes from linear depth; noise is resolved by TAA right after
const VIEW = `varying vec2 vUv; uniform highp sampler2D tDepth; uniform vec2 px, th, nf; uniform float frame; float Z(vec2 u){ return nf.x * nf.y / (nf.y - texture2D(tDepth, u).x * (nf.y - nf.x)); } vec3 P(vec2 u){ float z = Z(u); /* full precision: half-float depth bands on near ground */ return vec3((u * 2. - 1.) * th * z, -z); }
vec3 N(vec2 u, vec3 p){ vec2 px = px * 2.; /* neighbours in this half-size picture, not the same depth texel twice */ vec3 a = P(u + vec2(px.x,0.)) - p, b = p - P(u - vec2(px.x,0.)), c = P(u + vec2(0.,px.y)) - p, d = p - P(u - vec2(0.,px.y)); return normalize(cross(abs(a.z) < abs(b.z) ? a : b, abs(c.z) < abs(d.z) ? c : d)); }
vec2 S(vec3 p){ return (p.xy / -p.z / th) * .5 + .5; } float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056,.00583715)))); }`;
const LIGHT = `${VIEW} uniform vec3 sunV, sunW, camW; uniform mat4 invView, shadowM[2]; uniform float split; uniform highp sampler2DShadow tShadow; uniform float fogK, hasShadow, cov, time;
float ch(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); } float cn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(ch(i), ch(i + vec2(1,0)), f.x), mix(ch(i + vec2(0,1)), ch(i + vec2(1,1)), f.x), f.y); }
float cloudShade(vec2 w){ vec2 p = w / 62. + vec2(time * .05, time * .018); float f = cn(p) * .55 + cn(p * 2.1 + 7.) * .28 + cn(p * 4.4 + 3.) * .14, e = 1. - cov * .78; return smoothstep(e, e + .22, f); }
void main(){ vec3 p = P(vUv); float z = -p.z, j = ign(gl_FragCoord.xy + frame * 5.588); if (z > 500.) { gl_FragColor = vec4(1., 1., 0., z); }
  float ao = 1., cs = 1.;
  if (z < 90.) { vec3 n = N(vUv, p); float R = 1.15, s = 0., rp = clamp(R / z / th.y * .5, .004, .16); // Alchemy AO on a spiral
    for (int i=0;i<10;i++) { float a = (float(i) + j) / 10., t = a * 6.283 * 3. + j * 6.283; vec2 u = vUv + vec2(cos(t) * th.y / th.x, sin(t)) * rp * a; vec3 v = P(u) - p; float d2 = dot(v, v); s += max(0., dot(v, n) - .006 * z - .03) / (d2 + .02) * smoothstep(R * R, 0., d2); }
    ao = pow(clamp(1. - s * .155, 0., 1.), 1.35); ao = mix(ao, 1., smoothstep(50., 90., z));
    if (z < 45.) { vec3 o = p + n * (.02 + z * .004); float hit = 0.; for (int i=0;i<12;i++) { float t = (float(i) + j) / 12.; vec3 q = o + sunV * t * t * .85; vec2 u = S(q); if (any(lessThan(u, vec2(0.))) || any(greaterThan(u, vec2(1.)))) break; float d = -q.z - Z(u); if (d > .02 + z * .003 && d < .38) { hit = 1. - t * .5; break; } } cs = 1. - hit * smoothstep(45., 25., z) * step(0., dot(n, sunV)); } }
  if (z < 500.) cs *= 1. - .62 * cloudShade((invView * vec4(p, 1.)).xz);
  float vol = 0.; if (fogK > .001) { vec3 ray = mat3(invView) * p; float L = min(length(ray), 62.); ray = normalize(ray); float dz = z / max(length(p), 1e-3); // sun shafts: how much of the air along the ray is lit
    for (int i=0;i<16;i++) { float t = (float(i) + j) / 16. * L; vec3 w = camW + ray * t; bool nr = t * dz < split; vec4 q = (nr ? shadowM[0] : shadowM[1]) * vec4(w, 1.); float lit = 1., x0 = nr ? 0. : .5; if (hasShadow > .5 && q.x > x0 + .004 && q.x < x0 + .496 && q.y > .008 && q.y < .992 && q.z < 1.) lit = texture(tShadow, vec3(q.xy, q.z - .002)); vol += lit; }
    float mu = dot(ray, sunW), g = .72; vol = vol / 16. * (1. - exp(-L * fogK)) * (.035 + .3 * (1. - g*g) / pow(1. + g*g - 2.*g*mu, 1.5) * .16); }
  gl_FragColor = vec4(ao, cs, vol, z); }`;
const SSR = `${VIEW} uniform sampler2D tCol; uniform mat4 invView, view; uniform vec3 camW; uniform float time;
void main(){ float R = clamp(1. - texture2D(tCol, vUv).a, 0., 1.); vec3 p = P(vUv); if (R < .03 || -p.z > 160.) { gl_FragColor = vec4(0.); return; }
  vec3 w = (invView * vec4(p, 1.)).xyz; float rip = R > .5 ? .035 : .02; vec3 n = normalize(vec3((sin(w.x*3.1 + time*1.7) + sin(w.z*4.7 - time*1.3 + w.x)) * rip * .5, 1., (cos(w.z*3.7 + time*1.5) + sin(w.x*5.3 + time)) * rip * .5)); // these surfaces are flat, so a rippled up vector is steadier than one from depth
  vec3 nv = mat3(view) * n, v = normalize(p), r = reflect(v, nv); float f = mix(R > .5 ? .06 : .16, 1., pow(1. - clamp(dot(-v, nv), 0., 1.), 4.)); if (R < .5) f *= .35 + .9 * smoothstep(.25, .75, sin(w.x*.41)*.25 + sin(w.z*.37 + w.x*.23)*.25 + .5); // wet patches on the road
  float j = ign(gl_FragCoord.xy + frame * 5.588), st = .25, t = .15 + st * j; vec3 c = vec3(0.); float hit = 0.; vec2 hu = vec2(0.);
  for (int i=0;i<30;i++) { vec3 q = p + r * t; if (q.z > -.3) break; vec2 u = S(q); if (any(lessThan(u, vec2(0.))) || any(greaterThan(u, vec2(1.)))) break; float z = Z(u), d = -q.z - z; if (d > .0 && d < .35 + st * 1.6 && z < 400.) { float a = t - st, b = t; for (int k=0;k<4;k++) { float m = (a + b) * .5; vec3 e = p + r * m; if (-e.z > Z(S(e))) b = m; else a = m; } hu = S(p + r * b); hit = 1.; break; } st *= 1.17; t += st; }
  if (hit > .5) { vec2 e = abs(hu * 2. - 1.); hit = smoothstep(1., .82, max(e.x, e.y)); c = min(texture2D(tCol, hu).rgb, 14.); } gl_FragColor = vec4(c, hit * f * min(1., R * 1.5)); }`;
// one bounce of light, from what is on screen: grass greens the wall above it, a red tractor blushes the road
const GI = `${VIEW} uniform sampler2D tCol; void main(){ vec3 p = P(vUv); float z = -p.z; if (z > 70.) { gl_FragColor = vec4(0., 0., 0., z); return; } vec3 n = N(vUv, p), s = vec3(0.); float j = ign(gl_FragCoord.xy + frame * 5.588 + 17.), R = 2.8, rp = clamp(R / z / th.y * .5, .01, .3);
  for (int i=0;i<12;i++) { float a = (float(i) + j) / 12., t = a * 6.283 * 5. + j * 6.283; vec2 u = vUv + vec2(cos(t) * th.y / th.x, sin(t)) * rp * a; if (any(lessThan(u, vec2(0.))) || any(greaterThan(u, vec2(1.)))) continue; vec3 v = P(u) - p; float d = length(v); if (d < .06 || d > R) continue; s += min(texture2D(tCol, u).rgb, 3.) * max(0., dot(n, v / d) - .08) * (1. - d / R) * a; }
  gl_FragColor = vec4(s * .5, z); }`;
const COMBINE = `varying vec2 vUv; uniform sampler2D tCol, tVel, tLight, tSsr, tGi; uniform vec2 px; uniform vec3 sunC; uniform float aoK, csK, volK, ssrK, giK; ${LUMA}
void main(){ vec4 c = texture2D(tCol, vUv); float z = texture2D(tVel, vUv).z; vec3 L = vec3(0.); vec4 R = vec4(0.); vec3 B = vec3(0.); float w = 0.; for (int i=0;i<4;i++) { vec2 u = vUv + (vec2(i == 1 || i == 3 ? 1. : -1., i > 1 ? 1. : -1.)) * px; vec4 s = texture2D(tLight, u); float k = 1. / (.02 + abs(s.a - z) / (z + .1)); L += s.rgb * k; if (ssrK > .5) R += texture2D(tSsr, u) * k; if (giK > 0.) B += texture2D(tGi, u).rgb * k; w += k; } B /= w; L /= w; R /= w;
  float bright = smoothstep(.9, 2.6, luma(c.rgb)); // light sources are not darkened
  vec3 col = c.rgb; col *= mix(1., L.r, aoK * (1. - bright)); col *= mix(1., mix(.42, 1., L.g), csK * (1. - bright)) ; col += B * giK * mix(vec3(.35), c.rgb / (luma(c.rgb) + .25), .7) * (1. - bright); if (R.a > .002) col = mix(col, R.rgb / 1., clamp(R.a, 0., 1.)); col += sunC * L.b * volK; gl_FragColor = vec4(col, 1.); }`;

// ---- 2. temporal anti-aliasing: variance clipping in YCoCg, nearest-depth velocity, 5-tap Catmull-Rom history
const TAA = `varying vec2 vUv; uniform sampler2D tCur, tHist, tVel; uniform vec2 px; uniform float reset; ${LUMA}${SAFE}
vec3 yc(vec3 c){ return vec3(dot(c,vec3(.25,.5,.25)), dot(c,vec3(.5,0.,-.5)), dot(c,vec3(-.25,.5,-.25))); }
vec3 rg(vec3 c){ return vec3(c.x+c.y-c.z, c.x+c.z, c.x-c.y-c.z); }
vec3 tm(vec3 c){ return c / (1. + luma(c)); } vec3 itm(vec3 c){ return c / max(1e-3, 1. - luma(c)); } // weigh in display-like space: no flicker from fireflies
vec3 hist(vec2 uv){ vec2 s = 1. / px, p = uv * s, c = floor(p - .5) + .5, f = p - c, f2 = f*f, f3 = f2*f; vec2 w0 = -.5*f3+f2-.5*f, w1 = 1.5*f3-2.5*f2+1., w3 = .5*f3-.5*f2, w2 = 1.-w0-w1-w3, w12 = w1+w2, t0 = (c-1.)*px, t3 = (c+2.)*px, t12 = (c+w2/w12)*px;
  vec4 r = vec4(texture2D(tHist, vec2(t12.x,t0.y)).rgb,1.)*w12.x*w0.y + vec4(texture2D(tHist, vec2(t0.x,t12.y)).rgb,1.)*w0.x*w12.y + vec4(texture2D(tHist, t12).rgb,1.)*w12.x*w12.y + vec4(texture2D(tHist, vec2(t3.x,t12.y)).rgb,1.)*w3.x*w12.y + vec4(texture2D(tHist, vec2(t12.x,t3.y)).rgb,1.)*w12.x*w3.y; return safe(max(r.rgb / r.a, 0.)); }
void main(){ vec3 c0 = min(safe(texture2D(tCur, vUv).rgb), 48.), m1 = vec3(0.), m2 = vec3(0.), c = vec3(0.); float zb = 1e9; vec2 vb = vUv;
  for (int y=-1;y<=1;y++) for (int x=-1;x<=1;x++) { vec2 u = vUv + vec2(x,y)*px; vec3 s = yc(tm(min(safe(texture2D(tCur,u).rgb), 48.))); m1 += s; m2 += s*s; float z = texture2D(tVel,u).z; if (z < zb) { zb = z; vb = u; } }
  c = yc(tm(c0)); if (reset > .5) { gl_FragColor = vec4(c0, 1.); return; }
  vec2 v = texture2D(tVel, vb).xy, hu = vUv - v; if (any(lessThan(hu, vec2(0.))) || any(greaterThan(hu, vec2(1.)))) { gl_FragColor = vec4(c0, 1.); return; }
  m1 /= 9.; vec3 sd = sqrt(max(m2/9. - m1*m1, 0.)); vec3 h = yc(tm(hist(hu))), e = sd * 1.15 + 1e-4, d = h - m1, q = abs(d / e); float k = max(q.x, max(q.y, q.z)); if (k > 1.) h = m1 + d / k;
  float sp = length(v / px), a = mix(.07, .22, clamp(sp * .06, 0., 1.)); gl_FragColor = vec4(itm(rg(mix(h, c, a))), 1.); }`;

// ---- 3. depth of field: golden-angle gather, size driven by a thin-lens circle of confusion
const DOF = `varying vec2 vUv; uniform sampler2D tCol, tVel; uniform vec2 px; uniform vec4 lens; // focus, safe range, strength in pixels, noise
float coc(float z){ float d = max(0., abs(z - lens.x) - lens.y); return clamp(d / max(z, .5), 0., 1.) * lens.z; }
void main(){ float z = texture2D(tVel, vUv).z, r0 = coc(z); vec3 c = texture2D(tCol, vUv).rgb; float t = 1., rad = .6, a = 0.; // fixed pattern: it runs after TAA, so noise here would stay visible
  for (int i=0;i<40;i++) { a += 2.39996; rad += .9 / rad * lens.w; if (rad > lens.z) break; vec2 u = vUv + vec2(cos(a), sin(a)) * px * rad; vec3 s = texture2D(tCol, u).rgb; float sz = texture2D(tVel, u).z, sr = coc(sz); if (sz > z) sr = clamp(sr, 0., r0 * 2.); float m = smoothstep(rad - .7, rad + .7, sr); c += mix(c / t, min(s, 24.), m); t += 1.; }
  gl_FragColor = vec4(c / t, 1.); }`;

// ---- 4. motion blur (after McGuire 2012): dominant motion per tile, then a depth-aware reconstruction
const TILEMAX = `varying vec2 vUv; uniform sampler2D tVel; uniform vec2 px, scale; uniform float maxv; void main(){ vec2 m = vec2(0.); float l = 0.; for (int y=0;y<8;y++) for (int x=0;x<8;x++) { vec2 v = texture2D(tVel, vUv + (vec2(x,y)*2. - 7.)*px).xy * scale; float k = dot(v,v); if (k > l) { l = k; m = v; } } float n = sqrt(l); if (n > maxv) m *= maxv / n; gl_FragColor = vec4(m, 0., 1.); }`;
const NEIGHBOUR = `varying vec2 vUv; uniform sampler2D tTile; uniform vec2 px; void main(){ vec2 m = vec2(0.); float l = -1.; for (int y=-1;y<=1;y++) for (int x=-1;x<=1;x++) { vec2 v = texture2D(tTile, vUv + vec2(x,y)*px).xy; float k = dot(v,v); if (k > l) { l = k; m = v; } } gl_FragColor = vec4(m, 0., 1.); }`;
const BLUR = `varying vec2 vUv; uniform sampler2D tCol, tVel, tNb; uniform vec2 px, scale; uniform float maxv, frame;
float cone(float d, float v){ return clamp(1. - d / max(v, .5), 0., 1.); } float cyl(float d, float v){ return 1. - smoothstep(.95*v, 1.05*v + .01, d); } float soft(float a, float b){ return clamp(1. - (a - b) / (.06 * min(a, b) + .05), 0., 1.); }
void main(){ vec3 c = texture2D(tCol, vUv).rgb; vec2 vn = texture2D(tNb, vUv).xy; float ln = length(vn); if (ln < .6) { gl_FragColor = vec4(c, 1.); return; }
  vec4 g = texture2D(tVel, vUv); float lv = min(length(g.xy * scale), maxv), j = fract(52.9829189 * fract(dot(gl_FragCoord.xy + frame * 5.588238, vec2(.06711056,.00583715)))) - .5, w = 1. / max(lv, 1.); vec3 s = c * w;
  for (int i=0;i<TAPS;i++) { float t = mix(-1., 1., (float(i) + j + 1.) / float(TAPS + 1)); vec2 u = vUv + vn * t * px; vec4 q = texture2D(tVel, u); float d = abs(t) * ln, vs = min(length(q.xy * scale), maxv), f = soft(q.z, g.z), b = soft(g.z, q.z); float a = f * cone(d, vs) + b * cone(d, lv) + cyl(d, vs) * cyl(d, lv) * 2.; w += a; s += a * texture2D(tCol, u).rgb; }
  gl_FragColor = vec4(s / w, 1.); }`;

// ---- 5. auto exposure: a small, firefly-proof copy of the frame, then one pixel that adapts
const DOWN = `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first, knee; ${LUMA} vec3 S(float x, float y){ return texture2D(t, vUv + vec2(x,y)*px).rgb; } vec3 K(vec3 c){ return c / (1. + luma(c)); }
void main(){ vec3 a=S(-2.,2.),b=S(0.,2.),c=S(2.,2.),d=S(-2.,0.),e=S(0.,0.),f=S(2.,0.),g=S(-2.,-2.),h=S(0.,-2.),i=S(2.,-2.),j=S(-1.,1.),k=S(1.,1.),l=S(-1.,-1.),m=S(1.,-1.); vec3 r;
  if (first > .5) { vec3 g0=(j+k+l+m)*.25,g1=(a+b+d+e)*.25,g2=(b+c+e+f)*.25,g3=(d+e+g+h)*.25,g4=(e+f+h+i)*.25; float w0=.5/(1.+luma(g0)),w1=.125/(1.+luma(g1)),w2=.125/(1.+luma(g2)),w3=.125/(1.+luma(g3)),w4=.125/(1.+luma(g4)); r=(g0*w0+g1*w1+g2*w2+g3*w3+g4*w4)/(w0+w1+w2+w3+w4); r = min(r, 32.); float L = luma(r); r *= mix(.12, 1., smoothstep(knee*.55, knee*1.6, L)); }
  else r = e*.125 + (a+c+g+i)*.03125 + (b+d+f+h)*.0625 + (j+k+l+m)*.125; gl_FragColor = vec4(max(r, 0.), 1.); }`;
const METER = `varying vec2 vUv; uniform sampler2D t, tPrev; uniform float rate, key, lo, hi; ${LUMA} void main(){ float s = 0., w = 0.; for (int y=0;y<8;y++) for (int x=0;x<8;x++) { vec2 u = (vec2(x,y)+.5)/8.; float k = exp(-3.*dot(u-vec2(.5,.45), u-vec2(.5,.45))*2.); s += log(clamp(luma(texture2D(t,u).rgb), .002, 64.)) * k; w += k; }
  float e = clamp(key / exp(s / w), lo, hi), p = texture2D(tPrev, vec2(.5)).x; if (!(p > 0. && p < 8.)) p = e; if (!(e > 0.)) e = 1.; gl_FragColor = vec4(mix(p, e, rate), 0., 0., 1.); }`;

// ---- 6. composite and grade
const GRADE = `#include <tonemapping_pars_fragment>
varying vec2 vUv; uniform sampler2D tCol, tEv; uniform vec2 px; uniform float ev, sharp, ca, sat, contrast, grain, vig, uB, uT, uF, aspect, frame; uniform vec3 wb, sh, hi; ${LUMA}
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main(){ vec2 e = vUv - .5; float r2 = dot(e, e); vec2 o = e * r2 * .0052 * ca; // lens: colour fringes grow towards the corners only
  vec3 c = texture2D(tCol, vUv).rgb; c.r = texture2D(tCol, vUv + o).r; c.b = texture2D(tCol, vUv - o).b;
  vec3 n = texture2D(tCol, vUv+vec2(px.x,0.)).rgb, s = texture2D(tCol, vUv-vec2(px.x,0.)).rgb, u = texture2D(tCol, vUv+vec2(0.,px.y)).rgb, d = texture2D(tCol, vUv-vec2(0.,px.y)).rgb, av = (n+s+u+d)*.25; float lo = min(min(luma(n),luma(s)),min(luma(u),luma(d))), hiL = max(max(luma(n),luma(s)),max(luma(u),luma(d))), l0 = luma(c), l1 = clamp(l0 + (l0 - luma(av)) * sharp, min(lo,l0), max(hiL,l0)); c *= l1 / max(l0, 1e-4); // limited sharpening, gives back what TAA softens
  c *= texture2D(tEv, vec2(.5)).x * ev * wb;
  c *= 1. - vig * smoothstep(.1, .72, r2 * vec2(1.,1.).x * 1.5); // optical vignette happens before the film
  
#ifdef AGX
  c = AgXToneMapping(c * 1.25); c = pow(max(c, 0.), vec3(1.12)); // AgX is gentle by design: a little more slope for a sunny game
#else
  c = ACESFilmicToneMapping(c);
#endif
  float L = luma(c); c += sh * (1. - smoothstep(0., .5, L)) + hi * smoothstep(.45, 1., L) * (1. - L * .5); c = mix(vec3(luma(c)), c, sat); c = max(c, 0.); c = mix(c, c*c*(3.-2.*c), (contrast - 1.) * 2.2);
  c = sRGBTransferOETF(vec4(c, 1.)).rgb;
  float an = atan(e.y, e.x), rr = length(e), ln = fract(sin(floor(an * 60.) * 12.9898 + floor(uT * 22.) * 78.233) * 43758.5453); c += vec3(1.,.93,.75) * step(.86, ln) * smoothstep(.36, .78, rr) * uB * .42 + vec3(1.,.85,.5) * uF; // speed lines and flash
  float g = hash(gl_FragCoord.xy + frame * 61.7) + hash(gl_FragCoord.xy + frame * 37.1 + 9.) - 1.; c += g * grain * (1. - .65 * luma(clamp(c, 0., 1.))) + g * .5 / 255. * step(.0001, grain); gl_FragColor = vec4(clamp(c, 0., 1.), 1.); }`;

// ---- 7. FidelityFX Super Resolution 1.0, after AMD's open-source reference (MIT). EASU looks at the twelve pixels around each new one, finds the
// direction and strength of the edge that runs through them, and samples along it with a stretched Lanczos kernel
const EASU = `varying vec2 vUv; uniform sampler2D t; uniform vec2 size; vec2 dir; float len;
vec3 T(ivec2 p, int x, int y){ return texelFetch(t, clamp(p + ivec2(x, y), ivec2(0), ivec2(size) - 1), 0).rgb; } float L(vec3 c){ return c.g + .5 * (c.r + c.b); }
void S(float w, float a, float b, float c, float d, float e){ float x = d - b, y = e - a, lx = clamp(abs(x) / max(max(abs(d - c), abs(c - b)), 1e-5), 0., 1.), ly = clamp(abs(y) / max(max(abs(e - c), abs(c - a)), 1e-5), 0., 1.); dir += vec2(x, y) * w; len += (lx * lx + ly * ly) * w; }
void tap(inout vec3 C, inout float W, vec2 o, vec2 l2, float lob, float clp, vec3 c){ vec2 v = vec2(dot(o, dir), dot(o, vec2(-dir.y, dir.x))) * l2; float d = min(dot(v, v), clp), b = .4 * d - 1., a = lob * d - 1.; float w = (1.5625 * b * b - .5625) * a * a; C += c * w; W += w; }
void main(){ vec2 p = vUv * size - .5, f0 = floor(p); p -= f0; ivec2 q = ivec2(f0); dir = vec2(0.); len = 0.;
  vec3 b=T(q,0,-1), c=T(q,1,-1), e=T(q,-1,0), f=T(q,0,0), g=T(q,1,0), h=T(q,2,0), i=T(q,-1,1), j=T(q,0,1), k=T(q,1,1), l=T(q,2,1), n=T(q,0,2), o=T(q,1,2);
  float bl=L(b),cl=L(c),el=L(e),fl=L(f),gl=L(g),hl=L(h),il=L(i),jl=L(j),kl=L(k),ll=L(l),nl=L(n),ol=L(o);
  S((1.-p.x)*(1.-p.y),bl,el,fl,gl,jl); S(p.x*(1.-p.y),cl,fl,gl,hl,kl); S((1.-p.x)*p.y,fl,il,jl,kl,nl); S(p.x*p.y,gl,jl,kl,ll,ol);
  float r = dot(dir, dir); if (r < 3e-5) dir = vec2(1., 0.); else dir *= inversesqrt(r); len *= .5; len *= len; float st = 1. / max(abs(dir.x), abs(dir.y)); vec2 l2 = vec2(1. + (st - 1.) * len, 1. - .5 * len); float lob = .5 - .29 * len, clp = 1. / lob; vec3 C = vec3(0.); float W = 0.;
  tap(C,W,vec2(0.,-1.)-p,l2,lob,clp,b); tap(C,W,vec2(1.,-1.)-p,l2,lob,clp,c); tap(C,W,vec2(-1.,1.)-p,l2,lob,clp,i); tap(C,W,vec2(0.,1.)-p,l2,lob,clp,j); tap(C,W,-p,l2,lob,clp,f); tap(C,W,vec2(-1.,0.)-p,l2,lob,clp,e); tap(C,W,vec2(1.,1.)-p,l2,lob,clp,k); tap(C,W,vec2(2.,1.)-p,l2,lob,clp,l); tap(C,W,vec2(2.,0.)-p,l2,lob,clp,h); tap(C,W,vec2(1.,0.)-p,l2,lob,clp,g); tap(C,W,vec2(1.,2.)-p,l2,lob,clp,o); tap(C,W,vec2(0.,2.)-p,l2,lob,clp,n);
  gl_FragColor = vec4(clamp(C / W, min(min(f, g), min(j, k)), max(max(f, g), max(j, k))), 1.); }`;
// RCAS sharpens as far as the neighbours allow and no further, so edges get crisp without halos. Grain comes last: it must never be upscaled
const RCAS = `varying vec2 vUv; uniform sampler2D t; uniform float sharp, grain, frame; float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main(){ ivec2 p = ivec2(gl_FragCoord.xy), m = textureSize(t, 0) - 1; vec3 e = texelFetch(t, min(p, m), 0).rgb, b = texelFetch(t, clamp(p + ivec2(0,-1), ivec2(0), m), 0).rgb, d = texelFetch(t, clamp(p + ivec2(-1,0), ivec2(0), m), 0).rgb, f = texelFetch(t, clamp(p + ivec2(1,0), ivec2(0), m), 0).rgb, h = texelFetch(t, clamp(p + ivec2(0,1), ivec2(0), m), 0).rgb;
  vec3 mn = min(min(b, d), min(f, h)), mx = max(max(b, d), max(f, h)), lo = min(mn, e) / (4. * mx + 1e-4), hi = (1. - max(mx, e)) / (4. * mn - 4. - 1e-4); vec3 l = max(-lo, hi); float w = max(-.1875, min(max(l.r, max(l.g, l.b)), 0.)) * sharp; vec3 c = (w * (b + d + f + h) + e) / (4. * w + 1.);
  float g = hash(gl_FragCoord.xy + frame * 61.7) + hash(gl_FragCoord.xy + frame * 37.1 + 9.) - 1.; c += g * grain * (1. - .65 * dot(c, vec3(.2126,.7152,.0722))) + g * .5 / 255.; gl_FragColor = vec4(clamp(c, 0., 1.), 1.); }`;

const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = i / b | 0; } return r; };
const JIT = Array.from({ length: 8 }, (_, i) => [halton(i + 1, 2) - .5, halton(i + 1, 3) - .5]);

const rt = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, ...o }), near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
const quad = new FullScreenQuad(); const draw = (r, m, target) => { quad.material = m; r.setRenderTarget(target); quad.render(r); };
const cp = v => v.isWebGLRenderTarget ? v.texture : v;

// ---- the scene, shifted by a sub-pixel each frame so that TAA collects new detail, and the motion of every pixel
class ScenePass extends RenderPass {
  constructor(fx) {
    super(fx.scene, fx.camera, null, new THREE.Color(0), 1); this.fx = fx; const depth = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); depth.minFilter = depth.magFilter = THREE.NearestFilter;
    this.hdr = rt({ depthBuffer: true, depthTexture: depth }); this.obj = rt({ depthBuffer: true, depthTexture: depth, ...near }); this.vel = rt(near); // the object pass is tested against the scene's own depth
    this.mObj = objectVelocity(); this.prevVP = M4(); this.curVP = M4(); this.last = new THREE.Vector3(1e9, 0, 0);
    this.mVel = pass(VELOCITY, { tDepth: depth, tObj: this.obj.texture, invVP: M4(), curVP: this.curVP, prevVP: this.prevVP, nf: V2() });
  }
  setSize(w, h) { this.w = w; this.h = h; for (const t of [this.hdr, this.obj, this.vel]) t.setSize(w, h); }
  render(r) {
    const { fx, camera: cam, w, h } = this; cam.updateMatrixWorld(); fx.sky?.position.setFromMatrixPosition(cam.matrixWorld); // the sky dome can never lag behind a camera cut: beyond the far plane there is only black
    const e = cam.matrixWorld.elements; if (Math.hypot(e[12] - this.last.x, e[13] - this.last.y, e[14] - this.last.z) > 5) fx.reset = true; this.last.set(e[12], e[13], e[14]);
    this.curVP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); if (fx.reset) this.prevVP.copy(this.curVP);
    const j = JIT[fx.frame % 8], P = cam.projectionMatrix.elements, p8 = P[8], p9 = P[9]; P[8] += j[0] * 2 / w; P[9] += j[1] * 2 / h; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    super.render(r, null, this.hdr); this.objects(r, fx.reset ? [] : fx.roots);
    this.mVel.uniforms.invVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert(); this.mVel.uniforms.nf.value.set(cam.near, cam.far); P[8] = p8; P[9] = p9; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); draw(r, this.mVel, this.vel);
  }
  // moving meshes write their own motion; everything else is covered by camera reprojection
  objects(r, roots) {
    const { fx, camera: cam, scene } = this, my = this; r.setRenderTarget(this.obj); r.setClearColor(0, 0); r.clear(true, false, false); const seen = [];
    for (const root of roots) root.traverseVisible(o => { if (!o.isMesh || o.isInstancedMesh || o.material.transparent) return; o.layers.enable(1); seen.push(o); if (!o.userData.vel) { o.userData.vel = M4().copy(o.matrixWorld); o.onBeforeRender = function (a, b, c, d, mat) { if (mat !== my.mObj) return; const u = mat.uniforms; u.prevMVP.value.multiplyMatrices(my.prevVP, this.userData.vel); u.curMVP.value.multiplyMatrices(my.curVP, this.matrixWorld); u.puff.value = this.userData.puff || 0; /* fur stands out from the skin */ mat.uniformsNeedUpdate = true; }; } if (o.userData.velFrame !== fx.frame - 1) o.userData.vel.copy(o.matrixWorld); }); // was hidden last frame: no motion
    const mask = cam.layers.mask, sh = r.shadowMap.autoUpdate, au = scene.matrixWorldAutoUpdate; cam.layers.set(1); r.shadowMap.autoUpdate = false; scene.matrixWorldAutoUpdate = false; scene.overrideMaterial = this.mObj; r.render(scene, cam); scene.overrideMaterial = null; scene.matrixWorldAutoUpdate = au; r.shadowMap.autoUpdate = sh; cam.layers.mask = mask;
    for (const o of seen) { o.userData.vel.copy(o.matrixWorld); o.userData.velFrame = fx.frame; }
  }
}

// ---- screen-space light. It goes in before TAA, which cleans up its noise
class LightPass extends Pass {
  constructor(fx) {
    super(); this.fx = fx; this.needsSwap = false; this.ssr = true; const S = fx.sp; this.out = rt(); this.half = [rt(), rt(), rt()]; const one = new THREE.DepthTexture(1, 1); one.compareFunction = THREE.LessEqualCompare; one.needsUpdate = true; this.white = one;
    const vu = { tDepth: S.hdr.depthTexture, frame: 0, px: V2(), th: V2(), nf: V2(), invView: M4(), camW: new THREE.Vector3() }, own = o => { const m = {}; for (const k in vu) m[k] = vu[k]?.clone && !vu[k].isTexture ? vu[k].clone() : vu[k]; return { ...m, ...o }; };
    this.mLight = pass(LIGHT, own({ sunV: new THREE.Vector3(), sunW: new THREE.Vector3(), shadowM: [M4(), M4()], split: 30, tShadow: one, fogK: 0, hasShadow: 0, cov: 0, time: 0 }));
    this.mSsr = pass(SSR, own({ tCol: S.hdr.texture, view: M4(), time: 0 })); this.mGi = pass(GI, own({ tCol: S.hdr.texture }));
    this.mComb = pass(COMBINE, { tGi: this.half[2].texture, giK: .5, tCol: S.hdr.texture, tVel: S.vel.texture, tLight: this.half[0].texture, tSsr: this.half[1].texture, px: V2(), sunC: new THREE.Color(), aoK: .85, csK: .8, volK: 1, ssrK: 1 });
  }
  setSize(w, h) { this.out.setSize(w, h); for (const t of this.half) t.setSize(Math.ceil(w / 2), Math.ceil(h / 2)); for (const m of [this.mLight, this.mSsr, this.mGi, this.mComb]) m.uniforms.px.value.set(1 / w, 1 / h); }
  render(r) {
    const { fx } = this, cam = fx.camera, S = fx.sun, ty = Math.tan(cam.fov * Math.PI / 360), view = cam.matrixWorldInverse;
    for (const m of [this.mLight, this.mSsr, this.mGi]) { const u = m.uniforms; u.th.value.set(ty * cam.aspect, ty); u.nf.value.set(cam.near, cam.far); u.frame.value = fx.frame % 64; u.invView.value.copy(cam.matrixWorld); u.camW.value.setFromMatrixPosition(cam.matrixWorld); }
    const u = this.mLight.uniforms, sm = S?.shadow?.map; u.sunW.value.copy(fx.sunDir); u.sunV.value.copy(fx.sunDir).transformDirection(view); u.fogK.value = fx.air; u.cov.value = fx.cloud ?? 0; u.time.value = fx.u.uT; u.hasShadow.value = sm ? 1 : 0; u.tShadow.value = sm?.depthTexture ?? this.white; if (sm) { for (const i of [0, 1]) u.shadowM.value[i].copy(S.shadow.getMatrix(i)); u.split.value = S.shadow._cascadeData[0].z; } draw(r, this.mLight, this.half[0]);
    if (this.ssr) { this.mSsr.uniforms.view.value.copy(view); this.mSsr.uniforms.time.value = fx.u.uT; draw(r, this.mSsr, this.half[1]); draw(r, this.mGi, this.half[2]); }
    const c = this.mComb.uniforms; c.giK.value = this.ssr ? .5 : 0; c.ssrK.value = this.ssr ? 1 : 0; if (S) c.sunC.value.copy(S.color).multiplyScalar(S.intensity); c.csK.value = fx.night ? .35 : .8; draw(r, this.mComb, this.out);
  }
}

// ---- temporal anti-aliasing. Its result lives in the history buffer; the next pass reads it from there, so nothing is copied without need
class TemporalPass extends Pass {
  constructor(fx) { super(); this.fx = fx; this.hist = [rt(), rt()]; this.mTaa = pass(TAA, { tCur: null, tHist: null, tVel: fx.sp.vel.texture, px: V2(), reset: 1 }); this.mCopy = pass('varying vec2 vUv; uniform sampler2D t; void main(){ gl_FragColor = texture2D(t, vUv); }', { t: null }); }
  setSize(w, h) { this.hist.forEach(t => t.setSize(w, h)); this.mTaa.uniforms.px.value.set(1 / w, 1 / h); }
  render(r, write) { const { fx } = this, a = fx.frame & 1, u = this.mTaa.uniforms; u.tCur.value = cp(fx.lp.enabled ? fx.lp.out : fx.sp.hdr); u.tHist.value = this.hist[1 - a].texture; u.reset.value = fx.reset ? 1 : 0; draw(r, this.mTaa, this.hist[a]); this.needsSwap = !(fx.dp.enabled || fx.mb.enabled); fx.resolved = this.needsSwap ? null : this.hist[a]; if (this.needsSwap) { this.mCopy.uniforms.t.value = this.hist[a].texture; draw(r, this.mCopy, write); } }
}
const input = (fx, read) => { const t = fx.resolved || read; fx.resolved = null; return t.texture; };

class LensPass extends Pass {
  constructor(fx) { super(); this.fx = fx; this.m = pass(DOF, { tCol: null, tVel: fx.sp.vel.texture, px: V2(), lens: new THREE.Vector4() }); }
  setSize(w, h) { this.h = h; this.m.uniforms.px.value.set(1 / w, 1 / h); }
  render(r, write, read) { const { dof } = this.fx, u = this.m.uniforms; u.tCol.value = input(this.fx, read); u.lens.value.set(dof.focus, dof.range, dof.on * this.h * .0125, 1 + this.h * .0011); draw(r, this.m, write); }
}

class MotionBlurPass extends Pass {
  constructor(fx) { super(); this.fx = fx; const vel = fx.sp.vel.texture; this.tile = [rt(near), rt(near)]; this.mTile = pass(TILEMAX, { tVel: vel, px: V2(), scale: V2(), maxv: 24 }); this.mNb = pass(NEIGHBOUR, { tTile: this.tile[0].texture, px: V2() }); this.m = pass(BLUR, { tCol: null, tVel: vel, tNb: this.tile[1].texture, px: V2(), scale: V2(), maxv: 24, frame: 0 }, { defines: { TAPS: 12 } }); }
  setSize(w, h) { this.w = w; this.h = h; for (const t of this.tile) t.setSize(Math.ceil(w / 16), Math.ceil(h / 16)); this.mTile.uniforms.px.value.set(1 / w, 1 / h); this.m.uniforms.px.value.set(1 / w, 1 / h); this.mNb.uniforms.px.value.set(1 / this.tile[0].width, 1 / this.tile[0].height); }
  set taps(n) { if (this.m.defines.TAPS !== n) { this.m.defines.TAPS = n; this.m.needsUpdate = true; } }
  render(r, write, read, dt) { // the shutter stays open for the same time at any frame rate (180 degrees at 60 fps)
    const { fx, w, h } = this, s = fx.blur * .9 * Math.min(1.6, Math.max(.35, 1 / 60 / Math.max(dt, .004))); for (const m of [this.mTile, this.m]) { m.uniforms.scale.value.set(w * s, h * s); m.uniforms.maxv.value = h * .026; }
    draw(r, this.mTile, this.tile[0]); draw(r, this.mNb, this.tile[1]); this.m.uniforms.frame.value = fx.frame % 64; this.m.uniforms.tCol.value = input(fx, read); draw(r, this.m, write);
  }
}

class ExposurePass extends Pass {
  constructor(fx) { super(); this.fx = fx; this.needsSwap = false; this.small = [rt(), rt()]; this.meter = [rt(near), rt(near)]; this.meter.forEach(t => t.setSize(1, 1)); this.mDown = pass(DOWN, { t: null, px: V2(), first: 1, knee: 1 }); this.m = pass(METER, { t: null, tPrev: null, rate: 1, key: .2, lo: .72, hi: 1.4 }); }
  setSize(w, h) { this.w = w; this.h = h; this.small[0].setSize(Math.max(2, w >> 2), Math.max(2, h >> 2)); this.small[1].setSize(Math.max(2, w >> 4), Math.max(2, h >> 4)); }
  render(r, write, read, dt) { const { fx, small: [a, b] } = this, d = this.mDown.uniforms; d.knee.value = fx.look.knee; d.first.value = 1; d.t.value = read.texture; d.px.value.set(2 / this.w, 2 / this.h); draw(r, this.mDown, a); d.first.value = 0; d.t.value = a.texture; d.px.value.set(2 / a.width, 2 / a.height); draw(r, this.mDown, b);
    const e = fx.frame & 1, u = this.m.uniforms; u.t.value = b.texture; u.tPrev.value = this.meter[1 - e].texture; u.rate.value = this.cut ? 1 : 1 - Math.exp(-dt * 1.3); u.key.value = fx.night ? .05 : .16; this.cut = false; draw(r, this.m, this.meter[e]); this.value = this.meter[e].texture; }
}

// the official bloom, run at half its usual size: with TAA in front of it the picture is steady, and it costs a quarter
class Bloom extends UnrealBloomPass {
  constructor() { super(new THREE.Vector2(256, 256), .2, .62, 1); this.scale = .5; this.highPassUniforms.smoothWidth.value = 1.6; }
  setSize(w, h) { super.setSize(w * this.scale, h * this.scale); }
}

class GradePass extends Pass {
  constructor(fx) { super(); this.fx = fx; this.m = pass(GRADE, { tCol: null, tEv: null, toneMappingExposure: 1, px: V2(), ev: 1, sharp: .6, ca: 1, sat: 1, contrast: 1, grain: 0, vig: 0, uB: 0, uT: 0, uF: 0, aspect: 1, frame: 0, wb: new THREE.Vector3(1, 1, 1), sh: new THREE.Vector3(), hi: new THREE.Vector3() }); }
  setSize(w, h) { this.m.uniforms.px.value.set(1 / w, 1 / h); this.m.uniforms.aspect.value = w / h; }
  render(r, write, read) { const { fx } = this, L = fx.look, g = this.m.uniforms, agx = L.tone === 'agx'; if (!!this.m.defines.AGX !== agx) { if (agx) this.m.defines.AGX = 1; else delete this.m.defines.AGX; this.m.needsUpdate = true; }
    g.tCol.value = read.texture; g.tEv.value = fx.ep.value; g.ev.value = r.toneMappingExposure * 2 ** L.ev; for (const n of ['ca', 'sat', 'contrast', 'vig']) g[n].value = L[n]; g.grain.value = fx.up.enabled ? 0 : L.grain; g.sharp.value = fx.up.enabled ? .35 : .6; g.wb.value.fromArray(L.wb); g.sh.value.fromArray(L.sh); g.hi.value.fromArray(L.hi); g.uB.value = fx.u.uB; g.uT.value = fx.u.uT; g.uF.value = fx.u.uF; g.frame.value = fx.frame % 256; draw(r, this.m, this.renderToScreen ? null : write); }
}

// ---- FSR 1. These two own their size: the composer works in the small picture, they work in the big one
class UpscalePass extends Pass {
  constructor(fx) { super(); this.fx = fx; this.needsSwap = false; this.big = rt({ type: THREE.UnsignedByteType }); this.m = pass(EASU, { t: null, size: V2() }); }
  setSize(w, h) { this.m.uniforms.size.value.set(w, h); } output(w, h) { this.big.setSize(w, h); }
  render(r, write, read) { this.m.uniforms.t.value = read.texture; draw(r, this.m, this.big); }
}
class SharpenPass extends Pass {
  constructor(fx) { super(); this.fx = fx; this.m = pass(RCAS, { t: fx.up.big.texture, sharp: .8, grain: 0, frame: 0 }); }
  render(r) { const u = this.m.uniforms; u.grain.value = this.fx.look.grain; u.frame.value = this.fx.frame % 256; draw(r, this.m, null); }
}

export class PostFX {
  constructor(renderer, scene, camera) {
    Object.assign(this, { renderer, scene, camera, frame: 0, reset: true, roots: [], look: { ...LOOK }, dof: { on: 0, focus: 8, range: 2.4 }, blur: 1, useDof: true, sun: null, sunDir: new THREE.Vector3(0, 1, 0), air: .004 });
    this.u = { uB: 0, uT: 0, uF: 0 }; // speed lines, clock, flash: written by the game
    this.composer = new EffectComposer(renderer, rt()); this.composer.setPixelRatio(1);
    this.sp = new ScenePass(this); this.lp = new LightPass(this); this.tp = new TemporalPass(this); this.dp = new LensPass(this); this.mb = new MotionBlurPass(this); this.ep = new ExposurePass(this); this.bp = new Bloom(); this.gp = new GradePass(this); this.up = new UpscalePass(this); this.rc = new SharpenPass(this);
    for (const p of [this.sp, this.lp, this.tp, this.dp, this.mb, this.ep, this.bp, this.gp, this.up, this.rc]) this.composer.addPass(p); this.hdr = this.sp.hdr; this.vel = this.sp.vel;
  }
  // w, h: the picture that is rendered. W, H: the canvas it ends up on. Quality steps change only the first, so the canvas is never cleared by them
  setSize(w, h, W = w, H = h) { this.w = w = Math.max(16, Math.round(w)); this.h = h = Math.max(16, Math.round(h)); this.composer.setSize(w, h); this.up.enabled = this.rc.enabled = W > w * 1.02; if (this.up.enabled) this.up.output(W, H); this.onSize?.(w, h); this.reset = true; } // device pixels
  setLook(id) { Object.assign(this.look, LOOK, LOOKS[id] || {}); this.reset = true; this.ep.cut = true; }
  // 0 full, 1 no reflections, smaller bloom, fewer blur taps, 2 no screen-space light or depth of field, 3 no motion blur
  setTier(t) { this.lp.ssr = t < 1; this.lp.enabled = t < 2; this.mb.taps = t >= 1 ? 7 : 12; this.useDof = t < 2; const s = t >= 1 ? .3 : .5; if (this.bp.scale !== s) { this.bp.scale = s; this.bp.setSize(this.w, this.h); } if (t >= 3) this.blur = 0; }
  cut() { this.reset = true; } // call on every hard camera cut
  render(dt, roots = []) {
    const r = this.renderer, ac = r.autoClear, L = this.look; r.autoClear = false; this.roots = roots; this.dp.enabled = this.useDof && this.dof.on > .02; this.mb.enabled = this.blur > .01 && !this.reset; this.bp.strength = L.bloom; this.bp.threshold = L.knee;
    this.composer.render(dt); this.sp.prevVP.copy(this.sp.curVP); this.reset = false; this.frame++; r.autoClear = ac;
  }
}
