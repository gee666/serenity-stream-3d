// Hazard rocks: unique weathered river boulders generated from the sim seed, kept in one
// BatchedMesh (one draw call per pass) with a near and a far level of detail per slot.
import * as THREE from 'three';
import { fbm3, ridged3, vnoise3, sstep, rng, mergeVertices, mergeGeometries, clamp } from './util.js';
import { patchMaterial, WORLD_POS_GLSL, BUMP_GLSL } from './patch.js';

const SLOTS = 34;
const HI_V = 4400, HI_I = 27000, LO_V = 1100, LO_I = 5600;
const HI_DETAIL = 11, HI_SUB = 5, LO_DETAIL = 4, LO_SUB = 2;
const HI_RANGE = 60; // metres from the camera for the detailed mesh
const DEPTH = 2.9; // rocks reach the river bed

const lin = (r, g, b) => [Math.pow(r, 2.2), Math.pow(g, 2.2), Math.pow(b, 2.2)];
const STONES = [
  lin(0.46, 0.45, 0.42), // granite grey
  lin(0.49, 0.44, 0.37), // warm brown grey
  lin(0.37, 0.375, 0.37), // dark slate
  lin(0.43, 0.42, 0.37), // olive andesite
];
const MOSS = lin(0.27, 0.36, 0.12), MOSS2 = lin(0.36, 0.42, 0.14);
const ALGAE = lin(0.20, 0.22, 0.12), MUD = lin(0.24, 0.25, 0.20);
const LICHEN = lin(0.62, 0.63, 0.56), LICHEN_O = lin(0.62, 0.50, 0.30);
const PINE = lin(0.13, 0.22, 0.12), PINE_TIP = lin(0.25, 0.36, 0.15), BARK = lin(0.30, 0.22, 0.16);
const GRASS = lin(0.36, 0.46, 0.16), GRASS_DRY = lin(0.60, 0.56, 0.32);

/**
 * One boulder around (cx, cz). R horizontal radius at the waterline, H height above water.
 * Returns indexed geometry with position, normal, color, aMat.
 */
