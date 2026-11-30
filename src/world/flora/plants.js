// Small plants: grass tufts, reeds, cattails and rushes, ferns, wildflowers,
// lily pads and water lilies. Each builder returns { geo, tris }.
import * as THREE from 'three';
import { GeoBuilder, tube, card, frameFor } from './geom.js';
import { T, BAND, tileUV, subUV, mulberry } from './atlas.js';
import { P, M } from './atlasPetals.js';

const UP = new THREE.Vector3(0, 1, 0);
const _u = new THREE.Vector3(), _v = new THREE.Vector3(), _t = new THREE.Vector3();
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const STEM_U = 1 / 1.2;

/**
 * Strap leaf / stem ribbon mapped on a band (u along the length, v across).
 * pts: Vector3[], width per point (half width), side: unit vector across.
 */
export function strap(b, pts, widths, side, band, windAt, normalBias = 0.6) {
  let along = 0, prev = -1;
  for (let k = 0; k < pts.length; k++) {
    if (k) along += pts[k].distanceTo(pts[k - 1]);
    const t = k / (pts.length - 1);
    _t.subVectors(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)]).normalize();
    const n = _u.crossVectors(side, _t).normalize().lerp(UP, normalBias).normalize();
    b.wind = windAt(t, pts[k]);
    const p = pts[k], w = widths[k];
    const i0 = b.v(p.x - side.x * w, p.y - side.y * w, p.z - side.z * w, n.x, n.y, n.z, along * STEM_U, band[0]);
    b.v(p.x + side.x * w, p.y + side.y * w, p.z + side.z * w, n.x, n.y, n.z, along * STEM_U, band[1]);
    if (prev >= 0) b.quad(prev, prev + 1, i0 + 1, i0);
    prev = i0;
  }
}

/** Curved tapering ribbon textured with a tile region (u across, v base->tip). */
export function blade(b, pts, widths, side, uvr, windAt, normalBias = 0.5) {
  const [u0, v0, u1, v1] = uvr;
  let prev = -1;
  for (let k = 0; k < pts.length; k++) {
    const t = k / (pts.length - 1);
    _t.subVectors(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)]).normalize();
    const n = _u.crossVectors(side, _t).normalize().lerp(UP, normalBias).normalize();
    b.wind = windAt(t, pts[k]);
    const p = pts[k], w = widths[k], vv = v1 + (v0 - v1) * t;
    const i0 = b.v(p.x - side.x * w, p.y - side.y * w, p.z - side.z * w, n.x, n.y, n.z, u0, vv);
    b.v(p.x + side.x * w, p.y + side.y * w, p.z + side.z * w, n.x, n.y, n.z, u1, vv);
    if (prev >= 0) b.quad(prev, prev + 1, i0 + 1, i0);
    prev = i0;
  }
}

/** Arching curve: rises along dir with elevation, droops by gravity. */
export function arc(base, az, elev, len, droop, n) {
  const pts = [];
  const d = V(Math.cos(az) * Math.cos(elev), Math.sin(elev), Math.sin(az) * Math.cos(elev));
  const p = base.clone();
  pts.push(p.clone());
  for (let k = 1; k <= n; k++) {
    d.y -= droop / n; d.normalize();
    p.addScaledVector(d, len / n);
    pts.push(p.clone());
  }
  return pts;
}
export const bendW = (y, H) => (Math.max(0, y) / H) ** 2 * H;

