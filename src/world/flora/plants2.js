// Woodland floor and water plants: hostas, moss cushions, lotus leaves, and fallen
// logs with moss, bracket fungi and a few mushrooms. Each builder returns { geo, tris }.
import * as THREE from 'three';
import { GeoBuilder, tube, card } from './geom.js';
import { T, BAND, tileUV, subUV, mulberry } from './atlas.js';
import { F } from './atlasGround.js';
import { blade, arc, strap, head, bendW } from './plants.js';

const UP = new THREE.Vector3(0, 1, 0);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Hosta: a rosette of broad ribbed leaves arching out of the ground. */
export function hosta(seed) {
  const rnd = mulberry(seed);
  const b = new GeoBuilder();
  const n = 10 + Math.floor(rnd() * 4);
  for (let i = 0; i < n; i++) {
    const az = (i / n) * 6.283 + rnd() * 0.4;
    const variegated = rnd() < 0.35;
    const uv = tileUV(T.HOSTA, variegated ? 0.5 : 0, 0, variegated ? 1 : 0.5, 1);
    const len = 0.38 + rnd() * 0.2;
    const pts = arc(V(Math.cos(az) * 0.04, 0.02, Math.sin(az) * 0.04), az, 0.95 + rnd() * 0.35, len, 1.3 + rnd() * 0.5, 5);
    const side = V(-Math.sin(az), 0, Math.cos(az));
    const widths = pts.map((_, k) => { const t = k / 5; return 0.13 * Math.sin(Math.min(1, t * 1.05 + 0.05) * Math.PI) ** 0.7 + 0.004; });
    const ph = rnd() * 6;
    b.col = [0.85 + rnd() * 0.2, 0.92 + rnd() * 0.12, 0.88]; b.tint = 0.5;
    blade(b, pts, widths, side, uv, (t, p) => [bendW(p.y, 0.5) * 0.3, t * 0.12, 0.08 + t * 0.4, ph], 0.75);
  }
  return { geo: b.build(), tris: b.triangles };
}

/** Moss cushion: a few soft lumpy domes with the opaque moss texture mapped from above. */
export function mossCushion(seed) {
  const rnd = mulberry(seed);
  const b = new GeoBuilder();
  const [u0, v0, u1, v1] = tileUV(T.MOSS);
  const lumps = 2 + Math.floor(rnd() * 2);
  for (let l = 0; l < lumps; l++) {
    const cx = l ? (rnd() - 0.5) * 0.7 : 0, cz = l ? (rnd() - 0.5) * 0.7 : 0;
    const R = l ? 0.22 + rnd() * 0.18 : 0.4 + rnd() * 0.15, Hh = R * (0.32 + rnd() * 0.15);
    const rings = 3, segs = 10;
    const rowStart = [];
    for (let r = 0; r <= rings; r++) {
      const t = r / rings, el = t * Math.PI / 2;
      rowStart.push(b.vc);
      for (let s = 0; s <= (r === rings ? 0 : segs); s++) {
        const a = (s / segs) * 6.283;
        const wob = 1 + (Math.sin(a * 3 + l * 2) * 0.08 + (rnd() - 0.5) * 0.08) * (1 - t);
        const x = cx + Math.cos(a) * Math.cos(el) * R * wob, z = cz + Math.sin(a) * Math.cos(el) * R * wob;
        const y = Math.sin(el) * Hh - 0.04;
        const nx = Math.cos(a) * Math.cos(el) / R, ny = Math.sin(el) / Hh * 0.6 + 0.4, nz = Math.sin(a) * Math.cos(el) / R;
        const ao = 0.62 + 0.38 * t;
        b.col = [ao, ao, ao]; b.tint = 1; b.wind = [0, 0, 0, 0];
        b.v(x, y, z, nx * 0.25, ny, nz * 0.25, u0 + (u1 - u0) * (0.5 + x * 0.6), v0 + (v1 - v0) * (0.5 + z * 0.6));
      }
    }
    for (let r = 0; r < rings; r++) {
      const a0 = rowStart[r], a1 = rowStart[r + 1];
      for (let s = 0; s < segs; s++) {
        if (r === rings - 1) b.tri(a0 + s, a1, a0 + s + 1);
        else b.quad(a0 + s, a1 + s, a1 + s + 1, a0 + s + 1);
      }
    }
  }
  return { geo: b.build(), tris: b.triangles };
}

