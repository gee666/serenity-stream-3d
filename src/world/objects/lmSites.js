// Builds one landmark site into a single geometry (site-local parts, baked to world space).
// Local frame: x = metres from the shore into the land (negative in the shallows), y up,
// z along the shore. Everything in the water stays at x >= -0.5 (outside the boat channel).
import * as THREE from 'three';
import { GB, MAT, C, tube, sag, shide, shimenawa, banner, torii, toro, yukimi, chochin, furin, jizo, gable } from './lmParts.js';
import { boulder, stoneParams } from './rocks.js';

const tan = new THREE.Vector2();

/** Frame for a bank site: returns { mtx, ground(u, w), world(u, w) }. */
function frame(ctx, z0, side, across = false) {
  const { riverGeo } = ctx;
  riverGeo.riverTangent(z0, tan);
  const ax = -tan.y, az = tan.x; // across, towards +X
  const ux = across ? ax : ax * side, uz = across ? az : az * side;
  const cx = riverGeo.riverCenter(z0);
  const ox = across ? cx : cx + side * riverGeo.riverHalfWidth(z0);
  const wx = -uz, wz = ux;
  const mtx = new THREE.Matrix4().makeBasis(new THREE.Vector3(ux, 0, uz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(wx, 0, wz));
  mtx.setPosition(ox, 0, z0);
  const world = (u, w) => [ox + ux * u + wx * w, z0 + uz * u + wz * w];
  const ground = (u, w = 0) => { const p = world(u, w); return riverGeo.terrainHeight(p[0], p[1]); };
  return { mtx, world, ground, ox, oz: z0, ux, uz };
}

/** Lowest / highest ground over a footprint. */
function groundSpan(g, u0, u1, w0, w1) {
  let lo = 1e9, hi = -1e9;
  for (let i = 0; i <= 3; i++) for (let j = 0; j <= 3; j++) {
    const y = g(u0 + (u1 - u0) * i / 3, w0 + (w1 - w0) * j / 3);
    lo = Math.min(lo, y); hi = Math.max(hi, y);
  }
  return [lo, hi];
}

function pathStones(b, g, u0, u1, w, R) {
  for (let u = u0; u < u1; u += 0.62 + R() * 0.2) {
    const ww = w + Math.sin(u * 1.3) * 0.25 + (R() - 0.5) * 0.15;
    const r = 0.24 + R() * 0.1;
    const st = new THREE.CylinderGeometry(r, r * 1.05, 0.12, b.hi ? 8 : 5);
    st.scale(1, 1, 0.75 + R() * 0.3);
    st.rotateY(R() * 3);
    st.translate(u, Math.max(g(u, ww), -0.06) + 0.02, ww);
    b.geo(st, C.stoneDk, MAT.STONE, { jitter: 0.25 });
  }
}

function lampAt(L, p, size = 1, water = 0) { L.push(p[0], p[1], p[2], size, water); }

/* ------------------------------------------------------------------ */
/* site kinds                                                          */
/* ------------------------------------------------------------------ */

function siteToro(b, g, L, R) {
  if (R() < 0.55) {
    for (const sd of [-1, 1]) {
      const w = sd * (1.05 + R() * 0.2);
      lampAt(L, toro(b, 2.1, g(2.1, w) - 0.03, w, 0.95 + R() * 0.1), 1, 0);
    }
    pathStones(b, g, 0.4, 3.6, 0, R);
  } else {
    const u = 1.4 + R() * 0.8;
    lampAt(L, toro(b, u, g(u, 0) - 0.03, 0, 1.15 + R() * 0.2), 1.2, 0);
    pathStones(b, g, 0.3, u - 0.4, 0.5, R);
  }
}

function siteYukimi(b, g, L, R) {
  lampAt(L, yukimi(b, 0.32, 0, g, 0.9 + R() * 0.25), 1.1, 1);
  const st = new THREE.CylinderGeometry(0.4, 0.45, 0.2, b.hi ? 9 : 6);
  st.scale(1.2, 1, 0.8);
  st.translate(0.95, g(0.95, 0.7) + 0.02, 0.75);
  b.geo(st, C.stoneDk, MAT.STONE, { jitter: 0.2 });
}

function hokora(b, g, L, R, u, w0, base) {
  // stone plinth, two tiers
  b.box(1.5, 0.3, 1.5, u, base + 0.15, w0, 0, 0, 0, C.stoneDk, MAT.STONE);
  b.box(1.1, 0.22, 1.1, u, base + 0.41, w0, 0, 0, 0, C.stone, MAT.STONE);
  const fy = base + 0.52;
  // wooden body
  b.box(0.7, 0.62, 0.66, u + 0.04, fy + 0.31, w0, 0, 0, 0, C.woodOld, MAT.WOOD);
  for (const sz of [-1, 1]) b.box(0.07, 0.72, 0.07, u - 0.33, fy + 0.36, w0 + sz * 0.33, 0, 0, 0, C.woodDark, MAT.WOOD);
  // lattice doors facing the water (-x)
  b.box(0.02, 0.5, 0.52, u - 0.32, fy + 0.3, w0, 0, 0, 0, C.woodDark, MAT.WOOD);
  if (b.hi) for (let k = -2; k <= 2; k++) b.box(0.03, 0.5, 0.015, u - 0.335, fy + 0.3, w0 + k * 0.1, 0, 0, 0, C.woodOld, MAT.WOOD);
  b.box(0.03, 0.015, 0.52, u - 0.335, fy + 0.42, w0, 0, 0, 0, C.woodOld, MAT.WOOD);
  // veranda step
  b.box(0.22, 0.05, 0.7, u - 0.46, fy + 0.03, w0, 0, 0, 0, C.woodOld, MAT.WOOD);
  // roof, ridge across (along x) so the gable faces the water; copper patina or bark
  const roofC = R() < 0.5 ? C.copper : C.bark;
  const yE = fy + 0.66, yR = fy + 1.02;
  const ang = Math.atan2(yR - yE, 0.4);
  for (const sz of [-1, 1]) {
    const run = 0.62, sl = run / Math.cos(ang);
    b.box(1.25, 0.06, sl, u, yR - (run / 2) * Math.tan(ang), w0 + sz * run / 2, sz * ang, 0, 0, roofC, MAT.ROOF);
  }
  b.box(1.3, 0.1, 0.12, u, yR + 0.04, w0, 0, 0, 0, roofC, MAT.ROOF);
  // chigi (crossed finials) and katsuogi
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.04, 0.34, 0.05, u + sx * 0.6, yR + 0.16, w0 + sz * 0.06, sz * 0.45, 0, 0, C.woodDark, MAT.WOOD);
  if (b.hi) for (const k of [-0.25, 0.1]) b.cyl(0.035, 0.035, 0.24, 8, u + k, yR + 0.12, w0, Math.PI / 2, 0, 0, C.woodDark, MAT.WOOD);
  // shimenawa over the doors
  shimenawa(b, sag([u - 0.4, fy + 0.6, w0 - 0.36], [u - 0.4, fy + 0.6, w0 + 0.36], 0.05, 8), 0.03, 2);
  // lanterns under the eaves and a chime
  lampAt(L, chochin(b, u - 0.55, fy + 0.4, w0 - 0.5, 0.7), 0.8, 0);
  furin(b, u - 0.6, yE - 0.08, w0 + 0.2);
  // offerings: sake bottles, a rice cup, oranges, a sakaki sprig
  if (b.hi) {
    const oy = base + 0.52;
    b.box(0.3, 0.06, 0.4, u - 0.6, oy - 0.08, w0, 0, 0, 0, C.woodNew, MAT.WOOD);
    for (const sz of [-0.12, 0.12]) {
      const prof = [[0, 0], [0.04, 0], [0.05, 0.06], [0.035, 0.12], [0.014, 0.16], [0.014, 0.19], [0, 0.19]].map(([r, y]) => new THREE.Vector2(r, y));
      const bt = new THREE.LatheGeometry(prof, 10);
      bt.translate(u - 0.62, oy - 0.05, w0 + sz);
      b.geo(bt, C.white, MAT.GLAZE);
    }
    b.cyl(0.035, 0.025, 0.04, 10, u - 0.55, oy - 0.03, w0, 0, 0, 0, C.white, MAT.GLAZE);
    for (let k = 0; k < 3; k++) {
      const s = new THREE.SphereGeometry(0.035, 8, 6);
      s.translate(u - 0.66 + k * 0.05, oy - 0.02 + (k === 1 ? 0.04 : 0), w0 - 0.04 + (k === 1 ? 0.02 : 0));
      b.geo(s, C.orange, MAT.GLAZE, { jitter: 0.1 });
    }
    for (let k = 0; k < 5; k++) {
      const lf = new THREE.ConeGeometry(0.03, 0.14, 4);
      lf.rotateZ((R() - 0.5) * 1.2); lf.rotateX((R() - 0.5) * 1.2);
      lf.translate(u - 0.58, oy + 0.08, w0 + 0.19);
      b.geo(lf, C.leaf, MAT.CLOTH, { sway: 0.2 });
    }
  }
  return yE;
}