/* ------------------------------------------------------------------ */
/* grass                                                               */
/* ------------------------------------------------------------------ */
export function grassTuft(tall) {
  const b = new GeoBuilder();
  const H = tall ? 0.95 : 0.5, W = tall ? 0.42 : 0.4;
  const uv = tileUV(T.GRASS, tall ? 0.5 : 0, 0, tall ? 1 : 0.5, 1);
  const [u0, v0, u1, v1] = uv;
  for (let c = 0; c < 3; c++) {
    const a = (c / 3) * Math.PI + 0.3 * c;
    const sx = Math.cos(a), sz = Math.sin(a);
    const lean = 0.08 * (c - 1);
    const rows = [];
    for (let k = 0; k <= 2; k++) {
      const t = k / 2, y = H * t - 0.12 * (1 - t); // base row sinks into the ground on slopes
      const off = lean * t * t * H;
      const n = V(-sz * 0.35, 1, sx * 0.35).normalize();
      b.col = [0.68 + 0.4 * t, 0.68 + 0.4 * t, 0.66 + 0.36 * t];
      b.wind = [bendW(y, H), 0, 0.25 * t, c * 1.7];
      b.tint = 1;
      const vv = v1 + (v0 - v1) * t;
      const i0 = b.v(-sx * W * (1 + 0.15 * t) + off * sz, y, -sz * W * (1 + 0.15 * t) - off * sx, n.x, n.y, n.z, u0, vv);
      b.v(sx * W * (1 + 0.15 * t) + off * sz, y, sz * W * (1 + 0.15 * t) - off * sx, n.x, n.y, n.z, u1, vv);
      rows.push(i0);
    }
    b.quad(rows[0], rows[0] + 1, rows[1] + 1, rows[1]);
    b.quad(rows[1], rows[1] + 1, rows[2] + 1, rows[2]);
  }
  return { geo: b.build(), tris: b.triangles };
}

/* ------------------------------------------------------------------ */
/* reeds, cattails, rushes                                             */
/* ------------------------------------------------------------------ */
export function reedClump(seed) {
  const rnd = mulberry(seed);
  const b = new GeoBuilder();
  const plume = subUV(T.PETALS, P.PLUME);
  for (let i = 0; i < 6; i++) {
    const a = rnd() * 6.283, r = rnd() * 0.3;
    const base = V(Math.cos(a) * r, -0.3, Math.sin(a) * r);
    const H = 1.7 + rnd() * 0.9;
    const lean = (rnd() - 0.5) * 0.25 + 0.06;
    const az = rnd() * 6.283;
    const pts = [0, 1, 2, 3].map((k) => {
      const t = k / 3;
      return V(base.x + Math.cos(az) * lean * t * t * H, base.y + H * t, base.z + Math.sin(az) * lean * t * t * H);
    });
    const side = V(-Math.sin(az + 1.2), 0, Math.cos(az + 1.2));
    const ph = rnd() * 6.283;
    b.col = [0.85 + rnd() * 0.2, 0.85 + rnd() * 0.15, 0.7]; b.tint = 1;
    strap(b, pts, [0.012, 0.01, 0.008, 0.005], side, BAND.STEM, (t, p) => [bendW(p.y, H), 0, 0, ph], 0.3);
    // two strap leaves off the stem
    for (let l = 0; l < 2; l++) {
      const t = 0.3 + l * 0.3 + rnd() * 0.1;
      const lp = pts[0].clone().lerp(pts[3], t);
      const la = rnd() * 6.283;
      const lpts = arc(lp, la, 0.5 + rnd() * 0.5, 0.55 + rnd() * 0.35, 1.0, 3);
      const ls = V(-Math.sin(la), 0, Math.cos(la));
      b.col = [0.8 + rnd() * 0.2, 0.85, 0.65];
      strap(b, lpts, [0.004, 0.022, 0.016, 0.002], ls, BAND.STEM,
        (tt, p) => [bendW(p.y, H), tt * 0.3, 0.3 + tt * 0.7, ph + l], 0.5);
    }
    if (i % 3 === 0) { // feathery plume
      const top = pts[3];
      const s = 0.32 + rnd() * 0.12;
      b.col = [1, 0.95, 0.9];
      const ax = V(Math.cos(az + 1.5) * s * 0.35, 0, Math.sin(az + 1.5) * s * 0.35);
      const ay = V(Math.cos(az) * 0.18, 1, Math.sin(az) * 0.18).normalize().multiplyScalar(s);
      card(b, top.clone().addScaledVector(ay, -0.2), ax, ay, plume, V(0, 1, 0),
        [bendW(top.y, H), 0.05, 0.3, ph], [bendW(top.y, H), 0.12, 1, ph]);
    }
  }
  return { geo: b.build(), tris: b.triangles };
}

