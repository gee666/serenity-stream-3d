// Procedural tree builder: recursive branching skeleton, tapered curved tubes,
// leaf-cluster cards with soft per-vertex crown normals and baked occlusion,
// willow curtains that trail into the water, pine cloud pads and cedar fronds.
// Output is one merged geometry per (species variant, LOD) on the shared atlas.
import * as THREE from 'three';
import { GeoBuilder, tube } from './geom.js';
import { BAND, BARK_U_PER_M, tileUV, mulberry } from './atlas.js';

const UP = new THREE.Vector3(0, 1, 0);
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), tmp3 = new THREE.Vector3();

const lerp = (a, b, t) => a + (b - a) * t;
const range = (r, [a, b]) => a + (b - a) * r();

function randUnit(rnd, out) {
  const z = rnd() * 2 - 1, a = rnd() * Math.PI * 2, s = Math.sqrt(1 - z * z);
  return out.set(Math.cos(a) * s, z, Math.sin(a) * s);
}

/** Perpendicular of d rotated by azimuth phi. */
function perp(d, phi, out) {
  const a = Math.abs(d.y) < 0.95 ? UP : tmp3.set(1, 0, 0);
  const u = tmp2.crossVectors(d, a).normalize();
  const v = out.crossVectors(d, u).normalize();
  return out.copy(u).multiplyScalar(Math.cos(phi)).addScaledVector(v, Math.sin(phi)).normalize();
}

/* ------------------------------------------------------------------ */
/* skeleton                                                            */
/* ------------------------------------------------------------------ */
function growBranch(rnd, start, dir0, len, r0, level, lvl, parentW, H) {
  const segs = Math.max(2, lvl.segs);
  const pts = [start.clone()], radii = [r0], bw = [], brw = [];
  const dir = dir0.clone();
  const p = start.clone();
  const step = len / segs;
  bw.push(parentW.bend); brw.push(parentW.branch);
  for (let k = 1; k <= segs; k++) {
    const t = k / segs;
    const g = lerp(lvl.g[0], lvl.g[1], t);
    dir.y += g * step / Math.max(0.5, len) * 2.2;
    if (lvl.wiggle) dir.add(randUnit(rnd, tmp).multiplyScalar(lvl.wiggle));
    dir.normalize();
    p.addScaledVector(dir, step);
    pts.push(p.clone());
    radii.push(r0 * Math.pow(1 - t * 0.82, 1.1) + 0.004);
    bw.push(level === 0 ? Math.pow(Math.max(0, p.y) / H, 2) * H : parentW.bend);
    brw.push(level === 0 ? 0 : parentW.branch + t * len * lvl.flex);
  }
  return { pts, radii, bw, brw, level, len, phase: rnd() * 6.283, children: [] };
}

function buildSkeleton(spec, rnd) {
  const H = range(rnd, spec.height);
  const lean = range(rnd, spec.lean);
  const tr = spec.trunk;
  const dir = new THREE.Vector3(Math.sin(lean), Math.cos(lean), 0).normalize();
  const trunkLvl = { segs: tr.segs, g: [tr.up, tr.up], wiggle: tr.wiggle, flex: 0 };
  const trunk = growBranch(rnd, new THREE.Vector3(), dir, H * tr.len, range(rnd, tr.r), 0, trunkLvl, { bend: 0, branch: 0 }, H);
  const all = [trunk];
  const queue = [trunk];
  while (queue.length) {
    const b = queue.shift();
    const L = spec.levels[b.level];
    if (!L) continue;
    const n = Math.max(0, Math.round(range(rnd, L.n)));
    let phi = rnd() * 6.283;
    for (let i = 0; i < n; i++) {
      const t = lerp(L.t[0], L.t[1], (i + rnd() * 0.8) / n);
      const f = t * (b.pts.length - 1), k = Math.min(b.pts.length - 2, Math.floor(f)), fr = f - k;
      const start = tmp.copy(b.pts[k]).lerp(b.pts[k + 1], fr).clone();
      const pd = new THREE.Vector3().subVectors(b.pts[k + 1], b.pts[k]).normalize();
      phi += 2.39996 + (rnd() - 0.5) * 0.6;
      const ang = range(rnd, L.angle);
      const d = perp(pd, phi, new THREE.Vector3()).multiplyScalar(Math.sin(ang)).addScaledVector(pd, Math.cos(ang));
      if (L.lift) d.y += L.lift;
      if (L.outward) {
        tmp2.set(start.x, 0, start.z);
        if (tmp2.lengthSq() > 1e-4) d.addScaledVector(tmp2.normalize(), L.outward);
      }
      d.normalize();
      const len = (L.abs ? H * L.abs : b.len) * range(rnd, L.len) * (1 - t * (L.taper ?? 0.5));
      const r0 = (b.radii[k] * (1 - fr) + b.radii[k + 1] * fr) * L.r;
      const pw = { bend: lerp(b.bw[k], b.bw[k + 1], fr), branch: lerp(b.brw[k], b.brw[k + 1], fr) };
      const c = growBranch(rnd, start, d, len, r0, b.level + 1, L, pw, H);
      c.parentT = t;
      b.children.push(c); all.push(c); queue.push(c);
    }
  }
  return { H, all, trunk };
}

