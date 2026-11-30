// Lines of the hull. A flat-bottomed lapstrake river skiff in the spirit of a
// Japanese wasen: tall curved stem, flared bow, slab sides with a little
// convexity, a raked transom. Boat-local metres (+X starboard, +Y up, -Z bow).
//
// The side surface is parametrised by s (0 at the stem, 1 at the transom) and
// v (0 at the chine, 1 at the sheer). Values of v slightly below 0 extend the
// garboard under the chine to cover the bottom boards.
import * as THREE from 'three';

export const STEM_FOOT = { z: -1.80, y: -0.04 };
export const STEM_HEAD = { z: -2.23, y: 0.68 };
export const TRANSOM = { zBot: 1.90, zTop: 2.05, yBot: -0.075, yTop: 0.50 };
export const HALF_BEAM = 0.665;
export const HALF_CHINE = 0.47;
/** plank thickness */
export const T = 0.014;
/** strake boundaries in v (5 strakes per side) */
export const STRAKES = [-0.035, 0.2, 0.4, 0.6, 0.8, 1.0];
/** half lap width in v */
export const LAP = 0.022;

const lerp = (a, b, t) => a + (b - a) * t;

/** Stem curve: h 0 = forefoot, 1 = sheer at the stem; continues straight up above 1. */
export function stemPoint(h, out = new THREE.Vector3()) {
  const hz = Math.min(h, 1);
  const k = 1 - Math.pow(Math.max(0, 1 - hz), 1.7);
  const z = STEM_FOOT.z + (STEM_HEAD.z - STEM_FOOT.z) * k - (h > 1 ? (h - 1) * 0.05 : 0);
  const y = STEM_FOOT.y + (STEM_HEAD.y - STEM_FOOT.y) * h;
  return out.set(0, y, z);
}

export const chineY = (s) => lerp(STEM_FOOT.y, TRANSOM.yBot, s) - 0.092 * Math.sin(Math.PI * Math.pow(s, 0.75));
export const sheerY = (s) => lerp(STEM_HEAD.y, TRANSOM.yTop, s) - 0.2 * Math.sin(Math.PI * Math.pow(s, 0.7));

function plan(s, sm, pf, tr, pa) {
  if (s <= 0) return 0;
  if (s < sm) return 1 - Math.pow(1 - s / sm, pf);
  const b = Math.min(1, (s - sm) / (1 - sm));
  return 1 - (1 - tr) * Math.pow(b, pa);
}
export const sheerHalf = (s) => HALF_BEAM * plan(s, 0.56, 2.0, 0.74, 2.2);
export const chineHalf = (s) => HALF_CHINE * plan(s, 0.56, 2.7, 0.62, 2.0);
const shapeV = (v) => (v >= 1 ? 1 : v >= 0 ? 1 - Math.pow(1 - v, 1.22) : v * 1.22);

/** Base side surface point (starboard). */
export function sidePoint(s, v, out = new THREE.Vector3()) {
  const h = v;
  const zs = stemPoint(h, _t).z;
  const zt = lerp(TRANSOM.zBot, TRANSOM.zTop, v);
  const z = lerp(zs, zt, s);
  const y = lerp(chineY(s), sheerY(s), v);
  const c = chineHalf(s), w = sheerHalf(s);
  const x = c + (w - c) * shapeV(v);
  return out.set(Math.max(0, x), y, z);
}
const _t = new THREE.Vector3();
const _p0 = new THREE.Vector3(), _p1 = new THREE.Vector3(), _ds = new THREE.Vector3(), _dv = new THREE.Vector3();

/** Outward unit normal of the base side surface (starboard). */
export function sideNormal(s, v, out = new THREE.Vector3()) {
  const e = 1e-3;
  const s0 = Math.max(0.0005, s - e), s1 = Math.min(1, s + e);
  sidePoint(s1, v, _p1); sidePoint(s0, v, _p0); _ds.subVectors(_p1, _p0);
  sidePoint(Math.max(0.0005, s), v + e, _p1); sidePoint(Math.max(0.0005, s), v - e, _p0); _dv.subVectors(_p1, _p0);
  out.crossVectors(_ds, _dv).normalize();
  if (out.x < 0) out.negate();
  return out;
}

/** Longitudinal unit tangent (toward the stern). */
export function sideTangent(s, v, out = new THREE.Vector3()) {
  const e = 1e-3;
  sidePoint(Math.min(1, s + e), v, _p1); sidePoint(Math.max(0, s - e), v, _p0);
  return out.subVectors(_p1, _p0).normalize();
}

/** Offset of the outer plank face from the base surface for the strake containing v. */
export function strakeOffset(i, v) {
  const a = STRAKES[i] - (i > 0 ? LAP : 0), b = STRAKES[i + 1] + (i < STRAKES.length - 2 ? LAP : 0);
  const r0 = a + 2 * LAP, r1 = b - 2 * LAP;
  const ramp = THREE.MathUtils.clamp((r1 - v) / Math.max(1e-4, r1 - r0), 0, 1);
  return T * (1 + ramp);
}

/** Solve (s, v) for a point on the side at height y and longitudinal position z. */
export function solveSV(z, y) {
  let s = 0.5, v = 0.5;
  for (let k = 0; k < 24; k++) {
    const zs = stemPoint(v, _t).z, zt = lerp(TRANSOM.zBot, TRANSOM.zTop, v);
    s = THREE.MathUtils.clamp((z - zs) / (zt - zs), 0, 1);
    const yc = chineY(s), ys = sheerY(s);
    v = (y - yc) / (ys - yc);
  }
  return { s, v };
}

/** Inner half-width of the hull opening at height y and position z (approx). */
export function innerHalfAt(z, y) {
  const { s, v } = solveSV(z, y);
  return sidePoint(s, v, _t).x;
}

/** s at a given z on the chine (v = 0) */
export function sAtChineZ(z) {
  return THREE.MathUtils.clamp((z - STEM_FOOT.z) / (TRANSOM.zBot - STEM_FOOT.z), 0, 1);
}