export function cattailClump(seed) {
  const rnd = mulberry(seed);
  const b = new GeoBuilder();
  const head = subUV(T.PETALS, P.CATTAIL);
  const rush = subUV(T.MISC, M.RUSH);
  // sword leaves
  for (let i = 0; i < 7; i++) {
    const a = rnd() * 6.283, r = rnd() * 0.18;
    const base = V(Math.cos(a) * r, -0.3, Math.sin(a) * r);
    const H = 1.3 + rnd() * 0.7;
    const pts = arc(base, a, 1.35 + rnd() * 0.15, H, 0.5 + rnd() * 0.4, 3);
    const side = V(-Math.sin(a), 0, Math.cos(a));
    b.col = [0.7 + rnd() * 0.2, 0.82, 0.6]; b.tint = 1;
    const ph = rnd() * 6;
    strap(b, pts, [0.018, 0.02, 0.014, 0.002], side, BAND.STEM, (t, p) => [bendW(p.y, H), t * 0.15, t * 0.5, ph], 0.4);
  }
  // cattails
  for (let i = 0; i < 3; i++) {
    const a = rnd() * 6.283, r = rnd() * 0.2;
    const H = 1.4 + rnd() * 0.6;
    const base = V(Math.cos(a) * r, -0.3, Math.sin(a) * r);
    const top = V(base.x + (rnd() - 0.5) * 0.1, H, base.z + (rnd() - 0.5) * 0.1);
    const side = V(1, 0, 0).applyAxisAngle(UP, rnd() * 6);
    const ph = rnd() * 6;
    b.col = [0.75, 0.85, 0.6]; b.tint = 0.3;
    strap(b, [base, base.clone().lerp(top, 0.5), top], [0.006, 0.005, 0.004], side, BAND.STEM, (t, p) => [bendW(p.y, H), 0, 0, ph], 0.2);
    // head: short cylinder with the velvet texture
    const h0 = top.clone().setY(H - 0.32), h1 = top.clone().setY(H - 0.06);
    b.col = [1, 1, 1]; b.tint = 0;
    const ring = (y0, ys) => [V(h0.x, y0, h0.z), V(h0.x, ys, h0.z)];
    const pts = ring(h0.y, h1.y);
    const [u0, v0, u1, v1] = head;
    const rows = [];
    for (let k = 0; k < 2; k++) {
      const row = b.vc;
      for (let s = 0; s <= 6; s++) {
        const ang = (s / 6) * 6.283, ca = Math.cos(ang), sa = Math.sin(ang);
        const rr = k === 0 ? 0.024 : 0.02;
        b.wind = [bendW(pts[k].y, H), 0, 0, ph];
        b.v(pts[k].x + ca * rr, pts[k].y, pts[k].z + sa * rr, ca, 0.2, sa, u0 + (u1 - u0) * (s / 6), k ? v0 : v1);
      }
      rows.push(row);
    }
    for (let s = 0; s < 6; s++) b.quad(rows[0] + s, rows[0] + s + 1, rows[1] + s + 1, rows[1] + s);
    // spike above the head
    b.col = [0.7, 0.6, 0.45];
    strap(b, [h1, V(h1.x, H + 0.14, h1.z)], [0.003, 0.001], side, BAND.STEM, (t, p) => [bendW(p.y, H), 0, 0, ph], 0.2);
  }
  // rush fill: crossed cards
  for (let c = 0; c < 3; c++) {
    const a = (c / 3) * Math.PI + rnd();
    const ax = V(Math.cos(a) * 0.4, 0, Math.sin(a) * 0.4), ay = V(0, 1.05, 0);
    b.col = [0.9, 0.95, 0.85]; b.tint = 1;
    card(b, V(0, -0.2, 0), ax, ay, rush, V(-Math.sin(a) * 0.3, 1, Math.cos(a) * 0.3).normalize(),
      [0, 0, 0, c], [0.6, 0, 0.3, c]);
  }
  return { geo: b.build(), tris: b.triangles };
}

