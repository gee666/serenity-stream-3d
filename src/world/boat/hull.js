// Static hull: lapstrake planking (outer and inner faces, lands, ends), bottom
// boards, keel and skeg, stem, transom, gunwale, rubbing strake, ribs, floor
// timbers, risers, thwarts, floorboards, breasthook, quarter knees, net post.
// Copper: rivets and roves along every land, nails, stem band, rowlock sockets.
import * as THREE from 'three';
import { GeomBuilder, framesFromUp, roundRect, addDome, circleProfile } from './builder.js';
import {
  sidePoint, sideNormal, sideTangent, strakeOffset, stemPoint, chineY, sheerY, chineHalf,
  innerHalfAt, STRAKES, LAP, T, TRANSOM,
} from './hullShape.js';
import { LEN, WID, stripV, endUV, STRIP } from './woodAtlas.js';

const V3 = () => new THREE.Vector3();
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

/** s samples, denser toward the bow. */
function sSamples(n) { const a = []; for (let i = 0; i <= n; i++) a.push(Math.pow(i / n, 1.18)); return a; }

/** Inside face offset that is visible at v (min over planks covering v). */
export function innerOffset(v) {
  let best = Infinity;
  for (let i = 0; i < STRAKES.length - 1; i++) {
    const a = STRAKES[i] - (i > 0 ? LAP : 0), b = STRAKES[i + 1] + (i < STRAKES.length - 2 ? LAP : 0);
    if (v >= a - 1e-4 && v <= b + 1e-4) best = Math.min(best, strakeOffset(i, v) - T);
  }
  return best === Infinity ? 0 : best;
}
function strakeOf(v) { for (let i = 0; i < STRAKES.length - 1; i++) if (v <= STRAKES[i + 1]) return i; return STRAKES.length - 2; }

export const THWARTS = [
  { z: -0.62, depth: 0.2 }, { z: 0.22, depth: 0.21 }, { z: 1.22, depth: 0.25 },
];
export const RISER_Y = 0.165;
export const THWART_TOP = 0.217;
export const floorTop = (s) => chineY(s) + 0.048 + 0.018;

