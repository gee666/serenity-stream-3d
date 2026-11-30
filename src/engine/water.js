// The river surface. OWNED BY THE LEAD.
//
// Geometry: camera-centred warped grid, displaced by the long Gerstner waves,
//           the ripple simulation and whirlpool funnels.
// Shading:  analytic wave normals + flow-advected detail normals + wind chop +
//           ripple sim normals; depth-aware refraction with absorption and
//           in-scattering, projected caustics, planar reflection, Fresnel,
//           sun/moon glitter, shoreline / wake / crest / whirlpool foam.
import * as THREE from 'three';
import { LAYERS, S } from './coords.js';
import { RIVER_GLSL, riverUniforms, shoreDistance, riverTangent } from './riverGeo.js';
import { createRipples } from './ripples.js';
import { saturate, smoothstep, damp } from './noise.js';

const DEG = Math.PI / 180;
const G = 9.81;
/** Angle from downstream (-Z) towards +X, wavelength (m), relative amplitude. */
const WAVE_DEFS = [
  { ang: 12, len: 11.0, amp: 1.0 },
  { ang: -26, len: 6.3, amp: 0.6 },
  { ang: 41, len: 3.7, amp: 0.34 },
  { ang: -58, len: 2.1, amp: 0.19 },
  { ang: 77, len: 1.27, amp: 0.105 },
  { ang: -9, len: 0.83, amp: 0.065 },
];
const NW = WAVE_DEFS.length;
const GEO_WAVES = 3; // waves that move vertices; the rest only bend light
const STEEP = 0.72;
const MAX_WHIRLS = 3;
const WAVES = WAVE_DEFS.map((w) => {
  const k = (Math.PI * 2) / w.len;
  return { dx: Math.sin(w.ang * DEG), dz: -Math.cos(w.ang * DEG), k, omega: Math.sqrt(G * k), rel: w.amp, amp: 0 };
});

const uniformsDebug = () => typeof location !== 'undefined' && /[?&]wdebug=/.test(location.search);

/** Tileable water detail map: RG = surface gradient, B = height, A = foam breakup. */
function makeDetailTexture(size = 256) {
  let seed = 1337;
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const waves = [];
  while (waves.length < 72) {
    const kx = Math.round((rnd() * 2 - 1) * 26), ky = Math.round((rnd() * 2 - 1) * 26);
    const k = Math.hypot(kx, ky);
    if (k < 2 || k > 26) continue;
    waves.push({ kx, ky, a: Math.pow(k, -1.55) * (0.5 + rnd()), p: rnd() * Math.PI * 2 });
  }
  const n = size * size;
  const hgt = new Float32Array(n), gx = new Float32Array(n), gy = new Float32Array(n), fm = new Float32Array(n);
  const TAU = Math.PI * 2;
  for (const w of waves) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const ph = TAU * (w.kx * x + w.ky * y) / size + w.p;
        const i = y * size + x;
        // Sharpened crests: sin with a touch of its second harmonic.
        const s = Math.sin(ph), c = Math.cos(ph);
        hgt[i] += w.a * (s + 0.22 * Math.cos(2 * ph));
        const dv = w.a * (c - 0.44 * Math.sin(2 * ph));
        gx[i] += dv * w.kx; gy[i] += dv * w.ky;
      }
    }
  }
  for (let o = 0; o < 26; o++) {
    const kx = Math.round((rnd() * 2 - 1) * 14), ky = Math.round((rnd() * 2 - 1) * 14), p = rnd() * TAU, a = 1 / (1 + Math.hypot(kx, ky));
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) fm[y * size + x] += a * Math.sin(TAU * (kx * x + ky * y) / size + p);
  }
  let hm = 0, gm = 0, fmx = 0;
  for (let i = 0; i < n; i++) { hm = Math.max(hm, Math.abs(hgt[i])); gm = Math.max(gm, Math.abs(gx[i]), Math.abs(gy[i])); fmx = Math.max(fmx, Math.abs(fm[i])); }
  const data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    data[i * 4] = (gx[i] / gm * 0.5 + 0.5) * 255;
    data[i * 4 + 1] = (gy[i] / gm * 0.5 + 0.5) * 255;
    data[i * 4 + 2] = (hgt[i] / hm * 0.5 + 0.5) * 255;
    data[i * 4 + 3] = (fm[i] / fmx * 0.5 + 0.5) * 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = 8; tex.needsUpdate = true;
  return tex;
}