/* ------------------------------------------------------------------ */
/* foliage placement                                                   */
/* ------------------------------------------------------------------ */
function placeLeaves(spec, skel, rnd, lf) {
  const leaves = [];
  const maxL = spec.levels.length;
  const minLevel = maxL - (lf.levels ?? 1) + 1;
  const elig = skel.all.filter((b) => b.level >= minLevel);
  let total = 0;
  for (const b of elig) total += b.len * (b.level === maxL ? 1 : 0.6);
  for (const b of elig) {
    const count = Math.max(1, Math.round(lf.cards * b.len * (b.level === maxL ? 1 : 0.6) / total));
    for (let i = 0; i < count; i++) {
      const t = lerp(lf.start ?? 0.3, 1, Math.pow(rnd(), lf.toTip ?? 0.6));
      const f = t * (b.pts.length - 1), k = Math.min(b.pts.length - 2, Math.floor(f)), fr = f - k;
      const p = b.pts[k].clone().lerp(b.pts[k + 1], fr);
      p.add(randUnit(rnd, tmp).multiplyScalar(lf.spread * rnd()));
      const bd = new THREE.Vector3().subVectors(b.pts[k + 1], b.pts[k]).normalize();
      leaves.push({
        p, bd, size: range(rnd, lf.size), r: rnd(), r2: rnd(), r3: rnd(),
        w: { bend: lerp(b.bw[k], b.bw[k + 1], fr), branch: lerp(b.brw[k], b.brw[k + 1], fr), phase: b.phase + rnd() * 0.6 },
      });
    }
  }
  // shuffle so that LOD subsets (every n-th leaf) are spread evenly over the crown
  for (let i = leaves.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = leaves[i]; leaves[i] = leaves[j]; leaves[j] = t; }
  return leaves;
}

function crownStats(pts) {
  const c = new THREE.Vector3();
  if (!pts.length) return { c, R: new THREE.Vector3(1, 1, 1), ymin: 0, ymax: 1 };
  for (const p of pts) c.add(p);
  c.multiplyScalar(1 / pts.length);
  const R = new THREE.Vector3();
  let ymin = 1e9, ymax = -1e9;
  for (const p of pts) {
    R.x = Math.max(R.x, Math.abs(p.x - c.x)); R.y = Math.max(R.y, Math.abs(p.y - c.y)); R.z = Math.max(R.z, Math.abs(p.z - c.z));
    ymin = Math.min(ymin, p.y); ymax = Math.max(ymax, p.y);
  }
  R.max(new THREE.Vector3(0.5, 0.5, 0.5));
  return { c, R, ymin, ymax };
}

/* ------------------------------------------------------------------ */
/* emission                                                            */
/* ------------------------------------------------------------------ */
function emitWood(b, spec, skel, lod) {
  const maxWoodLevel = lod === 0 || spec.pads || spec.fronds ? 99 : spec.levels.length - 1;
  const band = spec.barkBand ?? BAND.BARK;
  for (const br of skel.all) {
    if (br.level > maxWoodLevel) continue;
    if (br.radii[0] < (lod === 0 ? 0.007 : spec.pads || spec.fronds ? 0.018 : 0.03)) continue;
    const sides = br.level === 0 ? (lod === 0 ? spec.trunk.sides ?? 9 : 6) : (lod === 0 ? (br.level === 1 ? 6 : br.level === 2 ? 4 : 3) : br.level === 1 ? 4 : 3);
    let pts = br.pts, radii = br.radii, bw = br.bw, brw = br.brw;
    if (lod > 0 && pts.length > 3) {
      const n0 = pts.length;
      const keep = (_, i) => i % 2 === 0 || i === n0 - 1;
      pts = pts.filter(keep); radii = radii.filter(keep); bw = bw.filter(keep); brw = brw.filter(keep);
    }
    if (br.level === 0 && spec.trunk.flare) {
      radii = radii.slice(); radii[0] *= spec.trunk.flare;
      if (radii.length > 2) radii[1] *= 1 + (spec.trunk.flare - 1) * 0.3;
      pts = pts.slice(); pts[0] = pts[0].clone(); pts[0].y -= 0.3;
    }
    const ao = br.level === 0 ? 1 : 0.92 - br.level * 0.04;
    b.col = spec.bark.map((c) => c * ao);
    b.tint = spec.barkTint ?? 0.3;
    tube(b, pts, radii, sides, band, BARK_U_PER_M * (br.level === 0 ? 1 : 1.6), (k) => [bw[k], brw[k], br.phase], br.phase);
  }
}

