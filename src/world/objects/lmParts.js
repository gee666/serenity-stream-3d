// Geometry builder and reusable parts for the riverside landmarks (torii, stone lanterns,
// ropes with shide, banners, koinobori, roofs, jizo, boats, chimes).
//
// Every part goes into one vertex format: position, normal, color (linear), aInfo
// (x: material class, y: lamp glow, z: sway weight, w: sway seed). Material classes are read by
// the landmark shader (landmarks.js): see MAT.
import * as THREE from 'three';
import { place, rng, mergeVertices } from './util.js';

export const MAT = { WOOD: 0, STONE: 1, LACQUER: 2, PAPER: 3, STRAW: 4, METAL: 5, GLAZE: 6, PLASTER: 7, ROOF: 8, CLOTH: 9 };

const L = (r, g, b) => [Math.pow(r, 2.2), Math.pow(g, 2.2), Math.pow(b, 2.2)];
export const C = {
  woodOld: L(0.44, 0.38, 0.31), woodDark: L(0.24, 0.17, 0.12), woodNew: L(0.62, 0.48, 0.33), woodGrey: L(0.5, 0.47, 0.42),
  red: L(0.72, 0.19, 0.1), black: L(0.07, 0.06, 0.06), gold: L(0.85, 0.66, 0.3),
  stone: L(0.56, 0.55, 0.51), stoneDk: L(0.43, 0.42, 0.39), stoneWarm: L(0.58, 0.54, 0.47),
  paper: L(0.95, 0.9, 0.78), straw: L(0.76, 0.65, 0.42), thatch: L(0.5, 0.42, 0.29), plaster: L(0.76, 0.72, 0.63),
  bark: L(0.36, 0.25, 0.18), tile: L(0.25, 0.25, 0.26), copper: L(0.36, 0.55, 0.47), clothRed: L(0.78, 0.12, 0.1),
  white: L(0.96, 0.95, 0.92), bamboo: L(0.62, 0.6, 0.38), bambooDk: L(0.45, 0.44, 0.27), moss: L(0.3, 0.39, 0.14),
  indigo: L(0.14, 0.2, 0.42), green: L(0.22, 0.4, 0.18), orange: L(0.95, 0.5, 0.1), leaf: L(0.16, 0.32, 0.12),
  net: L(0.3, 0.32, 0.27), rope: L(0.55, 0.45, 0.3), trunk: L(0.3, 0.24, 0.19),
};

/** Accumulates parts in site-local space (x outward from the water, y up, z along the shore). */
export class GB {
  constructor(seed = 1, hi = true) {
    this.p = []; this.n = []; this.c = []; this.a = []; this.i = [];
    this.R = rng(seed);
    this.hi = hi;
  }

  /** Append a three geometry (consumed). opts: glow, sway, seed, swayFn(x,y,z), jitter, colFn(x,y,z,out,base), useColors. */
  geo(g, col, mat = MAT.WOOD, o = {}) {
    if (!g.index) g = mergeVertices(g);
    if (!g.attributes.normal) g.computeVertexNormals();
    const P = g.attributes.position, N = g.attributes.normal, I = g.index.array;
    const VC = o.useColors ? g.attributes.color : null;
    const base = this.p.length / 3;
    const j = 1 + (this.R() - 0.5) * (o.jitter ?? 0.12);
    const glow = o.glow ?? 0, sway = o.sway ?? 0, seed = o.seed ?? this.R();
    const tmp = [0, 0, 0];
    for (let k = 0; k < P.count; k++) {
      const x = P.getX(k), y = P.getY(k), z = P.getZ(k);
      this.p.push(x, y, z);
      this.n.push(N.getX(k), N.getY(k), N.getZ(k));
      if (VC) this.c.push(VC.getX(k) * j, VC.getY(k) * j, VC.getZ(k) * j);
      else if (o.colFn) { o.colFn(x, y, z, tmp, col); this.c.push(tmp[0] * j, tmp[1] * j, tmp[2] * j); }
      else this.c.push(col[0] * j, col[1] * j, col[2] * j);
      this.a.push(mat, o.glowFn ? o.glowFn(x, y, z) : glow, o.swayFn ? o.swayFn(x, y, z) : sway, seed);
    }
    for (let k = 0; k < I.length; k++) this.i.push(I[k] + base);
    g.dispose();
    return this;
  }

