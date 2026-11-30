// Koi shoals under the surface, a fish that jumps now and then, and small
// ripple rings near the banks (frogs, insects). One instanced draw call.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SlotPool, hash1 } from './common.js';
import { SHAPE } from './glow.js';

const MAX = 40;
const DROPS = 14;

/* ------------------------------------------------------------------ */
/* geometry: unit length fish, head towards +Z (z = +0.5)              */
/* ------------------------------------------------------------------ */
const T_BODY = 0.86;
const halfW = (t) => (t < 0.3 ? 0.012 + 0.083 * Math.pow(Math.sin((t / 0.3) * Math.PI * 0.5), 0.62)
  : 0.019 + 0.076 * Math.pow(Math.cos(((Math.min(t, T_BODY) - 0.3) / (T_BODY - 0.3)) * Math.PI * 0.5), 1.25));
const halfH = (t) => halfW(t) * (t < 0.12 ? 1.0 + t * 1.5 : 1.18);
const yC = (t) => -0.012 * Math.sin(Math.min(1, t / T_BODY) * Math.PI);

export function fishGeometry(THREE) {
  const parts = [];
  const finish = (g, part) => {
    const n = g.attributes.position.count;
    const pa = new Float32Array(n * 2);
    const pos = g.attributes.position;
    for (let i = 0; i < n; i++) { pa[i * 2] = part; pa[i * 2 + 1] = 0.5 - pos.getZ(i); }
    g.setAttribute('aPart', new THREE.BufferAttribute(pa, 2)); // part, t along the fish
    parts.push(g.index ? g.toNonIndexed() : g);
  };
  // body
  {
    const NT = 28, NR = 16;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= NT; i++) {
      const t = (i / NT) * T_BODY;
      const w = i === 0 ? 0.004 : halfW(t), h = i === 0 ? 0.004 : halfH(t);
      for (let j = 0; j <= NR; j++) {
        const a = (j / NR) * Math.PI * 2;
        const s = Math.sin(a);
        // flatter back, rounder belly
        const hh = s > 0 ? h * (1 - 0.12 * s * s) : h;
        pos.push(w * Math.cos(a), yC(t) + hh * s, 0.5 - t);
        uv.push(t, j / NR);
      }
    }
    for (let i = 0; i < NT; i++) for (let j = 0; j < NR; j++) {
      const a = i * (NR + 1) + j, b = a + 1, c = a + NR + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    finish(g, 0);
  }
  // planar fins: grid with uv (0..1, 0..1); shape cut out in the shader
  const finGrid = (nu, nv, fn, part) => {
    const pos = [], uv = [], nrm = [], idx = [];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const u = i / nu, v = j / nv;
      const p = fn(u, v);
      pos.push(p[0], p[1], p[2]); uv.push(u, v); nrm.push(p[3] ?? 1, p[4] ?? 0, p[5] ?? 0);
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = i * (nv + 1) + j, b = a + 1, c = a + nv + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setIndex(idx);
    finish(g, part);
  };
  // caudal fin (fanned, forked)
  finGrid(7, 8, (u, v) => {
    const t = 0.83 + u * 0.33, ymax = 0.025 + u * 0.17;
    return [0, yC(T_BODY) + (v * 2 - 1) * ymax, 0.5 - t];
  }, 1);
  // dorsal fin
  finGrid(8, 3, (u, v) => {
    const t = 0.3 + u * 0.44;
    const base = yC(t) + halfH(t) * 0.86;
    return [0, base + v * 0.075, 0.5 - t - v * 0.04];
  }, 2);
  // pectoral fins
  for (const s of [-1, 1]) {
    finGrid(3, 3, (u, v) => {
      const t = 0.2, x0 = s * halfW(t) * 0.85, y0 = yC(t) - halfH(t) * 0.5;
      const out = u * 0.13, back = v * 0.11;
      return [x0 + s * out * 0.85, y0 - out * 0.45, 0.5 - t - back - out * 0.35, 0, 1, 0];
    }, 3);
  }
  // pelvic fins
  for (const s of [-1, 1]) {
    finGrid(2, 2, (u, v) => {
      const t = 0.47, x0 = s * halfW(t) * 0.5, y0 = yC(t) - halfH(t) * 0.85;
      return [x0 + s * u * 0.05, y0 - u * 0.04, 0.5 - t - v * 0.07 - u * 0.02, 0, 1, 0];
    }, 4);
  }
  // anal fin
  finGrid(3, 2, (u, v) => {
    const t = 0.66 + u * 0.1;
    return [0, yC(t) - halfH(t) * 0.88 - v * 0.04, 0.5 - t - v * 0.02];
  }, 4);
  // barbels
  for (const s of [-1, 1]) {
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(s * 0.01, -0.012, 0.49), new THREE.Vector3(s * 0.025, -0.02, 0.48), new THREE.Vector3(s * 0.035, -0.03, 0.45)]);
    const g = new THREE.TubeGeometry(c, 3, 0.0025, 3, false);
    g.deleteAttribute('uv'); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2).fill(0.02), 2));
    finish(g, 5);
  }
  const g = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return g;
}

