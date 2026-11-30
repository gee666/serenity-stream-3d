// Butterflies: instanced wings (vertex-shader flap, canvas atlas) + instanced bodies.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildWingAtlas, SPECIES, TILE_SPAN, FORE_TOP, HIND_TOP } from './wingAtlas.js';
import { SlotPool, hash1, wrapAngle, simColorToLinear } from './common.js';
import { SHAPE } from './glow.js';

const MAX = 76;
const MOTHS_PER_LAMP = 4, MAX_LAMPS = 3;
const SPARKS = 22; // trail sparkles per golden butterfly

const { MONARCH, MORPHO, SWALLOWTAIL, PIERIS, PEACOCK } = SPECIES;
/** Sim hue -> [species, weight] choices. */
const HUE_SPECIES = [
  { rgb: [255, 150, 170], pick: [[PEACOCK, 0.45], [PIERIS, 0.55]] },
  { rgb: [150, 190, 255], pick: [[MORPHO, 0.8], [PIERIS, 0.2]] },
  { rgb: [255, 200, 120], pick: [[SWALLOWTAIL, 0.75], [MONARCH, 0.25]] },
  { rgb: [200, 160, 255], pick: [[PEACOCK, 0.5], [MORPHO, 0.5]] },
  { rgb: [160, 230, 200], pick: [[PIERIS, 0.65], [SWALLOWTAIL, 0.35]] },
  { rgb: [255, 170, 120], pick: [[MONARCH, 0.8], [PEACOCK, 0.2]] },
];

function speciesFor(f) {
  if (f._species != null) return f._species;
  if (f.zen) return SWALLOWTAIL;
  const c = f.col;
  let best = HUE_SPECIES[0], bd = 1e9;
  for (const h of HUE_SPECIES) {
    const d = Math.abs(h.rgb[0] - c[0]) + Math.abs(h.rgb[1] - c[1]) + Math.abs(h.rgb[2] - c[2]);
    if (d < bd) { bd = d; best = h; }
  }
  let r = hash1(f.size * 131.7 + f.drift * 71.3);
  for (const [sp, w] of best.pick) { if (r < w) return sp; r -= w; }
  return best.pick[0][0];
}