/** Lotus: big round leaves, some floating, some raised on stalks as shallow cups. */
export function lotusLeaves(seed) {
  const rnd = mulberry(seed);
  const b = new GeoBuilder();
  const [u0, v0, u1, v1] = tileUV(T.LOTUS);
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, hu = (u1 - u0) / 2, hv = (v1 - v0) / 2;
  const n = 5 + Math.floor(rnd() * 4);
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.283, rr = i === 0 ? 0 : 0.35 + rnd() * 0.9;
    const cx = Math.cos(a) * rr, cz = Math.sin(a) * rr;
    const raised = rnd() < 0.45;
    const R = (raised ? 0.24 : 0.2) + rnd() * 0.14;
    const y = raised ? 0.3 + rnd() * 0.6 : 0.012 + i * 0.002;
    const ph = rnd() * 6;
    const tilt = V((rnd() - 0.5) * 0.5, 1, (rnd() - 0.5) * 0.5).normalize();
    if (raised) {
      b.col = [0.7, 0.8, 0.6]; b.tint = 0.2;
      const top = V(cx, y, cz), base = V(cx * 0.4, -0.4, cz * 0.4);
      strap(b, [base, base.clone().lerp(top, 0.6).add(V(0.03, 0, 0)), top], [0.008, 0.007, 0.006], V(1, 0, 0).applyAxisAngle(UP, a),
        BAND.STEM, (t, p) => [Math.max(0, p.y) ** 2 * 0.8, 0, 0, ph], 0.2);
    }
    b.col = [0.85 + rnd() * 0.25, 0.9 + rnd() * 0.15, 0.85 + rnd() * 0.15]; b.tint = 1;
    const wC = raised ? [y * y * 0.8, 0.02, 0.05, ph] : [0, 0, 0, 0];
    b.wind = wC;
    const ci = b.v(cx, y - (raised ? R * 0.18 : 0), cz, 0, 1, 0, cu, cv);
    const segs = 14, rot = rnd() * 6.283;
    for (let s = 0; s <= segs; s++) {
      const t = (s / segs) * 6.283;
      const ex = Math.cos(t + rot), ez = Math.sin(t + rot);
      const lift = raised ? R * (0.05 + 0.06 * Math.sin(t * 3 + ph)) : 0.006 + R * 0.02;
      const tx = ex * R, tz = ez * R, ty = tx * (tilt.x / tilt.y) * 0.5 + tz * (tilt.z / tilt.y) * 0.5;
      b.wind = raised ? [y * y * 0.8, 0.04, 0.25, ph] : [0, 0, 0.02, ph];
      b.v(cx + tx, y + lift + (raised ? ty : 0), cz + tz, ex * 0.15, 1, ez * 0.15, cu + Math.cos(t) * hu, cv + Math.sin(t) * hv);
      if (s) b.tri(ci, ci + s + 1, ci + s);
    }
  }
  return { geo: b.build(), tris: b.triangles };
}