export function buildHull(opts = {}) {
  const wood = new GeomBuilder();
  const metal = new GeomBuilder();
  const R = rng(9001);
  const SS = sSamples(opts.segments ?? 84);
  const p = V3(), n = V3(), q = V3(), t1 = V3();

  /* ------------------------------------------------ strakes (starboard) */
  const hullFrom = wood.count;
  const nStr = STRAKES.length - 1;
  for (let i = 0; i < nStr; i++) {
    const a = STRAKES[i] - (i > 0 ? LAP : 0), b = STRAKES[i + 1] + (i < nStr - 1 ? LAP : 0);
    const split = 0.3 + 0.4 * ((i * 0.37 + 0.21) % 1);
    const pieces = [[0, split], [split, 1]];
    for (let k = 0; k < 2; k++) {
      const [s0, s1] = pieces[k];
      const ss = [s0, ...SS.filter((s) => s > s0 + 1e-4 && s < s1 - 1e-4), s1];
      const vm = (a + b) / 2;
      const lens = [0];
      for (let m = 1; m < ss.length; m++) lens.push(lens[m - 1] + sidePoint(ss[m], vm, p).distanceTo(sidePoint(ss[m - 1], vm, q)));
      const stripO = STRIP.hull[(i * 2 + k * 5) % 10], stripI = STRIP.hull[(i * 2 + k * 5 + 3) % 10];
      const u0 = R(), u1 = R(), tone = 0.92 + R() * 0.16;
      const NV = 4;
      const vAt = (j) => a + (b - a) * (j / NV);
      // outer face
      wood.grid(ss.length - 1, NV, (ii, j, o) => {
        const s = ss[ii], v = vAt(j);
        sidePoint(s, v, o.p); sideNormal(s, v, o.n);
        o.p.addScaledVector(o.n, strakeOffset(i, v));
        o.u = u0 + lens[ii] / LEN; o.v = stripV(stripO, j / NV);
        const under = i < nStr - 1 ? 1 - 0.42 * sm(b - 2.2 * LAP, b, v) : 1;
        o.att = [1, tone, under];
      });
      // inner face
      wood.grid(ss.length - 1, NV, (ii, j, o) => {
        const s = ss[ii], v = vAt(j);
        sidePoint(s, v, o.p); sideNormal(s, v, o.n);
        o.p.addScaledVector(o.n, strakeOffset(i, v) - T);
        o.n.negate();
        o.u = u1 + lens[ii] / LEN; o.v = stripV(stripI, 1 - j / NV);
        const ao = (0.62 + 0.38 * sm(-0.1, 0.85, v)) * (1 - 0.2 * sm(a + 2 * LAP, a, v) * (i > 0 ? 1 : 0));
        o.att = [0, tone * 0.96, ao];
      });
      // lower and upper edges (lands)
      for (const [ve, dir] of [[a, -1], [b, 1]]) {
        if (dir > 0 && i === nStr - 1) continue; // sheer edge is under the gunwale
        wood.grid(ss.length - 1, 1, (ii, j, o) => {
          const s = ss[ii];
          sidePoint(s, ve, o.p); sideNormal(s, ve, n);
          sidePoint(s, ve + dir * 0.01, q).sub(o.p).normalize();
          o.n.copy(q).addScaledVector(n, -q.dot(n)).normalize();
          o.p.addScaledVector(n, strakeOffset(i, ve) - (j ? T : 0));
          o.u = u0 + lens[ii] / LEN; o.v = stripV(stripO, dir < 0 ? 0.02 * j : 1 - 0.02 * j);
          o.att = [dir < 0 ? 1 : 0, tone * 0.9, dir < 0 ? 0.6 : 0.7];
        });
      }
      // transom end (end grain)
      if (s1 >= 1) {
        wood.grid(NV, 1, (j, jj, o) => {
          const v = vAt(j);
          sidePoint(1, v, o.p); sideNormal(1, v, n);
          sideTangent(0.999, v, o.n);
          o.p.addScaledVector(n, strakeOffset(i, v) - (jj ? T : 0));
          const uv = endUV(i * 3 + 1, j / NV, jj * 0.1);
          o.u = uv[0]; o.v = uv[1]; o.att = [1, tone, 0.9];
        });
      }
    }
  }

  /* ------------------------------------------------ bottom boards */
  const bands = [[-1, -0.338], [-0.332, 0.332], [0.338, 1]];
  const sb = SS.filter((s) => s > 0.004);
  for (let k = 0; k < 3; k++) {
    const [f0, f1] = bands[k];
    const strip = STRIP.hull[(k * 3 + 1) % 10], u0 = R();
    const lens = [0];
    for (let m = 1; m < sb.length; m++) lens.push(lens[m - 1] + Math.abs(sidePoint(sb[m], 0, p).z - sidePoint(sb[m - 1], 0, q).z));
    for (const top of [1, 0]) {
      wood.grid(sb.length - 1, 2, (ii, j, o) => {
        const s = sb[ii], f = f0 + (f1 - f0) * (j / 2), c = chineHalf(s);
        const z = sidePoint(s, 0, q).z;
        o.p.set(f * c, chineY(s) - (top ? 0.001 : 0.022), z);
        o.n.set(0, top ? 1 : -1, 0);
        o.u = u0 + lens[ii] / LEN; o.v = stripV(strip, j / 2);
        o.att = [top ? 0 : 1, 0.95, top ? 0.55 : 0.8];
      });
    }
    // transom end
    wood.grid(2, 1, (j, jj, o) => {
      const s = 1, f = f0 + (f1 - f0) * (j / 2), c = chineHalf(s);
      o.p.set(f * c, chineY(s) - (jj ? 0.022 : 0.001), sidePoint(s, 0, q).z);
      o.n.set(0, -0.25, 0.97).normalize();
      const uv = endUV(k + 5, j / 2, jj * 0.15); o.u = uv[0]; o.v = uv[1]; o.att = [1, 0.95, 0.85];
    });
  }

  /* ------------------------------------------------ ribs and floor timbers (starboard half for ribs) */
  const RIBS = [];
  for (let k = 0; k < 14; k++) RIBS.push(0.1 + k * (0.82 / 13));
  for (const s of RIBS) {
    const pts = [], frames = [];
    for (let m = 0; m <= 22; m++) {
      const v = -0.02 + (0.93 + 0.02) * (m / 22);
      sidePoint(s, v, p); sideNormal(s, v, n);
      pts.push(p.clone().addScaledVector(n, -0.0015));
      const B = sideTangent(s, v, V3()); const N = n.clone().negate();
      frames.push({ B, N });
    }
    const strip = STRIP.thwart, u0 = R();
    wood.sweep(pts, frames, [[-0.017, 0], [0.017, 0], [0.017, 0.012], [0.01, 0.02], [-0.01, 0.02], [-0.017, 0.012]], {
      uv: (len, f, k, pm) => [u0 + len / LEN, stripV(strip, 0.3 + pm / WID)],
      att: (i) => [0, 0.86, 0.6 + 0.4 * (i / 22)],
    });
  }
  // risers (stringers carrying the thwarts)
  {
    const pts = [], frames = [];
    for (let m = 0; m <= 40; m++) {
      const s = 0.2 + 0.68 * (m / 40);
      const z0 = sidePoint(s, 0.6, p).z;
      const { s: s2, v } = solveAt(z0, RISER_Y);
      sidePoint(s2, v, p); sideNormal(s2, v, n);
      pts.push(p.clone().addScaledVector(n, innerOffset(v) - 0.021));
      const up = sidePoint(s2, v + 0.01, q).sub(p).normalize();
      frames.push({ B: n.clone().negate(), N: up.clone() });
    }
    const u0 = R();
    wood.sweep(pts, frames, [[0, -0.022], [0.018, -0.022], [0.018, 0.018], [0.012, 0.022], [0, 0.022]], {
      uv: (len, f) => [u0 + len / LEN, stripV(STRIP.dark, f)], att: () => [0, 0.95, 0.8], caps: [true, true],
      capUV: (a, b) => endUV(9, a / 0.02, (b + 0.022) / 0.044),
    });
  }
  const starboardEnd = wood.count;
  wood.mirrorX(hullFrom);
  void starboardEnd;

  // floor timbers across the bottom
  for (const s of RIBS) {
    const c = chineHalf(s) - 0.012, y = chineY(s), z = sidePoint(s, -0.02, q).z;
    const pts = [new THREE.Vector3(-c, y, z), new THREE.Vector3(0, y, z), new THREE.Vector3(c, y, z)];
    const fr = pts.map(() => ({ B: new THREE.Vector3(0, 0, 1), N: new THREE.Vector3(0, 1, 0) }));
    const u0 = R();
    wood.sweep(pts, fr, [[-0.019, 0], [0.019, 0], [0.019, 0.04], [0.013, 0.048], [-0.013, 0.048], [-0.019, 0.04]], {
      uv: (len, f) => [u0 + len / LEN, stripV(STRIP.dark, f)], att: () => [0, 0.9, 0.55],
    });
  }

  /* ------------------------------------------------ keel, skeg, stem */
  {
    const pts = [], ss = SS.filter((s) => s > 0.03);
    for (const s of ss) pts.push(new THREE.Vector3(0, chineY(s) - 0.022, sidePoint(s, 0, q).z));
    const fr = framesFromUp(pts, (i, up) => up.set(0, -1, 0));
    const u0 = R();
    wood.sweep(pts, fr, [[-0.032, 0], [0.032, 0], [0.032, 0.03], [0.022, 0.036], [-0.022, 0.036], [-0.032, 0.03]], {
      uv: (len, f) => [u0 + len / LEN, stripV(STRIP.dark, f)], att: () => [1, 0.9, 0.85],
      scale: (i) => [1, 1 + 1.9 * sm(0.66, 0.97, ss[i])], caps: [false, true],
      capUV: (a, b) => endUV(3, a / 0.07 + 0.5, b / 0.1),
    });
  }
  {
    const pts = [];
    for (let m = 0; m <= 30; m++) pts.push(stemPoint(-0.08 + 1.24 * (m / 30)));
    const fr = pts.map((pt, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const Tt = b.clone().sub(a).normalize();
      return { B: new THREE.Vector3(1, 0, 0), N: new THREE.Vector3(0, Tt.z, -Tt.y).normalize() };
    });
    const u0 = R();
    wood.sweep(pts, fr, [[0.036, -0.065], [0.036, 0.0], [0.013, 0.042], [-0.013, 0.042], [-0.036, 0.0], [-0.036, -0.065]], {
      uv: (len, f) => [u0 + len / LEN, stripV(STRIP.dark, f)], att: (i) => [i < 12 ? 1 : 0.5, 0.92, 0.95],
      caps: [false, true], capUV: (a, b) => endUV(7, a / 0.072 + 0.5, (b + 0.065) / 0.107),
    });
    // copper stem band on the cutwater
    const bp = pts.slice(2, 25);
    metal.sweep(bp, fr.slice(2, 25), [[-0.011, 0.04], [0.011, 0.04], [0.011, 0.045], [-0.011, 0.045]], { att: () => [0, 1, 1] });
    for (let m = 3; m < 24; m += 3) addDome(metal, q.copy(pts[m]).addScaledVector(fr[m].N, 0.045), fr[m].N, 0.004, 0.0025);
  }

  /* ------------------------------------------------ transom */
  {
    const tn = new THREE.Vector3(0, -(TRANSOM.zTop - TRANSOM.zBot), TRANSOM.yTop - TRANSOM.yBot).normalize();
    const bandsV = [[-0.035, 0.33], [0.33, 0.665], [0.665, 1.0]];
    const TH = 0.026;
    bandsV.forEach(([v0, v1], k) => {
      const strip = STRIP.hull[(k * 4 + 2) % 10], u0 = R(), NX = 14, NVv = 3;
      for (const face of [0, 1]) {
        wood.grid(NX, NVv, (i, j, o) => {
          const v = v0 + (v1 - v0) * (j / NVv), f = -1 + 2 * (i / NX);
          sidePoint(1, v, o.p); const hw = o.p.x;
          o.p.x = f * hw;
          if (k === 2 && j === NVv) o.p.y += 0.035 * (1 - f * f);
          o.n.copy(tn);
          if (face) { o.p.addScaledVector(tn, -TH); o.n.negate(); }
          o.u = u0 + (o.p.x + 0.7) / LEN; o.v = stripV(strip, 1 - j / NVv);
          o.att = [face ? 0 : 1, 0.94, face ? 0.75 : 1];
        });
      }
    });
    // top edge
    wood.grid(14, 1, (i, j, o) => {
      const f = -1 + 2 * (i / 14);
      sidePoint(1, 1, o.p); o.p.x *= f; o.p.y += 0.035 * (1 - f * f);
      if (j) o.p.addScaledVector(tn, -TH);
      o.n.set(0, 0.97, 0.25).normalize();
      o.u = (o.p.x + 0.7) / LEN; o.v = stripV(STRIP.hull[0], 0.05 * j); o.att = [0, 0.94, 1];
    });
    // quarter knees
    for (const sx of [1, -1]) {
      const zt = sidePoint(1, 1, q).z - TH, y = sheerY(1) - 0.03;
      const xa = innerHalfAt(zt, y) - 0.03, xb = innerHalfAt(zt - 0.26, y) - 0.03;
      const poly = [[xa, zt], [xb, zt - 0.26], [xa - 0.2, zt]];
      addPrism(wood, poly.map(([x, z]) => [x * sx, z]), y, 0.035, STRIP.thwart, 11);
    }
  }

  /* ------------------------------------------------ gunwale, rubbing strake (both sides) */
  for (const sx of [1, -1]) {
    const ss = SS.filter((s) => s > 0.012);
    const pts = [], frames = [];
    for (const s of ss) {
      sidePoint(s, 1, p); const tg = sideTangent(s, 1, V3());
      const B = new THREE.Vector3(tg.z, 0, -tg.x).normalize(); if (B.x < 0) B.negate();
      const N = new THREE.Vector3().crossVectors(tg, B).normalize(); if (N.y < 0) N.negate();
      pts.push(p.clone()); frames.push({ B, N });
    }
    const u0 = R();
    const prof = [[-0.031, -0.046], [T + 0.028, -0.046], [T + 0.034, -0.036], [T + 0.036, 0.008], [T + 0.026, 0.023], [-0.02, 0.023], [-0.033, 0.011]];
    const gb = new GeomBuilder();
    gb.sweep(pts, frames, prof, {
      uv: (len, f) => [u0 + len / LEN, stripV(STRIP.dark, f)], att: () => [0, 1, 1], caps: [false, true],
      capUV: (a, b) => endUV(13, a / 0.1 + 0.3, b / 0.07 + 0.66),
    });
    // rubbing strake on the plank face
    const rpts = [], rfr = [];
    for (const s of ss) {
      const v = 0.86; sidePoint(s, v, p); sideNormal(s, v, n);
      rpts.push(p.clone().addScaledVector(n, strakeOffset(4, v)));
      const up = sidePoint(s, v + 0.01, q).sub(p).normalize();
      rfr.push({ B: n.clone(), N: up.addScaledVector(n, -up.dot(n)).normalize() });
    }
    const u1 = R();
    gb.sweep(rpts, rfr, [[0, -0.017], [0.01, -0.015], [0.017, -0.007], [0.019, 0], [0.017, 0.007], [0.01, 0.015], [0, 0.017]], {
      smooth: true, uv: (len, f) => [u1 + len / LEN, stripV(STRIP.dark, f)], att: () => [1, 0.9, 1], caps: [false, true],
      capUV: (a, b) => endUV(14, a / 0.02, b / 0.034 + 0.5),
    });
    if (sx < 0) { for (let i = 0; i < gb.pos.length; i += 3) gb.pos[i] = -gb.pos[i]; for (let i = 0; i < gb.nor.length; i += 3) gb.nor[i] = -gb.nor[i]; for (let i = 0; i < gb.idx.length; i += 3) { const t = gb.idx[i + 1]; gb.idx[i + 1] = gb.idx[i + 2]; gb.idx[i + 2] = t; } }
    wood.append(gb);
  }

  /* ------------------------------------------------ breasthook */
  {
    const sbh = 0.085, top = [], K = 8;
    for (let k = 0; k <= K; k++) {
      const s = 0.004 + (sbh - 0.004) * (k / K);
      sidePoint(s, 1, p); sideNormal(s, 1, n);
      top.push([Math.max(0.004, p.x - 0.03), sheerY(s) + 0.021, p.z]);
    }
    const last = top[K];
    const arc = [];
    for (let k = 1; k < 6; k++) { const f = k / 6, x = last[0] * (1 - 2 * f); arc.push([x, last[1], last[2] - 0.055 * Math.sin(Math.PI * f)]); }
    const outline = [...top, ...arc, ...top.slice().reverse().map(([x, y, z]) => [-x, y, z])];
    const TH = 0.045, u0 = R(), base = wood.count;
    const uvOf = (x, z) => [u0 + z / LEN, stripV(STRIP.thwart, x / 0.5 + 0.5)];
    for (const [x, y, z] of outline) { const uv = uvOf(x, z); wood.vert(p.set(x, y, z), n.set(0, 1, 0), uv[0], uv[1], [0, 1, 1]); }
    const bb = wood.count;
    for (const [x, y, z] of outline) { const uv = uvOf(x, z); wood.vert(p.set(x, y - TH, z), n.set(0, -1, 0), uv[0], uv[1], [0, 1, 0.7]); }
    const M = outline.length;
    // fan from the bow tip (index 0) works because the outline is star-shaped from there
    for (let k = 1; k < M - 1; k++) { wood.tri(base, base + k, base + k + 1); wood.tri(bb, bb + k + 1, bb + k); }
    // aft edge
    const e0 = K, e1 = K + arc.length + 1;
    for (let k = e0; k < e1; k++) {
      const a0 = outline[k], a1 = outline[k + 1];
      const dx = a1[0] - a0[0], dz = a1[2] - a0[2], l = Math.hypot(dx, dz);
      n.set(dz / l, 0, -dx / l); if (n.z < 0) n.negate();
      const i0 = wood.vert(p.set(a0[0], a0[1], a0[2]), n, k * 0.02, stripV(STRIP.thwart, 0));
      const i1 = wood.vert(p.set(a1[0], a1[1], a1[2]), n, (k + 1) * 0.02, stripV(STRIP.thwart, 0));
      const i2 = wood.vert(p.set(a1[0], a1[1] - TH, a1[2]), n, (k + 1) * 0.02, stripV(STRIP.thwart, 0.05));
      const i3 = wood.vert(p.set(a0[0], a0[1] - TH, a0[2]), n, k * 0.02, stripV(STRIP.thwart, 0.05));
      wood.quad(i0, i1, i2, i3);
    }
    for (let k = 1; k < K; k += 3) for (const sx of [1, -1]) addDome(metal, q.set(top[k][0] * sx * 0.6, top[k][1] + 0.001, top[k][2]), t1.set(0, 1, 0), 0.005, 0.002);
  }

  /* ------------------------------------------------ thwarts */
  THWARTS.forEach((th, k) => {
    const yb = RISER_Y + 0.022, yt = THWART_TOP;
    const half = innerHalfAt(th.z, yb + 0.01) - 0.008;
    const pts = [], fr = [];
    for (let m = 0; m <= 8; m++) { pts.push(new THREE.Vector3(-half + 2 * half * (m / 8), (yb + yt) / 2, th.z)); fr.push({ B: new THREE.Vector3(0, 0, 1), N: new THREE.Vector3(0, 1, 0) }); }
    const u0 = R();
    wood.sweep(pts, fr, roundRect(th.depth / 2, (yt - yb) / 2, 0.008, 2), {
      uv: (len, f, k, pm) => [u0 + len / LEN, stripV(STRIP.thwart, (((pm - 0.012) / (th.depth - 0.012)) % 1 + 1) % 1)], att: () => [0, 1.0, 1], caps: [true, true],
      capUV: (a, b) => endUV(k * 2 + 4, a / th.depth + 0.5, b / 0.04 + 0.5),
    });
    for (const sx of [1, -1]) for (const dz of [-1, 1]) addDome(metal, q.set(sx * (half - 0.03), yt + 0.0005, th.z + dz * th.depth * 0.28), t1.set(0, 1, 0), 0.0045, 0.0018);
  });

  /* ------------------------------------------------ floorboards */
  const slatX = [-0.265, -0.159, -0.053, 0.053, 0.159, 0.265], SW = 0.045;
  slatX.forEach((cx, k) => {
    const edge = Math.abs(cx) + SW;
    const half = (s) => sidePoint(s, 0.1, p).x - 0.025;
    let s0 = 0.17, s1 = 0.9;
    while (s0 < 0.6 && half(s0) < edge) s0 += 0.004;
    while (s1 > 0.6 && half(s1) < edge) s1 -= 0.004;
    s1 = Math.min(s1, 0.86);
    const NS = 22, strip = STRIP.floor[k % 2], u0 = R(), lift = (R() - 0.5) * 0.003;
    const at = (i, dx, dy, out) => { const s = s0 + (s1 - s0) * (i / NS); return out.set(cx + dx, floorTop(s) + dy + lift, sidePoint(s, 0, q).z); };
    const zl = (i) => sidePoint(s0 + (s1 - s0) * (i / NS), 0, q).z;
    const z0 = zl(0);
    wood.grid(NS, 2, (i, j, o) => { at(i, -SW + SW * j, 0, o.p); o.n.set(0, 1, 0); o.u = u0 + (o.p.z - z0) / LEN; o.v = stripV(strip, j / 2); o.att = [0, 1, 0.92]; });
    wood.grid(NS, 1, (i, j, o) => { at(i, -SW + 2 * SW * j, -0.018, o.p); o.n.set(0, -1, 0); o.u = u0 + (o.p.z - z0) / LEN; o.v = stripV(strip, j); o.att = [0, 0.8, 0.4]; });
    for (const sxx of [-1, 1]) wood.grid(NS, 1, (i, j, o) => { at(i, sxx * SW, -0.018 * j, o.p); o.n.set(sxx, 0, 0); o.u = u0 + (o.p.z - z0) / LEN; o.v = stripV(strip, sxx > 0 ? 1 - 0.03 * j : 0.03 * j); o.att = [0, 0.85, 0.6]; });
    for (const e of [0, NS]) wood.grid(1, 1, (i, j, o) => { at(e, -SW + 2 * SW * i, -0.018 * j, o.p); o.n.set(0, 0, e ? 1 : -1); const uv = endUV(k + 8, i, j * 0.15); o.u = uv[0]; o.v = uv[1]; o.att = [0, 0.9, 0.8]; });
    // nails into the floor timbers
    for (const s of RIBS) if (s > s0 + 0.01 && s < s1 - 0.01) for (const dx of [-0.022, 0.022]) addDome(metal, q.set(cx + dx, floorTop(s) + lift + 0.0004, sidePoint(s, -0.02, t1).z), n.set(0, 1, 0), 0.0038, 0.0015, 5);
  });

  /* ------------------------------------------------ net post */
  {
    const z = -0.62, y0 = floorTop(0.3) - 0.01, y1 = 0.585;
    const pts = [new THREE.Vector3(0, y0, z), new THREE.Vector3(0, (y0 + y1) / 2, z), new THREE.Vector3(0, y1, z)];
    const fr = pts.map(() => ({ B: new THREE.Vector3(1, 0, 0), N: new THREE.Vector3(0, 0, 1) }));
    const oct = circleProfile(0.034, 8).map(([a, b]) => [a, b]);
    const u0 = R();
    wood.sweep(pts, fr, oct, { uv: (len, f) => [u0 + len / LEN, stripV(STRIP.dark, f)], att: () => [0, 1, 1], caps: [false, true], capUV: (a, b) => endUV(12, a / 0.07 + 0.5, b / 0.07 + 0.5) });
    // copper collars
    for (const [ya, yb, r] of [[0.555, 0.59, 0.038], [0.226, 0.236, 0.04]]) {
      const cp = [new THREE.Vector3(0, ya, z), new THREE.Vector3(0, yb, z)];
      metal.sweep(cp, cp.map(() => ({ B: new THREE.Vector3(1, 0, 0), N: new THREE.Vector3(0, 0, 1) })), circleProfile(r, 14), { smooth: true, caps: [true, true] });
    }
  }

  /* ------------------------------------------------ rivets along the lands, roves inside */
  for (let i = 0; i < nStr - 1; i++) {
    const vl = STRAKES[i + 1];
    const N = 62;
    for (let k = 0; k < N; k++) {
      const s = 0.018 + (0.975 - 0.018) * (k / (N - 1)) + (k % 2) * 0.002;
      sidePoint(s, vl, p); sideNormal(s, vl, n);
      for (const sx of [1, -1]) {
        q.copy(p).addScaledVector(n, strakeOffset(i + 1, vl)); t1.copy(n);
        if (sx < 0) { q.x = -q.x; t1.x = -t1.x; }
        addDome(metal, q, t1, 0.0042, 0.0024, 6);
        q.copy(p).addScaledVector(n, strakeOffset(i, vl) - T); t1.copy(n).negate();
        if (sx < 0) { q.x = -q.x; t1.x = -t1.x; }
        addDome(metal, q, t1, 0.0046, 0.0018, 4);
      }
    }
  }

  return { wood, metal, ribs: RIBS };
}