/* ------------------------------------------------------------------ */
/* geometry                                                            */
/* ------------------------------------------------------------------ */
function wingGeometry(THREE) {
  const NU = 7, NW = 7;
  const pos = [], uv = [], sh = [], idx = [];
  for (const side of [1, -1]) {
    for (const hind of [0, 1]) {
      const top = hind ? HIND_TOP : FORE_TOP;
      const base = pos.length / 3;
      for (let j = 0; j < NW; j++) {
        for (let i = 0; i < NU; i++) {
          const fu = i / (NU - 1), fw = j / (NW - 1);
          pos.push(fu * TILE_SPAN, 0, -(top + fw * TILE_SPAN));
          uv.push(fu, fw);
          sh.push(side, hind);
        }
      }
      for (let j = 0; j < NW - 1; j++) {
        for (let i = 0; i < NU - 1; i++) {
          const a = base + j * NU + i, b = a + 1, c = a + NU, d = c + 1;
          if (side > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aSideHind', new THREE.Float32BufferAttribute(sh, 2));
  g.setIndex(idx);
  return g;
}

function bodyGeometry(THREE) {
  const parts = [];
  const tag = (g, abd) => {
    g = g.index ? g : g;
    const n = g.attributes.position.count;
    g.setAttribute('aAbd', new THREE.Float32BufferAttribute(new Float32Array(n).fill(abd), 1));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'aAbd'].includes(k)) g.deleteAttribute(k);
    parts.push(g);
  };
  // abdomen: segmented taper
  const prof = [];
  const SEG = 16;
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG;
    let r = 0.028 * Math.pow(Math.sin(Math.min(1, t * 1.05 + 0.08) * Math.PI * 0.5 + 0.0), 0.5) * (1 - t * 0.55);
    r *= 1 - 0.07 * Math.pow(Math.abs(Math.sin(t * 7 * Math.PI)), 3);
    if (i === SEG) r = 0.001;
    prof.push(new THREE.Vector2(Math.max(0.001, r), t * 0.27));
  }
  const abd = new THREE.LatheGeometry(prof, 10);
  abd.rotateX(-Math.PI / 2); abd.translate(0, 0.004, -0.035);
  tag(abd, 1);
  // thorax
  const th = new THREE.SphereGeometry(1, 12, 8);
  th.scale(0.036, 0.034, 0.062); th.translate(0, 0.006, 0.02);
  tag(th, 0);
  // head + eyes
  const hd = new THREE.SphereGeometry(0.026, 10, 7); hd.translate(0, 0.006, 0.092); tag(hd, 0);
  for (const s of [-1, 1]) { const e = new THREE.SphereGeometry(0.0155, 8, 6); e.translate(s * 0.018, 0.01, 0.1); tag(e, 0); }
  // palps
  const pp = new THREE.ConeGeometry(0.008, 0.035, 5); pp.rotateX(Math.PI / 2 + 0.5); pp.translate(0, -0.006, 0.122); tag(pp, 0);
  // antennae with clubs
  for (const s of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.01, 0.022, 0.108), new THREE.Vector3(s * 0.04, 0.06, 0.19),
      new THREE.Vector3(s * 0.07, 0.085, 0.27), new THREE.Vector3(s * 0.088, 0.092, 0.31),
    ]);
    const tb = new THREE.TubeGeometry(curve, 10, 0.0032, 4, false); tag(tb, 0);
    const cl = new THREE.SphereGeometry(1, 6, 5); cl.scale(0.0085, 0.0085, 0.02);
    cl.lookAt(new THREE.Vector3(s * 0.4, 0.15, 1)); cl.translate(s * 0.088, 0.092, 0.31); tag(cl, 0);
  }
  // legs, tucked under the thorax
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const z = 0.05 - k * 0.03;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.012, -0.02, z), new THREE.Vector3(s * 0.04, -0.035, z + 0.01 - k * 0.01),
        new THREE.Vector3(s * 0.05, -0.07, z - 0.01 - k * 0.02),
      ]);
      tag(new THREE.TubeGeometry(curve, 4, 0.0028, 3, false), 0);
    }
  }
  const nonIdx = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  const g = mergeGeometries(nonIdx, false);
  for (const p of parts) p.dispose();
  return g;
}

/* ------------------------------------------------------------------ */
/* shaders                                                             */
/* ------------------------------------------------------------------ */
const WING_VERT_PARS = /* glsl */ `
attribute vec2 aSideHind;
attribute vec4 aWing;   // fore angle, hind angle, sweep, flex
attribute vec4 aInfo;   // species, zen, reach, seed
attribute vec3 aCol;
varying vec2 vWuv;
varying vec3 vTile;
varying vec3 vCol;
varying vec4 vInfo;
`;
const WING_VERT_DEFORM = /* glsl */ `
  float wSide = aSideHind.x, wHind = aSideHind.y;
  float wAng = mix(aWing.x, aWing.y, wHind);
  float wSw = aWing.z * mix(1.0, 0.6, wHind);
  vec2 wPiv = vec2(0.0, mix(0.028, -0.012, wHind));
  vec2 wq = vec2(position.x, position.z) - wPiv;
  float wcs = cos(wSw), wsn = sin(wSw);
  wq = vec2(wq.x * wcs - wq.y * wsn, wq.x * wsn + wq.y * wcs);
  float wr = max(wq.x, 0.0) / 0.5;
  // flex: the outer wing lags the beat; slight chordwise camber
  float wA = wAng + aWing.w * wr * wr * mix(1.0, 1.3, wHind);
  float wCam = 0.012 * sin(clamp(-wq.y / 0.4, 0.0, 1.0) * 3.14159) * wr;
  vec3 wN = vec3(-wSide * sin(wA), cos(wA), 0.0);
  vec3 wP = vec3(wSide * (0.016 + wq.x * cos(wA)), 0.012 + wq.x * sin(wA), wq.y + wPiv.y);
  wP += wN * (wCam - wHind * 0.0035);
  vWuv = uv;
  vTile = vec3(wHind, aInfo.x, 0.0);
  vCol = aCol;
  vInfo = aInfo;
  vec3 objectNormal = wN;
`;