/** Fallen log lying along local +x, with a mossy back, bracket fungi and mushrooms nearby. */
export function fallenLog(seed) {
  const rnd = mulberry(seed);
  const b = new GeoBuilder();
  const L = 3.6 + rnd() * 1.6, r = 0.2 + rnd() * 0.08;
  const segs = 5, sides = 8;
  const pts = [], radii = [];
  for (let k = 0; k <= segs; k++) {
    const t = k / segs;
    pts.push(V(-L / 2 + L * t, r * 0.72 + Math.sin(t * 3.1) * 0.04, Math.sin(t * 2.3 + 1) * 0.12));
    radii.push(r * (1 - t * 0.25) * (1 + (rnd() - 0.5) * 0.06));
  }
  b.col = [0.62, 0.56, 0.5]; b.tint = 0.2; b.wind = [0, 0, 0, 0];
  tube(b, pts, radii, sides, BAND.BARK, 1 / 2.4, () => [0, 0, 0], rnd());
  // log ends: rings with a bark rim
  const end = subUV(T.FUNGI, F.LOG_END);
  for (const [k, sgn] of [[0, -1], [segs, 1]]) {
    const c = pts[k], rr = radii[k];
    const [eu0, ev0, eu1, ev1] = end;
    const cu = (eu0 + eu1) / 2, cv = (ev0 + ev1) / 2, hu = (eu1 - eu0) / 2, hv = (ev1 - ev0) / 2;
    b.col = [0.9, 0.85, 0.8]; b.tint = 0;
    const ci = b.v(c.x, c.y, c.z, sgn, 0, 0, cu, cv);
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * 6.283;
      b.v(c.x, c.y + Math.cos(a) * rr, c.z + Math.sin(a) * rr, sgn, 0, 0, cu + Math.cos(a) * hu, cv + Math.sin(a) * hv);
      if (s) { if (sgn > 0) b.tri(ci, ci + s, ci + s + 1); else b.tri(ci, ci + s + 1, ci + s); }
    }
  }
  // moss blanket over the top (ragged alpha patches, slightly proud of the bark)
  const [mu0, mv0, mu1, mv1] = subUV(T.FUNGI, F.MOSS_PATCH);
  const arcN = 5, span = 2.5;
  const rows = [];
  for (let k = 0; k <= segs; k++) {
    rows.push(b.vc);
    for (let s = 0; s <= arcN; s++) {
      const a = Math.PI / 2 + (s / arcN - 0.5) * span;
      const rr = radii[k] * 1.05 + 0.01;
      const ny = Math.sin(a), nz = Math.cos(a);
      b.col = [0.85, 0.95, 0.8]; b.tint = 1;
      b.v(pts[k].x, pts[k].y + ny * rr, pts[k].z + nz * rr, 0, ny, nz,
        mu0 + (mu1 - mu0) * (s / arcN), k % 2 ? mv1 : mv0);
    }
  }
  for (let k = 0; k < segs; k++) for (let s = 0; s < arcN; s++) b.quad(rows[k] + s, rows[k] + s + 1, rows[k + 1] + s + 1, rows[k + 1] + s);
  // bracket fungi: horizontal shelves on the sides
  const br = subUV(T.FUNGI, F.BRACKET);
  const nb = 4 + Math.floor(rnd() * 4);
  for (let i = 0; i < nb; i++) {
    const t = 0.15 + rnd() * 0.7, k = Math.min(segs - 1, Math.floor(t * segs));
    const p = pts[k].clone().lerp(pts[k + 1], t * segs - k);
    const side = rnd() < 0.5 ? -1 : 1, h = (rnd() - 0.3) * 0.5;
    const s = 0.1 + rnd() * 0.12;
    const rr = radii[k];
    const base = V(p.x, p.y + h * rr, p.z + side * Math.sqrt(Math.max(0, 1 - h * h)) * rr * 0.92);
    b.col = [1, 0.95, 0.9]; b.tint = 0.3;
    for (let j = 0; j < (rnd() < 0.5 ? 2 : 1); j++) {
      card(b, V(base.x + j * s * 0.6, base.y - j * s * 0.45, base.z), V(s * 0.6, 0, 0), V(0, 0, side * s), br, UP, [0, 0, 0, 0], [0, 0, 0, 0]);
    }
  }
  // short snapped branch stubs
  b.col = [0.6, 0.54, 0.48]; b.tint = 0.2;
  for (let i = 0; i < 2; i++) {
    const k = 1 + Math.floor(rnd() * (segs - 2));
    const a = rnd() * 3.1 - 0.2;
    const d = V(0.2 * (rnd() - 0.5), Math.sin(a), Math.cos(a)).normalize();
    const p0 = pts[k].clone().addScaledVector(d, radii[k] * 0.7);
    tube(b, [p0, p0.clone().addScaledVector(d, 0.25 + rnd() * 0.35)], [0.045, 0.025], 4, BAND.BARK, 1 / 2.4, () => [0, 0, 0]);
  }
  // mushrooms in the leaf litter beside the log
  const cap = subUV(T.FUNGI, F.CAP);
  for (let i = 0; i < 5; i++) {
    const x = -L / 2 + rnd() * L, z = (rnd() < 0.5 ? -1 : 1) * (r + 0.12 + rnd() * 0.35);
    const hgt = 0.05 + rnd() * 0.07, cr = 0.03 + rnd() * 0.04;
    b.col = [0.92, 0.88, 0.8]; b.tint = 0;
    strap(b, [V(x, -0.02, z), V(x, hgt, z)], [0.008, 0.006], V(1, 0, 0), BAND.STEM, () => [0, 0, 0, 0], 0.2);
    b.col = [1, 1, 1];
    head(b, V(x, hgt + 0.005, z), UP, cr, -cr * 0.5, cap, [0, 0, 0, 0], rnd() * 6, 6);
  }
  return { geo: b.build(), tris: b.triangles, length: L };
}