/** Square grid, uniform in the middle (so it can be texel-snapped) and stretched to the horizon. */
function makeGrid(segments, inner, outer) {
  const f = 0.74, n = segments + 1;
  const axis = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = (i / segments) * 2 - 1, au = Math.abs(u);
    axis[i] = Math.sign(u) * (au <= f ? (au / f) * inner : inner + (outer - inner) * Math.pow((au - f) / (1 - f), 2.6));
  }
  const pos = new Float32Array(n * n * 3);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = (j * n + i) * 3; pos[o] = axis[i]; pos[o + 1] = 0; pos[o + 2] = axis[j]; }
  const idx = new Uint32Array(segments * segments * 6);
  let q = 0;
  for (let j = 0; j < segments; j++) for (let i = 0; i < segments; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return { geo, cell: (2 * inner) / (segments * f) };
}

const WAVE_GLSL = /* glsl */ `
uniform vec4 uWaves[${NW}];     // dir.x, dir.z, k, omega
uniform float uWaveAmp[${NW}];
uniform float uWaterTime;
uniform vec4 uWhirl[${MAX_WHIRLS}];     // x, z, radius, spin angle
float shoreMask(float sd){ return .28 + .72 * smoothstep(0., 3.5, -sd); }
float whirlFunnel(vec2 xz, out vec2 grad){
  float y = 0.; grad = vec2(0.);
  for (int i = 0; i < ${MAX_WHIRLS}; i++) {
    float R = uWhirl[i].z;
    if (R <= 0.) continue;
    vec2 d = xz - uWhirl[i].xy;
    float r2 = dot(d, d);
    float a = R * .42, b = R * 1.45;
    float e1 = .62 * exp(-r2 / (a * a)), e2 = .2 * exp(-r2 / (b * b));
    y -= e1 + e2;
    grad += d * (2. * e1 / (a * a) + 2. * e2 / (b * b));
  }
  return y;
}
`;

