// Procedural rock, pebble and driftwood geometry plus their shared material.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash21, hash11 } from '../../engine/noise.js';
import { GROUND_GLSL } from './groundMaterial.js';

/* ---------------- 3D value noise (JS, deterministic) ---------------- */
function h3(x, y, z, s) { return hash21(x * 73856093 ^ z * 19349663, y * 83492791 ^ s); }
function vnoise3(x, y, z, s) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(h3(ix, iy, iz, s), h3(ix + 1, iy, iz, s), ux), l(h3(ix, iy + 1, iz, s), h3(ix + 1, iy + 1, iz, s), ux), uy),
    l(l(h3(ix, iy, iz + 1, s), h3(ix + 1, iy, iz + 1, s), ux), l(h3(ix, iy + 1, iz + 1, s), h3(ix + 1, iy + 1, iz + 1, s), ux), uy),
    uz);
}
function fbm3(x, y, z, s, oct = 3) {
  let a = 0.5, sum = 0, n = 0;
  for (let i = 0; i < oct; i++) { sum += a * vnoise3(x, y, z, s + i * 31); n += a; x *= 2.1; y *= 2.1; z *= 2.1; a *= 0.5; }
  return sum / n;
}

/** Max radius of a rock of unit scale (for keeping rocks out of the channel). */
export const ROCK_EXTENT = 1.12;

/**
 * Rounded-faceted boulder: noisy sphere with a handful of plane cuts
 * (smooth normals keep the facet edges soft). Same seed -> same shape at any detail.
 */