const WING_FRAG_PARS = /* glsl */ `
uniform sampler2D uWingMain;
uniform sampler2D uWingExtra;
uniform vec3 uAcc1[5];
uniform vec3 uAcc2[5];
uniform vec3 uInk[5];
uniform vec3 uPale[5];
uniform vec3 uSheen[5];
uniform vec3 uZen[5];   // base, acc1, acc2, ink, pale
uniform float uZenGlow;
uniform float uFT;
uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform vec3 uAmbient;
varying vec2 vWuv;
varying vec3 vTile;
varying vec3 vCol;
varying vec4 vInfo;
`;

const WING_FRAG_MAP = /* glsl */ `
  vec2 wTuv = (vec2(vTile.x + (gl_FrontFacing ? 0.0 : 2.0), vTile.y) + clamp(vWuv, 0.002, 0.998)) / vec2(4.0, 5.0);
  vec4 wm = texture2D(uWingMain, wTuv);
  vec3 we = texture2D(uWingExtra, wTuv).rgb;
  int wSp = int(vTile.y + 0.5);
  bool wZen = vInfo.y > 0.5;
  vec3 wBase = wZen ? uZen[0] : vCol;
  vec3 wAlb = wBase * (0.2 + 0.9 * wm.r);
  wAlb = mix(wAlb, wZen ? uZen[1] : uAcc1[wSp], we.r);
  wAlb = mix(wAlb, wZen ? uZen[2] : uAcc2[wSp], we.g);
  float wInk = wm.g;
  wAlb = mix(wAlb, wZen ? uZen[3] : uInk[wSp], wInk);
  wAlb = mix(wAlb, wZen ? uZen[4] : uPale[wSp], wm.b);
  float wSheen = wZen ? 0.0 : we.b * (1.0 - wInk);
  diffuseColor = vec4(wAlb, wm.a);
`;

const WING_FRAG_EMISSIVE = /* glsl */ `
  {
    vec3 wV = normalize(vViewPosition);
    float wNdV = clamp(abs(dot(normal, wV)), 0.0, 1.0);
    if (wSheen > 0.001) {
      vec3 irid = mix(uSheen[wSp], vec3(0.22, 0.06, 0.7), pow(1.0 - wNdV, 1.6));
      diffuseColor.rgb = mix(diffuseColor.rgb, irid * (0.45 + 0.75 * wNdV), wSheen * 0.9);
      roughnessFactor = mix(roughnessFactor, 0.45, wSheen);
    }
    float wPulse = 0.86 + 0.14 * sin(uFT * 2.6 + vInfo.w * 6.283);
    if (wZen) {
      float lum = (0.35 + 0.8 * wm.r + 0.7 * we.r) * (1.0 - 0.85 * wInk) * (1.0 - 0.4 * we.g);
      totalEmissiveRadiance += uZenGlow * vec3(1.0, 0.66, 0.22) * lum * wPulse * (gl_FrontFacing ? 1.0 : 0.7);
    }
    float wShim = vInfo.z * (0.55 + 0.45 * sin(uFT * 4.5 + vInfo.w * 6.283));
    totalEmissiveRadiance += wShim * 0.2 * (diffuseColor.rgb + vec3(0.12)) * (1.0 - wInk);
  }
`;

const WING_FRAG_TRANSMIT = /* glsl */ `
  {
    vec3 tL = normalize((viewMatrix * vec4(uLightDir, 0.0)).xyz);
    vec3 tV = normalize(vViewPosition);
    float tBack = max(-dot(normal, tL), 0.0);
    float tFwd = pow(max(dot(-tV, tL), 0.0), 6.0) * smoothstep(0.0, 0.25, tBack);
    vec3 tc = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(1.35)) * 1.3;
    float thin = (1.0 - 0.93 * wInk) * (1.0 - 0.45 * wm.b);
    outgoingLight += tc * uLightColor * (tBack * 0.5 + tFwd * 1.2) * thin * 0.31831;
    outgoingLight += tc * uAmbient * 0.3 * thin;
  }
`;