/* ------------------------------------------------------------------ */
/* shader                                                              */
/* ------------------------------------------------------------------ */
const VERT_PARS = /* glsl */ `
attribute vec2 aPart;
attribute vec4 aKoi;   // wave phase, pattern, seed, amplitude scale
uniform float uFT;
#ifdef KOI_LEAPER
uniform float uCurl;
#endif
varying vec2 vKUv;
varying vec3 vKInfo;   // part, pattern, seed
float koiWave(float t) {
  float A = (0.012 + 0.085 * pow(clamp(t, 0.0, 1.2), 2.2)) * aKoi.w;
  return A * sin(6.283 * t * 0.85 - aKoi.x);
}
`;
const VERT_BEGIN = /* glsl */ `
  vec3 transformed = vec3(position);
  float kt = aPart.y;
  float kPart = aPart.x;
  transformed.x += koiWave(kt);
#ifdef KOI_LEAPER
  // the body follows the curve of the leap (C-bend in the vertical plane)
  transformed.y -= uCurl * (kt - 0.45) * (kt - 0.45);
#endif
  // gentle counter-yaw of the head keeps the body from wagging like a stick
  if (kPart > 2.5 && kPart < 3.5) {
    // pectoral fins scull slowly
    float f = sin(uFT * 2.4 + aKoi.z * 9.0) * 0.5;
    vec3 root = vec3(sign(position.x) * 0.07, -0.05, 0.3);
    vec3 d = transformed - root;
    float c = cos(f), s = sin(f);
    d.xy = vec2(d.x * c - d.y * s * sign(position.x), d.x * s * sign(position.x) + d.y * c);
    transformed = root + d;
  }
  if (kPart > 0.5 && kPart < 1.5) {
    // the caudal fin trails and ripples
    transformed.x += sin(uFT * 3.0 + kt * 14.0 + aKoi.z * 5.0) * 0.008 * (kt - 0.83) * 4.0;
  }
  vKUv = uv;
  vKInfo = vec3(kPart, aKoi.y, aKoi.z);
`;

