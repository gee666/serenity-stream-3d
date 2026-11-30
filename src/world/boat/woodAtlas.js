// Procedural wood atlas painted on canvases: 16 horizontal strips, each one a
// different board (side grain, u along the length), plus a row of end-grain tiles.
// Albedo (sRGB), tangent-space normal and roughness are derived from the same
// wood model: growth rings cut by the plank face (cathedral figure), fibres,
// pores, knots with swirled rings, sapwood, mineral streaks, wear.
import * as THREE from 'three';

export const NS = 16;          // strips
export const LEN = 2.2;        // metres of board per u = 1 (u repeats seamlessly)
export const WID = 0.17;       // metres of board across one strip
export const END = 15;         // end grain strip index (16 tiles of WID x WID)
const MARGIN = 0.035;

/** Texture v for strip s at across-board fraction w (0..1). */
export function stripV(s, w) { return 1 - (s + MARGIN + THREE.MathUtils.clamp(w, 0, 1) * (1 - 2 * MARGIN)) / NS; }
/** End-grain tile uv. a, b in 0..1 inside the tile. */
export function endUV(tile, a, b) {
  const t = ((tile % 16) + 16) % 16;
  return [(t + 0.06 + THREE.MathUtils.clamp(a, 0, 1) * 0.88) / 16, stripV(END, b)];
}
/** Strip roles */
export const STRIP = {
  hull: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], floor: [10, 11], thwart: 12, dark: 13, bamboo: 14, end: END,
};

// ---------------------------------------------------------------- noise
function hash2(ix, iy, seed) {
  let h = (Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy + 0x3c6ef372, 0x165667b1) ^ seed) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Value noise, periodic in x with integer period px. */