const VERT = /* glsl */ `
precision highp float;
${RIVER_GLSL}
${WAVE_GLSL}
uniform vec2 uGridOrigin;
uniform float uGeoFade;
uniform sampler2D tRipple;
uniform vec4 uRipple;   // origin.x, origin.z, 1/extent, texel(m)
varying vec3 vWorld;
varying vec2 vBase;
varying float vViewZ;
varying float vCrest;
#include <fog_pars_vertex>
void main(){
  vec2 base = position.xz + uGridOrigin;
  float lod = 1. - smoothstep(uGeoFade * .62, uGeoFade, length(position.xz));
  float m = shoreMask(shoreDistance(base)) * lod;
  vec3 p = vec3(base.x, 0., base.y);
  float crest = 0.;
  for (int i = 0; i < ${GEO_WAVES}; i++) {
    vec4 w = uWaves[i];
    float ph = w.z * dot(w.xy, base) - w.w * uWaterTime;
    float a = uWaveAmp[i] * m;
    p.y += a * sin(ph);
    p.xz += w.xy * (a * ${STEEP.toFixed(2)} * cos(ph));
    crest += a * sin(ph);
  }
  vec2 ruv = (base - uRipple.xy) * uRipple.z + .5;
  vec2 re = smoothstep(vec2(0.), vec2(.06), ruv) * smoothstep(vec2(0.), vec2(.06), 1. - ruv);
  p.y += texture2D(tRipple, ruv).r * re.x * re.y * lod;
  vec2 wg;
  p.y += whirlFunnel(base, wg);
  vBase = base; vWorld = p; vCrest = crest;
  vec4 mvPosition = viewMatrix * vec4(p, 1.);
  vViewZ = -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
precision highp float;
${RIVER_GLSL}
${WAVE_GLSL}
uniform sampler2D tScene, tDepth, tReflect, tRipple, tDetail, uNoise;
uniform vec2 uResolution, uNearFar, uWindOffset;
uniform vec4 uRipple;
uniform mat4 uTextureMatrix;
uniform vec3 uLightDir, uLightColor, uAmbient, uSkyZenith, uSkyHorizon, uWaterColor, uAbsorb, uFoamColor;
uniform int uDebug;
uniform float uFlowSpeed, uChop, uRain, uHasReflection, uCaustics, uCrestFoam, uReflBlur, uAmpTotal, uNight, uGlitter;
varying vec3 vWorld;
varying vec2 vBase;
varying float vViewZ;
varying float vCrest;
#include <common>
#include <fog_pars_fragment>

float viewZ(float depth){ return uNearFar.x * uNearFar.y / (uNearFar.y - depth * (uNearFar.y - uNearFar.x)); }
float caustic(vec2 p, float t){
  float a = texture2D(uNoise, p * .11 + vec2(t * .021, t * .013)).a;
  float b = texture2D(uNoise, p * .13 - vec2(t * .017, -t * .019) + .37).a;
  float c = min(a, b);
  return c * c * 3.2;
}
void main(){
  vec2 suv = gl_FragCoord.xy / uResolution;
  vec3 toCam = cameraPosition - vWorld;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  float sd = shoreDistance(vBase);
  float sm = shoreMask(sd);
  float t = uWaterTime;

  /* ---------------- surface gradient ---------------- */
  vec2 grad = vec2(0.);
  float hgt = 0.;
  for (int i = 0; i < ${NW}; i++) {
    vec4 w = uWaves[i];
    float ph = w.z * dot(w.xy, vBase) - w.w * t;
    float a = uWaveAmp[i] * sm;
    grad += w.xy * (w.z * a * cos(ph));
    hgt += a * sin(ph);
  }
  // Far away the fine structure averages out: fade it instead of letting it alias.
  float dfade = 1. / (1. + dist * .028);
  grad *= mix(.35, 1., dfade);

  vec2 flowDir = riverTangent(vBase.y);
  float fs = uFlowSpeed * (.3 + .7 * smoothstep(0., 4., -sd));
  const float CYC = 3.4;
  float nz = texture2D(uNoise, vBase * .017).r;
  float ph0 = fract(t / CYC + nz * 1.7), ph1 = fract(ph0 + .5);
  float w0 = 1. - abs(2. * ph0 - 1.), w1 = 1. - w0;
  vec2 a0 = vBase - flowDir * (fs * (ph0 - .5) * CYC);
  vec2 a1 = vBase - flowDir * (fs * (ph1 - .5) * CYC) + 3.71;
  vec4 d0 = texture2D(tDetail, a0 * .137) * w0 + texture2D(tDetail, a1 * .137) * w1;
  vec4 d1 = texture2D(tDetail, a0 * .41 + .5) * w0 + texture2D(tDetail, a1 * .41 + .5) * w1;
  vec4 d2 = texture2D(tDetail, (vBase - uWindOffset) * .061 + .23);
  vec4 d3 = texture2D(tDetail, (vBase - uWindOffset * 1.7).yx * .236 + .61);
  vec2 dgrad = (d0.rg - .5) * 1.1 + (d1.rg - .5) * .75 + (d2.rg - .5) * 1.3 + (d3.gr - .5) * .9;
  float chop = uChop * (.55 + .45 * sm);
  grad += dgrad * chop * mix(.22, 1., dfade);
  float micro = (d1.b - .5) + (d3.b - .5);

  // ripple simulation
  vec2 ruv = (vWorld.xz - uRipple.xy) * uRipple.z + .5;
  vec2 re2 = smoothstep(vec2(0.), vec2(.06), ruv) * smoothstep(vec2(0.), vec2(.06), 1. - ruv);
  float redge = re2.x * re2.y;
  float rtex = uRipple.z * uRipple.w;
  vec4 rc = texture2D(tRipple, ruv);
  float rx = texture2D(tRipple, ruv + vec2(rtex, 0.)).r - texture2D(tRipple, ruv - vec2(rtex, 0.)).r;
  float rz = texture2D(tRipple, ruv + vec2(0., rtex)).r - texture2D(tRipple, ruv - vec2(0., rtex)).r;
  grad += vec2(rx, rz) / (2. * uRipple.w) * redge;
  float simFoam = rc.b * redge;

  vec2 wgrad;
  float funnel = whirlFunnel(vBase, wgrad);
  grad += wgrad;

  vec3 N = normalize(vec3(-grad.x, 1., -grad.y));
  vec3 Nv = (viewMatrix * vec4(N - vec3(0., 1., 0.), 0.)).xyz;

  /* ---------------- what lies under the surface ---------------- */
  float zs = vViewZ;
  float zScene = viewZ(texture2D(tDepth, suv).r);
  float thick0 = max(zScene - zs, 0.);
  vec2 off = Nv.xy * (.075 * clamp(thick0 * 1.4, 0., 1.) / (1. + zs * .11));
  vec2 ruv2 = suv + off;
  float z2 = viewZ(texture2D(tDepth, ruv2).r);
  if (z2 < zs + .01) { ruv2 = suv; z2 = zScene; off = vec2(0.); }
  vec3 scene = vec3(texture2D(tScene, ruv2 + off * .25).r, texture2D(tScene, ruv2).g, texture2D(tScene, ruv2 - off * .25).b);
  float thick = max(z2 - zs, 0.);
  float path = thick * dist / zs;
  vec3 P = cameraPosition - V * (dist * z2 / zs);
  float vdepth = max(vWorld.y - P.y, 0.);

  vec3 L = uLightDir;
  float lightUp = smoothstep(0., .25, L.y);
  if (uCaustics > 0.) {
    vec2 cp = P.xz + L.xz / max(L.y, .3) * vdepth;
    float cm = exp(-vdepth * .5) * smoothstep(.02, .3, vdepth) * lightUp * uCaustics;
    vec3 cz = vec3(caustic(cp, t), caustic(cp + .035, t), caustic(cp + .07, t));
    scene *= 1. + (cz - .3) * cm * 1.0 * clamp(uLightColor / 2.6, 0., 1.6);
  }
  vec3 trans = exp(-uAbsorb * (path + vdepth * .6));
  vec3 sunRad = uLightColor * RECIPROCAL_PI;
  vec3 inscatter = uWaterColor * (uAmbient * .7 + sunRad * (.12 + .4 * max(L.y, 0.)));
  vec3 refr = scene * trans + inscatter * (1. - trans);

  /* ---------------- reflection ---------------- */
  float ndv = max(dot(N, V), 0.);
  // Blend towards the mean normal at grazing angles: stable distant Fresnel.
  float fres = .02 + .98 * pow(1. - mix(ndv, max(V.y, 0.), .35), 5.);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, pow(clamp(R.y, 0., 1.), .5));
  vec3 refl = skyRefl;
  if (uHasReflection > .5) {
    vec4 rp = uTextureMatrix * vec4(vWorld.x, 0., vWorld.z, 1.);
    vec2 rUv = rp.xy / rp.w + Nv.xy * vec2(.55, 1.25) * (.42 / (1. + zs * .035));
    float lodBias = uReflBlur + chop * 9. + uRain * 1.5;
    refl = texture2D(tReflect, clamp(rUv, .001, .999), lodBias).rgb;
  }

  /* ---------------- sun / moon glitter ---------------- */
  vec3 H = normalize(L + V);
  float nh = max(dot(N, H), 0.);
  float shin = mix(900., 180., clamp(chop * 6. + uRain, 0., 1.));
  float spec = pow(nh, shin) * (shin + 8.) / 25.;
  // Sub-pixel sparkle: jitter the normal with the micro height so far water glitters.
  float glint = pow(max(dot(normalize(N + vec3(micro * .16, 0., micro * .13)), H), 0.), shin * .35);
  spec += glint * smoothstep(.55, .95, micro + .62) * 2.2 * uGlitter;
  vec3 specCol = uLightColor * spec * (.25 + .75 * fres) * lightUp;

  // Light scattering through thin crests facing away from the light.
  float sss = pow(max(dot(V, -L) * .5 + .5, 0.), 3.) * clamp(hgt / max(uAmpTotal, .02) * .5 + .5, 0., 1.) * clamp(uAmpTotal * 4., 0., 1.);
  vec3 col = mix(refr + uWaterColor * sunRad * sss * 1.6, refl, fres) + specCol;

  /* ---------------- foam ---------------- */
  vec2 fuv0 = a0 * .31, fuv1 = a1 * .31;
  float fnoise = (texture2D(tDetail, fuv0).a * w0 + texture2D(tDetail, fuv1).a * w1) * .6
               + (texture2D(uNoise, a0 * .9).b * w0 + texture2D(uNoise, a1 * .9).b * w1) * .4;
  float contact = (1. - smoothstep(.0, .22, thick0 * dist / zs)) * step(.0005, thick0);
  float lap = smoothstep(-1.5, -.05, sd) * smoothstep(.4, .0, sd) * (.5 + .5 * sin(sd * 4.2 + t * 1.3 + nz * 9.));
  float crestF = smoothstep(.55, 1.0, hgt / max(uAmpTotal, .02)) * uCrestFoam;
  float wf = 0.;
  for (int i = 0; i < ${MAX_WHIRLS}; i++) {
    float Rw = uWhirl[i].z;
    if (Rw <= 0.) continue;
    vec2 dv = vBase - uWhirl[i].xy;
    float r = length(dv) / Rw;
    float ang = atan(dv.y, dv.x) + uWhirl[i].w + log(r + .04) * 2.6;
    float arms = smoothstep(.2, .95, sin(ang * 3.) * .5 + .5);
    wf += arms * smoothstep(2.6, .25, r) * smoothstep(.02, .2, r) * .95 + smoothstep(.5, .0, r) * .2;
  }
  float foamIn = contact * .3 + lap * .2 + crestF * .8 + simFoam * 1.1 + wf;
  float foam = smoothstep(.42, .78, foamIn * (.55 + fnoise) + fnoise * .25 * min(foamIn * 4., 1.));
  vec3 foamCol = uFoamColor * (uAmbient + sunRad * (.15 + .85 * max(L.y, 0.)));
  col = mix(col, foamCol * mix(1., .5, uNight), foam * mix(.9, .7, uNight));

  // Soft waterline against banks, rocks and the hull.
  col = mix(texture2D(tScene, suv).rgb, col, smoothstep(.0, .05, thick0 * dist / zs));
  gl_FragColor = vec4(col, 1.);
  #include <fog_fragment>
  #ifdef WATER_DEBUG
    if (uDebug == 1) gl_FragColor.rgb = vec3(foam, contact, lap);
    if (uDebug == 2) gl_FragColor.rgb = vec3(fres);
    if (uDebug == 3) gl_FragColor.rgb = refl;
    if (uDebug == 4) gl_FragColor.rgb = refr;
    if (uDebug == 5) gl_FragColor.rgb = N.xzy * .5 + .5;
    if (uDebug == 6) gl_FragColor.rgb = vec3(thick0 * .1, vdepth * .3, simFoam);
    if (uDebug == 7) gl_FragColor.rgb = specCol;
    if (uDebug == 8) gl_FragColor.rgb = scene;
  #endif
}`;