  box(w, h, d, x, y, z, rx, ry, rz, col, mat, o) { return this.geo(place(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz), col, mat, o); }

  cyl(rt, rb, h, seg, x, y, z, rx, ry, rz, col, mat, o) {
    return this.geo(place(new THREE.CylinderGeometry(rt, rb, h, this.hi ? seg : Math.max(5, Math.ceil(seg / 2))), x, y, z, rx, ry, rz), col, mat, o);
  }

  /** Round post from a to b (arrays). */
  rod(a, b, r0, r1, seg, col, mat, o) {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
    const len = va.distanceTo(vb);
    const g = new THREE.CylinderGeometry(r1, r0, len, this.hi ? seg : Math.max(4, Math.ceil(seg / 2)), 1, false);
    g.translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize()));
    g.translate(va.x, va.y, va.z);
    return this.geo(g, col, mat, o);
  }

  /** Flat beam from a to b (w across, h up). */
  beam(a, b, w, h, col, mat, o) {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
    const len = va.distanceTo(vb);
    const g = new THREE.BoxGeometry(w, h, len);
    const m = new THREE.Matrix4().lookAt(vb, va, new THREE.Vector3(0, 1, 0));
    g.applyQuaternion(new THREE.Quaternion().setFromRotationMatrix(m));
    g.translate((va.x + vb.x) / 2, (va.y + vb.y) / 2, (va.z + vb.z) / 2);
    return this.geo(g, col, mat, o);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aInfo', new THREE.Float32BufferAttribute(this.a, 4));
    g.setIndex(this.i);
    return g;
  }
}

/* ------------------------------------------------------------------ */
/* ropes, paper, cloth                                                 */
/* ------------------------------------------------------------------ */

/** Tube along points with radius rFn(t); `twist` > 0 gives a laid-rope look. */
export function tube(b, pts, rFn, col, mat, o = {}) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const seg = Math.max(4, Math.round(curve.getLength() * (b.hi ? 7 : 3)));
  const rad = b.hi ? (o.radial ?? 8) : 5;
  const fr = curve.computeFrenetFrames(seg, false);
  const pos = [], idx = [];
  const tw = o.twist ?? 0;
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, p = curve.getPointAt(t), N = fr.normals[i], B = fr.binormals[i];
    const r0 = rFn(t);
    for (let k = 0; k <= rad; k++) {
      const a = (k / rad) * Math.PI * 2;
      const r = r0 * (1 + tw * 0.16 * Math.sin(a * 3 + t * curve.getLength() / (r0 * 3 + 1e-3)));
      pos.push(p.x + (N.x * Math.cos(a) + B.x * Math.sin(a)) * r, p.y + (N.y * Math.cos(a) + B.y * Math.sin(a)) * r, p.z + (N.z * Math.cos(a) + B.z * Math.sin(a)) * r);
    }
  }
  for (let i = 0; i < seg; i++) for (let k = 0; k < rad; k++) {
    const a = i * (rad + 1) + k, c = a + rad + 1;
    idx.push(a, c, a + 1, a + 1, c, c + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  b.geo(g, col, mat, o);
  return curve;
}

/** Sagging catenary-ish points from a to b. */
export function sag(a, b, drop, n = 10) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - drop * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]);
  }
  return out;
}