/** Crown occlusion for a point: inner and lower foliage is darker. */
function crownAO(p, st, jitter) {
  const dx = (p.x - st.c.x) / st.R.x, dy = (p.y - st.c.y) / st.R.y, dz = (p.z - st.c.z) / st.R.z;
  const rr = Math.min(1, Math.sqrt(dx * dx + dy * dy + dz * dz));
  const h = (p.y - st.ymin) / Math.max(0.1, st.ymax - st.ymin);
  return (0.36 + 0.64 * Math.pow(rr, 1.1)) * (0.74 + 0.26 * h) * jitter;
}

const _n = new THREE.Vector3(), _j = new THREE.Vector3();
/** Soft spherical normal at a vertex: crown ellipsoid normal, lifted, with a per-card jitter. */
function crownNormal(x, y, z, st, upMix, jit, out) {
  out.set((x - st.c.x) / st.R.x, (y - st.c.y) / st.R.y, (z - st.c.z) / st.R.z);
  if (out.lengthSq() < 1e-4) out.set(0, 1, 0);
  out.normalize().addScaledVector(UP, upMix).addScaledVector(jit, 0.28).normalize();
  return out;
}

/** One leaf-cluster card with per-vertex crown normals and colours. */
function leafCard(b, base, ax, ay, uv, st, upMix, jit, col, aoJ, w0, w1) {
  const [u0, v0, u1, v1] = uv;
  const corners = [
    [base.x - ax.x, base.y - ax.y, base.z - ax.z, u0, v1, w0],
    [base.x + ax.x, base.y + ax.y, base.z + ax.z, u1, v1, w0],
    [base.x + ax.x + ay.x, base.y + ax.y + ay.y, base.z + ax.z + ay.z, u1, v0, w1],
    [base.x - ax.x + ay.x, base.y - ax.y + ay.y, base.z - ax.z + ay.z, u0, v0, w1],
  ];
  const i0 = b.vc;
  for (const [x, y, z, u, v, w] of corners) {
    crownNormal(x, y, z, st, upMix, jit, _n);
    const ao = crownAO(tmp3.set(x, y, z), st, aoJ);
    b.col = [col[0] * ao, col[1] * ao, col[2] * ao];
    b.wind = w;
    b.v(x, y, z, _n.x, _n.y, _n.z, u, v);
  }
  b.quad(i0, i0 + 1, i0 + 2, i0 + 3);
}