export function makeRockGeometry(seed, detail) {
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const pos = g.attributes.position;
  const rnd = (i) => hash11(seed * 7919 + i);
  const cuts = [];
  const nc = 5 + Math.floor(rnd(1) * 4);
  for (let i = 0; i < nc; i++) {
    const th = rnd(10 + i) * Math.PI * 2, ph = Math.acos(rnd(20 + i) * 1.6 - 0.75);
    cuts.push({ x: Math.sin(ph) * Math.cos(th), y: Math.cos(ph), z: Math.sin(ph) * Math.sin(th), o: 0.62 + rnd(30 + i) * 0.25 });
  }
  const col = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const n1 = fbm3(v.x * 1.4 + seed, v.y * 1.4, v.z * 1.4, seed, 3);
    const n2 = fbm3(v.x * 4.5, v.y * 4.5 + seed, v.z * 4.5, seed + 9, 2);
    let r = 0.9 + (n1 - 0.5) * 0.36 + (n2 - 0.5) * 0.08;
    v.multiplyScalar(r);
    for (const c of cuts) {
      const d = v.x * c.x + v.y * c.y + v.z * c.z - c.o;
      if (d > 0) { const k = d * 0.88; v.x -= c.x * k; v.y -= c.y * k; v.z -= c.z * k; }
    }
    if (v.y < -0.45) v.y = -0.45 + (v.y + 0.45) * 0.3; // flat-ish base
    pos.setXYZ(i, v.x, v.y, v.z);
    // albedo: grey-brown with darker crevices (low radius) and streaks
    const ao = 0.72 + 0.5 * (r - 0.82);
    const streak = 0.9 + 0.2 * vnoise3(v.x * 2, v.y * 9, v.z * 2, seed + 3);
    const warm = rnd(40) * 0.06;
    const b = Math.max(0.5, Math.min(1.1, ao)) * streak;
    col[i * 3] = (0.255 + warm) * b; col[i * 3 + 1] = (0.245 + warm * 0.5) * b; col[i * 3 + 2] = 0.225 * b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** Small flattened pebble. */
export function makePebbleGeometry(seed) {
  let g = new THREE.IcosahedronGeometry(1, 0);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const n = fbm3(v.x * 1.7 + seed, v.y * 1.7, v.z * 1.7, seed, 2);
    v.multiplyScalar(0.85 + (n - 0.5) * 0.35);
    v.y *= 0.55;
    pos.setXYZ(i, v.x, v.y, v.z);
    const b = 0.9 + (n - 0.5) * 0.3;
    col[i * 3] = 0.3 * b; col[i * 3 + 1] = 0.285 * b; col[i * 3 + 2] = 0.255 * b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Driftwood log along local X, length 1 (from -0.5 to 0.5), radius ~0.055,
 * tapered, bark ridges, one broken end, two branch stubs. Bleached grey-brown.
 */
export function makeLogGeometry(seed, RS = 20, LS = 28) {
  const verts = [], cols = [], idx = [];
  const rnd = (i) => hash11(seed * 4099 + i);
  const bend = (t) => [Math.sin(t * 2.6 + rnd(1) * 6) * 0.03, Math.sin(t * 3.7 + rnd(2) * 6) * 0.025];
  const R0 = 0.055;
  const ring = (t, rScale, jag) => {
    const x = t - 0.5;
    const [by, bz] = bend(t);
    const base = verts.length / 3;
    for (let a = 0; a <= RS; a++) {
      const ang = (a / RS) * Math.PI * 2;
      // weathered grooves running along the trunk, a few swellings / knots
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const groove = vnoise3(ca * 1.4 + 5, sa * 1.4, t * 2.5 + seed, 5);
      const knot = Math.max(0, vnoise3(ca * 0.6, sa * 0.6 + 3, t * 7 + seed, 11) - 0.72) * 1.4;
      const ridge = 1 + 0.1 * (groove - 0.5) + 0.04 * Math.sin(ang * 11 + groove * 4) + knot * 0.5 + 0.06 * (vnoise3(ca * 2.5, sa * 2.5, t * 18 + seed, 6) - 0.5);
      const r = R0 * rScale * (1 - 0.28 * t) * ridge;
      const jx = jag ? (vnoise3(ang * 2.3, seed, 1, 7) - 0.5) * 0.05 : 0;
      verts.push(x + jx, by + Math.cos(ang) * r, bz + Math.sin(ang) * r);
      const bark = (0.65 + 0.55 * groove) * (0.85 + 0.3 * vnoise3(ca * 4, sa * 4, t * 30 + seed, 9)) * (1 - knot * 0.6);
      const top = 0.92 + 0.15 * Math.cos(ang);
      cols.push(0.20 * bark * top, 0.175 * bark * top, 0.145 * bark * top);
    }
    return base;
  };
  let prev = -1;
  for (let l = 0; l <= LS; l++) {
    const t = l / LS;
    const cur = ring(t, 1, false);
    if (prev >= 0) {
      for (let a = 0; a < RS; a++) {
        const p0 = prev + a, p1 = prev + a + 1, c0 = cur + a, c1 = cur + a + 1;
        idx.push(p0, p1, c0, p1, c1, c0);
      }
    }
    prev = cur;
  }
  // end caps (pale exposed wood)
  const cap = (t, flip) => {
    const x = t - 0.5;
    const [by, bz] = bend(t);
    const c = verts.length / 3;
    verts.push(x, by, bz); cols.push(0.42, 0.36, 0.27);
    const first = verts.length / 3;
    const r = R0 * (1 - 0.28 * t) * 0.96;
    for (let a = 0; a <= RS; a++) {
      const ang = (a / RS) * Math.PI * 2;
      verts.push(x, by + Math.cos(ang) * r, bz + Math.sin(ang) * r);
      const ringc = 0.85 + 0.15 * Math.sin(a * 1.7);
      cols.push(0.36 * ringc, 0.30 * ringc, 0.22 * ringc);
    }
    for (let a = 0; a < RS; a++) flip ? idx.push(c, first + a, first + a + 1) : idx.push(c, first + a + 1, first + a);
  };
  cap(0, false);
  cap(1, true);
  // branch stubs
  for (let s = 0; s < 2; s++) {
    const t = 0.25 + rnd(50 + s) * 0.5, ang = rnd(60 + s) * Math.PI * 2;
    const [by, bz] = bend(t);
    const r = R0 * (1 - 0.28 * t);
    const dy = Math.cos(ang), dz = Math.sin(ang);
    const base = verts.length / 3;
    const SR = 6, len = 0.05 + rnd(70 + s) * 0.07, rr = r * 0.35;
    for (let k = 0; k < 2; k++) {
      for (let a = 0; a <= SR; a++) {
        const q = (a / SR) * Math.PI * 2;
        const off = k ? len : r * 0.6;
        const rad = k ? rr * 0.6 : rr;
        // local frame: dir=(0,dy,dz), u=(1,0,0), w=(0,-dz,dy)
        verts.push(t - 0.5 + Math.cos(q) * rad + (k ? len * 0.4 : 0), by + dy * off - dz * Math.sin(q) * rad, bz + dz * off + dy * Math.sin(q) * rad);
        cols.push(0.26, 0.23, 0.19);
      }
    }
    for (let a = 0; a < SR; a++) idx.push(base + a, base + SR + 1 + a, base + a + 1, base + a + 1, base + SR + 1 + a, base + SR + 2 + a);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/**
 * Dressed stone block for walls and steps: unit box (-0.5..0.5) with rounded,
 * slightly irregular faces. ~48 triangles.
 */
export function makeBlockGeometry(seed) {
  // faces keep their own vertices (crisp edges); the displacement depends on position only, so no cracks
  const g = new THREE.BoxGeometry(1, 1, 1, 2, 2, 2);
  g.deleteAttribute('uv');
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // pull the corners in (worn edges), bulge the face centres a little
    const corner = (Math.abs(v.x) > 0.4 ? 1 : 0) + (Math.abs(v.y) > 0.4 ? 1 : 0) + (Math.abs(v.z) > 0.4 ? 1 : 0);
    const k = corner === 3 ? 0.9 : corner === 2 ? 0.97 : 1.015;
    const n = fbm3(v.x * 2.1 + seed, v.y * 2.1, v.z * 2.1, seed, 2);
    v.multiplyScalar(k * (0.96 + (n - 0.5) * 0.1));
    pos.setXYZ(i, v.x, v.y, v.z);
    const b = 0.85 + (n - 0.5) * 0.4;
    col[i * 3] = 0.24 * b; col[i * 3 + 1] = 0.225 * b; col[i * 3 + 2] = 0.2 * b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/**
 * Exposed roots washed out of a bank: a few tapering, bending tubes that leave
 * a common crown at the origin and dive down and outwards along local +X
 * (towards the water). Unit size (about 1 m reach).
 */
export function makeRootGeometry(seed) {
  const verts = [], cols = [], idx = [];
  const rnd = (i) => hash11(seed * 6151 + i);
  const RS = 5, LS = 7;
  const nRoots = 5;
  for (let r = 0; r < nRoots; r++) {
    const spread = (r / (nRoots - 1) - 0.5) * 1.6 + (rnd(r) - 0.5) * 0.3;
    const reach = 0.7 + rnd(10 + r) * 0.5, drop = 0.35 + rnd(20 + r) * 0.35;
    const r0 = 0.05 + rnd(30 + r) * 0.03;
    const base = verts.length / 3;
    for (let l = 0; l <= LS; l++) {
      const t = l / LS;
      // path: out along spread direction, arching then diving
      const dx = Math.cos(spread) * reach * t, dz = Math.sin(spread) * reach * t;
      const y = 0.08 * Math.sin(t * 3.1) - drop * t * t + Math.sin(t * 7 + r) * 0.02;
      const rad = r0 * (1 - 0.8 * t) + 0.006;
      for (let a = 0; a <= RS; a++) {
        const ang = (a / RS) * Math.PI * 2;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        // ring in the plane perpendicular to the (roughly horizontal) direction
        verts.push(dx - Math.sin(spread) * ca * rad, y + sa * rad, dz + Math.cos(spread) * ca * rad);
        const bark = 0.75 + 0.35 * vnoise3(ca, sa, t * 9 + r, 3);
        cols.push(0.13 * bark, 0.095 * bark, 0.07 * bark);
      }
      if (l > 0) {
        const p = base + (l - 1) * (RS + 1), c = base + l * (RS + 1);
        for (let a = 0; a < RS; a++) idx.push(p + a, c + a, p + a + 1, p + a + 1, c + a, c + a + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/* ---------------- material ---------------- */
const ROCK_FRAG = /* glsl */ `
  vec3 P = vGPos;
  vec3 Nw = normalize(vGNrm);
  float camDist = length(P - cameraPosition);
  vec3 bw = pow(abs(Nw), vec3(4.)); bw /= dot(bw, vec3(1.));
  float sc = ROCK_SCALE;
  vec4 t1 = texture2D(uDetail, P.zy * sc) * bw.x + texture2D(uDetail, P.xz * sc + .3) * bw.y + texture2D(uDetail, P.xy * sc + .6) * bw.z;
  vec4 t2 = texture2D(uDetail, P.zy * sc * 3.7 + .2) * bw.x + texture2D(uDetail, P.xz * sc * 3.7 + .7) * bw.y + texture2D(uDetail, P.xy * sc * 3.7 + .1) * bw.z;
  vec4 nA = texture2D(uNoise, P.xz * (1. / 17.));
  vec3 alb = diffuseColor.rgb;
#ifdef WOOD
  alb *= .72 + .5 * t2.a;
  float hR = t2.a * .006 + t1.b * .004;
  float mossAmt = .35;
#else
  alb *= .62 + .55 * t1.b;
  alb *= .8 + .35 * t2.b;
  alb = mix(alb, alb * vec3(1.05, 1.02, .85) + vec3(.03, .03, .01), smoothstep(.6, .8, t2.g) * .4); // lichen flecks
  float hR = t1.b * .05 + t2.b * .015;
  float mossAmt = 1.;
#endif
  // moss on top, above the waterline
  float mossN = smoothstep(.35, .85, Nw.y + (nA.g - .5) * .8 + (t1.a - .5) * .4);
  float mossH = smoothstep(.3, .65, P.y);
  float moss = mossN * mossH * mossAmt * smoothstep(.25, .6, nA.r + .15);
  vec3 mossC = mix(vec3(.045, .075, .02), vec3(.10, .13, .035), t2.a) * (.8 + .4 * t1.a);
  alb = mix(alb, mossC, moss);
  hR += moss * t2.a * .01;
  // algae film below the water
  alb = mix(alb, alb * vec3(.55, .62, .45), smoothstep(-.05, -.6, P.y));
  float wetBand = 1. - smoothstep(.12, .3, P.y);
  alb *= mix(1., .55, wetBand);
  alb *= mix(1., .68, uWetness * (1. - wetBand));
  float rRough = mix(.86 - moss * .02, .3, wetBand * smoothstep(-.2, .05, P.y));
  rRough = mix(rRough, .38, uWetness * (1. - moss * .5));
  diffuseColor.rgb = alb * uTintLand;
  float gH = hR * (1. - smoothstep(12., 40., camDist));
`;

/**
 * Shared standard material for rocks / pebbles / logs.
 * @param {'rock'|'wood'} kind
 */
export function createRockMaterial(ctx, detailTex, tintUniform, kind = 'rock') {
  const U = ctx.env.uniforms;
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.85, metalness: 0 });
  mat.name = 'terrain_' + kind;
  mat.defines = { ROCK_SCALE: kind === 'wood' ? '0.9' : '0.55' };
  if (kind === 'wood') mat.defines.WOOD = '';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDetail = { value: detailTex };
    shader.uniforms.uNoise = U.uNoise;
    shader.uniforms.uWetness = U.uWetness;
    shader.uniforms.uNight = U.uNight;
    shader.uniforms.uTintLand = tintUniform;
    shader.uniforms.uTintSand = tintUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGPos;\nvarying vec3 vGNrm;\nvarying float vShore;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
  {
    vec4 wp = vec4(transformed, 1.);
    vec3 wn = objectNormal;
  #ifdef USE_INSTANCING
    wp = instanceMatrix * wp;
    mat3 im = mat3(instanceMatrix);
    wn /= vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2]));
    wn = im * wn;
  #endif
    vGPos = (modelMatrix * wp).xyz;
    vGNrm = normalize(mat3(modelMatrix) * wn);
    vShore = 0.;
  }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GROUND_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + ROCK_FRAG)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rRough;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  normal = gBump(-vViewPosition, normal, gH);`);
  };
  mat.customProgramCacheKey = () => 'terrainRock_' + kind;
  return mat;
}
