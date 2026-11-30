// Procedural tree builder: recursive branching skeleton, tapered curved tubes,
// leaf cards with crown normals and baked occlusion, willow curtains and pine
// cloud pads. Output is one merged geometry per (species variant, LOD) that uses
// the shared foliage atlas (wood maps to the bark band, leaves to the tiles).
import * as THREE from 'three';
import { GeoBuilder, tube, card } from './geom.js';
import { BAND, BARK_U_PER_M, tileUV, mulberry } from './atlas.js';

const UP = new THREE.Vector3(0, 1, 0);
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), tmp3 = new THREE.Vector3();

export const lin = (hex, s = 1) => { const c = new THREE.Color(hex); return [c.r * s, c.g * s, c.b * s]; };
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
function growBranch(spec, rnd, start, dir0, len, r0, level, lvl, parentW, H) {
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
  const trunkLen = H * tr.len;
  const trunk = growBranch(spec, rnd, new THREE.Vector3(), dir, trunkLen, range(rnd, tr.r), 0, trunkLvl, { bend: 0, branch: 0 }, H);
  const all = [trunk];
  // optional extra leaders from the base (multi-stem maples, sakura limbs)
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
      if (L.outward) { // push branches away from the tree axis (umbrella crowns)
        tmp2.set(start.x, 0, start.z);
        if (tmp2.lengthSq() > 1e-4) d.addScaledVector(tmp2.normalize(), L.outward);
      }
      d.normalize();
      const len = b.len * range(rnd, L.len) * (1 - t * (L.taper ?? 0.5));
      const r0 = (b.radii[k] * (1 - fr) + b.radii[k + 1] * fr) * L.r;
      const pw = { bend: lerp(b.bw[k], b.bw[k + 1], fr), branch: lerp(b.brw[k], b.brw[k + 1], fr) };
      const c = growBranch(spec, rnd, start, d, len, r0, b.level + 1, L, pw, H);
      c.parentT = t;
      b.children.push(c); all.push(c); queue.push(c);
    }
  }
  return { H, all, trunk };
}