function siteShrine(b, g, L, R) {
  const u = 4.6;
  const [, hi] = groundSpan(g, u - 0.8, u + 0.8, -0.8, 0.8);
  hokora(b, g, L, R, u, 0, hi - 0.15);
  // small red torii on the path
  const tu = 2.3;
  torii(b, tu, Math.max(g(tu, 0), 0.05), 0, 1.3, 2.1, 0.075, 'z', (sd) => g(tu, sd * 0.65), { plaque: true });
  pathStones(b, g, 0.5, 3.9, 0, R);
  lampAt(L, toro(b, 1.0, g(1.0, 0.95) - 0.03, 0.95, 0.75), 0.8, 0);
  // jizo row on a stone ledge
  const ju = 3.4, jw = -1.7;
  const jy = g(ju, jw);
  b.box(0.5, 0.2, 1.3, ju, jy + 0.05, jw, 0, 0, 0, C.stoneDk, MAT.STONE);
  for (let k = 0; k < 3; k++) jizo(b, ju, jy + 0.15, jw - 0.42 + k * 0.42, 0.85 + R() * 0.3);
  // nobori banners beside the path
  for (const sw of [-1.25, 1.25]) {
    const bu = 1.4 + R() * 0.4, gy = g(bu, sw);
    b.rod([bu, gy - 0.3, sw], [bu, gy + 3.2, sw], 0.035, 0.028, 6, C.bamboo, MAT.WOOD);
    b.rod([bu, gy + 3.0, sw], [bu, gy + 3.0, sw + 0.5 * Math.sign(sw)], 0.015, 0.015, 4, C.bamboo, MAT.WOOD);
    const red = R() < 0.6;
    banner(b, [bu, gy + 2.98, sw], [0, 0, Math.sign(sw)], 0.48, 2.3, C.white, red ? C.clothRed : C.indigo, 2, b.hi ? 7 : 3, { band: 0.14 });
  }
}

function siteTorii(b, g, L, R) {
  const span = 2.8 + R() * 0.8, H = 4.2 + R() * 1.1, r = 0.16 + R() * 0.05;
  const u = -0.1;
  torii(b, u, 0, 0, span, H, r, 'z', (sd) => g(u, sd * span / 2));
  pathStones(b, g, 0.6, 3.2, 0, R);
  for (const sd of [-1, 1]) lampAt(L, toro(b, 3.3, g(3.3, sd * 1.5) - 0.03, sd * 1.5, 0.95), 1, 0);
}