/* ------------------------------------------------------------------ */
/* ferns                                                               */
/* ------------------------------------------------------------------ */
export function fernClump(seed) {
  const rnd = mulberry(seed);
  const b = new GeoBuilder();
  const uv = tileUV(T.FERN);
  const n = 11;
  for (let i = 0; i < n; i++) {
    const az = (i / n) * 6.283 + rnd() * 0.5;
    const len = 0.75 + rnd() * 0.55;
    const pts = arc(V(0, 0, 0), az, 0.85 + rnd() * 0.35, len, 1.6 + rnd() * 0.6, 5);
    const side = V(-Math.sin(az), 0, Math.cos(az));
    const widths = pts.map((_, k) => 0.2 * Math.sin(Math.min(1, (k / 5) * 1.1 + 0.15) * Math.PI) + 0.03);
    const ph = rnd() * 6;
    b.col = [0.9 + rnd() * 0.25, 0.95 + rnd() * 0.15, 0.85]; b.tint = 1;
    blade(b, pts, widths, side, uv, (t, p) => [bendW(p.y, 0.8) * 0.5, t * 0.3, 0.2 + t * 0.8, ph], 0.7);
  }
  return { geo: b.build(), tris: b.triangles };
}

/* ------------------------------------------------------------------ */
/* wildflowers                                                          */
/* ------------------------------------------------------------------ */
/** Cup-shaped flower head (6-tri fan) textured with a top-view sub tile. */
export function head(b, c, dir, r, cup, uvr, wind, rot = 0, segs = 6) {
  frameFor(dir, null, _u, _v);
  const [u0, v0, u1, v1] = uvr;
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, hu = (u1 - u0) / 2, hv = (v1 - v0) / 2;
  b.wind = wind;
  const ci = b.v(c.x - dir.x * cup, c.y - dir.y * cup, c.z - dir.z * cup, dir.x, dir.y, dir.z, cu, cv);
  for (let s = 0; s <= segs; s++) {
    const a = (s / segs) * 6.283 + rot;
    const ca = Math.cos(a), sa = Math.sin(a);
    const px = c.x + (_u.x * ca + _v.x * sa) * r, py = c.y + (_u.y * ca + _v.y * sa) * r, pz = c.z + (_u.z * ca + _v.z * sa) * r;
    const nx = dir.x + (_u.x * ca + _v.x * sa) * 0.35, ny = dir.y + (_u.y * ca + _v.y * sa) * 0.35, nz = dir.z + (_u.z * ca + _v.z * sa) * 0.35;
    b.wind = [wind[0], wind[1], wind[2] * 1.3, wind[3]];
    b.v(px, py, pz, nx, ny, nz, cu + Math.cos(a - rot) * hu * 0.98, cv + Math.sin(a - rot) * hv * 0.98);
    if (s) b.tri(ci, ci + s, ci + s + 1);
  }
}

function stem(b, base, top, bow, H, ph, sides = 3, r = 0.0035) {
  const mid = base.clone().lerp(top, 0.5).add(bow);
  const pts = [base, base.clone().lerp(mid, 0.8), top];
  b.col = [0.75, 0.85, 0.62]; b.tint = 0;
  // flat strap stem (two quads): thin stems do not need volume, and this halves their cost
  _t.subVectors(top, base).normalize();
  const side = V(-_t.z, 0, _t.x);
  if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
  side.normalize().applyAxisAngle(_t, (ph % 1.5) - 0.75);
  strap(b, pts, [r * 1.3, r * 1.15, r * 0.9], side, BAND.STEM, (t, p) => [bendW(p.y, H), 0, 0, ph], 0.3);
}

function rosette(b, rnd, size) {
  const uv = subUV(T.MISC, M.ROSETTE);
  for (let c = 0; c < 2; c++) {
    const a = c * 1.57 + rnd();
    b.col = [0.85 + rnd() * 0.2, 0.9, 0.8]; b.tint = 0;
    card(b, V(0, -0.03, 0), V(Math.cos(a) * size * 0.5, 0, Math.sin(a) * size * 0.5), V(0, size * 0.6, 0), uv,
      V(0, 1, 0), [0, 0, 0, a], [size * 0.2, 0, 0.3, a]);
  }
}