const FRAG_PARS = /* glsl */ `
uniform sampler2D uNoise;
varying vec2 vKUv;
varying vec3 vKInfo;
float kNoise(vec2 p) { return texture2D(uNoise, p).r; }
`;
const FRAG_MAP = /* glsl */ `
  float kPart = vKInfo.x;
  int kPat = int(vKInfo.y + 0.5);
  float kSeed = vKInfo.z;
  vec3 kWhite = vec3(0.82, 0.8, 0.74);
  vec3 kRed = vec3(0.78, 0.09, 0.02);
  vec3 kBlack = vec3(0.015, 0.014, 0.016);
  vec3 kGold = vec3(0.95, 0.56, 0.12);
  vec3 kOrange = vec3(1.0, 0.3, 0.03);
  float kMetal = 0.0;
  float kA = 1.0;
  vec3 kc = kWhite;
  if (kPart < 0.5) {
    float t = vKUv.x, ar = vKUv.y;             // along, around (0 = right flank, 0.25 = back)
    float top = smoothstep(-0.35, 0.25, sin(ar * 6.283));
    vec2 np = vec2(t * 1.35, ar * 0.9) + vec2(kSeed * 7.1, kSeed * 3.3);
    float n1 = kNoise(np * 0.7) * 0.7 + kNoise(np * 1.9) * 0.3;
    float n2 = kNoise(np * 2.7 + 0.37);
    float belly = smoothstep(0.0, -0.6, sin(ar * 6.283));
    if (kPat == 0) { // kohaku
      kc = mix(kWhite, kRed, smoothstep(0.5, 0.53, n1) * top * step(0.05, t) * step(t, 0.8));
    } else if (kPat == 1) { // sanke
      kc = mix(kWhite, kRed, smoothstep(0.52, 0.55, n1) * top * step(0.05, t));
      kc = mix(kc, kBlack, smoothstep(0.7, 0.72, n2) * top);
    } else if (kPat == 2) { // ogon
      kc = kGold * (0.85 + 0.3 * n2); kMetal = 0.75;
    } else if (kPat == 3) { // tancho
      float d = length(vec2((t - 0.1) * 2.2, (ar - 0.25) * 1.6));
      kc = mix(kWhite, kRed, smoothstep(0.08, 0.07, d));
    } else if (kPat == 4) { // showa
      kc = mix(kBlack, kRed, smoothstep(0.45, 0.48, n1) * top);
      kc = mix(kc, kWhite, smoothstep(0.62, 0.64, n2) + belly * 0.7);
    } else if (kPat == 5) { // orenji
      kc = kOrange * (0.85 + 0.25 * n2); kMetal = 0.45;
    } else if (kPat == 7) { // golden leaper: yamabuki ogon, red-gold back
      vec3 back = vec3(0.85, 0.16, 0.015);
      kc = mix(vec3(1.0, 0.5, 0.07), back, smoothstep(0.2, 0.9, top) * (0.55 + 0.45 * n1));
      kc *= 0.85 + 0.3 * n2;
      kMetal = 0.8;
    } else { // wild fish: olive back, silver flanks
      kc = mix(vec3(0.55, 0.58, 0.55), vec3(0.12, 0.14, 0.1), top); kMetal = 0.6;
    }
    kc = mix(kc, mix(kc, kPat == 7 ? vec3(1.0, 0.8, 0.42) : vec3(0.86, 0.84, 0.8), 0.6), belly * (kPat == 4 ? 0.3 : 1.0));
    // reticulated scales
    vec2 sc = vec2(t * 46.0, ar * 30.0);
    sc.x += step(1.0, mod(floor(sc.y), 2.0)) * 0.5;
    vec2 f = fract(sc) - 0.5;
    float edge = smoothstep(0.32, 0.5, length(f * vec2(1.0, 1.3)));
    kc *= 1.0 - (kPat == 7 ? 0.3 : 0.12) * edge * step(0.06, t);
    // eyes
    float eye = min(length(vec2((t - 0.065) * 3.0, ar - 0.07)), length(vec2((t - 0.065) * 3.0, ar - 0.43)));
    kc = mix(kc, vec3(0.01), smoothstep(0.022, 0.016, eye));
    kc = mix(kc, vec3(0.5, 0.35, 0.1), smoothstep(0.03, 0.024, eye) * smoothstep(0.014, 0.02, eye));
  } else if (kPart < 4.5) {
    vec2 u = vKUv;
    if (kPart < 1.5) { // caudal: forked fan
      float yn = abs(u.y * 2.0 - 1.0);
      float edge = 0.62 + 0.38 * pow(yn, 0.8) - 0.06 * sin(yn * 14.0 + kSeed * 6.0);
      kA = smoothstep(edge + 0.02, edge - 0.02, u.x) * smoothstep(1.0, 0.9, yn);
    } else if (kPart < 2.5) { // dorsal
      float h = 1.0 - pow(u.x, 1.4) * 0.75;
      kA = smoothstep(h + 0.03, h - 0.06, u.y) * smoothstep(0.0, 0.05, u.x);
    } else { // paired fins: rounded fan
      float r = length(vec2(u.x, u.y * 1.1));
      kA = smoothstep(1.0, 0.9, r);
    }
    float rays = 0.88 + 0.12 * sin((kPart < 1.5 ? vKUv.y * 40.0 : vKUv.x * 30.0 + vKUv.y * 6.0));
    vec3 fc = kPat == 2 || kPat == 7 ? kGold : kPat == 5 ? kOrange : kPat == 6 ? vec3(0.4, 0.42, 0.38) : vec3(0.85, 0.84, 0.8);
    if (kPat == 4) fc = mix(kBlack, fc, 0.5 + 0.5 * vKUv.x);
    kc = fc * rays;
    kMetal = (kPat == 2 || kPat == 5 || kPat == 7) ? 0.4 : 0.0;
  } else {
    kc = vec3(0.7, 0.66, 0.6);
  }
#ifdef KOI_LEAPER
  vec3 kBase = kc;
  kc = mix(kc, vec3(0.035, 0.03, 0.02), uShade);
  kMetal *= 1.0 - uShade;
#endif
  diffuseColor = vec4(kc, kA);
`;