export function createWater({ renderer, scene, camera, quality, env, pipeline }) {
  const detailTex = makeDetailTexture(256);
  const ripples = createRipples(renderer, { size: quality.rippleSize, extent: 46 });
  const INNER = 34, OUTER = 1400;
  const { geo, cell } = makeGrid(quality.waterSegments, INNER, OUTER);

  const reflTarget = new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType, depthBuffer: true, generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
  });
  const reflCam = new THREE.PerspectiveCamera();
  reflCam.layers.set(LAYERS.DEFAULT);
  const textureMatrix = new THREE.Matrix4();

  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    ...riverUniforms,
    uWaves: { value: WAVES.map((w) => new THREE.Vector4(w.dx, w.dz, w.k, w.omega)) },
    uWaveAmp: { value: new Float32Array(NW) },
    uWaterTime: { value: 0 },
    uWhirl: { value: Array.from({ length: MAX_WHIRLS }, () => new THREE.Vector4()) },
    uGridOrigin: { value: new THREE.Vector2() }, uGeoFade: { value: INNER },
    tRipple: { value: null }, uRipple: { value: new THREE.Vector4(0, 0, 1 / ripples.extent, ripples.texel) },
    tScene: { value: null }, tDepth: { value: null }, tReflect: { value: reflTarget.texture },
    tDetail: { value: detailTex }, uNoise: env.uniforms.uNoise,
    uResolution: { value: new THREE.Vector2(1, 1) }, uNearFar: { value: new THREE.Vector2(0.1, 1000) },
    uWindOffset: { value: new THREE.Vector2() }, uTextureMatrix: { value: textureMatrix },
    uLightDir: env.uniforms.uLightDir, uLightColor: env.uniforms.uLightColor, uAmbient: env.uniforms.uAmbient,
    uSkyZenith: env.uniforms.uSkyZenith, uSkyHorizon: env.uniforms.uSkyHorizon, uNight: env.uniforms.uNight,
    uWaterColor: { value: new THREE.Color(0.06, 0.3, 0.26) }, uAbsorb: { value: new THREE.Vector3(0.46, 0.19, 0.15) },
    uFoamColor: { value: new THREE.Color(0.92, 0.95, 0.96) },
    uFlowSpeed: { value: 2.4 }, uChop: { value: 0.08 }, uRain: env.uniforms.uRain,
    uHasReflection: { value: quality.reflection ? 1 : 0 }, uCaustics: { value: quality.caustics ? 1 : 0 },
    uCrestFoam: { value: 0 }, uReflBlur: { value: 0 }, uAmpTotal: { value: 0.05 }, uGlitter: { value: 1 },
    uDebug: { value: Number(new URLSearchParams(location.search).get('wdebug')) || 0 },
  };
  const material = new THREE.ShaderMaterial({
    name: 'RiverWater', uniforms, vertexShader: VERT, fragmentShader: FRAG, fog: true,
    defines: uniformsDebug() ? { WATER_DEBUG: 1 } : {},
    depthTest: true, depthWrite: true, transparent: false, toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'water';
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.layers.set(LAYERS.WATER);
  scene.add(mesh);

  let time = 0, frameDt = 1 / 60, ampScale = 0.02;
  const flow = new THREE.Vector2(0, -2.4);
  const focus2 = new THREE.Vector2();
  const tmpT = new THREE.Vector2();
  const whirls = []; // {x, z, r, a} world metres, set each frame by the engine

  const shoreMask = (sd) => 0.28 + 0.72 * smoothstep(0, 3.5, -sd);
  function whirlFunnel(x, z) {
    let y = 0;
    for (const w of whirls) {
      const r2 = (x - w.x) ** 2 + (z - w.z) ** 2, a = w.r * 0.42, b = w.r * 1.45;
      y -= 0.62 * Math.exp(-r2 / (a * a)) + 0.2 * Math.exp(-r2 / (b * b));
    }
    return y;
  }

  /* ---------- planar reflection (after three.js Reflector) ---------- */
  const rPlane = new THREE.Plane(), rNormal = new THREE.Vector3(0, 1, 0), rPos = new THREE.Vector3(0, 0, 0);
  const camPos = new THREE.Vector3(), rotM = new THREE.Matrix4(), look = new THREE.Vector3(), view = new THREE.Vector3(), target = new THREE.Vector3();
  const clipPlane = new THREE.Vector4(), q = new THREE.Vector4();
  function renderReflection(r, sc, cam) {
    if (!quality.reflection) return;
    camPos.setFromMatrixPosition(cam.matrixWorld);
    if (camPos.y <= 0.02) return;
    rotM.extractRotation(cam.matrixWorld);
    view.subVectors(rPos, camPos).reflect(rNormal).negate().add(rPos);
    look.set(0, 0, -1).applyMatrix4(rotM).add(camPos);
    target.subVectors(rPos, look).reflect(rNormal).negate().add(rPos);
    reflCam.position.copy(view);
    reflCam.up.set(0, 1, 0).applyMatrix4(rotM).reflect(rNormal);
    reflCam.lookAt(target);
    reflCam.near = cam.near; reflCam.far = cam.far;
    reflCam.updateMatrixWorld();
    reflCam.projectionMatrix.copy(cam.projectionMatrix);
    reflCam.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    textureMatrix.multiply(reflCam.projectionMatrix).multiply(reflCam.matrixWorldInverse);
    // Oblique near plane a hair below the surface so the shoreline has no gap.
    rPos.y = -0.06;
    rPlane.setFromNormalAndCoplanarPoint(rNormal, rPos);
    rPos.y = 0;
    rPlane.applyMatrix4(reflCam.matrixWorldInverse);
    clipPlane.set(rPlane.normal.x, rPlane.normal.y, rPlane.normal.z, rPlane.constant);
    const pm = reflCam.projectionMatrix.elements;
    q.x = (Math.sign(clipPlane.x) + pm[8]) / pm[0];
    q.y = (Math.sign(clipPlane.y) + pm[9]) / pm[5];
    q.z = -1; q.w = (1 + pm[10]) / pm[14];
    clipPlane.multiplyScalar(2 / clipPlane.dot(q));
    pm[2] = clipPlane.x; pm[6] = clipPlane.y; pm[10] = clipPlane.z + 1 - 0.003; pm[14] = clipPlane.w;
    reflCam.projectionMatrixInverse.copy(reflCam.projectionMatrix).invert();

    env.setSunDiskVisible(false);
    r.setRenderTarget(reflTarget);
    r.render(sc, reflCam);
    env.setSunDiskVisible(true);
  }

  const water = {
    mesh, material, uniforms, ripples, level: 0,
    /** World flow velocity near the boat (m/s, XZ in a Vector2). */
    flow,
    /** Water-time in seconds (slows down during stillness). */
    get time() { return time; },
    /** Whirlpools in world metres; the engine fills this from the sim each frame. */
    whirls,
    /** Surface height (m) at a world position: waves + whirlpool funnels (no ripples). */
    heightAt(x, z) {
      const m = shoreMask(shoreDistance(x, z));
      let y = 0;
      for (let i = 0; i < NW; i++) {
        const w = WAVES[i];
        y += w.amp * Math.sin(w.k * (w.dx * x + w.dz * z) - w.omega * time);
      }
      return y * m + whirlFunnel(x, z);
    },
    /** Surface normal at a world position (finite differences of heightAt). */
    normalAt(x, z, out = new THREE.Vector3()) {
      const e = 0.3;
      const hx = water.heightAt(x + e, z) - water.heightAt(x - e, z);
      const hz = water.heightAt(x, z + e) - water.heightAt(x, z - e);
      return out.set(-hx, 2 * e, -hz).normalize();
    },
    /** Flow velocity (m/s) at a world position: out.x = world X, out.y = world Z. */
    flowAt(x, z, out = new THREE.Vector2()) {
      const speed = uniforms.uFlowSpeed.value * (0.3 + 0.7 * smoothstep(0, 4, -shoreDistance(x, z)));
      return riverTangent(z, out).multiplyScalar(speed);
    },
    /** One-shot disturbance. radius m, height m (+/-, ~0.01..0.06), foam 0..1. */
    addRipple(x, z, radius = 0.4, height = 0.02, foam = 0) { ripples.add(x, z, radius, height, foam); },
    /** Continuous source: call every frame. `rate` = metres of height per second. */
    addWake(x, z, radius, rate, foam = 0) { ripples.add(x, z, radius, rate * frameDt, foam); },
    reset() { ripples.clear(); },
    setSize(w, h) {
      uniforms.uResolution.value.set(w, h);
      const s = quality.reflectionScale;
      reflTarget.setSize(Math.max(2, Math.floor(w * s)), Math.max(2, Math.floor(h * s)));
    },
    renderReflection,
    bind(rtScene, cam) {
      uniforms.tScene.value = rtScene.texture;
      uniforms.tDepth.value = rtScene.depthTexture;
      uniforms.uNearFar.value.set(cam.near, cam.far);
      uniforms.tRipple.value = ripples.texture;
      uniforms.uRipple.value.set(ripples.origin.x, ripples.origin.y, 1 / ripples.extent, ripples.texel);
    },
    /**
     * @param frame   engine frame ({dt, wdt, ...})
     * @param focus   world position the detailed region follows (the boat)
     * @param forward unit view/boat forward in XZ ({x, z})
     */
    update(frame, focus, forward) {
      const wdt = frame.wdt;
      frameDt = Math.max(wdt, 1e-4);
      time += wdt;
      uniforms.uWaterTime.value = time;
      const w = env.weather;
      const calm = 1 - 0.55 * env.stillness;
      const target = (0.014 + 0.2 * w.waves + 0.045 * w.wind + 0.025 * w.rain + 0.03 * Math.abs(w.windX)) * calm;
      ampScale += (target - ampScale) * damp(0.8, frame.dt);
      let total = 0;
      for (let i = 0; i < NW; i++) {
        WAVES[i].amp = ampScale * WAVES[i].rel;
        uniforms.uWaveAmp.value[i] = WAVES[i].amp;
        total += WAVES[i].amp;
      }
      uniforms.uAmpTotal.value = total;
      uniforms.uChop.value = (0.05 + 0.2 * w.wind + 0.13 * w.rain + 0.17 * w.waves + 0.08 * Math.abs(w.windX) - 0.015 * w.fog) * calm;
      uniforms.uCrestFoam.value = saturate(w.waves * 1.3 + w.wind * 0.4);
      uniforms.uGlitter.value = 1 - 0.6 * env.overcast;
      const ws = 0.5 + 3.2 * env.wind.strength;
      uniforms.uWindOffset.value.x += env.wind.x * ws * wdt;
      uniforms.uWindOffset.value.y += env.wind.z * ws * wdt;
      uniforms.uFlowSpeed.value = 2.4 * (1 + 0.15 * w.rain);

      // Body colour: a natural river teal, pulled a little towards the palette of the hour.
      const c = uniforms.uWaterColor.value;
      c.setRGB(0.045, 0.24, 0.17).lerp(env.pal.waterTop, 0.3);
      const murk = 1 + 0.9 * w.rain + 0.35 * w.waves;
      uniforms.uAbsorb.value.set(0.55 * murk, 0.2 * murk, 0.24 * murk);

      // Snap the dense part of the grid to its own cell size: vertices never swim.
      const fx = focus.x + forward.x * INNER * 0.45, fz = focus.z + forward.z * INNER * 0.45;
      uniforms.uGridOrigin.value.set(Math.round(fx / cell) * cell, Math.round(fz / cell) * cell);

      for (let i = 0; i < MAX_WHIRLS; i++) {
        const wh = whirls[i];
        if (wh) uniforms.uWhirl.value[i].set(wh.x, wh.z, wh.r, wh.a); else uniforms.uWhirl.value[i].set(0, 0, 0, 0);
      }

      riverTangent(focus.z, tmpT);
      flow.copy(tmpT).multiplyScalar(uniforms.uFlowSpeed.value);
      focus2.set(focus.x + forward.x * 9, focus.z + forward.z * 9);
      ripples.step(wdt, focus2, flow, w.rain);
    },
    dispose() { geo.dispose(); material.dispose(); detailTex.dispose(); reflTarget.dispose(); ripples.dispose(); },
  };
  pipeline.water = water;
  water.setSize(pipeline.width, pipeline.height);
  return water;
}

export { S as SIM_SCALE };