/** Generic clump of headed flowers (daisy, cosmos, buttercup, poppy). */
function headClump(seed, o) {
  const rnd = mulberry(seed);
  const b = new GeoBuilder();
  const headUV = subUV(T.PETALS, o.head), discUV = o.disc != null ? subUV(T.PETALS, o.disc) : null;
  if (o.rosette) rosette(b, rnd, o.rosette);
  const n = o.count[0] + Math.floor(rnd() * (o.count[1] - o.count[0] + 1));
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.283, rr = Math.sqrt(rnd()) * o.spread;
    const base = V(Math.cos(a) * rr * 0.3, -0.02, Math.sin(a) * rr * 0.3);
    const H = o.height[0] + rnd() * (o.height[1] - o.height[0]);
    const top = V(Math.cos(a) * rr, H, Math.sin(a) * rr);
    const ph = rnd() * 6.283;
    stem(b, base, top, V((rnd() - 0.5) * 0.06, 0, (rnd() - 0.5) * 0.06), H, ph);
    if (o.feather) { // finely cut leaves up the stem
      const fuv = subUV(T.PETALS, P.FEATHER);
      for (let k = 0; k < 2; k++) {
        const t = 0.3 + k * 0.3, p = base.clone().lerp(top, t), la = rnd() * 6.283;
        b.col = [0.9, 1, 0.85]; b.tint = 0;
        card(b, p, V(Math.cos(la + 1.5) * 0.06, 0, Math.sin(la + 1.5) * 0.06), V(Math.cos(la) * 0.14, 0.1, Math.sin(la) * 0.14),
          fuv, V(0, 1, 0), [bendW(p.y, H), 0, 0.3, ph], [bendW(p.y, H), 0.03, 1, ph]);
      }
    }
    const nod = o.nod ?? 0.35;
    const dir = V((rnd() - 0.5) * nod * 2, 1, (rnd() - 0.5) * nod * 2).normalize();
    const r = o.radius * (0.8 + rnd() * 0.4);
    b.col = [1, 1, 1]; b.tint = 1;
    const w = [bendW(H, H), 0.04, 0.35, ph];
    if (o.bud && rnd() < o.bud) { // nodding bud instead of a flower
      const buv = subUV(T.PETALS, P.BUD);
      b.tint = 0;
      card(b, top, V(r * 0.4, 0, 0), V(0, -r * 1.2, 0.2 * r), buv, V(0, 1, 0), w, w, 0, true);
      continue;
    }
    head(b, top, dir, r, r * o.cup, headUV, w, rnd() * 6.283);
    if (discUV) {
      b.tint = 0; b.col = [1, 1, 1];
      head(b, top.clone().addScaledVector(dir, r * 0.06), dir, r * o.discR, r * 0.05, discUV, w, rnd() * 6.283, 4);
    }
  }
  return { geo: b.build(), tris: b.triangles };
}

export const daisy = (seed) => headClump(seed, { head: P.RAY, disc: P.DISC, discR: 0.3, count: [5, 8], spread: 0.26,
  height: [0.28, 0.5], radius: 0.044, cup: 0.12, rosette: 0.3 });
export const cosmos = (seed) => headClump(seed, { head: P.COSMOS, disc: P.DISC, discR: 0.22, count: [3, 5], spread: 0.3,
  height: [0.7, 1.1], radius: 0.064, cup: 0.1, feather: true, nod: 0.5, bud: 0.12 });
export const buttercup = (seed) => headClump(seed, { head: P.ROUND, disc: null, count: [7, 10], spread: 0.28,
  height: [0.22, 0.45], radius: 0.024, cup: 0.45, rosette: 0.22, bud: 0.1 });
export const poppy = (seed) => headClump(seed, { head: P.POPPY, disc: P.POPPY_EYE, discR: 0.24, count: [4, 6], spread: 0.28,
  height: [0.4, 0.65], radius: 0.058, cup: 0.45, rosette: 0.28, bud: 0.22, nod: 0.4 });