// leaper only: scale glints that catch the sun, and a soft glow at night
const FRAG_LEAPER_PARS = /* glsl */ `
uniform float uShade;
uniform float uGlow;
uniform float uGlint;
uniform float uFT;
uniform vec3 uLightDir;
uniform vec3 uLightColor;
`;
const FRAG_LEAPER_EMISSIVE = /* glsl */ `
  {
    vec3 lv = normalize((viewMatrix * vec4(uLightDir, 0.0)).xyz);
    vec3 vv = normalize(vViewPosition);
    vec3 hv = normalize(lv + vv);
    vec2 sc = vec2(vKUv.x * 46.0, vKUv.y * 30.0);
    sc.x += step(1.0, mod(floor(sc.y), 2.0)) * 0.5;
    vec2 cell = floor(sc);
    float r = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
    vec3 jit = vec3(r, fract(r * 7.13), fract(r * 13.71)) - 0.5;
    vec3 nj = normalize(normal + jit * 0.9);
    float tw = smoothstep(0.35, 1.0, sin(uFT * (3.0 + 4.0 * r) + r * 40.0));
    float g = pow(max(dot(nj, hv), 0.0), 24.0) * tw * (kPart < 0.5 ? 1.0 : 0.3);
    float lit = max(dot(normal, lv), 0.0) * 0.6 + 0.4;
    float keep = (1.0 - uShade) * kA;
    totalEmissiveRadiance += uLightColor * vec3(1.0, 0.8, 0.45) * g * lit * uGlint * keep;
    totalEmissiveRadiance += kBase * uGlow * keep * (kPart < 0.5 ? 1.0 : 0.7);
  }
`;

/**
 * Koi material. With `leaper` it also takes `uniforms` {uShade, uGlow, uGlint, uCurl}
 * (objects with `.value`) for the golden leaping koi.
 */
export function koiMaterial(ctx, shared, leaper = null) {
  const { THREE, env } = ctx;
  const msaa = (ctx.quality.msaa ?? 0) > 0;
  const mat = new THREE.MeshStandardMaterial({ roughness: leaper ? 0.3 : 0.38, metalness: 0.0, side: THREE.DoubleSide, alphaTest: 0.5, alphaToCoverage: msaa });
  if (leaper) mat.defines = { KOI_LEAPER: 1 };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFT = shared.uFT;
    shader.uniforms.uNoise = env.uniforms.uNoise;
    if (leaper) {
      Object.assign(shader.uniforms, leaper);
      shader.uniforms.uLightDir = env.uniforms.uLightDir;
      shader.uniforms.uLightColor = env.uniforms.uLightColor;
    }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', VERT_BEGIN);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS + (leaper ? FRAG_LEAPER_PARS : ''))
      .replace('#include <map_fragment>', FRAG_MAP)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = kMetal;');
    if (leaper) shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + FRAG_LEAPER_EMISSIVE);
  };
  mat.customProgramCacheKey = () => (leaper ? 'fauna-koi-leaper' : 'fauna-koi');
  return mat;
}