function solveAt(z, y) {
  let s = 0.5, v = 0.5;
  for (let k = 0; k < 24; k++) {
    const zs = stemPoint(v).z, zt = TRANSOM.zBot + (TRANSOM.zTop - TRANSOM.zBot) * v;
    s = THREE.MathUtils.clamp((z - zs) / (zt - zs), 0, 1);
    v = (y - chineY(s)) / (sheerY(s) - chineY(s));
  }
  return { s, v };
}

/** Flat prism from an XZ polygon (convex), top at y, thickness th. */
export function addPrism(b, poly, y, th, strip, tile) {
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  const top = b.count;
  for (const [x, z] of poly) b.vert(p.set(x, y, z), n.set(0, 1, 0), z / LEN, stripV(strip, x * 2 + 0.5), [0, 1, 1]);
  const bot = b.count;
  for (const [x, z] of poly) b.vert(p.set(x, y - th, z), n.set(0, -1, 0), z / LEN, stripV(strip, x * 2 + 0.5), [0, 1, 0.7]);
  for (let k = 1; k < poly.length - 1; k++) { b.tri(top, top + k, top + k + 1); b.tri(bot, bot + k + 1, bot + k); }
  let cx = 0, cz = 0; for (const [x, z] of poly) { cx += x; cz += z; } cx /= poly.length; cz /= poly.length;
  for (let k = 0; k < poly.length; k++) {
    const a = poly[k], c = poly[(k + 1) % poly.length];
    const dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz);
    n.set(dz / l, 0, -dx / l);
    if (((a[0] + c[0]) / 2 - cx) * n.x + ((a[1] + c[1]) / 2 - cz) * n.z < 0) n.negate();
    const e0 = endUV(tile, 0, 0), e1 = endUV(tile, 1, 1);
    const i0 = b.vert(p.set(a[0], y, a[1]), n, e0[0], e1[1]);
    const i1 = b.vert(p.set(c[0], y, c[1]), n, e1[0], e1[1]);
    const i2 = b.vert(p.set(c[0], y - th, c[1]), n, e1[0], e0[1]);
    const i3 = b.vert(p.set(a[0], y - th, a[1]), n, e0[0], e0[1]);
    b.quad(i0, i1, i2, i3);
  }
}