export function lavender(seed) {
  const rnd = mulberry(seed);
  const b = new GeoBuilder();
  const uv = subUV(T.PETALS, P.LAVENDER);
  const rush = subUV(T.MISC, M.RUSH);
  // grey-green foliage mound
  for (let c = 0; c < 2; c++) {
    const a = c * 1.57 + rnd();
    b.col = [0.75, 0.85, 0.8]; b.tint = 0;
    card(b, V(0, -0.03, 0), V(Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2), V(0, 0.32, 0), rush, V(0, 1, 0), [0, 0, 0, a], [0.1, 0, 0.3, a]);
  }
  const n = 9 + Math.floor(rnd() * 6);
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.283, rr = 0.05 + rnd() * 0.2;
    const H = 0.45 + rnd() * 0.25;
    const base = V(Math.cos(a) * 0.04, 0, Math.sin(a) * 0.04);
    const top = V(Math.cos(a) * rr, H, Math.sin(a) * rr);
    const ph = rnd() * 6;
    stem(b, base, top, V(0, 0, 0), H, ph, 3, 0.0025);
    const dir = top.clone().sub(base).normalize();
    const s = 0.11 + rnd() * 0.05;
    b.col = [1, 1, 1]; b.tint = 1;
    for (let c = 0; c < 2; c++) {
      const ca = a + c * 1.57;
      const ax = V(Math.cos(ca) * 0.018, 0, Math.sin(ca) * 0.018);
      card(b, top.clone().addScaledVector(dir, -s * 0.55), ax, dir.clone().multiplyScalar(s), uv, V(0, 1, 0).lerp(V(Math.cos(ca), 0, Math.sin(ca)), 0.3),
        [bendW(H * 0.85, H), 0.02, 0.3, ph], [bendW(H * 1.1, H), 0.04, 0.6, ph]);
    }
  }
  return { geo: b.build(), tris: b.triangles };
}