export function createKoi(ctx, shared) {
  const { THREE, sim, coords, env, riverGeo } = ctx;
  const geo = fishGeometry(THREE);
  const aKoi = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aKoi', aKoi);
  const mat = koiMaterial(ctx, shared);
  const mesh = new THREE.InstancedMesh(geo, mat, MAX);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true;
  mesh.name = 'fauna.koi';
  coords.setLayer(mesh, ctx.LAYERS.DEFAULT);
  ctx.scene.add(mesh);

  const pool = new SlotPool(MAX - 1, () => ({ seed: 0, len: 0.7, depth: -0.35, pattern: 0, rise: 0, riseT: -1, wait: 6, rippled: false }));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eul = new THREE.Euler(0, 0, 0, 'YXZ');
  const p3 = new THREE.Vector3(), s3 = new THREE.Vector3();
  const K = aKoi.array;
  const PATTERNS = [0, 0, 1, 1, 2, 3, 4, 5, 0, 1];

  // jumping fish + splash droplets
  const jump = { active: false, t: 0, x: 0, z: 0, dx: 0, dz: 0, wait: 6, seed: 0.3 };
  const drops = new Float32Array(DROPS * 7); // x y z vx vy vz life
  let rs = 987654;
  const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
  let frogWait = 2;
  const demo = ctx.params?.koidemo ? [0, 1, 2, 3].map((i) => ({ x: 0, d: 0, ph: i * 1.7, sp: 20 + i * 3, off: i * 11.3 - 15 })) : null;

  function splash(x, z, n, speed) {
    let k = 0;
    for (let i = 0; i < DROPS && k < n; i++) {
      const o = i * 7;
      if (drops[o + 6] > 0) continue;
      const a = rnd() * 6.283, v = speed * (0.3 + rnd() * 0.7);
      drops[o] = x; drops[o + 1] = 0.02; drops[o + 2] = z;
      drops[o + 3] = Math.cos(a) * v * 0.5; drops[o + 4] = speed * (0.8 + rnd() * 0.8); drops[o + 5] = Math.sin(a) * v * 0.5;
      drops[o + 6] = 0.9; k++;
    }
  }

  function update(frame) {
    const wdt = frame.wdt;
    const water = ctx.water, boat = ctx.boat.position;
    if (demo) {
      const cam = frame.camera; cam.getWorldDirection(p3); p3.y = 0; p3.normalize();
      for (let i = 0; i < demo.length; i++) {
        const k = demo[i]; k.ph += wdt * 2;
        const lat = (i - 1) * 0.9, ahead = 3.2 + i * 0.7;
        k.x = coords.simX(cam.position.x + p3.x * ahead - p3.z * lat); k.d = coords.simD(cam.position.z + p3.z * ahead + p3.x * lat);
      }
    }
    pool.beginFrame();
    let n = 0;
    for (const k of demo ?? sim.koi) {
      const s = pool.get(k);
      if (!s) continue;
      if (s.fresh) {
        s.seed = hash1(k.off * 3.1 + k.sp * 0.7 + k.ph);
        s.len = 0.58 + 0.3 * hash1(s.seed * 13.1);
        s.depth = -0.28 - 0.22 * hash1(s.seed * 7.7);
        s.pattern = PATTERNS[Math.floor(hash1(s.seed * 5.3) * PATTERNS.length)];
        s.riseT = -1; s.wait = 4 + hash1(s.seed * 2.9) * 16;
      }
      const x = coords.wx(k.x), z = coords.wz(k.d);
      const dxb = x - boat.x, dzb = z - boat.z, db = Math.hypot(dxb, dzb);
      if (db > 160) continue;
      // occasionally rise and dimple the surface
      s.wait -= wdt;
      if (s.riseT < 0 && s.wait <= 0 && db > 5 && db < 45) { s.riseT = 0; s.rippled = false; }
      let y = s.depth;
      if (s.riseT >= 0) {
        s.riseT += wdt / 3.2;
        const r = Math.sin(Math.min(1, s.riseT) * Math.PI);
        y = s.depth + (-0.07 - s.depth) * Math.pow(r, 0.7);
        if (!s.rippled && s.riseT > 0.5) { s.rippled = true; water.addRipple(x, z - s.len * 0.4, 0.3, -0.03); }
        if (s.riseT >= 1) { s.riseT = -1; s.wait = 10 + hash1(s.seed + frame.index) * 20; }
      }
      const vx = 12 * Math.sin(k.ph * 0.5), vd = 0.3 * k.sp;
      const rot = Math.atan2(vx, vd);
      const yaw = Math.PI - rot;
      const pitch = s.riseT >= 0 ? 0.25 * Math.cos(Math.min(1, s.riseT) * Math.PI) : 0;
      eul.set(-pitch, yaw, 0.05 * Math.sin(k.ph * 1.3), 'YXZ'); q.setFromEuler(eul);
      m4.compose(p3.set(x, y, z), q, s3.setScalar(s.len));
      m4.toArray(mesh.instanceMatrix.array, n * 16);
      K[n * 4] = k.ph * 3.0 + s.seed * 6.0; K[n * 4 + 1] = s.pattern; K[n * 4 + 2] = s.seed; K[n * 4 + 3] = 1;
      n++;
    }
    pool.endFrame();

    // a fish jumps far from the boat now and then
    jump.wait -= wdt;
    if (!jump.active && jump.wait <= 0) {
      const fwd = ctx.boat.forward;
      const ang = (rnd() - 0.5) * 2.2, dist = 32 + rnd() * 40;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const fx = fwd.x * ca - fwd.z * sa, fz = fwd.x * sa + fwd.z * ca;
      const x = boat.x + fx * dist, z = boat.z + fz * dist;
      if (riverGeo.shoreDistance(x, z) < -1.5) {
        jump.active = true; jump.t = 0; jump.x = x; jump.z = z;
        const h = rnd() * 6.283; jump.dx = Math.cos(h); jump.dz = Math.sin(h); jump.seed = rnd();
        water.addRipple(x, z, 0.22, -0.035, 0.3);
        splash(x, z, 5, 1.6);
      }
      jump.wait = 7 + rnd() * 10;
    }
    if (jump.active) {
      jump.t += wdt;
      const T = 0.62, v0 = 3.4, g = 2 * v0 / T;
      const t = jump.t;
      const y = -0.05 + v0 * t - 0.5 * g * t * t;
      const hs = 1.3;
      const x = jump.x + jump.dx * hs * t, z = jump.z + jump.dz * hs * t;
      const vy = v0 - g * t;
      const pitch = Math.atan2(vy, hs);
      const yaw = Math.atan2(jump.dx, jump.dz);
      eul.set(-pitch, yaw, 0, 'YXZ'); q.setFromEuler(eul);
      m4.compose(p3.set(x, y, z), q, s3.setScalar(0.36));
      m4.toArray(mesh.instanceMatrix.array, n * 16);
      K[n * 4] = shared.uFT.value * 14; K[n * 4 + 1] = 6; K[n * 4 + 2] = jump.seed; K[n * 4 + 3] = 1.6;
      n++;
      if (t >= T) {
        jump.active = false;
        water.addRipple(x, z, 0.35, -0.05, 0.45);
        splash(x, z, 9, 2.0);
      }
    }
    // splash droplets
    const sprites = shared.sprites;
    const lc = env.lightColor, am = env.ambient;
    for (let i = 0; i < DROPS; i++) {
      const o = i * 7;
      if (drops[o + 6] <= 0) continue;
      drops[o + 6] -= wdt * 1.6;
      drops[o + 4] -= 9.8 * wdt;
      drops[o] += drops[o + 3] * wdt; drops[o + 1] += drops[o + 4] * wdt; drops[o + 2] += drops[o + 5] * wdt;
      if (drops[o + 1] < 0) { drops[o + 6] = 0; continue; }
      const e = 0.25 * Math.min(1, drops[o + 6] * 2);
      sprites.push(drops[o], drops[o + 1], drops[o + 2], 0.05, (lc.r * 0.3 + am.r * 2) * e, (lc.g * 0.3 + am.g * 2) * e, (lc.b * 0.3 + am.b * 2) * e, SHAPE.GLOW);
    }
    // little rings near the banks: frogs, water striders
    frogWait -= wdt;
    if (frogWait <= 0) {
      frogWait = 1.5 + rnd() * 3;
      const z = boat.z - 8 - rnd() * 30;
      const side = rnd() < 0.5 ? -1 : 1;
      const x = riverGeo.riverCenter(z) + side * (riverGeo.riverHalfWidth(z) - 0.4 - rnd() * 1.4);
      if (riverGeo.shoreDistance(x, z) < -0.2) water.addRipple(x, z, 0.1 + rnd() * 0.06, -0.012);
    }

    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    aKoi.needsUpdate = true;
  }

  return {
    update,
    reset() { pool.clear(); jump.active = false; },
    dispose() { geo.dispose(); mat.dispose(); mesh.removeFromParent(); },
  };
}