function emitLeafCards(b, lf, leaves, st, lod, lodStep) {
  const step = lod === 0 ? 1 : lodStep;
  const grow = lod === 0 ? 1 : Math.sqrt(step) * 0.9;
  const uvs = lf.tiles.map((t) => (Array.isArray(t) ? t : tileUV(t)));
  const nf = new THREE.Vector3(), ax = new THREE.Vector3(), ay = new THREE.Vector3(), o = new THREE.Vector3(), base = new THREE.Vector3();
  const rnd = mulberry(4711);
  for (let i = 0; i < leaves.length; i += step) {
    const l = leaves[i];
    const s = l.size * grow;
    // facing: mostly out of the crown (so the clusters show their face), partly random
    o.set((l.p.x - st.c.x) / st.R.x, (l.p.y - st.c.y) / st.R.y, (l.p.z - st.c.z) / st.R.z);
    if (o.lengthSq() < 1e-4) o.set(0, 1, 0);
    o.normalize();
    randUnit(rnd, nf).multiplyScalar(lf.random ?? 0.55).add(o).addScaledVector(UP, lf.faceUp ?? 0.25).normalize();
    // card axis: the branch direction pulled into the card plane, then rolled
    ay.copy(l.bd).addScaledVector(o, 0.5);
    ay.y += lf.up ?? 0.2;
    ay.addScaledVector(nf, -ay.dot(nf));
    if (ay.lengthSq() < 1e-4) ay.set(0, 1, 0).addScaledVector(nf, -nf.y);
    ay.normalize().applyAxisAngle(nf, (l.r3 - 0.5) * (lf.roll ?? 1.2));
    ax.crossVectors(nf, ay).normalize();
    ax.multiplyScalar(s * 0.5); ay.multiplyScalar(s);
    const pal = lf.colors;
    const col = pal[Math.floor(l.r2 * pal.length) % pal.length];
    b.tint = lf.tint ?? 1;
    const uv = uvs[Math.floor(l.r * uvs.length) % uvs.length];
    base.copy(l.p).addScaledVector(ay, -0.3);
    _j.set(l.r - 0.5, l.r2 - 0.5, l.r3 - 0.5);
    const w0 = [l.w.bend, l.w.branch + 0.03, 0.18, l.w.phase], w1 = [l.w.bend, l.w.branch + s * 0.1, 1.0, l.w.phase];
    leafCard(b, base, ax, ay, uv, st, lf.normalUp ?? 0.3, _j, col, 0.9 + l.r3 * 0.2, w0, w1);
  }
}

/** Willow curtains: long strands hanging from the outer crown; on the water side they reach the river. */
function emitStrands(b, spec, skel, st, rnd, lod) {
  const S = spec.strands;
  const [u0, v0, u1, v1] = tileUV(S.tile);
  const tips = [];
  for (const br of skel.all) {
    if (br.level < 1) continue;
    for (let k = Math.floor(br.pts.length * 0.35); k < br.pts.length; k++) {
      const p = br.pts[k];
      const rr = Math.hypot((p.x - st.c.x) / st.R.x, (p.z - st.c.z) / st.R.z);
      if (rr < 0.3 || rnd() > S.prob) continue;
      tips.push({ p, w: { bend: br.bw[k], branch: br.brw[k] }, phase: br.phase + rnd(), r: rnd(), r2: rnd() });
    }
  }
  const keep = lod === 0 ? 1 : 2.6;
  const n = new THREE.Vector3(), side = new THREE.Vector3(), out = new THREE.Vector3();
  for (let i = 0; i < tips.length; i += keep) {
    const tp = tips[Math.floor(i)];
    const p = tp.p;
    // local +x leans over the water: strands there may trail down to (and into) the river
    const floor = p.x > 1.4 ? -0.7 : p.x > 0.6 ? 0.1 : 0.45;
    const maxLen = p.y - floor;
    if (maxLen < 0.8) continue;
    const L = Math.min(maxLen, lerp(S.len[0], S.len[1], tp.r) * (p.x > 1.4 ? 1.35 : 1));
    const width = lerp(S.width[0], S.width[1], tp.r2) * (lod === 0 ? 1 : 1.7);
    out.set(p.x - st.c.x, 0, p.z - st.c.z).normalize();
    side.set(-out.z, 0, out.x).applyAxisAngle(UP, (tp.r - 0.5) * 1.2);
    n.copy(out).multiplyScalar(0.8).addScaledVector(UP, 0.45).normalize();
    const segs = Math.max(2, Math.round(L / (S.repeat * (lod === 0 ? 0.45 : 1))));
    b.tint = 1;
    const c = spec.leaf.colors[Math.floor(tp.r2 * spec.leaf.colors.length)];
    for (let k = 0; k < segs; k++) {
      const t0 = k / segs, t1 = (k + 1) / segs;
      const y0 = p.y - t0 * L, y1 = p.y - t1 * L;
      const o0 = Math.sin(Math.min(1, t0 * 3) * 1.57) * 0.35 * S.arch, o1 = Math.sin(Math.min(1, t1 * 3) * 1.57) * 0.35 * S.arch;
      const a0 = 1 - t0 * 0.6, a1 = 1 - t1 * 0.6;
      const half = lod === 0 ? (k % 2) * 0.5 : 0, span = lod === 0 ? 0.5 : 1;
      const vv0 = lerp(v0, v1, half), vv1 = lerp(v0, v1, half + span);
      const ao = 0.55 + 0.45 * (1 - t0 * 0.5);
      b.col = [c[0] * ao, c[1] * ao, c[2] * ao];
      const hang0 = tp.w.branch + t0 * L * S.swing, hang1 = tp.w.branch + t1 * L * S.swing;
      b.wind = [tp.w.bend, hang0, 0.25 + t0 * 0.5, tp.phase];
      const cx0 = p.x + out.x * o0, cz0 = p.z + out.z * o0, cx1 = p.x + out.x * o1, cz1 = p.z + out.z * o1;
      const i0 = b.v(cx0 - side.x * width * a0, y0, cz0 - side.z * width * a0, n.x, n.y, n.z, u0, vv0);
      const i1 = b.v(cx0 + side.x * width * a0, y0, cz0 + side.z * width * a0, n.x, n.y, n.z, u1, vv0);
      b.wind = [tp.w.bend, hang1, 0.25 + t1 * 0.5, tp.phase];
      const i2 = b.v(cx1 + side.x * width * a1, y1, cz1 + side.z * width * a1, n.x, n.y, n.z, u1, vv1);
      const i3 = b.v(cx1 - side.x * width * a1, y1, cz1 - side.z * width * a1, n.x, n.y, n.z, u0, vv1);
      b.quad(i0, i1, i2, i3);
    }
  }
}