function siteSpan(b, ctx, f, L, R) {
  const { riverGeo } = ctx;
  // Shore crossing along the across axis on each side.
  const edge = (dir) => {
    let s = riverGeo.riverHalfWidth(f.oz) * 0.7;
    for (let i = 0; i < 80; i++) {
      const p = f.world(dir * s, 0);
      if (riverGeo.shoreDistance(p[0], p[1]) > 0.7) break;
      s += 0.1;
    }
    return s;
  };
  const sR = edge(1), sL = edge(-1);
  const span = sR + sL, mid = (sR - sL) / 2;
  const H = Math.min(12.5, Math.max(6.5, 0.55 * span + 2)), r = Math.min(0.46, Math.max(0.26, span * 0.022));
  const gp = (sd) => f.ground(mid + sd * span / 2, 0);
  const y0 = Math.max(gp(-1), gp(1));
  torii(b, mid, y0, 0, span, H - (y0), r, 'x', gp);
  for (const sd of [-1, 1]) {
    const x = mid + sd * (span / 2 + 1.2);
    lampAt(L, toro(b, x, f.ground(x, 1.6) - 0.03, 1.6, 1.0), 1, 1);
  }
}

function siteJetty(b, g, L, R) {
  const len = 5.2 + R() * 2, y = 0.55, u0 = -0.4, u1 = 0.9;
  const z0 = -len / 2;
  for (let z = z0; z < z0 + len; z += 0.2) b.box(u1 - u0, 0.05, 0.18, (u0 + u1) / 2, y, z + 0.1, 0, 0, (R() - 0.5) * 0.02, C.woodGrey, MAT.WOOD, { jitter: 0.2 });
  for (const u of [u0 + 0.06, u1 - 0.06]) {
    b.box(0.1, 0.14, len, u, y - 0.1, 0, 0, 0, 0, C.woodDark, MAT.WOOD);
    for (let z = z0 + 0.1; z <= z0 + len; z += 1.5) b.cyl(0.07, 0.08, y + 1.2, 8, u, y - 0.6 - 0.05 + 0.02, z, 0, 0, 0, C.woodDark, MAT.WOOD);
  }
  // ramp to the bank
  const top = g(2.4, 0) + 0.05;
  for (let u = u1; u < 2.4; u += 0.2) {
    const t = (u - u1) / (2.4 - u1);
    b.box(0.18, 0.05, 1.0, u + 0.1, y + (top - y) * t, 0, 0, 0, 0, C.woodGrey, MAT.WOOD, { jitter: 0.2 });
  }
  // mooring posts with rope coils and a lantern post at the outer end
  const zEnd = z0 + len - 0.2;
  for (const [u, z] of [[u0 + 0.06, z0 + 0.1], [u0 + 0.06, zEnd]]) {
    b.cyl(0.09, 0.1, 1.9, 9, u, 0.15, z, 0, 0, 0, C.woodDark, MAT.WOOD);
    if (b.hi) for (let k = 0; k < 3; k++) b.geo(new THREE.TorusGeometry(0.12, 0.022, 5, 12).rotateX(Math.PI / 2).translate(u, 0.82 + k * 0.045, z), C.rope, MAT.STRAW);
  }
  b.cyl(0.06, 0.07, 1.6, 8, u1 - 0.06, y + 0.8, zEnd, 0, 0, 0, C.woodDark, MAT.WOOD);
  b.box(0.5, 0.05, 0.05, u1 - 0.3, y + 1.55, zEnd, 0, 0, 0, C.woodDark, MAT.WOOD);
  lampAt(L, chochin(b, u1 - 0.5, y + 1.3, zEnd, 0.8), 0.9, 1);
  // moored boat, drawn up on the beach beyond the jetty end
  const bz = z0 - 2.6;
  const yaw = 0.25 + R() * 0.2;
  boat(b, 0.12, bz, yaw, R);
  tube(b, sag([u0 + 0.06, 0.8, z0 + 0.1], [0.3, 0.3, bz + 1.6], 0.3, 6), () => 0.012, C.rope, MAT.STRAW);
}