export function boulder(R, H, detail, P, cx, cz) {
  let geo = new THREE.IcosahedronGeometry(1, detail);
  geo.deleteAttribute('normal'); geo.deleteAttribute('uv');
  geo = mergeVertices(geo);
  const pos = geo.attributes.position, n = pos.count;
  const disp = new Float32Array(n), crackM = new Float32Array(n);
  const o = P.off;
  for (let i = 0; i < n; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    // Superellipsoid: blocky with rounded edges.
    const k = Math.pow(Math.pow(Math.abs(x), P.p) + Math.pow(Math.abs(y), P.p) + Math.pow(Math.abs(z), P.p), -1 / P.p);
    x *= k; y *= k; z *= k;
    // Tilt the block a little (a boulder lying askew).
    const yy = y + x * P.tiltX + z * P.tiltZ;
    let h = yy >= 0 ? yy * H : yy * DEPTH;
    if (h > H * P.flat) h = H * P.flat + (h - H * P.flat) * 0.55; // weathered top
    const up = clamp(h / H, 0, 1);
    // Joint planes shear off chunks: flat facets and crisp edges.
    let nx = x * (1 - P.taper * up * up), ny = h >= 0 ? h / H : h / DEPTH, nz = z * (1 - P.taper * up * up);
    for (const c of P.facets) {
      const e = nx * c[0] + ny * c[1] + nz * c[2] - c[3];
      if (e > 0) { const k2 = e * 0.92; nx -= c[0] * k2; ny -= c[1] * k2; nz -= c[2] * k2; }
    }
    h = ny >= 0 ? ny * H : ny * DEPTH;
    let px = nx * R * P.ax * (h < 0 ? 1 + 0.18 * clamp(-h / DEPTH, 0, 1) : 1), pz = nz * R * P.az * (h < 0 ? 1 + 0.18 * clamp(-h / DEPTH, 0, 1) : 1), py = h;
    // Water erosion: a soft undercut at the waterline.
    const ero = 1 - 0.07 * Math.exp(-((h - 0.08) * (h - 0.08)) / 0.03);
    px *= ero; pz *= ero;
    // Displacement along the radial direction.
    const dl = Math.hypot(px, py * 0.6, pz) + 1e-6;
    const dx = px / dl, dy = (py * 0.6) / dl, dz = pz / dl;
    const qx = px * P.f + o, qy = py * P.f - o * 0.7, qz = pz * P.f + o * 1.3;
    let d = (fbm3(qx * 0.55, qy * 0.55, qz * 0.55, 3) - 0.5) * 0.42 * R;
    d += (ridged3(qx * 1.6, qy * 1.6, qz * 1.6, 3) - 0.45) * 0.13 * R;
    d += (vnoise3(qx * 7, qy * 7, qz * 7) - 0.5) * 0.025 * R;
    // Strata: stacked shelves along a tilted bedding plane.
    const sd = (px * P.sn[0] + py * P.sn[1] + pz * P.sn[2]) * P.sf + fbm3(qx * 0.4, qy * 0.4, qz * 0.4, 2) * 1.4;
    const fr = sd - Math.floor(sd);
    d += P.layer * (sstep(0.05, 0.8, fr) - 0.55) * 0.1 * R * sstep(-0.8, 0.2, py);
    // Cracks: irregular grooves along a few planes.
    let cm = 0;
    for (const c of P.cracks) {
      const dist = Math.abs(px * c[0] + py * c[1] + pz * c[2] - c[3] * R + (fbm3(qx * 1.2 + c[3], qy * 1.2, qz * 1.2, 2) - 0.5) * 0.3 * R);
      const w = c[4];
      if (dist < w) { const t = 1 - dist / w; cm = Math.max(cm, t); d -= c[5] * t * t; }
    }
    disp[i] = d / R;
    crackM[i] = cm;
    pos.setXYZ(i, px + dx * d + cx, py + dy * d * 0.8, pz + dz * d + cz);
  }
  geo.computeVertexNormals();
  const nor = geo.attributes.normal;
  const col = new Float32Array(n * 3), mat = new Float32Array(n);
  const base = P.stone;
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), ny = nor.getY(i);
    const qx = x * 2.2 + o, qy = y * 2.2, qz = z * 2.2 - o;
    const mott = fbm3(qx, qy, qz, 3);
    let r = base[0], g = base[1], b = base[2];
    // Mottling and bedding colour bands.
    const band = 0.88 + 0.24 * vnoise3(y * 3.1 + o, x * 0.3, z * 0.3);
    const m = (0.72 + 0.56 * mott) * band;
    r *= m; g *= m; b *= m * (0.97 + 0.06 * mott);
    // Concavities and cracks hold shadow and grime; tops bleach in the sun.
    const cav = clamp(0.62 + disp[i] * 3.2, 0.35, 1.15);
    const top = 1 + 0.5 * sstep(0.25, 0.95, ny) * sstep(0.1, 0.6, y);
    const crack = 1 - 0.8 * crackM[i] * crackM[i];
    const strata = 1 - 0.18 * P.layer * sstep(0.75, 0.98, (y * P.sn[1] + x * P.sn[0] + z * P.sn[2]) * P.sf % 1);
    const k = cav * top * crack * strata;
    r *= k; g *= k; b *= k;
    let mt = 0;
    // Lichen spots on dry stone.
    const lich = fbm3(x * 14 + o, y * 14, z * 14, 2) * (0.6 + 0.6 * vnoise3(x * 1.5, y * 1.5 + o, z * 1.5));
    if (y > 0.3 && lich > 0.74 - 0.05 * P.lichen) {
      const t = sstep(0.74 - 0.05 * P.lichen, 0.8, lich) * 0.45;
      const L = vnoise3(x * 2 - o, y * 2, z * 2) > 0.72 ? LICHEN_O : LICHEN;
      r += (L[0] - r) * t; g += (L[1] - g) * t; b += (L[2] - b) * t;
    }
    // Moss on upward faces and in shelves, thicker on the shaded side.
    if (y > 0.12) {
      const mn = fbm3(x * 1.7 + o, y * 1.7, z * 1.7, 3);
      const t = sstep(0.62, 0.78, mn + 0.25 * (ny - 0.6) + 0.12 * P.moss - 0.1 * sstep(0.8, 0.1, y)) * sstep(0.35, 0.85, ny) * sstep(0.2, 0.45, y) * (0.45 + 0.4 * P.moss) * sstep(0.35, 0.6, fbm3(x * 0.8 - o, y * 0.8, z * 0.8, 2));
      const M = mn > 0.55 ? MOSS2 : MOSS;
      r += (M[0] - r) * t; g += (M[1] - g) * t; b += (M[2] - b) * t;
      mt = t;
    }
    // Waterline: dark wet band and green-brown algae; silt below.
    const wet = sstep(0.32 + 0.12 * mott, -0.02, y);
    const dk = 1 - 0.55 * wet;
    r *= dk; g *= dk; b *= dk;
    const al = sstep(0.12, -0.08, y) * sstep(-1.2, -0.25, y) * (0.6 + 0.4 * mott);
    r += (ALGAE[0] * 0.55 - r) * al; g += (ALGAE[1] * 0.55 - g) * al; b += (ALGAE[2] * 0.55 - b) * al;
    const deep = sstep(-0.6, -1.8, y);
    r += (MUD[0] * 0.5 - r) * deep; g += (MUD[1] * 0.5 - g) * deep; b += (MUD[2] * 0.5 - b) * deep;
    col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b;
    mat[i] = mt;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aMat', new THREE.BufferAttribute(mat, 1));
  return geo;
}