/** Pine cloud pads: flattened domes of needle cards at branch ends, lit on top, dark below. */
function emitPads(b, spec, skel, rnd, lod) {
  const P = spec.pads;
  const uv = tileUV(P.tile);
  const maxL = spec.levels.length;
  const ax = new THREE.Vector3(), ay = new THREE.Vector3(), c = new THREE.Vector3(), nf = new THREE.Vector3(), base = new THREE.Vector3();
  for (const br of skel.all) {
    if (br.level === 0 || (br.level < maxL && br.children.length > 1 && rnd() < 0.5)) continue;
    const tip = br.pts[br.pts.length - 1];
    const R = range(rnd, P.radius) * (br.level === maxL ? 0.75 : 1);
    const T = R * (P.flat ?? 0.42);
    const cards = lod === 0 ? P.cards : Math.max(4, Math.round(P.cards / 3.5));
    const sizeMul = lod === 0 ? 1 : 1.65;
    const pc = tip.clone(); pc.y += T * 0.25;
    const st = { c: pc, R: new THREE.Vector3(R, T * 1.4, R), ymin: pc.y - T, ymax: pc.y + T };
    const col = P.colors[Math.floor(rnd() * P.colors.length)];
    const w = [br.bw[br.bw.length - 1], br.brw[br.brw.length - 1]];
    for (let i = 0; i < cards; i++) {
      const a = rnd() * 6.283, rr = Math.sqrt(rnd()) * R * 0.72;
      const rim = i % 3 === 2;
      c.set(pc.x + Math.cos(a) * rr, pc.y + (rnd() - 0.3) * T * 0.8, pc.z + Math.sin(a) * rr);
      const s = range(rnd, P.size) * sizeMul;
      // top cards lie flat facing the sky, rim cards tilt outwards
      nf.set(Math.cos(a) * (rim ? 1.1 : 0.25), 1, Math.sin(a) * (rim ? 1.1 : 0.25)).add(randUnit(rnd, tmp).multiplyScalar(0.25)).normalize();
      ay.set(Math.cos(a), 0, Math.sin(a)).addScaledVector(nf, -nf.dot(ay.set(Math.cos(a), 0, Math.sin(a)))).normalize();
      ay.applyAxisAngle(nf, (rnd() - 0.5) * 1.4);
      ax.crossVectors(nf, ay).normalize().multiplyScalar(s * 0.5); ay.multiplyScalar(s);
      base.copy(c).addScaledVector(ay, -0.5);
      b.tint = 1;
      _j.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5);
      leafCard(b, base, ax, ay, uv, st, 0.55, _j, col, 0.95 + rnd() * 0.15, [w[0], w[1] + 0.05, 0.15, br.phase], [w[0], w[1] + s * 0.08, 0.6, br.phase]);
    }
  }
}