function vn(x, y, px, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px;
  const a = hash2(x0, yi, seed), b = hash2(x1, yi, seed), c = hash2(x0, yi + 1, seed), d = hash2(x1, yi + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const rng = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const srgb = (r, g, b) => [r / 255, g / 255, b / 255];

// ---------------------------------------------------------------- board recipes
// early/late in display sRGB 0..1. freq rings per metre. depth: pith distance to face.
const CEDAR = [
  { e: srgb(186, 128, 84), l: srgb(122, 70, 42), freq: 285, depth: 0.06, cath: 0.010, knots: 1 },
  { e: srgb(196, 140, 92), l: srgb(134, 82, 50), freq: 228, depth: 0.09, cath: 0.014, knots: 0, sap: 1 },
  { e: srgb(170, 112, 74), l: srgb(108, 60, 38), freq: 323, depth: 0.04, cath: 0.008, knots: 2 },
  { e: srgb(192, 136, 90), l: srgb(128, 78, 48), freq: 257, depth: 0.12, cath: 0.016, knots: 1 },
  { e: srgb(178, 118, 80), l: srgb(116, 66, 42), freq: 304, depth: 0.30, cath: 0.004, knots: 0 }, // rift
  { e: srgb(200, 146, 98), l: srgb(140, 88, 54), freq: 209, depth: 0.05, cath: 0.012, knots: 1, sap: 1 },
  { e: srgb(182, 122, 82), l: srgb(118, 68, 44), freq: 276, depth: 0.08, cath: 0.012, knots: 3 },
  { e: srgb(188, 130, 86), l: srgb(124, 72, 44), freq: 295, depth: 0.5, cath: 0.003, knots: 0 }, // quarter
  { e: srgb(174, 116, 76), l: srgb(112, 64, 40), freq: 247, depth: 0.07, cath: 0.015, knots: 1 },
  { e: srgb(194, 138, 94), l: srgb(130, 80, 50), freq: 266, depth: 0.10, cath: 0.011, knots: 2 },
];
const FLOOR = [
  { e: srgb(172, 136, 98), l: srgb(124, 94, 64), freq: 228, depth: 0.07, cath: 0.012, knots: 1, worn: 1 },
  { e: srgb(164, 128, 92), l: srgb(116, 86, 58), freq: 266, depth: 0.12, cath: 0.009, knots: 2, worn: 1 },
];
const THWART = { e: srgb(190, 136, 84), l: srgb(118, 74, 40), freq: 171, depth: 0.05, cath: 0.02, knots: 0 };
const DARK = { e: srgb(128, 82, 52), l: srgb(82, 48, 30), freq: 300, depth: 0.1, cath: 0.007, knots: 0 };

/**
 * Build the atlas. size 2048 (desktop) or 1024 (low).
 * @returns {{map: THREE.Texture, normalMap: THREE.Texture, roughnessMap: THREE.Texture}}
 */
export function createWoodAtlas(renderer, size = 2048) {
  const { alb, nrm, rgh, W, H } = paintWood(size);
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const tex = (data, srgbSpace) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    c.getContext('2d').putImageData(new ImageData(data, W, H), 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = Math.min(8, aniso);
    t.colorSpace = srgbSpace ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    return t;
  };
  return { map: tex(alb, true), normalMap: tex(nrm, false), roughnessMap: tex(rgh, false) };
}

/** Paint the raw atlas buffers (no DOM). */
export function paintWood(size = 2048) {
  const W = size, H = size, SH = H / NS;
  const alb = new Uint8ClampedArray(W * H * 4);
  const hgt = new Float32Array(W * H);
  const rgh = new Uint8ClampedArray(W * H * 4);
  const recipes = [...CEDAR, ...FLOOR, THWART, DARK];
  for (let s = 0; s < NS; s++) {
    const y0 = s * SH;
    if (s < 14) paintBoard(recipes[s], s, y0);
    else if (s === 14) paintBamboo(y0);
    else paintEndGrain(y0);
  }

  function put(i, r, g, b, h, ro) {
    alb[i * 4] = r * 255; alb[i * 4 + 1] = g * 255; alb[i * 4 + 2] = b * 255; alb[i * 4 + 3] = 255;
    hgt[i] = h;
    const q = ro * 255; rgh[i * 4] = q; rgh[i * 4 + 1] = q; rgh[i * 4 + 2] = q; rgh[i * 4 + 3] = 255;
  }

  function paintBoard(R, s, y0) {
    const rand = rng(1013 + s * 7919);
    const seed = 17 + s * 131;
    const pith = (rand() - 0.5) * 0.06;
    const k = 1 + Math.floor(rand() * 2), ph = rand();
    const knots = [];
    for (let n = 0; n < R.knots; n++) knots.push({ u: rand(), w: (rand() - 0.5) * WID * 0.7, r: 0.006 + rand() * 0.012, dark: 0.55 + rand() * 0.25 });
    // a few pin knots
    for (let n = 0; n < 3; n++) knots.push({ u: rand(), w: (rand() - 0.5) * WID * 0.8, r: 0.0025 + rand() * 0.002, dark: 0.7 });
    const E = R.e, L = R.l;
    for (let y = 0; y < SH; y++) {
      const w01 = (y + 0.5) / SH, wm = (w01 - 0.5) * WID;
      const edge = Math.min(w01, 1 - w01);
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const warp = vn(u * 6, w01 * 2.5, 6, seed) + 0.5 * vn(u * 12, w01 * 5, 12, seed + 1) - 0.75;
        let dw = wm - pith + warp * 0.014;
        let r = Math.sqrt(dw * dw + R.depth * R.depth) + R.cath * Math.sin(6.2831853 * (u * k + ph) + warp * 0.8);
        let core = 0, outline = 0, swirl = 0;
        for (let n = 0; n < knots.length; n++) {
          const kn = knots[n];
          let du = u - kn.u; du -= Math.round(du); du *= LEN;
          const dy = wm - kn.w;
          const d2 = (du * du) / (kn.r * kn.r * 2.6) + (dy * dy) / (kn.r * kn.r);
          if (d2 < 60) {
            const g = Math.exp(-d2 * 0.18);
            r += kn.r * 1.6 * g; swirl += g;
            const d = Math.sqrt(d2);
            if (d < 1) core = Math.max(core, kn.dark * smooth(1.0, 0.82, d));
            outline = Math.max(outline, Math.exp(-((d - 1) * (d - 1)) * 40) * 0.6);
          }
        }
        const rn = r * R.freq;
        const ring = rn + warp * 0.6 + 1.6 * (vn(rn * 0.17, s * 5.3, 100000, seed + 9) - 0.5);
        const fl = Math.floor(ring), f = ring - fl;
        const ringAmp = 0.55 + 0.55 * hash2(fl, s * 31, seed + 10);
        const lw = Math.pow(smooth(0.45, 0.975, f), 1.7) * smooth(1.0, 0.978, f) * ringAmp;
        const fib = vn(u * 48, w01 * 150 + swirl * 8, 48, seed + 2);
        const fib2 = vn(u * 260, w01 * 128, 260, seed + 3);
        const streak = smooth(0.62, 0.9, vn(u * 3, w01 * 9, 3, seed + 4));
        const drift = 1 + 0.07 * (vn(u * 4, s * 3.1, 4, seed + 5) - 0.5);
        const lc = lw * 0.6 * (0.42 + 0.58 * smooth(0.0, 0.03, Math.abs(dw)));
        let cr = E[0] + (L[0] - E[0]) * lc, cg = E[1] + (L[1] - E[1]) * lc, cb = E[2] + (L[2] - E[2]) * lc;
        const cstreak = vn(u * 2, w01 * 26, 2, seed + 11) - 0.5;
        let m = (0.9 + 0.22 * fib) * drift * (1 - 0.1 * streak) * (1 + 0.12 * cstreak) * (1 - 0.16 * smooth(0.74, 0.95, fib2));
        if (R.sap) { const sp = smooth(0.78, 0.9, w01) * 0.55; cr += (0.86 - cr) * sp; cg += (0.74 - cg) * sp; cb += (0.52 - cb) * sp; }
        let worn = 0;
        if (R.worn) {
          worn = Math.exp(-((w01 - 0.5) * (w01 - 0.5)) / 0.06) * (0.5 + 0.5 * vn(u * 5, w01 * 2, 5, seed + 6));
          const scuff = smooth(0.8, 0.95, vn(u * 90 + w01 * 30, w01 * 6, 90, seed + 7)) * worn;
          m *= 1 + 0.12 * worn + 0.1 * scuff;
          m *= 1 - 0.25 * smooth(0.1, 0.0, edge); // grime at the edges
        }
        if (core > 0) {
          const kr = 0.5 + 0.5 * Math.sin(r * 2400);
          const kc = 1 - core * (0.55 + 0.15 * kr);
          cr = cr * kc + 0.12 * core; cg = cg * kc + 0.05 * core; cb *= kc;
        }
        m *= 1 - outline * 0.45;
        m *= 1 - 0.12 * smooth(0.04, 0.0, edge); // slightly darker eased edges
        const h = 0.5 + 0.32 * lw + 0.22 * (fib - 0.5) - 0.25 * smooth(0.72, 0.95, fib2) + 0.25 * core - 0.3 * outline - 0.15 * smooth(0.05, 0.0, edge);
        const ro = Math.min(0.95, 0.58 + 0.12 * (1 - lw) + 0.06 * fib - 0.18 * core + 0.15 * worn + (R.worn ? 0.06 : 0));
        const lum = (cr * 0.3 + cg * 0.59 + cb * 0.11) * m;
        put((y0 + y) * W + x, (cr * m * 0.86 + lum * 0.14) * 0.93, (cg * m * 0.86 + lum * 0.14) * 0.93, (cb * m * 0.86 + lum * 0.14) * 0.93, h, ro);
      }
    }
  }

  function paintBamboo(y0) {
    const seed = 991;
    for (let y = 0; y < SH; y++) {
      const w01 = (y + 0.5) / SH;
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const nu = u * 7; const fn = nu - Math.floor(nu); // node every LEN/7 = 0.31 m
        const dn = Math.min(fn, 1 - fn) * LEN / 7;
        const node = Math.exp(-(dn * dn) / (0.004 * 0.004));
        const ridge = Math.exp(-(dn * dn) / (0.0015 * 0.0015));
        const fib = vn(u * 80, w01 * 200, 80, seed);
        const mott = vn(u * 20, w01 * 6, 20, seed + 1);
        const speck = smooth(0.9, 0.99, vn(u * 140, w01 * 40, 140, seed + 2));
        let m = (0.88 + 0.2 * fib) * (0.92 + 0.16 * mott) * (1 - 0.35 * node) * (1 - 0.15 * speck);
        const cr = 0.78 * m, cg = 0.66 * m, cb = 0.40 * m;
        const h = 0.5 + 0.3 * ridge - 0.2 * node + 0.12 * (fib - 0.5);
        put((y0 + y) * W + x, cr, cg, cb, h, 0.38 + 0.1 * fib + 0.2 * node);
      }
    }
  }

  function paintEndGrain(y0) {
    const T = W / 16;
    const rand = rng(4242);
    const tiles = [];
    for (let t = 0; t < 16; t++) tiles.push({ px: 0.5 + (rand() - 0.5) * 1.6, py: -0.4 - rand() * 1.4, freq: 228 + rand() * 60, ca: rand() * 6.28, cb: rand() * 6.28 });
    for (let y = 0; y < SH; y++) {
      const b = (y + 0.5) / SH;
      for (let x = 0; x < W; x++) {
        const tl = tiles[Math.floor(x / T)];
        const a = (x % T + 0.5) / T;
        const dx = (a - tl.px) * WID, dy = (b - tl.py) * WID;
        const r = Math.sqrt(dx * dx + dy * dy);
        const ang = Math.atan2(dy, dx);
        const warp = vn(ang * 6 + 40, r * 30, 1000, 77) - 0.5;
        const ring = r * tl.freq + warp * 0.8;
        const f = ring - Math.floor(ring);
        const lw = Math.pow(smooth(0.35, 0.98, f), 2) * smooth(1, 0.98, f);
        const ray = smooth(0.75, 0.95, vn(ang * 900, r * 20, 100000, 78));
        const pore = smooth(0.7, 0.95, vn(a * 300, b * 300, 100000, 79));
        let check = 0;
        for (const c of [tl.ca, tl.cb]) { let d = ang - c; d -= Math.round(d / 6.2831853) * 6.2831853; check = Math.max(check, smooth(0.006, 0.0, Math.abs(d * r))); }
        const m = (0.82 + 0.1 * ray) * (1 - 0.2 * pore) * (1 - 0.5 * check * smooth(0.3, 0.8, r / WID));
        const cr = (0.56 + (0.34 - 0.56) * lw) * m, cg = (0.38 + (0.21 - 0.38) * lw) * m, cb = (0.25 + (0.13 - 0.25) * lw) * m;
        put((y0 + y) * W + x, cr, cg, cb, 0.5 + 0.2 * lw - 0.4 * check - 0.2 * pore, 0.85);
      }
    }
  }

  // normal map from the height field (wraps in u, clamps inside each strip)
  const nrm = new Uint8ClampedArray(W * H * 4);
  const kN = 3.2 * (W / 2048);
  for (let y = 0; y < H; y++) {
    const s = Math.floor(y / SH), ya = Math.max(s * SH, y - 1), yb = Math.min(s * SH + SH - 1, y + 1);
    for (let x = 0; x < W; x++) {
      const xa = (x + W - 1) % W, xb = (x + 1) % W;
      const dx = (hgt[y * W + xb] - hgt[y * W + xa]) * kN;
      const dy = (hgt[yb * W + x] - hgt[ya * W + x]) * kN;
      // canvas rows increase downward = -v
      let nx = -dx, ny = dy, nz = 1;
      const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      const i = (y * W + x) * 4;
      nrm[i] = (nx * l * 0.5 + 0.5) * 255; nrm[i + 1] = (ny * l * 0.5 + 0.5) * 255; nrm[i + 2] = (nz * l * 0.5 + 0.5) * 255; nrm[i + 3] = 255;
    }
  }

  return { alb, nrm, rgh, W, H };
}
