// Shared helpers for the river objects: 3D noise, geometry building, canvas textures.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export { mergeGeometries, mergeVertices };

/* ------------------------------------------------------------------ */
/* 3D value noise (allocation free)                                    */
/* ------------------------------------------------------------------ */

function h3(ix, iy, iz) {
  let x = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iy | 0, 0x165667b1) ^ Math.imul(iz | 0, 0x9e3779b1);
  x ^= x >>> 15; x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/** Smooth 3D value noise in [0,1]. */
export function vnoise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const a = h3(ix, iy, iz), b = h3(ix + 1, iy, iz), c = h3(ix, iy + 1, iz), d = h3(ix + 1, iy + 1, iz);
  const e = h3(ix, iy, iz + 1), f = h3(ix + 1, iy, iz + 1), g = h3(ix, iy + 1, iz + 1), h = h3(ix + 1, iy + 1, iz + 1);
  const x1 = a + (b - a) * ux, x2 = c + (d - c) * ux, x3 = e + (f - e) * ux, x4 = g + (h - g) * ux;
  const y1 = x1 + (x2 - x1) * uy, y2 = x3 + (x4 - x3) * uy;
  return y1 + (y2 - y1) * uz;
}

export function fbm3(x, y, z, oct = 4) {
  let a = 0.5, s = 0, n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * vnoise3(x, y, z); n += a;
    x = x * 2.03 + 11.7; y = y * 2.03 - 5.3; z = z * 2.03 + 3.1; a *= 0.5;
  }
  return s / n;
}

export function ridged3(x, y, z, oct = 4) {
  let a = 0.5, s = 0, n = 0;
  for (let i = 0; i < oct; i++) {
    const v = 1 - Math.abs(vnoise3(x, y, z) * 2 - 1);
    s += a * v * v; n += a;
    x = x * 2.07 + 5.3; y = y * 2.07 - 3.1; z = z * 2.07 + 7.7; a *= 0.5;
  }
  return s / n;
}

export const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;

/** mulberry32 */
export function rng(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ */
/* geometry                                                            */
/* ------------------------------------------------------------------ */

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

/** Transform a geometry in place: translate (x,y,z), Euler rotation (rx,ry,rz, 'YXZ'), scale. */
export function place(geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
  geo.applyMatrix4(_m);
  return geo;
}

/** Box-projected UVs in metres (after transforms), so textures keep a constant texel size. */
export function boxUV(geo, scale = 1, rotate = false) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    let u, v;
    if (ny >= nx && ny >= nz) { u = x; v = z; } else if (nx >= nz) { u = z; v = y; } else { u = x; v = y; }
    if (rotate) { const t = u; u = v; v = t; }
    uv[i * 2] = u * scale; uv[i * 2 + 1] = v * scale;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** Fill a constant per-vertex colour (linear) and optional extra float attribute. */
export function paint(geo, r, g, b, glow = 0) {
  const n = geo.attributes.position.count;
  const c = new Float32Array(n * 3), gl = new Float32Array(n);
  for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = g; c[i * 3 + 2] = b; gl[i] = glow; }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  geo.setAttribute('aGlow', new THREE.BufferAttribute(gl, 1));
  return geo;
}

/** Keep only position/normal/uv (+ optional names) and make every geometry indexed. */
export function clean(geo, keep = ['position', 'normal', 'uv']) {
  let g = geo.index ? geo : mergeVertices(geo);
  for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k);
  if (!g.attributes.uv && keep.includes('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  return g;
}

/** Merge a list of geometries (cleans them to the attribute set first). */
export function merge(list, keep = ['position', 'normal', 'uv']) {
  const g = mergeGeometries(list.map((x) => clean(x, keep)), false);
  for (const x of list) x.dispose();
  return g;
}

/** A box with metre UVs. */
export function box(w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, uvScale = 1) {
  const g = new THREE.BoxGeometry(w, h, d);
  // Metre UVs in the box frame; U follows the longest in-plane edge (wood grain runs lengthwise).
  const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
  const dims = [w, h, d];
  for (let i = 0; i < pos.count; i++) {
    const n = [Math.abs(nor.getX(i)), Math.abs(nor.getY(i)), Math.abs(nor.getZ(i))];
    const k = n[0] > 0.5 ? 0 : n[1] > 0.5 ? 1 : 2;
    const a = (k + 1) % 3, b = (k + 2) % 3;
    const [ua, ub] = dims[a] >= dims[b] ? [a, b] : [b, a];
    const p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    uv.setXY(i, (p[ua] + x * (ua === 0) + y * (ua === 1) + z * (ua === 2)) * uvScale, (p[ub] + x * (ub === 0) + y * (ub === 1) + z * (ub === 2)) * uvScale);
  }
  return place(g, x, y, z, rx, ry, rz);
}

/** A cylinder with metre UVs along its length (u around, v along). */
export function cyl(rTop, rBot, h, seg = 10, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, open = false) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open);
  const uv = g.attributes.uv;
  const circ = Math.PI * (rTop + rBot);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ, uv.getY(i) * h);
  return place(g, x, y, z, rx, ry, rz);
}