/** Cedar fronds: drooping sprays along every branch, forming a dense dark cone. */
function emitFronds(b, spec, skel, st, rnd, lod) {
  const F = spec.fronds;
  const uv = tileUV(F.tile);
  const ax = new THREE.Vector3(), ay = new THREE.Vector3(), nf = new THREE.Vector3(), out = new THREE.Vector3(), base = new THREE.Vector3();
  const step = lod === 0 ? 1 : 3;
  const sizeMul = lod === 0 ? 1 : 1.6;
  let idx = 0;
  for (const br of skel.all) {
    if (br.level === 0) continue;
    const n = Math.max(1, Math.round(br.len / F.spacing));
    for (let i = 0; i < n; i++, idx++) {
      if (idx % step) continue;
      const t = lerp(0.25, 1, (i + rnd() * 0.6) / n);
      const f = t * (br.pts.length - 1), k = Math.min(br.pts.length - 2, Math.floor(f)), fr = f - k;
      const p = br.pts[k].clone().lerp(br.pts[k + 1], fr);
      const bd = tmp.subVectors(br.pts[k + 1], br.pts[k]).normalize();
      out.set(p.x - st.c.x, 0, p.z - st.c.z).normalize();
      const s = range(rnd, F.size) * sizeMul * (1 - t * 0.25);
      // frond hangs out and down from the branch; its face turns to the side and up
      ay.copy(bd).addScaledVector(out, 0.4); ay.y -= F.droop * (0.6 + rnd() * 0.6); ay.normalize();
      nf.copy(out).multiplyScalar(0.6).addScaledVector(UP, 0.8).add(randUnit(rnd, tmp2).multiplyScalar(0.3));
      nf.addScaledVector(ay, -nf.dot(ay)).normalize();
      ax.crossVectors(nf, ay).normalize().multiplyScalar(s * 0.36); ay.multiplyScalar(s);
      base.copy(p).addScaledVector(ay, -0.15);
      const col = F.colors[Math.floor(rnd() * F.colors.length)];
      b.tint = 1;
      _j.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5);
      const wb = lerp(br.bw[k], br.bw[k + 1], fr), wr = lerp(br.brw[k], br.brw[k + 1], fr);
      const aoJ = 0.92 + rnd() * 0.16, w0 = [wb, wr + 0.03, 0.12, br.phase], w1 = [wb, wr + s * 0.12, 0.6, br.phase];
      if (F.cross) { // two crossed sprays give the frond volume from every side
        for (const sg of [-1, 1]) {
          const ax2 = tmp2.copy(ax).applyAxisAngle(tmp3.copy(ay).normalize(), sg * 0.7);
          leafCard(b, base, ax2, ay, uv, st, 0.35, _j, col, aoJ, w0, w1);
        }
      } else leafCard(b, base, ax, ay, uv, st, 0.35, _j, col, aoJ, w0, w1);
    }
  }
  // leader tip
  const top = skel.trunk.pts[skel.trunk.pts.length - 1];
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1;
    ax.set(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3); ay.set(0, 1.4, 0);
    _j.set(0, 0, 0);
    leafCard(b, base.copy(top).addScaledVector(UP, -0.9), ax, ay, uv, st, 0.3, _j, F.colors[0], 1, [skel.H, 0.05, 0.1, 0], [skel.H, 0.15, 0.4, 0]);
  }
}

/* ------------------------------------------------------------------ */
/* public                                                              */
/* ------------------------------------------------------------------ */
/**
 * Build one tree variant. Returns { geo0, geo1, tris0, tris1, crown: {c, R}, height }.
 * LOD1 shares the skeleton (same silhouette) with coarser wood and fewer, larger cards.
 */
export function buildTree(spec, seed) {
  const out = {};
  for (const lod of [0, 1]) {
    const rnd = mulberry(seed);
    const skel = buildSkeleton(spec, rnd);
    const lf = spec.leaf;
    const leaves = lf && lf.cards > 0 ? placeLeaves(spec, skel, rnd, lf) : [];
    const tipPts = skel.all.filter((br) => br.level > 0).map((br) => br.pts[br.pts.length - 1]);
    const st = crownStats(leaves.length ? leaves.map((l) => l.p) : tipPts.length ? tipPts : [skel.trunk.pts[skel.trunk.pts.length - 1]]);
    const b = new GeoBuilder();
    emitWood(b, spec, skel, lod);
    if (leaves.length) emitLeafCards(b, lf, leaves, st, lod, lf.lod1Step ?? 3);
    if (spec.flowers) emitLeafCards(b, spec.flowers, placeLeaves(spec, skel, mulberry(seed + 3), spec.flowers), st, lod, spec.flowers.lod1Step ?? 3);
    if (spec.strands) emitStrands(b, spec, skel, st, mulberry(seed + 5), lod);
    if (spec.pads) emitPads(b, spec, skel, mulberry(seed + 9), lod);
    if (spec.fronds) emitFronds(b, spec, skel, st, mulberry(seed + 11), lod);
    out['geo' + lod] = b.build();
    out['tris' + lod] = b.triangles;
    out.crown = st; out.height = skel.H;
  }
  return out;
}