/* ------------------------------------------------------------------ */
/* foliage placement                                                   */
/* ------------------------------------------------------------------ */
function placeLeaves(spec, skel, rnd, lf = spec.leaf) {
  const leaves = [];
  const maxL = spec.levels.length;
  for (const b of skel.all) {
    if (b.level <= maxL - (lf.levels ?? 1)) continue;
    const count = Math.max(1, Math.round(b.len * lf.density * (b.level === maxL ? 1 : 0.6)));
    for (let i = 0; i < count; i++) {
      const t = lerp(lf.start ?? 0.3, 1, Math.pow(rnd(), 0.7));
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
  return leaves;
}

function crownStats(leaves) {
  const c = new THREE.Vector3();
  if (!leaves.length) return { c, R: new THREE.Vector3(1, 1, 1), ymin: 0, ymax: 1 };
  for (const l of leaves) c.add(l.p);
  c.multiplyScalar(1 / leaves.length);
  const R = new THREE.Vector3();
  let ymin = 1e9, ymax = -1e9;
  for (const l of leaves) {
    R.x = Math.max(R.x, Math.abs(l.p.x - c.x)); R.y = Math.max(R.y, Math.abs(l.p.y - c.y)); R.z = Math.max(R.z, Math.abs(l.p.z - c.z));
    ymin = Math.min(ymin, l.p.y); ymax = Math.max(ymax, l.p.y);
  }
  R.max(new THREE.Vector3(0.5, 0.5, 0.5));
  return { c, R, ymin, ymax };
}

/* ------------------------------------------------------------------ */
/* emission                                                            */
/* ------------------------------------------------------------------ */
function emitWood(b, spec, skel, lod) {
  const maxWoodLevel = lod === 0 || spec.pads ? 99 : spec.levels.length - 1;
  for (const br of skel.all) {
    if (br.level > maxWoodLevel) continue;
    if (br.radii[0] < (lod === 0 ? 0.006 : spec.pads ? 0.01 : 0.025)) continue;
    const sides = br.level === 0 ? (lod === 0 ? spec.trunk.sides ?? 9 : 6) : (lod === 0 ? (br.level === 1 ? 6 : 4) : br.level === 1 ? 4 : 3);
    let pts = br.pts, radii = br.radii, bw = br.bw, brw = br.brw;
    if (lod > 0 && pts.length > 3) { // halve the segment count
      const n0 = pts.length;
      const keep = (_, i) => i % 2 === 0 || i === n0 - 1;
      pts = pts.filter(keep); radii = radii.filter(keep); bw = bw.filter(keep); brw = brw.filter(keep);
    }
    if (br.level === 0 && spec.trunk.flare) { // root flare
      radii = radii.slice(); radii[0] *= spec.trunk.flare;
      if (radii.length > 2) radii[1] *= 1 + (spec.trunk.flare - 1) * 0.3;
      pts = pts.slice(); pts[0] = pts[0].clone(); pts[0].y -= 0.25;
    }
    const ao = br.level === 0 ? 1 : 0.9;
    b.col = spec.bark.map((c) => c * ao);
    b.tint = 0.35;
    tube(b, pts, radii, sides, BAND.BARK, BARK_U_PER_M * (br.level === 0 ? 1 : 1.6), (k) => [bw[k], brw[k], br.phase], br.phase);
  }
}

function leafColour(lf, l, st) {
  const pal = lf.colors;
  const c = pal[Math.floor(l.r2 * pal.length) % pal.length];
  // crown occlusion: inner and lower leaves are darker
  const dx = (l.p.x - st.c.x) / st.R.x, dy = (l.p.y - st.c.y) / st.R.y, dz = (l.p.z - st.c.z) / st.R.z;
  const rr = Math.min(1, Math.sqrt(dx * dx + dy * dy + dz * dz));
  const h = (l.p.y - st.ymin) / Math.max(0.1, st.ymax - st.ymin);
  const ao = (0.42 + 0.58 * Math.pow(rr, 0.9)) * (0.78 + 0.22 * h) * (0.9 + l.r3 * 0.2);
  return [c[0] * ao, c[1] * ao, c[2] * ao];
}

function crownNormal(l, st, upMix, out) {
  out.set((l.p.x - st.c.x) / st.R.x, (l.p.y - st.c.y) / st.R.y, (l.p.z - st.c.z) / st.R.z);
  if (out.lengthSq() < 1e-4) out.set(0, 1, 0);
  out.normalize().addScaledVector(UP, upMix).normalize();
  return out;
}

function emitLeafCards(b, spec, leaves, st, lod, lf = spec.leaf) {
  const step = lod === 0 ? 1 : lf.lod1Step ?? 3;
  const grow = lod === 0 ? 1 : Math.sqrt(step) * 0.92;
  const uvs = lf.tiles.map((t) => (Array.isArray(t) ? t : tileUV(t)));
  const n = new THREE.Vector3(), ax = new THREE.Vector3(), ay = new THREE.Vector3();
  for (let i = 0; i < leaves.length; i += step) {
    const l = leaves[i];
    const s = l.size * grow;
    // card axis: out from the branch, biased by species (up for maples, down for willows)
    ay.set(Math.cos(l.r * 6.283), (l.r3 - 0.5) * 1.2, Math.sin(l.r * 6.283)).addScaledVector(l.bd, 0.8);
    ay.y += lf.up ?? 0.3;
    ay.normalize();
    ax.crossVectors(ay, tmp.set(Math.sin(l.r2 * 9), Math.cos(l.r2 * 7) * 0.5, Math.cos(l.r2 * 9))).normalize();
    if (lf.flat) { // layered foliage: card planes lean towards horizontal
      ay.y *= 1 - lf.flat; ay.normalize();
      ax.crossVectors(ay, UP).normalize();
      ax.applyAxisAngle(ay, (l.r3 - 0.5) * 1.2);
    }
    ax.multiplyScalar(s * 0.5); ay.multiplyScalar(s);
    crownNormal(l, st, lf.normalUp ?? 0.35, n);
    b.col = leafColour(lf, l, st);
    b.tint = lf.tint ?? 1;
    const uv = uvs[Math.floor(l.r3 * uvs.length) % uvs.length];
    const base = tmp2.copy(l.p).addScaledVector(ay, -0.35);
    const w0 = [l.w.bend, l.w.branch + 0.03, 0.18, l.w.phase], w1 = [l.w.bend, l.w.branch + s * 0.1, 1.0, l.w.phase];
    card(b, base, ax, ay, uv, n, w0, w1, lod === 0 && lf.fold ? s * lf.fold : 0);
  }
}

/** Willow curtains: long strands hanging from the outer crown. */
function emitStrands(b, spec, skel, st, rnd, lod, groundY) {
  const S = spec.strands;
  const uvr = tileUV(S.tile);
  const [u0, v0, u1, v1] = uvr;
  const tips = [];
  for (const br of skel.all) {
    if (br.level < 1) continue;
    for (let k = Math.floor(br.pts.length * 0.4); k < br.pts.length; k++) {
      const p = br.pts[k];
      const out = tmp.set(p.x - st.c.x, 0, p.z - st.c.z);
      const rr = Math.hypot(out.x / st.R.x, out.z / st.R.z);
      if (rr < 0.35 || rnd() > S.prob) continue;
      tips.push({ p, w: { bend: br.bw[k], branch: br.brw[k] }, phase: br.phase + rnd(), r: rnd(), r2: rnd() });
    }
  }
  const keep = lod === 0 ? 1 : 2.5;
  const n = new THREE.Vector3(), side = new THREE.Vector3(), out = new THREE.Vector3();
  for (let i = 0; i < tips.length; i += keep) {
    const tp = tips[Math.floor(i)];
    const p = tp.p;
    const maxLen = p.y - groundY - S.clear;
    if (maxLen < 0.8) continue;
    const L = Math.min(maxLen, lerp(S.len[0], S.len[1], tp.r) * (lod === 0 ? 1 : 0.95));
    const width = lerp(S.width[0], S.width[1], tp.r2) * (lod === 0 ? 1 : 1.6);
    out.set(p.x - st.c.x, 0, p.z - st.c.z).normalize();
    side.set(-out.z, 0, out.x).applyAxisAngle(UP, (tp.r - 0.5) * 1.2);
    n.copy(out).multiplyScalar(0.8).addScaledVector(UP, 0.45).normalize();
    const rep = S.repeat;
    const segs = Math.max(2, Math.round(L / (rep * (lod === 0 ? 0.5 : 1))));
    const segL = L / segs;
    b.tint = 1;
    for (let k = 0; k < segs; k++) {
      const t0 = k / segs, t1 = (k + 1) / segs;
      const y0 = p.y - t0 * L, y1 = p.y - t1 * L;
      const o0 = Math.sin(Math.min(1, t0 * 3) * 1.57) * 0.35 * S.arch, o1 = Math.sin(Math.min(1, t1 * 3) * 1.57) * 0.35 * S.arch;
      const a0 = 1 - t0 * 0.6, a1 = 1 - t1 * 0.6; // taper
      const half = lod === 0 ? (k % 2) * 0.5 : 0, span = lod === 0 ? 0.5 : 1;
      const vv0 = lerp(v0, v1, half), vv1 = lerp(v0, v1, half + span);
      const ao = 0.6 + 0.4 * (1 - t0 * 0.5);
      const c = spec.leaf.colors[Math.floor(tp.r2 * spec.leaf.colors.length)];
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

/** Pine cloud pads at branch tips. */
function emitPads(b, spec, skel, rnd, lod) {
  const P = spec.pads;
  const uv = tileUV(P.tile);
  const n = new THREE.Vector3(), ax = new THREE.Vector3(), ay = new THREE.Vector3(), c = new THREE.Vector3();
  const maxL = spec.levels.length;
  for (const br of skel.all) {
    if (br.level < maxL - 1 && br.level !== 0) continue;
    if (br.level === maxL - 1 && br.children.length > 1 && rnd() < 0.6) continue;
    const tip = br.pts[br.pts.length - 1];
    const R = range(rnd, P.radius) * (br.level === maxL ? 0.8 : 1.1);
    const cards = lod === 0 ? P.cards : Math.max(3, Math.round(P.cards / 3));
    const sizeMul = lod === 0 ? 1 : 1.5;
    const pc = tip.clone(); pc.y += R * 0.12;
    const col = P.colors[Math.floor(rnd() * P.colors.length)];
    const w0 = [br.bw[br.bw.length - 1], br.brw[br.brw.length - 1], 0.1, br.phase];
    for (let i = 0; i < cards; i++) {
      const a = rnd() * 6.283, rr = Math.sqrt(rnd()) * R * 0.7;
      const yy = (rnd() - 0.35) * R * 0.38;
      c.set(pc.x + Math.cos(a) * rr, pc.y + yy, pc.z + Math.sin(a) * rr);
      const s = range(rnd, P.size) * sizeMul;
      const rim = i % 3 === 2; // steeper cards give the pad a rounded side silhouette
      ay.set(Math.cos(a + 1.3), rim ? 0.6 + rnd() * 0.5 : (rnd() - 0.5) * 0.7, Math.sin(a + 1.3)).normalize();
      ax.crossVectors(ay, UP).normalize();
      if (ax.lengthSq() < 0.1) ax.set(1, 0, 0);
      ax.applyAxisAngle(ay, (rnd() - 0.5) * 1.1);
      ax.multiplyScalar(s * 0.5); ay.multiplyScalar(s);
      n.set((c.x - pc.x) / R, 1.2 + (c.y - pc.y) / R, (c.z - pc.z) / R).normalize();
      const ao = 0.62 + 0.38 * Math.min(1, (c.y - pc.y + R * 0.2) / (R * 0.4)) * 0.8 + 0.1 * rnd();
      b.col = [col[0] * ao, col[1] * ao, col[2] * ao];
      b.tint = 1;
      const base = tmp.copy(c).addScaledVector(ay, -0.5);
      card(b, base, ax, ay, uv, n, [w0[0], w0[1] + 0.05, 0.2, w0[3]], [w0[0], w0[1] + s * 0.08, 0.7, w0[3]], 0);
    }
  }
}

/* ------------------------------------------------------------------ */
/* public                                                              */
/* ------------------------------------------------------------------ */
/**
 * Build one tree variant. Returns { geo0, geo1, crown: {c, R}, height }.
 * LOD1 shares the skeleton (same silhouette) with coarser wood and fewer, larger cards.
 */
export function buildTree(spec, seed) {
  const out = {};
  for (const lod of [0, 1]) {
    const rnd = mulberry(seed);
    const skel = buildSkeleton(spec, rnd);
    const leaves = placeLeaves(spec, skel, rnd);
    const st = crownStats(leaves.length ? leaves : skel.all.map((b) => ({ p: b.pts[b.pts.length - 1] })));
    const b = new GeoBuilder();
    emitWood(b, spec, skel, lod);
    if (spec.leaf.density > 0) emitLeafCards(b, spec, leaves, st, lod);
    if (spec.flowers) emitLeafCards(b, spec, placeLeaves(spec, skel, mulberry(seed + 3), spec.flowers), st, lod, spec.flowers);
    if (spec.strands) emitStrands(b, spec, skel, st, mulberry(seed + 5), lod, spec.strands.ground ?? 0);
    if (spec.pads) emitPads(b, spec, skel, mulberry(seed + 9), lod);
    out['geo' + lod] = b.build();
    out['tris' + lod] = b.triangles;
    out.crown = st; out.height = skel.H;
  }
  return out;
}

/**
 * Far "impostor-like" cluster: a few large crossed crown cards on an ellipsoid
 * plus a stub trunk. shape: 'round' or 'conifer'. Colour comes from instanceColor.
 */
export function buildFar(shape, tile, seed) {
  const rnd = mulberry(seed);
  const b = new GeoBuilder();
  const H = 10;
  b.col = lin('#9a8f80'); b.tint = 0.3;
  const trunk = [new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(0, H * (shape === 'conifer' ? 0.78 : 0.45), 0)];
  tube(b, trunk, [0.32, 0.18], 4, BAND.BARK, BARK_U_PER_M, () => [0, 0, 0]);
  const uv = tileUV(tile);
  const n = new THREE.Vector3(), ax = new THREE.Vector3(), ay = new THREE.Vector3(), c = new THREE.Vector3();
  const cc = new THREE.Vector3(0, H * 0.62, 0);
  const R = shape === 'conifer' ? new THREE.Vector3(3.2, 3.6, 3.2) : new THREE.Vector3(3.6, 3.3, 3.6);
  const count = shape === 'conifer' ? 12 : 18;
  const lobes = [{ p: cc.clone(), r: 2.4 }];
  for (let k = 0; k < 4; k++) {
    const a = k * 1.9 + rnd();
    lobes.push({ p: new THREE.Vector3(Math.cos(a) * 1.9, cc.y + (rnd() - 0.6) * 2.2, Math.sin(a) * 1.9), r: 1.4 + rnd() * 0.8 });
  }
  lobes.push({ p: new THREE.Vector3(0.4, cc.y + 2.2, -0.3), r: 1.5 });
  for (let i = 0; i < count; i++) {
    let s;
    if (shape === 'conifer') { // continuous tiers of pads hugging the trunk
      const layer = Math.floor(i / 3), a = (i % 3) * 2.1 + layer * 1.1 + rnd() * 0.6;
      const rr = (0.4 + rnd() * 0.5) * (1.6 - layer * 0.3);
      c.set(Math.cos(a) * rr, H * 0.32 + layer * H * 0.16, Math.sin(a) * rr);
      s = 4.3 - layer * 0.6;
      ay.set(Math.cos(a + 1.5), (rnd() - 0.5) * 0.35 + (i % 3 === 0 ? 0.35 : 0), Math.sin(a + 1.5)).normalize();
      ax.crossVectors(ay, UP).normalize();
    } else { // lumpy crown made of a few lobes, not a ball
      const lobe = lobes[i % lobes.length];
      randUnit(rnd, c); c.y *= 0.7;
      c.multiplyScalar(lobe.r * (0.35 + 0.65 * Math.sqrt(rnd()))).add(lobe.p);
      s = 3.2 + rnd() * 1.6;
      ay.set(rnd() - 0.5, 1.0, rnd() - 0.5).normalize();
      ax.set(Math.cos(i * 2.4), 0, Math.sin(i * 2.4));
    }
    ax.multiplyScalar(s * 0.5); ay.multiplyScalar(s);
    n.subVectors(c, cc).divide(R).addScaledVector(UP, 0.4).normalize();
    const ao = 0.65 + 0.35 * Math.min(1, Math.max(0, (c.y - cc.y) / R.y + 0.6));
    b.col = [ao, ao, ao]; b.tint = 1;
    const base = tmp.copy(c).addScaledVector(ay, -0.5);
    card(b, base, ax, ay, uv, n, [(c.y / H) ** 2 * H, 0.1, 0.1, i], [(c.y / H) ** 2 * H, 0.3, 0.4, i], 0);
  }
  return { geo: b.build(), tris: b.triangles };
}