export function iris(seed) {
  const rnd = mulberry(seed);
  const b = new GeoBuilder();
  const fall = subUV(T.PETALS, P.IRIS_FALL), std = subUV(T.PETALS, P.IRIS_STD);
  for (let i = 0; i < 9; i++) { // sword leaves, fanned
    const a = (rnd() - 0.5) * 1.2 + (i % 2) * Math.PI;
    const H = 0.6 + rnd() * 0.45;
    const pts = arc(V((rnd() - 0.5) * 0.08, -0.05, (rnd() - 0.5) * 0.08), a, 1.3 + rnd() * 0.2, H, 0.35 + rnd() * 0.5, 3);
    const side = V(-Math.sin(a), 0, Math.cos(a));
    b.col = [0.8 + rnd() * 0.15, 0.9, 0.7]; b.tint = 0;
    const ph = rnd() * 6;
    strap(b, pts, [0.012, 0.016, 0.012, 0.001], side, BAND.STEM, (t, p) => [bendW(p.y, H), 0, t * 0.4, ph], 0.45);
  }
  const nf = 2 + Math.floor(rnd() * 2);
  const dir = new THREE.Vector3(), ax = new THREE.Vector3(), ay = new THREE.Vector3();
  for (let f = 0; f < nf; f++) {
    const H = 0.75 + rnd() * 0.3;
    const top = V((rnd() - 0.5) * 0.2, H, (rnd() - 0.5) * 0.2);
    const ph = rnd() * 6;
    stem(b, V(0, -0.05, 0), top, V(0, 0, 0), H, ph, 3, 0.004);
    const w0 = [bendW(H, H), 0.03, 0.2, ph], w1 = [bendW(H, H), 0.06, 0.8, ph];
    const rot = rnd() * 6.283;
    b.col = [1, 1, 1]; b.tint = 1;
    for (let p = 0; p < 3; p++) {
      const a = rot + (p / 3) * 6.283;
      // fall: out and down
      dir.set(Math.cos(a), -0.35, Math.sin(a)).normalize();
      ay.copy(dir).multiplyScalar(0.115);
      ax.set(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(0.046);
      card(b, top, ax, ay, fall, V(0, 1, 0).addScaledVector(dir, 0.3).normalize(), w0, w1, 0.012);
      // standard: up and out, between the falls
      const a2 = a + 1.047;
      dir.set(Math.cos(a2) * 0.5, 1, Math.sin(a2) * 0.5).normalize();
      ay.copy(dir).multiplyScalar(0.085);
      ax.set(-Math.sin(a2), 0, Math.cos(a2)).multiplyScalar(0.026);
      card(b, top, ax, ay, std, V(Math.cos(a2), 0.4, Math.sin(a2)).normalize(), w0, w1, 0.006);
    }
  }
  return { geo: b.build(), tris: b.triangles };
}

/* ------------------------------------------------------------------ */
/* water plants                                                         */
/* ------------------------------------------------------------------ */
export function lilyPads(seed) {
  const rnd = mulberry(seed);
  const b = new GeoBuilder();
  const [u0, v0, u1, v1] = subUV(T.MISC, M.PAD);
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, hu = (u1 - u0) / 2, hv = (v1 - v0) / 2;
  const n = 4 + Math.floor(rnd() * 4);
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.283, rr = i === 0 ? 0 : 0.2 + rnd() * 0.55;
    const cx = Math.cos(a) * rr, cz = Math.sin(a) * rr;
    const R = 0.1 + rnd() * 0.12;
    const rot = rnd() * 6.283;
    const young = rnd() < 0.2;
    b.col = young ? [1.1, 0.75, 0.6] : [0.85 + rnd() * 0.3, 0.9 + rnd() * 0.2, 0.8 + rnd() * 0.2];
    b.tint = 1; b.wind = [0, 0, 0, 0];
    const y = 0.015 + i * 0.002;
    const ci = b.v(cx, y, cz, 0, 1, 0, cu, cv);
    const segs = 12;
    for (let s = 0; s <= segs; s++) {
      const t = (s / segs) * 6.283;
      const ex = Math.cos(t + rot), ez = Math.sin(t + rot);
      b.v(cx + ex * R, y + 0.008 + R * 0.03, cz + ez * R, ex * 0.08, 1, ez * 0.08, cu + Math.cos(t) * hu, cv + Math.sin(t) * hv);
      if (s) b.tri(ci, ci + s + 1, ci + s);
    }
  }
  return { geo: b.build(), tris: b.triangles };
}

export function waterLily(seed) {
  const rnd = mulberry(seed);
  const b = new GeoBuilder();
  const pet = subUV(T.PETALS, P.LILY), sep = subUV(T.PETALS, P.SEPAL), stam = subUV(T.PETALS, P.STAMENS);
  const c = V(0, 0.03, 0);
  const rings = [[4, 0.1, 0.12, 0, sep], [8, 0.095, 0.3, 0.4, pet], [8, 0.08, 0.75, 0, pet], [6, 0.06, 1.15, 0.3, pet]];
  const ax = new THREE.Vector3(), ay = new THREE.Vector3();
  const ph = rnd() * 6;
  for (const [n, len, elev, off, uv] of rings) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + off + rnd() * 0.15;
      const d = V(Math.cos(a) * Math.cos(elev), Math.sin(elev), Math.sin(a) * Math.cos(elev));
      ay.copy(d).multiplyScalar(len * (0.9 + rnd() * 0.2));
      ax.set(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(len * (uv === sep ? 0.22 : 0.2));
      b.col = [1, 1, 1]; b.tint = uv === sep ? 0 : 1;
      card(b, c, ax, ay, uv, V(0, 1, 0).addScaledVector(d, 0.3).normalize(), [0, 0, 0.05, ph], [0, 0, 0.15, ph], len * 0.12);
    }
  }
  b.tint = 0;
  head(b, V(0, 0.05, 0), V(0, 1, 0), 0.032, 0.01, stam, [0, 0, 0, 0]);
  return { geo: b.build(), tris: b.triangles };
}