function colorize(geo, c, matV = 1, jitter = 0, rnd = Math.random) {
  geo = geo.index ? geo : mergeVertices(geo);
  if (geo.attributes.uv) geo.deleteAttribute('uv');
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const n = geo.attributes.position.count;
  const col = new Float32Array(n * 3), mat = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const j = 1 + (rnd() - 0.5) * jitter;
    col[i * 3] = c[0] * j; col[i * 3 + 1] = c[1] * j; col[i * 3 + 2] = c[2] * j; mat[i] = matV;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aMat', new THREE.BufferAttribute(mat, 1));
  return geo;
}

/** A small windswept pine (bonsai like) standing at (x, y, z). */
function pine(x, y, z, h, rnd, lo) {
  const parts = [];
  const lean = (rnd() - 0.5) * 0.5, lean2 = (rnd() - 0.5) * 0.5;
  const trunk = new THREE.CylinderGeometry(0.018 * h / 0.6, 0.05 * h / 0.6, h * 0.8, lo ? 4 : 6);
  trunk.translate(0, h * 0.4, 0); trunk.rotateZ(lean); trunk.rotateX(lean2); trunk.translate(x, y - 0.04, z);
  parts.push(colorize(trunk, BARK, 0, 0.1, rnd));
  const tiers = lo ? 2 : 4;
  for (let t = 0; t < tiers; t++) {
    const u = (t + 1) / (tiers + 1);
    const rr = h * (0.42 - 0.28 * u) * (0.8 + rnd() * 0.4);
    const cone = new THREE.ConeGeometry(rr, h * 0.3, lo ? 5 : 7, 1);
    const p = cone.attributes.position;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) < 0) p.setXYZ(i, p.getX(i) * (0.7 + rnd() * 0.6), p.getY(i) + (rnd() - 0.5) * 0.05 * h, p.getZ(i) * (0.7 + rnd() * 0.6));
    }
    cone.deleteAttribute('normal');
    cone.computeVertexNormals();
    const hy = h * (0.25 + 0.62 * u);
    cone.translate(Math.sin(lean) * -hy + (rnd() - 0.5) * 0.08 * h, hy, Math.sin(lean2) * hy);
    cone.translate(x, y, z);
    parts.push(colorize(cone, t === tiers - 1 ? PINE_TIP : PINE, 1, 0.3, rnd));
  }
  return parts;
}