/**
 * A beam swept between two points (rectangular section w x h), "up" hint keeps it level.
 */
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
export function beam(ax, ay, az, bx, by, bz, w, h, uvScale = 1, upX = 0, upY = 1, upZ = 0) {
  _a.set(ax, ay, az); _b.set(bx, by, bz);
  const len = _a.distanceTo(_b);
  const g = new THREE.BoxGeometry(w, h, len);
  boxUV(g, uvScale, true);
  _up.set(upX, upY, upZ);
  _m.lookAt(_b, _a, _up);
  _q.setFromRotationMatrix(_m);
  _m.compose(_p.copy(_a).add(_b).multiplyScalar(0.5), _q, _s.set(1, 1, 1));
  g.applyMatrix4(_m);
  return g;
}

/** Round post between two points. */
export function rod(ax, ay, az, bx, by, bz, r, seg = 8) {
  _a.set(ax, ay, az); _b.set(bx, by, bz);
  const len = _a.distanceTo(_b);
  const g = cyl(r, r, len, seg);
  g.rotateX(Math.PI / 2);
  const vert = Math.abs(by - ay) > 0.999 * len;
  _m.lookAt(_b, _a, vert ? _up.set(1, 0, 0) : _up.set(0, 1, 0));
  _q.setFromRotationMatrix(_m);
  _m.compose(_p.copy(_a).add(_b).multiplyScalar(0.5), _q, _s.set(1, 1, 1));
  g.applyMatrix4(_m);
  return g;
}

/* ------------------------------------------------------------------ */
/* canvas textures                                                     */
/* ------------------------------------------------------------------ */

export function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, g: c.getContext('2d') };
}

export function canvasTexture(c, { srgb = true, repeat = true, aniso = 8, mips = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  t.generateMipmaps = mips;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Height field -> tangent space normal map canvas (tileable). */
export function normalFromHeight(hgt, size, strength = 2) {
  const { c, g } = canvas(size);
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const l = hgt[y * size + ((x - 1 + size) % size)], r = hgt[y * size + ((x + 1) % size)];
    const u = hgt[((y - 1 + size) % size) * size + x], d = hgt[((y + 1) % size) * size + x];
    let nx = (l - r) * strength, ny = (d - u) * strength, nz = 1;
    const inv = 1 / Math.hypot(nx, ny, nz);
    const o = (y * size + x) * 4;
    img.data[o] = (nx * inv * 0.5 + 0.5) * 255;
    img.data[o + 1] = (ny * inv * 0.5 + 0.5) * 255;
    img.data[o + 2] = (nz * inv * 0.5 + 0.5) * 255;
    img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Tileable 2D value noise for textures (period p). */
export function tnoise(x, y, p, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const m = (v) => ((v % p) + p) % p;
  const a = h3(m(ix), m(iy), seed), b = h3(m(ix + 1), m(iy), seed), c = h3(m(ix), m(iy + 1), seed), d = h3(m(ix + 1), m(iy + 1), seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
export function tfbm(x, y, p, oct = 4, seed = 0) {
  let a = 0.5, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += a * tnoise(x, y, p, seed + i); n += a; x *= 2; y *= 2; p *= 2; a *= 0.5; }
  return s / n;
}

/** Linear colour from sRGB hex. */
export function lin(hex) { return new THREE.Color(hex); }