/** Small wooden river boat at (u, w) with a straw mat cover. Hull in the shallows. */
function boat(b, u, w, yaw, R) {
  const Lh = 3.8, B = 0.95, D = 0.36;
  const pos = [], idx = [];
  const NS = 10, NR = 7;
  for (let i = 0; i <= NS; i++) {
    const t = i / NS, s = (t - 0.5) * Lh;
    const bow = t > 0.5 ? Math.pow((t - 0.5) * 2, 2.2) : Math.pow((0.5 - t) * 2, 4) * 0.4;
    const half = B / 2 * (1 - bow * 0.92);
    const sheer = D + 0.18 * Math.pow(Math.abs(t - 0.45) * 2, 2.5);
    for (let k = 0; k <= NR; k++) {
      const a = k / NR; // 0 sheer left -> bottom -> sheer right
      const ang = (a - 0.5) * Math.PI;
      const x = Math.sin(ang) * half;
      const y = -0.12 + (1 - Math.cos(ang) ** 0.6) * sheer + (t > 0.5 ? bow * 0.15 : 0);
      pos.push(x, y, s);
    }
  }
  for (let i = 0; i < NS; i++) for (let k = 0; k < NR; k++) { const a = i * (NR + 1) + k, c = a + NR + 1; idx.push(a, a + 1, c, a + 1, c + 1, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(u, 0.02, w);
  g.applyMatrix4(m);
  b.geo(g, C.woodOld, MAT.WOOD, { jitter: 0.1 });
  const P = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(m).toArray();
  for (const z of [-0.6, 0.5]) b.beam(P(-0.4, 0.2, z), P(0.4, 0.2, z), 0.18, 0.04, C.woodGrey, MAT.WOOD);
  // tomabune cover: a half barrel of straw mats
  if (b.hi) {
    const cov = new THREE.CylinderGeometry(0.46, 0.46, 1.3, 10, 1, true, -Math.PI / 2, Math.PI);
    cov.rotateX(Math.PI / 2);
    cov.translate(0, 0.22, -0.2);
    cov.applyMatrix4(m);
    b.geo(cov, C.thatch, MAT.STRAW, { jitter: 0.1 });
  }
  b.rod(P(0, 0.3, -1.4), P(0.05, 2.8, -1.9), 0.025, 0.02, 5, C.bamboo, MAT.WOOD);
  void R;
}

function siteHut(b, g, L, R) {
  const u0 = -0.35, u1 = 2.9, w0 = -1.7, w1 = 1.7, fy = 1.35;
  // stilts
  for (const u of [u0 + 0.1, 1.2, u1 - 0.1]) for (const w of [w0 + 0.1, 0, w1 - 0.1]) {
    const gy = g(u, w);
    b.cyl(0.07, 0.08, fy - gy + 0.5, 7, u, (fy + gy - 0.5) / 2, w, 0, 0, (R() - 0.5) * 0.06, C.woodDark, MAT.WOOD);
  }
  b.box(u1 - u0, 0.08, w1 - w0, (u0 + u1) / 2, fy, 0, 0, 0, 0, C.woodGrey, MAT.WOOD);
  if (b.hi) for (let u = u0 + 0.1; u < 0.5; u += 0.18) b.box(0.16, 0.03, w1 - w0 - 0.02, u, fy + 0.055, 0, 0, 0, 0, C.woodGrey, MAT.WOOD, { jitter: 0.25 });
  // room
  const ru0 = 0.55, ru1 = u1 - 0.05, wh = 1.75;
  b.box(0.06, wh, w1 - w0 - 0.2, ru1, fy + wh / 2, 0, 0, 0, 0, C.woodOld, MAT.WOOD);
  for (const w of [w0 + 0.13, w1 - 0.13]) b.box(ru1 - ru0, wh, 0.06, (ru0 + ru1) / 2, fy + wh / 2, w, 0, 0, 0, C.woodOld, MAT.WOOD);
  // Overlapping weatherboards, corner posts and sill beams.
  for (const side of [-1, 1]) {
    const z = side * 1.61;
    for (let i = 0; i < 13; i++) {
      b.box(ru1 - ru0, .134, .043, 1.7, fy + (i + .5) * wh / 13, z, side * .12, 0, 0, C.woodOld, MAT.WOOD, { jitter: .62 });
    }
    for (const x of [ru0, 1.7, ru1]) b.box(.105, wh, .13, x, fy + wh / 2, z, 0, 0, 0, C.woodDark, MAT.WOOD);
    for (const y of [fy, fy + wh]) b.box(3.4, .15, .16, 1.3, y, z, 0, 0, 0, C.woodDark, MAT.WOOD);
    b.rod([-.24, fy - .85, z], [.65, fy, z], .061, .063, 6, C.woodOld, MAT.WOOD);
  }
  for (const w of [-1.55, -.45, .34, 1.35, 1.55]) b.box(.12, wh, .09, ru0 - .055, fy + wh / 2, w, 0, 0, 0, C.woodDark, MAT.WOOD);
  // front wall with a shoji window and an open doorway
  b.box(0.06, wh, 1.1, ru0, fy + wh / 2, -1.0, 0, 0, 0, C.woodOld, MAT.WOOD);
  b.box(0.06, 0.55, 2.0, ru0, fy + wh - 0.27, 0.45, 0, 0, 0, C.woodOld, MAT.WOOD);
  b.box(0.06, 0.6, 2.0, ru0, fy + 0.3, 0.45, 0, 0, 0, C.woodOld, MAT.WOOD);
  b.box(0.03, 0.6, 0.9, ru0 - 0.01, fy + 0.9, 0.85, 0, 0, 0, C.paper, MAT.PAPER, { glow: 1.1 });
  for (let k = 0; k < 4; k++) b.box(0.06, 0.6, 0.04, ru0 - 0.05, fy + 0.9, 0.45 + k * 0.27, 0, 0, 0, C.woodDark, MAT.WOOD);
  b.box(0.04, 0.02, 0.9, ru0 - 0.03, fy + 0.9, 0.85, 0, 0, 0, C.woodDark, MAT.WOOD);
  b.box(0.02, 1.2, 0.5, ru0 + 0.03, fy + 0.62, 0.0, 0, 0, 0, C.paper, MAT.PAPER, { glow: 0.6 });
  lampAt(L, [ru0 - 0.1, fy + 0.9, 0.85], 1.3, 1);
  // railing on the veranda
  for (const w of [w0 + 0.05, w1 - 0.05]) b.box(0.05, 0.05, 0.05, u0 + 0.05, fy + 0.5, w, 0, 0, 0, C.woodDark, MAT.WOOD);
  b.box(0.05, 0.05, w1 - w0, u0 + 0.05, fy + 0.55, 0, 0, 0, 0, C.woodDark, MAT.WOOD);
  for (let w = w0 + 0.05; w <= w1; w += 0.85) b.box(0.05, 0.55, 0.05, u0 + 0.05, fy + 0.28, w, 0, 0, 0, C.woodDark, MAT.WOOD);
  // thatched gable roof, ridge along the shore
  const cx = (u0 + u1) / 2 + 0.2;
  gable(b, cx, w0, w1, fy + wh, fy + wh + 1.1, (u1 - u0) / 2 - 0.1, C.thatch, MAT.STRAW, 0.22, 0.4);
  // The distant roof uses the gable alone so the hut fits its low-detail slot.
  if (b.hi) for (const s of [-1, 1]) {
    for (let i = 0; i < 48; i++) {
      const z = -2.08 + i * .088;
      b.rod([cx, fy + wh + 1.18, z], [cx + s * (1.92 + R() * .07), fy + wh - .17, z], .078, .1, 6, C.thatch, MAT.STRAW, { jitter: .56 });
    }
  }
  b.box(0.3, 0.16, w1 - w0 + 0.9, cx, fy + wh + 1.18, 0, 0, 0, 0, C.woodDark, MAT.WOOD);
  for (let k = -1; k <= 1; k++) b.box(0.42, 0.08, 0.08, cx, fy + wh + 1.25, k * 0.9, 0, 0, 0, C.woodDark, MAT.WOOD);
  // lantern on the corner post and a wind chime
  lampAt(L, chochin(b, u0 + 0.05, fy + 1.2, w1 - 0.1, 0.75, C.paper), 0.9, 1);
  furin(b, u0 + 0.2, fy + wh + 0.15, -0.6);
  // ladder to the water
  for (const w of [-0.3, 0.3]) b.rod([u0 + 0.02, -0.3, -1.2 + w], [u0 + 0.14, fy, -1.2 + w], 0.03, 0.03, 5, C.bamboo, MAT.WOOD);
  for (let k = 0; k < 4; k++) { const t = (k + 0.5) / 4; b.box(0.04, 0.04, 0.6, u0 + 0.02 + 0.12 * t, -0.3 + (fy + 0.3) * t, -1.2, 0, 0, 0, C.bamboo, MAT.WOOD); }
  // drying rack with a net and fish traps
  const ru = 3.7;
  for (const w of [-1.3, 1.3]) b.rod([ru, g(ru, w) - 0.2, w], [ru, g(ru, w) + 1.9, w], 0.03, 0.03, 5, C.bamboo, MAT.WOOD);
  const ry = g(ru, 0) + 1.85;
  b.rod([ru, ry, -1.4], [ru, ry, 1.4], 0.02, 0.02, 5, C.bamboo, MAT.WOOD);
  banner(b, [ru, ry, -1.25], [0, 0, 1], 2.5, 1.35, C.net, C.net, 4, b.hi ? 5 : 2, { swayFn: (x, y) => 0.15 + 0.5 * (ry - y) });
  if (b.hi) for (let k = 0; k < 3; k++) {
    const w = 1.7 + k * 0.45, gy = g(ru - 0.4, w);
    b.cyl(0.14, 0.2, 0.55, 9, ru - 0.4, gy + 0.25, w, Math.PI / 2 * (k === 2 ? 1 : 0), 0, 0, C.bambooDk, MAT.STRAW);
  }
}

function siteMill(b, g, L, R, wheels) {
  const hu0 = 1.4, hu1 = 5.4, hw = 2.0;
  const [, hi] = groundSpan(g, hu0, hu1, -hw, hw);
  const fy = hi + 0.1;
  const [lo] = groundSpan(g, hu0, hu1, -hw, hw);
  // stone foundation
  b.box(hu1 - hu0 + 0.2, fy - lo + 0.4, hw * 2 + 0.2, (hu0 + hu1) / 2, (fy + lo - 0.4) / 2, 0, 0, 0, 0, C.stoneDk, MAT.STONE);
  const H = 2.5;
  // plaster walls with dark timber frame
  b.box(hu1 - hu0, H, hw * 2, (hu0 + hu1) / 2, fy + H / 2, 0, 0, 0, 0, C.plaster, MAT.PLASTER);
  for (const u of [hu0 - 0.01, hu1 + 0.01]) {
    for (const w of [-hw, -hw / 3, hw / 3, hw]) b.box(0.08, H, 0.14, u, fy + H / 2, w, 0, 0, 0, C.woodDark, MAT.WOOD);
    b.box(0.08, 0.14, hw * 2, u, fy + H - 0.07, 0, 0, 0, 0, C.woodDark, MAT.WOOD);
    b.box(0.08, 0.3, hw * 2 + 0.05, u, fy + 0.15, 0, 0, 0, 0, C.woodDark, MAT.WOOD);
  }
  for (const w of [-hw - 0.01, hw + 0.01]) for (const u of [hu0, (hu0 + hu1) / 2, hu1]) b.box(0.14, H, 0.08, u, fy + H / 2, w, 0, 0, 0, C.woodDark, MAT.WOOD);
  // windows facing the river (glow at night) and a door
  b.box(0.04, 0.55, 0.8, hu0 - 0.03, fy + 1.45, -0.9, 0, 0, 0, C.paper, MAT.PAPER, { glow: 1.0 });
  b.box(0.04, 0.55, 0.8, hu0 - 0.03, fy + 1.45, 0.9, 0, 0, 0, C.paper, MAT.PAPER, { glow: 1.0 });
  lampAt(L, [hu0 - 0.15, fy + 1.45, 0], 1.4, 0);
  b.box(0.04, 1.8, 0.9, hu0 + 1.0, fy + 0.9, -hw - 0.03, 0, 0, 0, C.woodDark, MAT.WOOD);
  // tiled gable roof
  gable(b, (hu0 + hu1) / 2, -hw, hw, fy + H, fy + H + 1.5, (hu1 - hu0) / 2, C.tile, MAT.ROOF, 0.14, 0.55);
  // wheel: separate rotating instance; axle and bearings here
  const wu = -0.2, wy = 1.0, wR = 1.55;
  b.box(0.16, wy + 0.8, 0.16, wu + 0.45, (wy - 0.8) / 2 + 0.1, 0, 0, 0, 0, C.woodDark, MAT.WOOD);
  b.rod([wu - 0.3, wy, 0], [hu0, wy, 0], 0.09, 0.09, 10, C.woodDark, MAT.WOOD);
  wheels.push({ u: wu, y: wy, w: 0, r: wR });
  // flume on trestles from upstream, pouring over the top of the wheel
  const fl = wy + wR + 0.25;
  b.box(0.45, 0.06, 5.6, wu, fl, -2.9, 0, 0, 0, C.woodOld, MAT.WOOD);
  for (const du of [-0.22, 0.22]) b.box(0.05, 0.28, 5.6, wu + du, fl + 0.12, -2.9, 0, 0, 0, C.woodOld, MAT.WOOD);
  for (let z = -5.4; z < -0.6; z += 1.5) {
    const gy = g(wu + 0.5, z);
    b.rod([wu + 0.5, gy - 0.3, z], [wu + 0.2, fl - 0.05, z], 0.05, 0.05, 6, C.woodDark, MAT.WOOD);
    b.rod([wu - 0.1, Math.max(gy, g(wu - 0.1, z)) - 0.3, z], [wu - 0.1, fl - 0.05, z], 0.05, 0.05, 6, C.woodDark, MAT.WOOD);
  }
  // water sheet falling from the flume
  b.box(0.36, 0.5, 0.05, wu, fl - 0.2, -0.05, 0.25, 0, 0, L_WATER, MAT.GLAZE, { glow: 0.08 });
  void R; void L;
}
const L_WATER = [0.55, 0.72, 0.78];

/** Water wheel in wheel-local space (axis along x, which becomes the site x axis). */
export function wheelGeometry(hi = true) {
  const b = new GB(5, hi);
  const R0 = 1.55, W = 0.42;
  for (const x of [-W / 2, W / 2]) {
    const rim = new THREE.TorusGeometry(R0, 0.05, 5, hi ? 32 : 16);
    rim.rotateY(Math.PI / 2); rim.translate(x, 0, 0);
    b.geo(rim, C.woodDark, MAT.WOOD);
    const rim2 = new THREE.TorusGeometry(R0 * 0.62, 0.04, 5, hi ? 24 : 12);
    rim2.rotateY(Math.PI / 2); rim2.translate(x, 0, 0);
    b.geo(rim2, C.woodDark, MAT.WOOD);
  }
  const n = 16;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    b.box(W + 0.06, 0.3, 0.035, 0, sa * (R0 - 0.1), ca * (R0 - 0.1), -a, 0, 0, C.woodOld, MAT.WOOD);
    if (k % 2 === 0) for (const x of [-W / 2, W / 2]) b.box(0.06, 0.06, R0 * 2 - 0.05, x, 0, 0, a, 0, 0, C.woodDark, MAT.WOOD);
  }
  b.cyl(0.16, 0.16, W + 0.1, 10, 0, 0, 0, 0, 0, Math.PI / 2, C.woodDark, MAT.WOOD);
  return b.build();
}

function siteStones(b, g, L, R) {
  // Meoto-iwa: a great stone and its companion joined by a shimenawa; stepping stones in front.
  const big = { u: 1.2 + R() * 0.4, w: -1.4, R: 1.15 + R() * 0.3, H: 1.9 + R() * 0.5 };
  const sm = { u: 0.8 + R() * 0.4, w: 1.5, R: 0.75 + R() * 0.2, H: 1.2 + R() * 0.3 };
  const tops = [];
  for (const s of [big, sm]) {
    const P = stoneParams(R, s.R);
    P.moss = 0.9; P.lichen = 0.8;
    const geo = boulder(s.R, s.H, b.hi ? 6 : 3, P, 0, 0);
    const gy = g(s.u, s.w);
    geo.translate(s.u, gy - 0.1, s.w);
    b.geo(geo, C.stone, MAT.STONE, { jitter: 0.05, useColors: true });
    tops.push([s.u, gy + s.H * 0.72, s.w]);
  }
  shimenawa(b, sag(tops[0], tops[1], 0.35, 12), 0.1, 4);
  for (let k = 0; k < 6; k++) {
    const u = 0.12 + k * 0.5, w = Math.sin(k * 1.1) * 0.45;
    const r = 0.26 + R() * 0.08;
    const st = new THREE.CylinderGeometry(r, r * 1.08, 0.3, b.hi ? 9 : 6);
    st.scale(1, 1, 0.8 + R() * 0.25);
    st.rotateY(R() * 3);
    st.translate(u, Math.max(g(u, w), -0.25) + 0.02, w);
    b.geo(st, C.stoneDk, MAT.STONE, { jitter: 0.25 });
  }
}

function siteTree(b, g, L, R) {
  // An ancient trunk (goshinboku) with buttress roots, broken limbs and a shimenawa.
  const u = 2.4, gy = g(u, 0);
  const pos = [], idx = [];
  const NR = b.hi ? 20 : 10, NH = b.hi ? 16 : 7, Ht = 4.3;
  const o = R() * 10;
  for (let j = 0; j <= NH; j++) {
    const t = j / NH, y = t * Ht;
    const r0 = 0.7 * (1 - 0.3 * t) + 0.6 * Math.exp(-y / 0.5);
    const lean = Math.sin(t * 2 + o) * 0.25 * t;
    for (let k = 0; k <= NR; k++) {
      const a = (k / NR) * Math.PI * 2;
      const butt = Math.exp(-y / 0.8) * 0.6 * Math.pow(Math.abs(Math.sin(a * 2.5 + o)), 3);
      const gn = 1 + 0.12 * Math.sin(a * 3 + y * 1.7 + o) + 0.08 * Math.sin(a * 7 - y * 3) + 0.05 * Math.sin(a * 13 + y * 5);
      const r = (r0 + butt) * gn;
      // jagged broken top
      const jag = j === NH ? -0.5 * Math.abs(Math.sin(a * 2 + o)) - 0.3 * Math.abs(Math.sin(a * 5)) : 0;
      pos.push(u + Math.cos(a) * r + lean, gy - 0.3 + y + jag, Math.sin(a) * r);
    }
  }
  for (let j = 0; j < NH; j++) for (let k = 0; k < NR; k++) { const a = j * (NR + 1) + k, c = a + NR + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  tg.setIndex(idx);
  tg.computeVertexNormals();
  b.geo(tg, C.trunk, MAT.WOOD, {
    jitter: 0.05,
    colFn: (x, y, z, out, base) => {
      const m = Math.min(1, Math.max(0, Math.sin(z * 1.3 + x * 0.7 + y * 0.9 + o) * 0.5 + Math.sin(x * 4.1 - z * 3.3 + y * 2.2) * 0.3)) * (y - gy < 1.6 ? 0.6 : 0.25);
      out[0] = base[0] + (C.moss[0] - base[0]) * m; out[1] = base[1] + (C.moss[1] - base[1]) * m; out[2] = base[2] + (C.moss[2] - base[2]) * m;
    },
  });
  // broken limbs
  for (let k = 0; k < 2; k++) {
    const a = o + k * 2.6, y = gy + Ht * (0.55 + k * 0.18);
    const r = 0.26 - k * 0.06;
    b.rod([u + Math.cos(a) * 0.3, y - 0.4, Math.sin(a) * 0.3], [u + Math.cos(a) * 1.0, y + 0.35, Math.sin(a) * 1.0], r, r * 0.75, 9, C.trunk, MAT.WOOD);
  }
  // young shoots of green from the old wood
  if (b.hi) for (let k = 0; k < 7; k++) {
    const a = o + k * 0.9, y = gy + Ht * (0.5 + 0.4 * b.R());
    const lf = new THREE.IcosahedronGeometry(0.28 + b.R() * 0.2, 0);
    lf.scale(1, 0.7, 1);
    lf.translate(u + Math.cos(a) * 0.85, y, Math.sin(a) * 0.85);
    b.geo(lf, C.leaf, MAT.CLOTH, { sway: 0.15, jitter: 0.3 });
  }
  // shimenawa round the trunk at chest height
  const ry = gy + 1.5;
  const rr0 = (0.7 * (1 - 0.3 * 1.8 / Ht) + 0.6 * Math.exp(-1.8 / 0.5)) * 1.2;
  const ring = [];
  for (let k = 0; k <= 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    const rr = (0.7 * (1 - 0.3 * 1.8 / Ht) + 0.6 * Math.exp(-1.8 / 0.5)) * 1.2;
    ring.push([u + Math.cos(a) * rr + Math.sin(1.8 / Ht * 2 + o) * 0.25 * 1.8 / Ht, ry, Math.sin(a) * rr]);
  }
  tube(b, ring, () => 0.08, C.straw, MAT.STRAW, { twist: 1, radial: 9 });
  if (b.hi) for (let k = 0; k < 5; k++) {
    const a = Math.PI * (0.6 + k * 0.2);
    shide(b, [u + Math.cos(a) * (rr0 + 0.06) + Math.sin(1.8 / Ht * 2 + o) * 0.25 * 1.8 / Ht, ry - 0.06, Math.sin(a) * (rr0 + 0.06)], a + Math.PI / 2, 0.4, 0.07);
  }
  // offering stone and a low fence of stakes
  b.box(0.5, 0.25, 0.4, u - 1.3, g(u - 1.3, 0) + 0.1, 0, 0, 0.2, 0, C.stoneDk, MAT.STONE);
  for (let k = 0; k < 9; k++) {
    const a = Math.PI * (0.55 + k * 0.11);
    const x = u + Math.cos(a) * 1.7, z = Math.sin(a) * 1.7;
    b.cyl(0.035, 0.035, 0.55, 5, x, g(x, z) + 0.22, z, 0, 0, 0, C.woodNew, MAT.WOOD);
  }
}

function siteKoinobori(b, g, L, R) {
  const u = 3.4 + R(), gy = g(u, 0);
  const Hp = 7.5;
  b.rod([u, gy - 0.5, 0], [u, gy + Hp, 0], 0.07, 0.045, 8, C.woodNew, MAT.WOOD);
  const ball = new THREE.SphereGeometry(0.1, 10, 8);
  ball.translate(u, gy + Hp + 0.12, 0);
  b.geo(ball, C.gold, MAT.METAL);
  // arrow wheel (yaguruma)
  for (let k = 0; k < 4; k++) b.box(0.02, 0.7, 0.03, u + 0.05, gy + Hp - 0.15, 0, k * Math.PI / 4, 0, 0, C.gold, MAT.METAL);
  // streamers: windsock, black, red, blue carp
  const fly = [[0, 1.9, null], [0.85, 2.4, C.black], [1.65, 2.0, C.clothRed], [2.4, 1.6, C.indigo]];
  for (const [dy, len, col] of fly) {
    const y0 = gy + Hp - 0.5 - dy;
    carp(b, u, y0, 0, len, col, R);
  }
  // a little bamboo fence at its foot
  for (let k = -3; k <= 3; k++) b.cyl(0.025, 0.025, 0.6, 5, u - 0.9, g(u - 0.9, k * 0.4) + 0.25, k * 0.4, 0, 0, 0, C.bamboo, MAT.WOOD);
  b.box(0.03, 0.03, 2.6, u - 0.9, g(u - 0.9, 0) + 0.45, 0, 0, 0, 0, C.bamboo, MAT.WOOD);
}

/** One carp streamer (or the five-colour windsock when col is null) flying along +z from the pole. */
function carp(b, u, y, w, len, col, R) {
  const NS = b.hi ? 12 : 6, NR = b.hi ? 10 : 6;
  const pos = [], idx = [], cols = [];
  const five = [C.indigo, C.clothRed, C.white, C.gold, C.green];
  for (let i = 0; i <= NS; i++) {
    const t = i / NS;
    const r = col ? (0.18 + 0.32 * Math.sin(Math.PI * Math.min(1, t * 1.25 + 0.1)) * (1 - 0.6 * t)) * len / 2.2 : 0.2 * (1 - 0.2 * t);
    for (let k = 0; k <= NR; k++) {
      const a = (k / NR) * Math.PI * 2;
      pos.push(u + Math.cos(a) * r, y - t * len * 0.25 + Math.sin(a) * r, w + 0.15 + t * len);
      let c = col ?? five[k % 5];
      if (col) {
        const belly = Math.sin(a) < -0.4 ? 1 : 0;
        const scale = (Math.sin(t * 40) > 0.6 && t > 0.2 && t < 0.8) ? 0.75 : 1;
        c = belly ? C.white : [c[0] * scale + 0.02, c[1] * scale + 0.02, c[2] * scale + 0.02];
        if (t < 0.12 && Math.abs(Math.cos(a)) > 0.85 && Math.sin(a) > 0) c = C.gold; // eye
      }
      cols.push(c);
    }
  }
  for (let i = 0; i < NS; i++) for (let k = 0; k < NR; k++) { const a = i * (NR + 1) + k, c = a + NR + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  let vi = 0;
  const seed = R();
  b.geo(g, C.white, MAT.CLOTH, {
    seed, jitter: 0,
    swayFn: (x, yy, z) => Math.min(1, Math.max(0, (z - w - 0.15) / len)) * 1.3 + 0.05,
    colFn: (x, yy, z, out) => { const c = cols[vi++]; out[0] = c[0]; out[1] = c[1]; out[2] = c[2]; },
  });
  b.rod([u, y + 0.2, w], [u, y + 0.1, w + 0.15], 0.006, 0.006, 3, C.black, MAT.WOOD);
}

function siteFlags(b, g, L, R) {
  const u = 1.6 + R() * 0.6;
  const zA = -4.2, zB = 4.2;
  const ga = g(u, zA), gb = g(u, zB);
  b.rod([u, ga - 0.4, zA], [u, ga + 3.0, zA], 0.045, 0.035, 6, C.bamboo, MAT.WOOD);
  b.rod([u, gb - 0.4, zB], [u, gb + 3.0, zB], 0.045, 0.035, 6, C.bamboo, MAT.WOOD);
  const a = [u, ga + 2.9, zA], c = [u, gb + 2.9, zB];
  tube(b, sag(a, c, 0.6, 12), () => 0.008, C.rope, MAT.STRAW, { radial: 4 });
  const n = b.hi ? 18 : 9;
  const cols = [C.indigo, C.white, C.clothRed, C.green, C.gold];
  for (let k = 1; k < n; k++) {
    const t = k / n;
    const p = [u, a[1] + (c[1] - a[1]) * t - 0.6 * 4 * t * (1 - t), zA + (zB - zA) * t];
    const col = cols[k % 5];
    banner(b, [p[0], p[1] - 0.02, p[2] - 0.13], [0, 0, 1], 0.26, 0.34, col, col, 1, 2, { swayFn: (x, y) => 0.15 + 0.85 * (p[1] - y) / 0.34 });
  }
}

const BUILD = {
  toro: siteToro, yukimi: siteYukimi, shrine: siteShrine, torii: siteTorii, jetty: siteJetty,
  hut: siteHut, stones: siteStones, tree: siteTree, koinobori: siteKoinobori, flags: siteFlags,
};

/**
 * Build a site. Returns { geo (world space), lamps: Float32Array [x,y,z,size,water]*, wheels: [{pos, axis}], x, z, r }.
 */
export function buildSite(ctx, site, hi) {
  const z0 = ctx.coords.wz(site.d);
  const f = frame(ctx, z0, site.side || 1, site.kind === 'span');
  const b = new GB(site.seed + 3, hi);
  const R = b.R;
  const L = [];
  const wheels = [];
  if (site.kind === 'span') siteSpan(b, ctx, f, L, R);
  else if (site.kind === 'mill') siteMill(b, f.ground, L, R, wheels);
  else (BUILD[site.kind] ?? siteToro)(b, f.ground, L, R);
  const geo = b.build();
  geo.applyMatrix4(f.mtx);
  geo.computeBoundingSphere();
  const v = new THREE.Vector3();
  const lamps = new Float32Array(L.length);
  for (let i = 0; i < L.length; i += 5) {
    v.set(L[i], L[i + 1], L[i + 2]).applyMatrix4(f.mtx);
    lamps[i] = v.x; lamps[i + 1] = v.y; lamps[i + 2] = v.z; lamps[i + 3] = L[i + 3]; lamps[i + 4] = L[i + 4] || (site.kind === 'span' || L[i] < 5) ? 1 : 0;
  }
  const wl = wheels.map((w) => ({
    pos: new THREE.Vector3(w.u, w.y, w.w).applyMatrix4(f.mtx),
    axis: new THREE.Vector3(f.ux, 0, f.uz),
    yaw: Math.atan2(-f.uz, f.ux),
    r: w.r,
  }));
  const bs = geo.boundingSphere;
  return { geo, lamps, wheels: wl, x: bs.center.x, z: bs.center.z, r: bs.radius };
}