/** A tuft of grass blades (each a thin three sided spike so it reads from every side). */
function tuft(x, y, z, R, count, rnd) {
  const pos = [], idx = [], cols = [];
  for (let b = 0; b < count; b++) {
    const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * R;
    const bx = x + Math.cos(a) * rr, bz = z + Math.sin(a) * rr;
    const h = 0.18 + rnd() * 0.3, w = 0.012 + rnd() * 0.01;
    const tilt = 0.25 + rnd() * 0.5, ta = a + (rnd() - 0.5);
    const tx = bx + Math.cos(ta) * h * tilt, tz = bz + Math.sin(ta) * h * tilt;
    const v0 = pos.length / 3;
    for (let k = 0; k < 3; k++) {
      const aa = ta + k * 2.094;
      pos.push(bx + Math.cos(aa) * w, y - 0.03, bz + Math.sin(aa) * w);
    }
    pos.push(tx, y + h, tz);
    idx.push(v0, v0 + 3, v0 + 1, v0 + 1, v0 + 3, v0 + 2, v0 + 2, v0 + 3, v0);
    const c = rnd() < 0.3 ? GRASS_DRY : GRASS;
    for (let k = 0; k < 4; k++) { const j = k === 3 ? 1.15 : 0.7; cols.push(c[0] * j, c[1] * j, c[2] * j); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, n.getX(i) * 0.4, 1, n.getZ(i) * 0.4);
  g.normalizeNormals();
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setAttribute('aMat', new THREE.BufferAttribute(new Float32Array(pos.length / 3).fill(1), 1));
  return g;
}

function topPoint(geo, cx, cz, R) {
  const p = geo.attributes.position;
  let best = -1e9, bx = cx, bz = cz;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    if ((x - cx) ** 2 + (z - cz) ** 2 > (R * 0.5) ** 2) continue;
    const y = p.getY(i);
    if (y > best) { best = y; bx = x; bz = z; }
  }
  return [bx, best, bz];
}

export function stoneParams(rnd, R) {
  const sn = [(rnd() - 0.5) * 0.7, 1, (rnd() - 0.5) * 0.7];
  const l = Math.hypot(...sn); sn[0] /= l; sn[1] /= l; sn[2] /= l;
  const cracks = [];
  const nc = 1 + Math.floor(rnd() * 3);
  for (let c = 0; c < nc; c++) {
    const a = rnd() * Math.PI;
    cracks.push([Math.cos(a), (rnd() - 0.5) * 0.6, Math.sin(a), (rnd() - 0.5) * 0.9, 0.03 + rnd() * 0.05, 0.05 + rnd() * 0.09]);
  }
  const ax = 0.82 + rnd() * 0.36;
  const facets = [];
  const nf = 3 + Math.floor(rnd() * 4);
  for (let f = 0; f < nf; f++) {
    const a = rnd() * Math.PI * 2, el = (rnd() * 1.1 - 0.15);
    facets.push([Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el), 0.62 + rnd() * 0.3]);
  }
  return {
    p: 1.9 + rnd() * 0.9, ax, az: 1 / Math.sqrt(ax) * (0.9 + rnd() * 0.2), taper: 0.2 + rnd() * 0.3,
    flat: 0.7 + rnd() * 0.3, tiltX: (rnd() - 0.5) * 0.35, tiltZ: (rnd() - 0.5) * 0.35,
    f: 1.3 / Math.max(0.8, R) + rnd() * 0.3, off: rnd() * 100, sn, sf: 1 / (0.16 + rnd() * 0.18), layer: rnd() < 0.65 ? 0.5 + rnd() : rnd() * 0.3,
    cracks, facets, stone: STONES[Math.floor(rnd() * STONES.length)], moss: rnd(), lichen: rnd(),
  };
}

/** The full rock (main boulder, companions, plants) for a sim rock. */
export function buildRock(rock, S, lo) {
  const rnd = rng(Math.floor(rock.seed * 1e6) + 7);
  const R = rock.r * S;
  const H = clamp(0.45 + R * 0.42 + rnd() * 0.55, 0.5, 1.6);
  const P = stoneParams(rnd, R);
  const parts = [boulder(R, H, lo ? LO_DETAIL : HI_DETAIL, P, 0, 0)];
  const nComp = rnd() < 0.45 ? 1 + Math.floor(rnd() * 2) : 0;
  for (let c = 0; c < nComp; c++) {
    const a = rnd() * Math.PI * 2, rr = R * (0.32 + rnd() * 0.22);
    const P2 = stoneParams(rnd, rr); P2.stone = P.stone;
    const dist = R * (0.85 + rnd() * 0.2);
    parts.push(boulder(rr, clamp(H * (0.3 + rnd() * 0.45), 0.25, 1.1), lo ? LO_SUB : HI_SUB, P2, Math.cos(a) * dist, Math.sin(a) * dist));
  }
  const top = topPoint(parts[0], 0, 0, R);
  const vr = rnd();
  if (R > 1.35 && H > 0.85 && vr < 0.35) parts.push(...pine(top[0], top[1], top[2], 0.45 + rnd() * 0.45, rnd, lo));
  else if (R > 1.15 && vr < 0.8) parts.push(tuft(top[0], top[1], top[2], 0.22, lo ? 6 : 16, rnd));
  const g = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  g.computeBoundingBox(); g.computeBoundingSphere();
  return { geo: g, height: top[1] };
}