const BODY_VERT_PARS = /* glsl */ `
attribute float aAbd;
attribute vec4 aWing;
`;
const BODY_VERT_DEFORM = /* glsl */ `
  if (aAbd > 0.5) {
    float an = (aWing.x - 0.42) * 0.2 - 0.06;
    vec2 yz = transformed.yz - vec2(0.004, -0.035);
    float c = cos(an), s = sin(an);
    transformed.yz = vec2(yz.x * c - yz.y * s, yz.x * s + yz.y * c) + vec2(0.004, -0.035);
  }
`;

/* ------------------------------------------------------------------ */
/* module                                                              */
/* ------------------------------------------------------------------ */
export function createButterflies(ctx, shared) {
  const { THREE, sim, coords, env } = ctx;
  const S = ctx.S;
  const tile = ctx.quality.level >= 2 ? 512 : 256;
  const atlas = buildWingAtlas(THREE, tile);

  const wingGeo = wingGeometry(THREE);
  const bodyGeo = bodyGeometry(THREE);
  const aWing = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const aInfo = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const aCol = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage);
  wingGeo.setAttribute('aWing', aWing); wingGeo.setAttribute('aInfo', aInfo); wingGeo.setAttribute('aCol', aCol);
  bodyGeo.setAttribute('aWing', aWing);

  const lin = (r, g, b) => new THREE.Vector3(r, g, b);
  const uniforms = {
    uWingMain: { value: atlas.main }, uWingExtra: { value: atlas.extra },
    uAcc1: { value: [lin(1.0, 0.62, 0.16), lin(0.16, 0.07, 0.025), lin(0.07, 0.2, 0.95), lin(0.55, 0.62, 0.1), lin(0.22, 0.3, 0.95)] },
    uAcc2: { value: [lin(0.9, 0.52, 0.18), lin(0.85, 0.45, 0.06), lin(1.0, 0.22, 0.03), lin(1.0, 0.33, 0.02), lin(0.95, 0.78, 0.32)] },
    uInk: { value: [lin(0.012, 0.01, 0.01), lin(0.014, 0.012, 0.014), lin(0.012, 0.01, 0.01), lin(0.035, 0.035, 0.04), lin(0.035, 0.016, 0.01)] },
    uPale: { value: [lin(0.9, 0.88, 0.82), lin(0.9, 0.9, 0.86), lin(0.95, 0.88, 0.62), lin(0.9, 0.92, 0.86), lin(0.88, 0.86, 0.78)] },
    uSheen: { value: [lin(0, 0, 0), lin(0.03, 0.32, 1.0), lin(0, 0, 0), lin(0, 0, 0), lin(0, 0, 0)] },
    uZen: { value: [lin(1.0, 0.6, 0.1), lin(1.0, 0.85, 0.42), lin(1.0, 0.4, 0.05), lin(0.16, 0.07, 0.012), lin(1.0, 0.94, 0.72)] },
    uZenGlow: { value: 1.4 },
    uFT: shared.uFT,
    uLightDir: env.uniforms.uLightDir, uLightColor: env.uniforms.uLightColor, uAmbient: env.uniforms.uAmbient,
  };

  const msaa = (ctx.quality.msaa ?? 0) > 0;
  const wingMat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.62, metalness: 0, alphaTest: 0.5, alphaToCoverage: msaa });
  wingMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + WING_VERT_PARS)
      .replace('#include <beginnormal_vertex>', WING_VERT_DEFORM)
      .replace('#include <begin_vertex>', 'vec3 transformed = wP;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + WING_FRAG_PARS)
      .replace('#include <map_fragment>', WING_FRAG_MAP)
      .replace('#include <emissivemap_fragment>', WING_FRAG_EMISSIVE)
      .replace('#include <opaque_fragment>', WING_FRAG_TRANSMIT + '\n#include <opaque_fragment>');
  };
  wingMat.customProgramCacheKey = () => 'fauna-butterfly-wing';

  const bodyMat = new THREE.MeshPhysicalMaterial({ roughness: 0.75, metalness: 0.0, sheen: 1, sheenRoughness: 0.45, sheenColor: new THREE.Color(0.55, 0.45, 0.35) });
  bodyMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + BODY_VERT_PARS)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + BODY_VERT_DEFORM);
  };
  bodyMat.customProgramCacheKey = () => 'fauna-butterfly-body';

  const wings = new THREE.InstancedMesh(wingGeo, wingMat, MAX);
  const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, MAX);
  bodies.instanceMatrix = wings.instanceMatrix;
  wings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  bodies.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage);
  for (const m of [wings, bodies]) {
    m.count = 0; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false;
    coords.setLayer(m, ctx.LAYERS.DEFAULT);
    ctx.scene.add(m);
  }
  wings.name = 'fauna.butterflyWings'; bodies.name = 'fauna.butterflyBodies';

  const pool = new SlotPool(MAX, () => ({
    rot: 0, yawRate: 0, bank: 0, glide: 0, hover: 0, reach: 0, species: 0, seed: 0, colRef: null,
    col: [0, 0, 0], body: [0, 0, 0], sparkT: 0, sparkHead: 0, sparks: new Float32Array(SPARKS * 5),
    x: 0, y: 0, z: 0,
  }));

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eul = new THREE.Euler(0, 0, 0, 'YXZ');
  const p3 = new THREE.Vector3(), s3 = new THREE.Vector3();
  const W = aWing.array, I = aInfo.array, Cc = aCol.array, BC = bodies.instanceColor.array;
  let sparkRnd = 12345;
  const rnd = () => ((sparkRnd = (sparkRnd * 16807) % 2147483647) / 2147483647);

  // Debug showcase: `bfdemo=1` lines up every species in front of the camera,
  // `bfdemo=flat` freezes the wings open, `bfdemo=side` shows them side on.
  const demoMode = ctx.params?.bfdemo;
  const demo = demoMode ? [] : null;
  const camDir = new THREE.Vector3(), camRight = new THREE.Vector3();
  if (demo) {
    const hues = [[255, 170, 120], [150, 190, 255], [255, 200, 120], [160, 230, 200], [200, 160, 255], [255, 216, 120]];
    const sizes = [11, 12.2, 12.9, 10.2, 11.6, 13];
    // sizes chosen so speciesFor picks monarch, morpho, swallowtail, pieris, peacock, zen
    for (let i = 0; i < 6; i++) demo.push({ d: 0, x: 0, altitude: 0.3, flap: i, rotation: 0, size: sizes[i], zen: i === 5, col: hues[i], glide: 0, hover: 0, reach: i === 2, caught: false, drift: 0.1 * i, ph: i, _species: [MONARCH, MORPHO, SWALLOWTAIL, PIERIS, PEACOCK, SWALLOWTAIL][i] });
  }
  function updateDemo(frame) {
    const cam = frame.camera;
    cam.getWorldDirection(camDir); camDir.y = 0; camDir.normalize();
    camRight.set(-camDir.z, 0, camDir.x);
    const t = shared.uFT.value;
    for (let i = 0; i < demo.length; i++) {
      const f = demo[i];
      const dist = Number(ctx.params.bfdist) || 1.5;
      const lat = (i - 2.5) * 0.28 * dist, ahead = dist * (1 + (i % 2) * 0.23);
      f._flat = demoMode === 'flat';
      const px = cam.position.x + camDir.x * ahead + camRight.x * lat;
      const pz = cam.position.z + camDir.z * ahead + camRight.z * lat;
      f.x = coords.simX(px); f.d = coords.simD(pz);
      f.altitude = (cam.position.y - (demoMode === 'flat' ? 0.4 : 0.2) * dist - 0.7) / 1.1;
      const face = Math.atan2(camDir.x, -camDir.z); // rotation that flies away from the camera
      if (demoMode === 'flat') { f.flap = Math.PI * 0.25 + 0.0; f.rotation = face; }
      else if (demoMode === 'side') { f.flap += frame.wdt * 3; f.rotation = face + Math.PI * 0.5; }
      else { f.flap += frame.wdt * (f.glide > 0 ? 2.5 : 14); f.rotation = face + 0.8 * Math.sin(t * 0.4 + i); }
      f.glide = Math.sin(t * 0.5 + i * 1.7) > 0.6 ? 1 : 0;
    }
  }

  function initSlot(s, f) {
    s.rot = f.rotation; s.yawRate = 0; s.bank = 0;
    s.glide = f.glide > 0 ? 1 : 0; s.hover = 0; s.reach = 0;
    s.seed = hash1(f.size * 17.3 + f.drift * 5.1 + f.ph);
    s.colRef = null; s.sparkT = 0; s.sparkHead = 0; s.sparks.fill(0);
  }

  function refreshColour(s, f) {
    s.colRef = f.col;
    s.species = speciesFor(f);
    const sat = s.species === PIERIS ? 1.1 : s.species === MORPHO ? 1.4 : 1.85;
    simColorToLinear(f.col, s.col, sat, s.species === MORPHO ? 0.85 : 0.92);
    if (f.zen) { s.body[0] = 0.32; s.body[1] = 0.18; s.body[2] = 0.04; }
    else if (s.species === PIERIS) { s.body[0] = 0.06; s.body[1] = 0.06; s.body[2] = 0.065; }
    else { s.body[0] = 0.018 + s.col[0] * 0.03; s.body[1] = 0.016 + s.col[1] * 0.03; s.body[2] = 0.018 + s.col[2] * 0.03; }
  }

  // Moths: pale little fliers circling the lanterns at night (boat lantern + nearest floating ones).
  const lampPos = new THREE.Vector3();
  const lamps = new Float32Array(MAX_LAMPS * 3);
  function addMoths(n, ft) {
    const vis = Math.max(0, Math.min(1, (env.night - 0.35) * 3)) * (1 - Math.min(1, env.weather.rain * 1.5));
    if (vis <= 0.01) return n;
    let nl = 0;
    const lantern = ctx.mods?.boat?.lantern;
    if (lantern) { lantern.getWorldPosition(lampPos); lamps[0] = lampPos.x; lamps[1] = lampPos.y; lamps[2] = lampPos.z; nl = 1; }
    const bx = ctx.boat.position.x, bz = ctx.boat.position.z;
    const fl = sim.polish.lanterns;
    for (let i = 0; fl && i < fl.length && nl < MAX_LAMPS; i++) {
      const x = coords.wx(fl[i].x), z = coords.wz(fl[i].d);
      if (Math.abs(z - bz) > 35 || Math.abs(x - bx) > 30) continue;
      lamps[nl * 3] = x; lamps[nl * 3 + 1] = 0.35; lamps[nl * 3 + 2] = z; nl++;
    }
    const count = Math.round(MOTHS_PER_LAMP * vis);
    for (let li = 0; li < nl; li++) for (let k = 0; k < count && n < MAX; k++) {
      const sd = hash1(li * 13.1 + k * 3.7);
      const dir = k % 2 ? 1 : -1;
      const a = ft * (1.6 + sd * 1.5) * dir + sd * 40;
      const r = 0.18 + 0.22 * (0.5 + 0.5 * Math.sin(ft * (2.3 + sd) + sd * 9));
      const x = lamps[li * 3] + Math.cos(a) * r + 0.05 * Math.sin(ft * 17 + sd * 30);
      const y = lamps[li * 3 + 1] + 0.12 * Math.sin(ft * (3.1 + sd) + sd * 5) + 0.05 * Math.sin(ft * 13 + sd * 11);
      const z = lamps[li * 3 + 2] + Math.sin(a) * r;
      // fly along the circle (tangent direction)
      const yaw = Math.atan2(-Math.sin(a) * dir, Math.cos(a) * dir);
      eul.set(-0.3, yaw, 0.3 * Math.sin(ft * 7 + sd), 'YXZ'); q.setFromEuler(eul);
      m4.compose(p3.set(x, y, z), q, s3.setScalar(0.09));
      m4.toArray(wings.instanceMatrix.array, n * 16);
      const ph = ft * 2 * Math.PI * 11 + sd * 6;
      W[n * 4] = 0.5 + 0.9 * Math.cos(ph); W[n * 4 + 1] = 0.45 + 0.85 * Math.cos(ph - 0.35); W[n * 4 + 2] = 0.15 * Math.sin(ph); W[n * 4 + 3] = 0.2 * Math.sin(ph);
      I[n * 4] = PIERIS; I[n * 4 + 1] = 0; I[n * 4 + 2] = 0; I[n * 4 + 3] = sd;
      Cc[n * 3] = 0.5; Cc[n * 3 + 1] = 0.44; Cc[n * 3 + 2] = 0.34;
      BC[n * 3] = 0.12; BC[n * 3 + 1] = 0.1; BC[n * 3 + 2] = 0.07;
      n++;
    }
    return n;
  }

  function update(frame) {
    const wdt = frame.wdt, dt = frame.dt;
    const cam = frame.camera.position;
    const kTurn = 1 - Math.exp(-5 * wdt), kBank = 1 - Math.exp(-4 * wdt), kGlide = 1 - Math.exp(-6 * wdt);
    const kReach = 1 - Math.exp(-5 * dt);
    const ft = shared.uFT.value;
    const wind = env.wind, windAmt = wind.strength * 0.5 + wind.gust * 0.6;
    uniforms.uZenGlow.value = 0.55 + 1.3 * env.night + 0.6 * env.dusk;
    const sprites = shared.sprites, rings = shared.rings, water = ctx.water;

    if (demo) updateDemo(frame);
    pool.beginFrame();
    let n = 0;
    const list = demo ? demo : sim.butterflies;
    for (const f of list) {
      if (f.caught) continue;
      const s = pool.get(f);
      if (!s) continue;
      if (s.fresh) initSlot(s, f);
      if (s.colRef !== f.col) refreshColour(s, f);

      // turning, banking, gliding
      const dr = wrapAngle(f.rotation - s.rot); s.rot = f.rotation;
      const yr = wdt > 0 ? dr / wdt : 0;
      s.yawRate += (yr - s.yawRate) * kTurn;
      const bankT = Math.max(-0.7, Math.min(0.7, s.yawRate * 0.32));
      s.bank += (bankT - s.bank) * kBank;
      s.glide += ((f.glide > 0 ? 1 : 0) - s.glide) * kGlide;
      s.hover += ((f.hover > 0 ? 1 : 0) - s.hover) * kGlide;
      s.reach += ((f.reach ? 1 : 0) - s.reach) * kReach;
      const g = s.glide, fl = 1 - g;

      // figure-of-eight beat
      const ph = f.flap * 2;
      const c0 = Math.cos(ph), c1 = Math.cos(ph - 0.35);
      const sh0 = Math.sign(c0) * Math.pow(Math.abs(c0), 0.72), sh1 = Math.sign(c1) * Math.pow(Math.abs(c1), 0.72);
      const sn = Math.sin(ph);
      let fore = fl * (0.42 + 1.1 * sh0) + g * (0.24 + 0.05 * sn);
      let hind = fl * (0.38 + 1.02 * sh1) + g * (0.17 + 0.04 * sn);
      if (f._flat) { fore = 0.06; hind = 0.04; }
      const sweep = fl * (0.2 * sn + 0.07 * Math.sin(2 * ph)) * (1 + 0.6 * s.hover);
      const flex = fl * 0.3 * sn;
      const size = f.size * (f.zen ? 1.3 : 1);
      // a touch larger far away so the silhouette still reads at 30 m
      const cdx = coords.wx(f.x) - cam.x, cdz = coords.wz(f.d) - cam.z;
      const far = Math.min(1, Math.max(0, (Math.sqrt(cdx * cdx + cdz * cdz) - 10) / 25));
      const scale = size * S * 0.5 * (1 + 0.45 * far * far * (3 - 2 * far));
      const bob = -fl * 0.028 * (size / 11) * Math.cos(ph - 0.5);
      let pitch = 0.22 + fl * 0.2 * Math.sin(ph + 0.5) - g * 0.12 + s.hover * 0.15;
      const yaw = Math.PI - f.rotation;
      // wind nudges the attitude
      const rx = -Math.cos(yaw), rz = Math.sin(yaw);
      const lateral = wind.x * rx + wind.z * rz;
      let roll = s.bank + lateral * windAmt * 0.35 + 0.08 * windAmt * Math.sin(ft * 5.3 + s.seed * 40);
      pitch += 0.08 * windAmt * Math.sin(ft * 3.7 + s.seed * 17);

      const x = coords.wx(f.x), z = coords.wz(f.d);
      const y = 0.7 + f.altitude * 1.1 + bob;
      s.x = x; s.y = y; s.z = z;
      eul.set(-pitch, yaw, roll, 'YXZ'); q.setFromEuler(eul);
      m4.compose(p3.set(x, y, z), q, s3.setScalar(scale));
      m4.toArray(wings.instanceMatrix.array, n * 16);
      W[n * 4] = fore; W[n * 4 + 1] = hind; W[n * 4 + 2] = sweep; W[n * 4 + 3] = flex;
      I[n * 4] = s.species; I[n * 4 + 1] = f.zen ? 1 : 0; I[n * 4 + 2] = s.reach; I[n * 4 + 3] = s.seed;
      Cc[n * 3] = s.col[0]; Cc[n * 3 + 1] = s.col[1]; Cc[n * 3 + 2] = s.col[2];
      BC[n * 3] = s.body[0]; BC[n * 3 + 1] = s.body[1]; BC[n * 3 + 2] = s.body[2];
      n++;

      // golden prize: halo + drifting sparkle trail
      if (f.zen) {
        const nb = 0.42 + 0.55 * env.night + 0.3 * env.dusk;
        const pulse = 0.85 + 0.15 * Math.sin(ft * 2.6 + s.seed * 6.283);
        sprites.push(x, y + 0.02, z, 1.1 * pulse, 0.5 * nb, 0.3 * nb, 0.07 * nb, SHAPE.GLOW);
        sprites.push(x, y + 0.02, z, 0.45, 0.9 * nb, 0.6 * nb, 0.18 * nb, SHAPE.GLOW);
        s.sparkT -= wdt;
        const sp = s.sparks;
        if (s.sparkT <= 0 && wdt > 0) {
          s.sparkT = 0.07;
          const i = s.sparkHead * 5; s.sparkHead = (s.sparkHead + 1) % SPARKS;
          const a = rnd() * 6.283, r = 0.05 + rnd() * 0.15;
          sp[i] = x + Math.cos(a) * r; sp[i + 1] = y + (rnd() - 0.5) * 0.12; sp[i + 2] = z + Math.sin(a) * r;
          sp[i + 3] = 1.6; sp[i + 4] = rnd();
        }
        for (let k = 0; k < SPARKS; k++) {
          const i = k * 5;
          if (sp[i + 3] <= 0) continue;
          sp[i + 3] -= wdt;
          sp[i + 1] -= wdt * 0.12;
          sp[i] += wind.x * wdt * 0.15; sp[i + 2] += wind.z * wdt * 0.15;
          const life = sp[i + 3] / 1.6;
          const tw = 0.6 + 0.4 * Math.sin(ft * 13 + sp[i + 4] * 40);
          const e = life * tw * (1.2 + env.night * 1.5);
          sprites.push(sp[i], sp[i + 1], sp[i + 2], 0.06 + 0.06 * life, 2.2 * e, 1.5 * e, 0.5 * e, SHAPE.SPARKLE);
        }
      }
      // catchable-now cue: a soft ring of light on the water below
      if (s.reach > 0.02) {
        const wy = water.heightAt(x, z) + 0.03;
        const a = s.reach * (0.38 + 0.6 * env.night + 0.2 * env.dusk);
        if (f.zen) rings.push(x, wy, z, 0.55, 1.0 * a, 0.72 * a, 0.3 * a, ft * 2 + s.seed * 6);
        else rings.push(x, wy, z, 0.45, 0.75 * a, 0.8 * a, 0.72 * a, ft * 2 + s.seed * 6);
      }
    }
    pool.endFrame();
    n = addMoths(n, ft);
    wings.count = n; bodies.count = n;
    wings.instanceMatrix.needsUpdate = true;
    aWing.needsUpdate = true; aInfo.needsUpdate = true; aCol.needsUpdate = true;
    bodies.instanceColor.needsUpdate = true;
  }

  return {
    update,
    reset() { pool.clear(); },
    atlas,
    dispose() {
      wingGeo.dispose(); bodyGeo.dispose(); wingMat.dispose(); bodyMat.dispose();
      atlas.main.dispose(); atlas.extra.dispose();
      wings.removeFromParent(); bodies.removeFromParent();
    },
  };
}