/** The water mask cap at y (default 0.33), inset from the inner hull face. */
export function buildWaterMask(y = 0.33, inset = 0.012) {
  const pos = [], idx = [];
  const N = 48;
  const p = new THREE.Vector3();
  for (let k = 0; k <= N; k++) {
    const s = Math.pow(k / N, 1.2);
    const v = (y - chineY(s)) / (sheerY(s) - chineY(s));
    sidePoint(s, v, p);
    let z = p.z;
    if (k === N) z -= 0.032;
    const x = Math.max(0, p.x + innerOffset(v) - inset);
    pos.push(x, y, z, -x, y, z);
  }
  for (let k = 0; k < N; k++) { const a = k * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Faint outer shell for the dragonfly shield aura. */
export function buildAuraShell() {
  const b = new GeomBuilder();
  b.grid(40, 8, (i, j, o) => {
    const s = Math.pow(i / 40, 1.15), v = -0.25 + 1.25 * (j / 8);
    sidePoint(Math.max(0.003, s), v, o.p); sideNormal(Math.max(0.003, s), v, o.n);
    o.p.addScaledVector(o.n, 0.045);
    o.u = s; o.v = v;
  });
  b.mirrorX(0);
  return b.build();
}

/** Sprung planks for one side (sign +1 starboard, -1 port), in the fully sprung pose. */
const SHARDS = [
  { i: 2, s0: 0.40, s1: 0.55, out: (t) => 0.13 * Math.pow(1 - t, 1.5), tw: 0.6 },
  { i: 1, s0: 0.47, s1: 0.62, out: (t) => 0.09 * Math.pow(t, 1.3), tw: -0.5 },
  { i: 3, s0: 0.50, s1: 0.58, out: (t) => 0.04 * Math.pow(1 - t, 1.2), tw: 0.2 },
];
/** Footprints of the first two shards on the hull: [zMin, zMax, yMin, yMax]. */
export function sprungHoles() {
  const p = new THREE.Vector3();
  return SHARDS.slice(0, 2).map((sh) => {
    const a = STRAKES[sh.i] + 0.01, b = STRAKES[sh.i + 1] - 0.01;
    let z0 = 9, z1 = -9, y0 = 9, y1 = -9;
    for (const s of [sh.s0, sh.s1]) for (const v of [a, b]) { sidePoint(s, v, p); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    return new THREE.Vector4(z0 + 0.01, z1 - 0.01, y0 + 0.006, y1 - 0.006);
  });
}

export function buildSprung(sign) {
  const b = new GeomBuilder();
  const shards = SHARDS;
  const n = new THREE.Vector3(), q = new THREE.Vector3();
  for (const sh of shards) {
    const a = STRAKES[sh.i] + 0.01, bb = STRAKES[sh.i + 1] - 0.01;
    const NS = 12, NV = 3;
    const jag = (j) => (j % 2 ? 0.012 : -0.008);
    for (const face of [0, 1]) {
      b.grid(NS, NV, (ii, j, o) => {
        const t = ii / NS;
        let s = sh.s0 + (sh.s1 - sh.s0) * t;
        if (ii === 0) s += jag(j); if (ii === NS) s -= jag(j + 1);
        const v = a + (bb - a) * (j / NV);
        sidePoint(s, v, o.p); sideNormal(s, v, n);
        const d = sh.out(t) * (1 + sh.tw * (j / NV - 0.5));
        o.p.addScaledVector(n, strakeOffset(sh.i, v) + 0.004 + d - (face ? T : 0));
        o.n.copy(n); if (face) o.n.negate();
        o.u = s * 2; o.v = stripV(STRIP.hull[(sh.i * 3) % 10], j / NV);
        o.att = [face ? 0 : 0.75, 1.05, face ? 0.6 : 0.9];
      });
    }
    // splintered end faces (light, fresh wood: use end grain)
    for (const e of [0, NS]) {
      b.grid(NV, 1, (j, jj, o) => {
        const t = e / NS; let s = sh.s0 + (sh.s1 - sh.s0) * t; if (e === 0) s += jag(j); else s -= jag(j + 1);
        const v = a + (bb - a) * (j / NV);
        sidePoint(s, v, o.p); sideNormal(s, v, n);
        o.p.addScaledVector(n, strakeOffset(sh.i, v) + 0.004 + sh.out(t) - (jj ? T : 0));
        sideTangent(s, v, o.n); if (!e) o.n.negate();
        const uv = endUV(2 + sh.i, j / NV, jj * 0.2); o.u = uv[0]; o.v = uv[1]; o.att = [0.75, 1.3, 1];
      });
    }
    void q;
  }
  if (sign < 0) {
    for (let i = 0; i < b.pos.length; i += 3) { b.pos[i] = -b.pos[i]; b.nor[i] = -b.nor[i]; }
    for (let i = 0; i < b.idx.length; i += 3) { const t = b.idx[i + 1]; b.idx[i + 1] = b.idx[i + 2]; b.idx[i + 2] = t; }
  }
  return b.build();
}