export function createRocks(ctx) {
  const { sim, coords, S, env } = ctx;
  const u = env.uniforms;
  const rockUniforms = {
    uNoise: u.uNoise, uWetness: u.uWetness,
    uRim: { value: new THREE.Color() }, uTopLift: { value: 0 },
  };
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
  patchMaterial(material, {
    vPars: 'attribute float aMat; varying float vMat; varying vec3 vLocal; varying vec3 vLN;',
    vMain: 'vMat = aMat; vLocal = position; vLN = normal;',
    fPars: `uniform sampler2D uNoise; uniform float uWetness; uniform vec3 uRim; uniform float uTopLift;
      varying float vMat; varying vec3 vLocal; varying vec3 vLN; ${BUMP_GLSL}`,
    fColor: `
      float roH = roTri(uNoise, vLocal, vLN, .9) * .6 + roTri(uNoise, vLocal, vLN, 3.1) * .4;
      diffuseColor.rgb *= .82 + .36 * roH;
      // Shader moss cushions on the tops and pale lichen rosettes on dry stone (on top of the baked colours).
      float roUp = clamp(vLN.y, 0., 1.);
      float roMs = smoothstep(.5, .72, texture2D(uNoise, vLocal.xz * .42 + 3.7).r + roUp * .22 + roH * .12)
        * smoothstep(.5, .88, roUp) * smoothstep(.12, .42, vLocal.y) * (1. - vMat);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.055, .085, .022) * (.8 + .5 * roH), roMs * .6);
      float roLi = smoothstep(.8, .88, texture2D(uNoise, vLocal.xz * 1.9 + vLocal.y * .6).b) * smoothstep(.28, .6, vLocal.y) * (1. - roMs) * (1. - vMat);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.36, .37, .3), roLi * .45);`,
    fRough: `
      float roWet = smoothstep(.34, .0, vLocal.y + (roH - .5) * .2);
      roughnessFactor = mix(mix(.82, .96, vMat), .28, roWet);
      roughnessFactor = mix(roughnessFactor, .42, uWetness * (1. - vMat * .5));`,
    fNormal: `normal = roBump(-vViewPosition, normal, roH * mix(.018, .006, vMat), faceDirection);`,
    fEmis: `
      float roFr = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 3.);
      totalEmissiveRadiance += uRim * roFr * step(-.1, vLocal.y) + diffuseColor.rgb * uTopLift * max(vLN.y, 0.) * step(0., vLocal.y);`,
  }, rockUniforms, 'rock');

  const mesh = new THREE.BatchedMesh(SLOTS, SLOTS * (HI_V + LO_V), SLOTS * (HI_I + LO_I), material);
  mesh.name = 'riverObjects.rocks';
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.sortObjects = false;
  mesh.frustumCulled = false; // per-instance culling still runs; the batch bounds would go stale
  ctx.scene.add(mesh);

  // Reserve the slots once with placeholder geometry.
  const placeholder = new THREE.BufferGeometry();
  placeholder.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  placeholder.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(9), 3));
  placeholder.setAttribute('color', new THREE.BufferAttribute(new Float32Array(9), 3));
  placeholder.setAttribute('aMat', new THREE.BufferAttribute(new Float32Array(3), 1));
  placeholder.setIndex([0, 1, 2]);
  const slots = [];
  for (let i = 0; i < SLOTS; i++) {
    const hi = mesh.addGeometry(placeholder, HI_V, HI_I);
    const lo = mesh.addGeometry(placeholder, LO_V, LO_I);
    const inst = mesh.addInstance(lo);
    mesh.setVisibleAt(inst, false);
    slots.push({ hi, lo, inst, rock: null, usingHi: false, hasHi: false, height: 1, x: 0, z: 0 });
  }
  placeholder.dispose();

  const byRock = new Map();
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), yAxis = new THREE.Vector3(0, 1, 0);
  const seen = new Set();

  function assign(rock, slot) {
    const lo = buildRock(rock, S, true);
    mesh.setGeometryAt(slot.lo, lo.geo);
    lo.geo.dispose();
    slot.hasHi = false; slot.usingHi = false;
    mesh.setGeometryIdAt(slot.inst, slot.lo);
    slot.rock = rock; slot.height = lo.height;
    slot.x = coords.wx(rock.x); slot.z = coords.wz(rock.d);
    q.setFromAxisAngle(yAxis, rock.seed * 2.39);
    m4.compose(v.set(slot.x, 0, slot.z), q, one);
    mesh.setMatrixAt(slot.inst, m4);
    mesh.setVisibleAt(slot.inst, true);
    byRock.set(rock, slot);
  }

  function free(slot) {
    byRock.delete(slot.rock);
    slot.rock = null;
    mesh.setVisibleAt(slot.inst, false);
  }

  // Debug gallery (?roShow=1): a row of rocks that follows the boat.
  const gallery = ctx.params.roShow && !isNaN(Number(ctx.params.roShow)) ? Array.from({ length: 6 }, (_, i) => ({ x: 0, d: 0, r: 17 + i * 3.2, seed: 11.3 * i + Number(ctx.params.roShow) * 3.7, hit: false })) : null;

  function update(frame) {
    const cam = frame.camera.position;
    const bd = sim.boat.d;
    seen.clear();
    if (gallery) {
      gallery.forEach((g, i) => {
        g.d = bd + 70 + i * 60; g.x = sim.boat.x + (i % 2 ? 50 : -50);
        const s = byRock.get(g);
        if (s) { s.x = coords.wx(g.x); s.z = coords.wz(g.d); q.setFromAxisAngle(yAxis, g.seed * 2.39); m4.compose(v.set(s.x, 0, s.z), q, one); mesh.setMatrixAt(s.inst, m4); }
        seen.add(g);
      });
    } else for (const r of sim.rocks) if (!r.hit) seen.add(r);
    for (const s of slots) if (s.rock && !seen.has(s.rock)) free(s);
    // New rocks: nearest first, at most one geometry build per frame (two at start).
    let budget = byRock.size === 0 ? 4 : 1;
    while (budget-- > 0) {
      let best = null, bestD = 1e9;
      for (const r of seen) {
        if (byRock.has(r)) continue;
        const dd = Math.abs(r.d - bd);
        if (dd < bestD) { bestD = dd; best = r; }
      }
      if (!best) break;
      const slot = slots.find((s) => !s.rock);
      if (!slot) break;
      assign(best, slot);
    }
    // Level of detail; one hi build per frame.
    let hiBudget = 1;
    for (const s of slots) {
      if (!s.rock) continue;
      const dist = Math.hypot(s.x - cam.x, s.z - cam.z);
      const wantHi = dist < HI_RANGE;
      if (wantHi && !s.hasHi && hiBudget > 0) {
        hiBudget--;
        const hi = buildRock(s.rock, S, false);
        mesh.setGeometryAt(s.hi, hi.geo);
        hi.geo.dispose();
        s.hasHi = true; s.height = hi.height;
      }
      const useHi = wantHi && s.hasHi;
      if (useHi !== s.usingHi) { mesh.setGeometryIdAt(s.inst, useHi ? s.hi : s.lo); s.usingHi = useHi; }
    }
    // Readability at night and in fog: a cool moonlit rim and lifted tops.
    const night = env.night, fog = env.weather.fog;
    rockUniforms.uRim.value.setRGB(0.018, 0.026, 0.04).multiplyScalar(night * 1.0 + fog * 0.4 + env.dusk * 0.3);
    rockUniforms.uTopLift.value = 0.06 * night + 0.05 * fog;
  }

  function reset() { for (const s of slots) if (s.rock) free(s); }

  return {
    mesh, update, reset,
    /** { mesh, instanceId, x, z, height } for a sim rock, or null if it is not built yet. */
    rockMeshFor(rock) {
      const s = byRock.get(rock);
      return s ? { mesh, instanceId: s.inst, x: s.x, z: s.z, height: s.height, radius: rock.r * S } : null;
    },
    dispose() { mesh.dispose(); material.dispose(); },
  };
}