/** Zigzag paper streamer (shide) hanging from p, facing direction angle `yaw`. */
export function shide(b, p, yaw, len = 0.32, wid = 0.06) {
  const pos = [], idx = [], sw = [];
  const ca = Math.cos(yaw), sa = Math.sin(yaw);
  const n = 4, seg = len / n;
  for (let s = 0; s <= n; s++) {
    const off = (s % 2 ? 1 : -1) * wid * 0.5;
    const y = p[1] - s * seg;
    for (const e of [-0.5, 0.5]) {
      const lx = off + e * wid;
      pos.push(p[0] + ca * lx, y, p[2] + sa * lx);
      sw.push(s / n);
    }
    if (s < n) { const a = s * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const s0 = b.R();
  b.geo(g, C.white, MAT.PAPER, { swayFn: (x, y) => Math.min(1, Math.max(0, (p[1] - y) / len)) * 0.9, seed: s0, glow: 0.04, jitter: 0.03 });
  void sw;
}

/** Shimenawa: thick twisted straw rope between points (array), with shide and straw tassels. */
export function shimenawa(b, pts, r, nShide = 3) {
  const curve = tube(b, pts, (t) => r * (0.55 + 0.45 * Math.sin(Math.PI * t)), C.straw, MAT.STRAW, { twist: 1, radial: 10 });
  if (!b.hi) return;
  const a = curve.getPointAt(0), z = curve.getPointAt(1);
  const yaw = Math.atan2(z.z - a.z, z.x - a.x);
  for (let k = 1; k <= nShide; k++) {
    const p = curve.getPointAt(k / (nShide + 1));
    shide(b, [p.x, p.y - r * 0.7, p.z], yaw, 0.28 + r * 1.2, 0.05 + r * 0.3);
  }
  for (let k = 0; k < nShide + 1; k++) {
    const p = curve.getPointAt((k + 0.5) / (nShide + 1));
    const g = new THREE.ConeGeometry(r * 0.35, r * 2.2, 5);
    g.rotateX(Math.PI);
    g.translate(p.x, p.y - r * 1.6, p.z);
    b.geo(g, C.straw, MAT.STRAW, { sway: 0.4 });
  }
}

/** A cloth panel hanging from a top edge (x0..x1 along `dir`), sway grows downwards. */
export function banner(b, top, dir, w, h, colTop, colBody, nx = 3, ny = 6, o = {}) {
  const pos = [], idx = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const u = i / nx, v = j / ny;
    pos.push(top[0] + dir[0] * u * w, top[1] - v * h, top[2] + dir[2] * u * w);
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, c = a + nx + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const band = o.band ?? 0.18;
  b.geo(g, colBody, MAT.CLOTH, {
    ...o,
    swayFn: o.swayFn ?? ((x, y) => 0.25 + 0.75 * (top[1] - y) / h),
    colFn: (x, y, z, out, base) => {
      const v = (top[1] - y) / h;
      const cc = v < band ? colTop : base;
      out[0] = cc[0]; out[1] = cc[1]; out[2] = cc[2];
    },
  });
}

/* ------------------------------------------------------------------ */
/* torii, stone lanterns                                               */
/* ------------------------------------------------------------------ */

/**
 * Myojin torii centred at (x, z) on the ground line y0, posts spread along `axis`
 * ('z' or 'x'), post centres `span` apart, height `H`, post radius `r`.
 * gx(sideSign) returns the ground height under each post.
 */
export function torii(b, x, y0, z, span, H, r, axis = 'z', groundAt = () => y0, o = {}) {
  const red = o.color ?? C.red;
  const P = (s, y, t = 0) => (axis === 'z' ? [x + t, y, z + s] : [x + s, y, z + t]);
  const rotFor = (ang) => (axis === 'z' ? [ang, 0, 0] : [0, 0, ang]);
  for (const sd of [-1, 1]) {
    const gy = groundAt(sd);
    const bot = gy - 0.6, top = y0 + H * 0.93;
    const lean = sd * r * 0.35 / H; // inward lean (uchikorobi)
    const pb = P(sd * span / 2, bot), pt = P(sd * (span / 2 - r * 0.35), top);
    b.rod(pb, pt, r, r * 0.86, 16, red, MAT.LACQUER);
    // black kamebara wrap and stone footing
    b.rod(P(sd * span / 2, gy - 0.1), P(sd * span / 2, gy + Math.max(0.3, r * 1.5)), r * 1.16, r * 1.14, 16, C.black, MAT.LACQUER);
    if (gy > -0.05) b.cyl(r * 1.7, r * 1.9, 0.22, 8, ...P(sd * span / 2, gy + 0.03), 0, 0.3, 0, C.stoneDk, MAT.STONE);
    void lean;
  }
  const yN = y0 + H * 0.7, yS = y0 + H * 0.9;
  const ext = span * 0.17 + r * 2;
  // nuki (tie beam passes through the posts)
  b.box(...(axis === 'z' ? [r * 1.1, r * 1.3, span + ext * 1.2] : [span + ext * 1.2, r * 1.3, r * 1.1]), ...P(0, yN), 0, 0, 0, red, MAT.LACQUER);
  // gakuzuka strut and plaque
  b.box(r * 0.8, yS - yN, r * 0.8, ...P(0, (yN + yS) / 2), 0, 0, 0, red, MAT.LACQUER);
  if (o.plaque !== false) {
    const pw = Math.max(0.35, r * 2.6), ph = Math.max(0.5, r * 3.4);
    b.box(...(axis === 'z' ? [r * 1.0, ph, pw] : [pw, ph, r * 1.0]), ...P(0, (yN + yS) / 2), 0, 0, 0, C.black, MAT.LACQUER);
    b.box(...(axis === 'z' ? [r * 1.06, ph * 0.82, pw * 0.78] : [pw * 0.78, ph * 0.82, r * 1.06]), ...P(0, (yN + yS) / 2), 0, 0, 0, C.gold, MAT.METAL, { jitter: 0.02 });
  }
  // shimaki under the kasagi
  const ks = span + ext * 2;
  b.box(...(axis === 'z' ? [r * 1.4, r * 0.9, ks * 0.96] : [ks * 0.96, r * 0.9, r * 1.4]), ...P(0, yS), 0, 0, 0, red, MAT.LACQUER);
  // kasagi: upswept top beam, black cap
  const n = b.hi ? 14 : 6;
  for (let i = 0; i < n; i++) {
    const u0 = -1 + (i / n) * 2, u1 = -1 + ((i + 1) / n) * 2;
    const lift = (u) => H * 0.035 * Math.pow(Math.abs(u), 2.4);
    const y0a = yS + r * 0.9 + lift(u0), y1a = yS + r * 0.9 + lift(u1);
    const s0 = u0 * ks / 2 * 1.02, s1 = u1 * ks / 2 * 1.02;
    const len = Math.hypot(s1 - s0, y1a - y0a), ang = Math.atan2(y1a - y0a, s1 - s0);
    const [rx, , rz] = rotFor(ang);
    b.box(...(axis === 'z' ? [r * 1.7, r * 1.0, len + 0.02] : [len + 0.02, r * 1.0, r * 1.7]), ...P((s0 + s1) / 2, (y0a + y1a) / 2), -rx, 0, rz, red, MAT.LACQUER);
    b.box(...(axis === 'z' ? [r * 2.0, r * 0.55, len + 0.03] : [len + 0.03, r * 0.55, r * 2.0]), ...P((s0 + s1) / 2, (y0a + y1a) / 2 + r * 0.75), -rx, 0, rz, C.black, MAT.LACQUER);
  }
  return { yN, yS };
}

/** Kasuga-style stone lantern at (x, y, z), height about 2.1 * s. Returns the light centre. */
export function toro(b, x, y, z, s = 1, yaw = 0) {
  const st = C.stone, R = b.R;
  const k = 0.92 + R() * 0.12;
  const col = [st[0] * k, st[1] * k, st[2] * k * 0.98];
  b.cyl(0.36 * s, 0.4 * s, 0.14 * s, 6, x, y + 0.07 * s - 0.04, z, 0, yaw, 0, col, MAT.STONE);
  b.cyl(0.24 * s, 0.34 * s, 0.12 * s, 6, x, y + 0.19 * s, z, 0, yaw, 0, col, MAT.STONE);
  b.cyl(0.1 * s, 0.12 * s, 0.78 * s, 10, x, y + 0.64 * s, z, 0, yaw, 0, col, MAT.STONE);
  b.cyl(0.13 * s, 0.13 * s, 0.05 * s, 10, x, y + 0.66 * s, z, 0, yaw, 0, col, MAT.STONE);
  b.cyl(0.32 * s, 0.17 * s, 0.16 * s, 6, x, y + 1.11 * s, z, 0, yaw, 0, col, MAT.STONE);
  // fire box: six corner posts, roof plate, glowing paper windows on four faces
  const fy = y + 1.36 * s;
  for (let i = 0; i < 6; i++) {
    const a = yaw + i * Math.PI / 3;
    b.box(0.07 * s, 0.32 * s, 0.07 * s, x + Math.cos(a) * 0.19 * s, fy, z + Math.sin(a) * 0.19 * s, 0, -a, 0, col, MAT.STONE);
  }
  b.cyl(0.17 * s, 0.17 * s, 0.3 * s, 6, x, fy, z, 0, yaw + Math.PI / 6, 0, C.paper, MAT.PAPER, { glow: 1.25, jitter: 0.02 });
  // kasa: hexagonal roof with lifted corners
  const kasa = new THREE.ConeGeometry(0.46 * s, 0.3 * s, 6, 1);
  const kp = kasa.attributes.position;
  for (let i = 0; i < kp.count; i++) if (kp.getY(i) < 0) kp.setY(i, kp.getY(i) + 0.05 * s);
  place(kasa, x, fy + 0.31 * s, z, 0, yaw + Math.PI / 6, 0);
  kasa.deleteAttribute('normal');
  b.geo(kasa, col, MAT.STONE);
  b.cyl(0.44 * s, 0.42 * s, 0.06 * s, 6, x, fy + 0.19 * s, z, 0, yaw + Math.PI / 6, 0, col, MAT.STONE);
  b.cyl(0.05 * s, 0.09 * s, 0.08 * s, 8, x, fy + 0.49 * s, z, 0, 0, 0, col, MAT.STONE);
  const hoju = new THREE.SphereGeometry(0.075 * s, b.hi ? 10 : 6, b.hi ? 7 : 4);
  hoju.scale(1, 1.15, 1);
  hoju.translate(x, fy + 0.59 * s, z);
  b.geo(hoju, col, MAT.STONE);
  return [x, fy, z];
}

/** Yukimi (snow-viewing) lantern: three splayed legs and a wide low roof. Returns the light centre. */
export function yukimi(b, x, z, ground, s = 1) {
  const col = C.stoneDk;
  const top = Math.max(ground(x, z), 0) + 0.62 * s;
  for (let i = 0; i < 3; i++) {
    const a = i * 2.094 + 0.3;
    const fx = x + Math.cos(a) * 0.5 * s, fz = z + Math.sin(a) * 0.5 * s;
    const gy = ground(fx, fz);
    b.rod([fx, gy - 0.3, fz], [x + Math.cos(a) * 0.22 * s, top - 0.05, z + Math.sin(a) * 0.22 * s], 0.07 * s, 0.06 * s, 8, col, MAT.STONE);
  }
  b.cyl(0.36 * s, 0.3 * s, 0.08 * s, 10, x, top, z, 0, 0, 0, col, MAT.STONE);
  const fy = top + 0.2 * s;
  b.cyl(0.2 * s, 0.22 * s, 0.28 * s, 8, x, fy, z, 0, 0, 0, C.paper, MAT.PAPER, { glow: 1.2, jitter: 0.02 });
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + 0.4;
    b.box(0.08 * s, 0.3 * s, 0.08 * s, x + Math.cos(a) * 0.21 * s, fy, z + Math.sin(a) * 0.21 * s, 0, -a, 0, col, MAT.STONE);
  }
  const kasa = new THREE.ConeGeometry(0.78 * s, 0.3 * s, b.hi ? 8 : 6, 1);
  const kp = kasa.attributes.position;
  for (let i = 0; i < kp.count; i++) if (kp.getY(i) < 0) kp.setY(i, kp.getY(i) + 0.04 * s * Math.sin(i * 1.7));
  kasa.translate(x, fy + 0.3 * s, z);
  kasa.deleteAttribute('normal');
  b.geo(kasa, col, MAT.STONE);
  b.cyl(0.76 * s, 0.7 * s, 0.07 * s, b.hi ? 8 : 6, x, fy + 0.13 * s, z, 0, 0, 0, col, MAT.STONE);
  const hoju = new THREE.SphereGeometry(0.08 * s, 8, 6);
  hoju.translate(x, fy + 0.5 * s, z);
  b.geo(hoju, col, MAT.STONE);
  return [x, fy, z];
}

/** Paper chochin hanging at (x, y, z); returns its centre. */
export function chochin(b, x, y, z, s = 1, col = C.paper) {
  const prof = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    prof.push(new THREE.Vector2(0.15 * s * Math.sin(Math.PI * (0.12 + 0.76 * t)), (-0.21 + t * 0.42) * s));
  }
  const g = new THREE.LatheGeometry(prof, b.hi ? 12 : 7);
  g.translate(x, y, z);
  b.geo(g, col, MAT.PAPER, { glow: 1.3, sway: 0.25, jitter: 0.03 });
  b.cyl(0.07 * s, 0.07 * s, 0.04 * s, 8, x, y + 0.22 * s, z, 0, 0, 0, C.black, MAT.WOOD, { sway: 0.25 });
  b.cyl(0.07 * s, 0.07 * s, 0.04 * s, 8, x, y - 0.22 * s, z, 0, 0, 0, C.black, MAT.WOOD, { sway: 0.25 });
  b.cyl(0.005, 0.005, 0.16 * s, 3, x, y + 0.3 * s, z, 0, 0, 0, C.black, MAT.WOOD, { sway: 0.1 });
  return [x, y, z];
}

/** Glass wind chime (furin) with a paper strip, hanging at p. */
export function furin(b, x, y, z) {
  if (!b.hi) return;
  const g = new THREE.SphereGeometry(0.045, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.55);
  g.translate(x, y, z);
  b.geo(g, L(0.75, 0.88, 0.92), MAT.GLAZE, { sway: 0.35, glow: 0.15 });
  b.cyl(0.002, 0.002, 0.08, 3, x, y - 0.04, z, 0, 0, 0, C.black, MAT.WOOD, { sway: 0.5 });
  b.box(0.035, 0.12, 0.003, x, y - 0.14, z, 0, b.R() * 3, 0, b.R() < 0.5 ? C.clothRed : L(0.4, 0.6, 0.85), MAT.PAPER, { sway: 1 });
}

/** Stone jizo with a red bib and cap. */
export function jizo(b, x, y, z, s = 1, yaw = 0) {
  const prof = [[0, 0], [0.13, 0], [0.14, 0.08], [0.13, 0.3], [0.1, 0.42], [0.06, 0.46], [0, 0.47]].map(([r, h]) => new THREE.Vector2(r * s, h * s));
  const body = new THREE.LatheGeometry(prof, b.hi ? 12 : 7);
  body.translate(x, y, z);
  b.geo(body, C.stoneWarm, MAT.STONE);
  const head = new THREE.SphereGeometry(0.085 * s, b.hi ? 12 : 7, b.hi ? 9 : 5);
  head.scale(1, 1.1, 1);
  head.translate(x, y + 0.55 * s, z);
  b.geo(head, C.stoneWarm, MAT.STONE);
  const bib = new THREE.ConeGeometry(0.15 * s, 0.16 * s, b.hi ? 12 : 7, 1, true, yaw - Math.PI / 2 - 1.3, 2.6);
  bib.translate(x, y + 0.38 * s, z);
  b.geo(bib, C.clothRed, MAT.CLOTH, { sway: 0.05 });
  const cap = new THREE.SphereGeometry(0.092 * s, b.hi ? 10 : 6, 4, 0, Math.PI * 2, 0, Math.PI / 2);
  cap.translate(x, y + 0.58 * s, z);
  b.geo(cap, C.clothRed, MAT.CLOTH);
}

/** Gabled roof: ridge along z from z0 to z1 at height yR over eaves at yE, half depth hd (x). */
export function gable(b, cx, z0, z1, yE, yR, hd, col, mat, thick = 0.08, over = 0.35) {
  const len = z1 - z0 + over * 2;
  const run = hd + over, ang = Math.atan2(yR - yE, hd);
  const sl = run / Math.cos(ang);
  for (const sd of [-1, 1]) {
    b.box(sl + 0.02, thick, len, cx + sd * run / 2, yR - (run / 2) * Math.tan(ang), (z0 + z1) / 2, 0, 0, -sd * ang, col, mat);
  }
  b.box(0.16, 0.14, len, cx, yR + 0.03, (z0 + z1) / 2, 0, 0, 0, col, mat);
  return ang;
}
