// Procedural foliage atlas (2048 px, painted on a canvas once at start-up).
//
// Layout (pixel rows, v = py / 2048, no flip):
//   0..255     bark band      (u repeats along the trunk, v goes once around it)
//   256..383   bamboo culm band
//   384..511   green stem band (stems, reeds, sword leaves)
//   512..2047  4 x 3 tiles of 512 px. Every tile is painted with its base at the
//              bottom of the tile (large py) growing towards the top (small py).
import * as THREE from 'three';
import { paintPetals, paintMisc } from './atlasPetals.js';

export const ATLAS = 2048;
export const T = {
  BROADLEAF: 0, MAPLE: 1, SAKURA: 2, PINE: 3, WILLOW: 4, BAMBOO: 5,
  AZALEA: 6, FERN: 7, GRASS: 8, CANOPY: 9, PETALS: 10, MISC: 11,
};
export const BAND = {
  BARK: [2 / ATLAS, 254 / ATLAS],
  BAMBOO: [258 / ATLAS, 382 / ATLAS],
  STEM: [386 / ATLAS, 510 / ATLAS],
};
/** u per metre along the trunk for the bark band (2048 px = 3.2 m of bark). */
export const BARK_U_PER_M = 1 / 3.2;
export const BAMBOO_U_PER_M = 1 / 2.4; // node spacing 0.3 m (256 px)

const px = (x) => x / ATLAS;
/** [u0, v0(top), u1, v1(base)] of a 512 tile, optional sub-rect in tile fractions. */
export function tileUV(i, s0 = 0, t0 = 0, s1 = 1, t1 = 1) {
  const x = (i % 4) * 512, y = 512 + Math.floor(i / 4) * 512;
  const m = 3;
  const w = 512 - 2 * m;
  // s along x, t from base (bottom) upward
  return [px(x + m + s0 * w), px(y + m + (1 - t1) * w), px(x + m + s1 * w), px(y + m + (1 - t0) * w)];
}
/** Sub tiles: PETALS is 4x4 of 128 px, MISC 2x2 of 256 px (index row-major from top-left). */
export function subUV(tile, j) {
  const n = tile === T.PETALS ? 4 : 2;
  const c = j % n, r = Math.floor(j / n);
  const s0 = c / n, s1 = (c + 1) / n;
  const t1 = 1 - r / n, t0 = 1 - (r + 1) / n;
  const e = 0.006;
  return tileUV(tile, s0 + e, t0 + e, s1 - e, t1 - e);
}

/* ------------------------------------------------------------------ */
/* painting helpers                                                    */
/* ------------------------------------------------------------------ */
export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
export const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const scalec = (a, s) => [Math.min(255, a[0] * s), Math.min(255, a[1] * s), Math.min(255, a[2] * s)];

/** Leaf outline with its base at the origin pointing up (-y). w = half width. */
export function leafPath(g, L, w, k = 0.4, tipSharp = 0.35) {
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(w * 1.25, -L * k * 0.45, w * (1.1 - tipSharp * 0.5), -L * (k + 0.38), 0, -L);
  g.bezierCurveTo(-w * (1.1 - tipSharp * 0.5), -L * (k + 0.38), -w * 1.25, -L * k * 0.45, 0, 0);
  g.closePath();
}

/** A shaded leaf with midrib and veins. */
export function drawLeaf(g, x, y, ang, L, w, base, tip, rnd, opt = {}) {
  g.save();
  g.translate(x, y); g.rotate(ang);
  if (opt.petiole) {
    g.strokeStyle = rgb(scalec(base, 0.7)); g.lineWidth = opt.petiole * 0.6;
    g.beginPath(); g.moveTo(0, opt.petiole); g.lineTo(0, 0); g.stroke();
  }
  leafPath(g, L, w, opt.k ?? 0.4, opt.sharp ?? 0.35);
  const gr = g.createLinearGradient(-w, 0, w * 0.6, -L);
  gr.addColorStop(0, rgb(scalec(base, 0.85)));
  gr.addColorStop(0.55, rgb(mixc(base, tip, 0.5)));
  gr.addColorStop(1, rgb(tip));
  g.fillStyle = gr; g.fill();
  // one half slightly lighter: suggests the fold along the midrib
  g.save(); g.clip();
  g.fillStyle = 'rgba(255,255,240,0.07)'; g.fillRect(0, -L, w * 1.5, L);
  g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(-w * 1.5, -L, w * 1.5, L);
  // veins
  g.strokeStyle = rgb(scalec(mixc(base, tip, 0.6), 1.22), 0.55); g.lineWidth = Math.max(1, w * 0.07);
  g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(w * 0.08, -L * 0.5, 0, -L * 0.96); g.stroke();
  g.lineWidth = Math.max(0.6, w * 0.035);
  g.strokeStyle = rgb(scalec(mixc(base, tip, 0.6), 1.15), 0.32);
  const nv = opt.veins ?? 6;
  for (let i = 1; i <= nv; i++) {
    const t = i / (nv + 1), yy = -L * t * 0.92;
    const sp = w * (1 - Math.abs(t - 0.4) * 0.9);
    g.beginPath(); g.moveTo(0, yy); g.quadraticCurveTo(sp * 0.5, yy - L * 0.04, sp * 0.95, yy - L * 0.12); g.stroke();
    g.beginPath(); g.moveTo(0, yy); g.quadraticCurveTo(-sp * 0.5, yy - L * 0.04, -sp * 0.95, yy - L * 0.12); g.stroke();
  }
  g.restore();
  leafPath(g, L, w, opt.k ?? 0.4, opt.sharp ?? 0.35);
  g.strokeStyle = rgb(scalec(base, 0.62), 0.45); g.lineWidth = 1.1; g.stroke();
  if (rnd && rnd() < (opt.spots ?? 0)) {
    g.fillStyle = 'rgba(120,90,40,0.25)';
    g.beginPath(); g.arc((rnd() - 0.5) * w, -L * (0.3 + rnd() * 0.5), 2 + rnd() * 3, 0, 7); g.fill();
  }
  g.restore();
}

/** Draw `fn` at x and wrapped copies so a band tiles horizontally (and vertically in its band). */
function wrapDraw(x, y, W, H, margin, fn) {
  for (const ox of [0, -W, W]) {
    if (ox && (x + ox < -margin || x + ox > W + margin)) continue;
    for (const oy of [0, -H, H]) {
      if (oy && (y + oy < -margin || y + oy > H + margin)) continue;
      fn(x + ox, y + oy);
    }
  }
}

/* ------------------------------------------------------------------ */
/* bands                                                               */
/* ------------------------------------------------------------------ */
function paintBark(g, rnd) {
  const W = 2048, H = 256;
  g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip();
  g.fillStyle = rgb([150, 138, 124]); g.fillRect(0, 0, W, H);
  // large tonal blotches
  for (let i = 0; i < 260; i++) {
    const x = rnd() * W, y = rnd() * H, r = 20 + rnd() * 70;
    const l = 0.8 + rnd() * 0.35;
    wrapDraw(x, y, W, H, r, (X, Y) => {
      const gr = g.createRadialGradient(X, Y, 0, X, Y, r);
      gr.addColorStop(0, rgb(scalec([150, 138, 122], l), 0.35)); gr.addColorStop(1, rgb([150, 138, 122], 0));
      g.fillStyle = gr; g.fillRect(X - r, Y - r, r * 2, r * 2);
    });
  }
  // fissures along the trunk (horizontal = along u)
  for (let i = 0; i < 330; i++) {
    const x = rnd() * W, y = rnd() * H, len = 80 + rnd() * 380, wdt = 2 + rnd() * 6;
    const dark = rnd() < 0.7;
    const wav = (rnd() - 0.5) * 10;
    wrapDraw(x, y, W, H, len, (X, Y) => {
      g.strokeStyle = dark ? `rgba(48,36,28,${0.22 + rnd() * 0.33})` : `rgba(215,205,190,${0.12 + rnd() * 0.2})`;
      g.lineWidth = dark ? wdt : wdt * 0.6;
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(X, Y);
      g.bezierCurveTo(X + len * 0.33, Y + wav, X + len * 0.66, Y - wav, X + len, Y + wav * 0.5);
      g.stroke();
      if (dark) { // lit ridge edge next to the crack
        g.strokeStyle = 'rgba(225,215,200,0.14)'; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(X, Y - wdt * 0.8);
        g.bezierCurveTo(X + len * 0.33, Y + wav - wdt * 0.8, X + len * 0.66, Y - wav - wdt * 0.8, X + len, Y + wav * 0.5 - wdt * 0.8);
        g.stroke();
      }
    });
  }
  // lenticels / short cross cracks (around the trunk = along v)
  for (let i = 0; i < 700; i++) {
    const x = rnd() * W, y = rnd() * H, l = 4 + rnd() * 12;
    g.strokeStyle = `rgba(60,45,35,${0.2 + rnd() * 0.3})`; g.lineWidth = 1.5 + rnd() * 1.5;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 3, y + l); g.stroke();
  }
  // lichen and moss specks
  for (let i = 0; i < 900; i++) {
    const x = rnd() * W, y = rnd() * H, r = 1 + rnd() * 4;
    g.fillStyle = rnd() < 0.5 ? `rgba(170,180,150,${0.2 + rnd() * 0.3})` : `rgba(90,110,60,${0.2 + rnd() * 0.25})`;
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  g.restore();
}

function paintBambooBand(g, rnd) {
  const W = 2048, y0 = 256, H = 128;
  g.save(); g.beginPath(); g.rect(0, y0, W, H); g.clip();
  g.fillStyle = rgb([156, 178, 92]); g.fillRect(0, y0, W, H);
  for (let i = 0; i < 400; i++) { // longitudinal streaks
    const y = y0 + rnd() * H, x = rnd() * W, len = 100 + rnd() * 500;
    g.strokeStyle = rnd() < 0.5 ? `rgba(90,120,50,${0.15 + rnd() * 0.2})` : `rgba(210,220,150,${0.1 + rnd() * 0.15})`;
    g.lineWidth = 1 + rnd() * 2;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y); g.stroke();
    g.beginPath(); g.moveTo(x - W, y); g.lineTo(x + len - W, y); g.stroke();
  }
  for (let n = 0; n < 8; n++) {
    const x = n * 256 + 4;
    const gr = g.createLinearGradient(x - 26, 0, x + 18, 0);
    gr.addColorStop(0, 'rgba(230,235,200,0)'); gr.addColorStop(0.55, 'rgba(232,236,205,0.55)');
    gr.addColorStop(0.8, 'rgba(70,80,40,0.9)'); gr.addColorStop(1, 'rgba(120,140,70,0.0)');
    g.fillStyle = gr; g.fillRect(x - 26, y0, 44, H);
    g.fillStyle = 'rgba(60,70,35,0.9)'; g.fillRect(x + 6, y0, 4, H);
  }
  g.restore();
}

function paintStem(g, rnd) {
  const W = 2048, y0 = 384, H = 128;
  g.save(); g.beginPath(); g.rect(0, y0, W, H); g.clip();
  const gr = g.createLinearGradient(0, y0, 0, y0 + H);
  gr.addColorStop(0, rgb([110, 150, 70])); gr.addColorStop(0.5, rgb([150, 185, 95])); gr.addColorStop(1, rgb([105, 145, 66]));
  g.fillStyle = gr; g.fillRect(0, y0, W, H);
  for (let i = 0; i < 300; i++) {
    const y = y0 + rnd() * H, x = rnd() * W, len = 200 + rnd() * 900;
    g.strokeStyle = rnd() < 0.6 ? `rgba(70,110,45,${0.15 + rnd() * 0.2})` : `rgba(200,220,150,${0.1 + rnd() * 0.12})`;
    g.lineWidth = 1 + rnd() * 1.5;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y); g.stroke();
    g.beginPath(); g.moveTo(x - W, y); g.lineTo(x + len - W, y); g.stroke();
  }
  g.restore();
}

/* ------------------------------------------------------------------ */
/* leaf cluster tiles                                                  */
/* ------------------------------------------------------------------ */
function inTile(g, i, fn) {
  const x = (i % 4) * 512, y = 512 + Math.floor(i / 4) * 512;
  g.save(); g.beginPath(); g.rect(x + 2, y + 2, 508, 508); g.clip(); g.translate(x, y);
  fn();
  g.restore();
}

/** Twig skeleton from the bottom centre; returns attachment points with directions. */
function twigs(g, rnd, col, spread = 1, n = 6, width = 7) {
  const pts = [];
  const main = [[256, 512], [250 + (rnd() - 0.5) * 30, 360], [258 + (rnd() - 0.5) * 40, 200], [256 + (rnd() - 0.5) * 40, 70]];
  g.strokeStyle = rgb(col); g.lineCap = 'round';
  g.lineWidth = width;
  g.beginPath(); g.moveTo(main[0][0], main[0][1]);
  g.bezierCurveTo(main[1][0], main[1][1], main[2][0], main[2][1], main[3][0], main[3][1]); g.stroke();
  const bez = (t) => {
    const u = 1 - t;
    return [u * u * u * main[0][0] + 3 * u * u * t * main[1][0] + 3 * u * t * t * main[2][0] + t * t * t * main[3][0],
      u * u * u * main[0][1] + 3 * u * u * t * main[1][1] + 3 * u * t * t * main[2][1] + t * t * t * main[3][1]];
  };
  for (let i = 0; i < n; i++) {
    const t = 0.12 + (i / n) * 0.78;
    const [x, y] = bez(t);
    const side = i % 2 ? 1 : -1;
    const a = -Math.PI / 2 + side * (0.85 + rnd() * 0.45) * Math.min(1.2, spread);
    const len = (235 - t * 120) * (0.85 + rnd() * 0.3) * spread;
    const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len - len * 0.25;
    const mx = (x + ex) / 2, my = (y + ey) / 2 + len * 0.12;
    g.lineWidth = width * 0.55;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(mx, my, ex, ey); g.stroke();
    for (let k = 1; k <= 4; k++) {
      const tt = k / 4, u = 1 - tt;
      const px = u * u * x + 2 * u * tt * mx + tt * tt * ex, py = u * u * y + 2 * u * tt * my + tt * tt * ey;
      const dx = 2 * u * (mx - x) + 2 * tt * (ex - mx), dy = 2 * u * (my - y) + 2 * tt * (ey - my);
      const da = Math.atan2(dy, dx);
      pts.push({ x: px, y: py, a: da + side * (rnd() - 0.2) * 0.9 });
      if (k < 4) pts.push({ x: px, y: py, a: da - side * (0.5 + rnd() * 0.6) });
    }
  }
  for (let k = 0; k < 6; k++) {
    const [x, y] = bez(0.35 + k * 0.13);
    pts.push({ x, y, a: -Math.PI / 2 + (rnd() - 0.5) * 1.8 });
  }
  return pts;
}

function paintBroadleaf(g, rnd) {
  const pts = twigs(g, rnd, [92, 70, 50], 1, 6, 6);
  const order = pts.map((p) => ({ p, r: rnd() })).sort((a, b) => a.r - b.r);
  order.forEach(({ p }, idx) => {
    const depth = idx / order.length; // later = front = brighter
    const lum = 0.62 + depth * 0.45;
    const base = scalec(mixc([66, 104, 38], [96, 132, 46], rnd()), lum);
    const tip = scalec(mixc([118, 156, 62], [150, 172, 70], rnd()), lum);
    const ang = p.a + Math.PI / 2 + (rnd() - 0.5) * 0.7;
    drawLeaf(g, p.x, p.y, ang, 92 + rnd() * 46, 30 + rnd() * 14, base, tip, rnd, { petiole: 10, spots: 0.12 });
  });
}

function maplePath(g, L, rnd) {
  // 7 lobed palmate leaf, centre at origin, pointing up
  const lobes = [-2.25, -1.5, -0.75, 0, 0.75, 1.5, 2.25];
  const lens = [0.42, 0.78, 0.95, 1.0, 0.95, 0.78, 0.42];
  g.beginPath();
  const sinusR = L * 0.36;
  for (let i = 0; i < lobes.length; i++) {
    const a = lobes[i] - Math.PI / 2;
    const ll = L * lens[i] * (0.92 + rnd() * 0.12);
    const a0 = a - 0.34, a1 = a + 0.34;
    const sx = Math.cos(a0) * sinusR, sy = Math.sin(a0) * sinusR;
    if (i === 0) g.moveTo(0, L * 0.05); // petiole notch
    g.lineTo(sx, sy);
    // toothed edges towards the tip
    for (let k = 1; k <= 3; k++) {
      const t = k / 4, r = sinusR + (ll - sinusR) * t, aa = a - 0.36 * (1 - t) - 0.07 * Math.sin(t * 3.1);
      const tooth = (k % 2 ? 0.05 : 0.02) * L;
      g.lineTo(Math.cos(aa) * r - Math.sin(aa) * tooth, Math.sin(aa) * r + Math.cos(aa) * tooth);
    }
    g.lineTo(Math.cos(a) * ll, Math.sin(a) * ll);
    for (let k = 3; k >= 1; k--) {
      const t = k / 4, r = sinusR + (ll - sinusR) * t, aa = a + 0.36 * (1 - t) + 0.07 * Math.sin(t * 3.1);
      const tooth = (k % 2 ? 0.05 : 0.02) * L;
      g.lineTo(Math.cos(aa) * r + Math.sin(aa) * tooth, Math.sin(aa) * r - Math.cos(aa) * tooth);
    }
    g.lineTo(Math.cos(a1) * sinusR, Math.sin(a1) * sinusR);
  }
  g.lineTo(0, L * 0.05);
  g.closePath();
  return { lobes, lens };
}

function paintMaple(g, rnd) {
  const pts = twigs(g, rnd, [110, 60, 50], 1.05, 7, 5);
  const order = pts.map((p) => ({ p, r: rnd() })).sort((a, b) => a.r - b.r);
  order.forEach(({ p }, idx) => {
    const depth = idx / order.length;
    const lum = 0.66 + depth * 0.4;
    const L = 70 + rnd() * 34;
    const ang = p.a + Math.PI / 2 + (rnd() - 0.5) * 0.9;
    g.save();
    g.translate(p.x + Math.cos(p.a) * L * 0.5, p.y + Math.sin(p.a) * L * 0.5);
    g.rotate(ang);
    g.strokeStyle = 'rgba(150,70,60,0.9)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, L * 0.55); g.lineTo(0, 0); g.stroke();
    const { lobes, lens } = maplePath(g, L, rnd);
    // neutral warm leaf: colour comes from vertex colours
    const c0 = scalec([236, 222, 196], lum), c1 = scalec([250, 240, 220], lum);
    const gr = g.createRadialGradient(0, 0, 2, 0, 0, L);
    gr.addColorStop(0, rgb(scalec(c0, 0.82))); gr.addColorStop(0.6, rgb(c0)); gr.addColorStop(1, rgb(c1));
    g.fillStyle = gr; g.fill();
    g.strokeStyle = rgb(scalec(c0, 0.6), 0.5); g.lineWidth = 1; g.stroke();
    g.strokeStyle = rgb(scalec(c0, 1.15), 0.5); g.lineWidth = 1.2;
    for (let i = 0; i < lobes.length; i++) {
      const a = lobes[i] - Math.PI / 2, ll = L * lens[i] * 0.9;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * ll, Math.sin(a) * ll); g.stroke();
    }
    g.restore();
  });
}

function sakuraFlower(g, x, y, r, rot, rnd) {
  g.save(); g.translate(x, y); g.rotate(rot);
  const deep = rnd();
  for (let i = 0; i < 5; i++) {
    g.save(); g.rotate((i / 5) * Math.PI * 2 + (rnd() - 0.5) * 0.15);
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(r * 0.55, -r * 0.18, r * 0.58, -r * 0.85, r * 0.16, -r);
    g.lineTo(0, -r * 0.86); // notch
    g.lineTo(-r * 0.16, -r);
    g.bezierCurveTo(-r * 0.58, -r * 0.85, -r * 0.55, -r * 0.18, 0, 0);
    const gr = g.createLinearGradient(0, 0, 0, -r);
    gr.addColorStop(0, rgb(mixc([236, 150, 172], [214, 110, 140], deep)));
    gr.addColorStop(0.45, rgb([252, 214, 226]));
    gr.addColorStop(1, rgb([255, 244, 248]));
    g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(214,150,170,0.35)'; g.lineWidth = 0.8; g.stroke();
    g.strokeStyle = 'rgba(220,140,165,0.25)';
    g.beginPath(); g.moveTo(0, -r * 0.1); g.lineTo(0, -r * 0.8); g.stroke();
    g.restore();
  }
  g.fillStyle = rgb([190, 70, 100]);
  g.beginPath(); g.arc(0, 0, r * 0.16, 0, 7); g.fill();
  g.strokeStyle = 'rgba(245,235,225,0.9)'; g.lineWidth = 0.9;
  for (let i = 0; i < 14; i++) {
    const a = rnd() * 7, l = r * (0.3 + rnd() * 0.22);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * l, Math.sin(a) * l); g.stroke();
    g.fillStyle = rgb([236, 196, 110]);
    g.beginPath(); g.arc(Math.cos(a) * l, Math.sin(a) * l, 1.4, 0, 7); g.fill();
  }
  g.restore();
}

function paintSakura(g, rnd) {
  const pts = twigs(g, rnd, [70, 45, 48], 1, 6, 6);
  // fresh bronze leaves behind
  for (let i = 0; i < 7; i++) {
    const p = pts[Math.floor(rnd() * pts.length)];
    drawLeaf(g, p.x, p.y, p.a + Math.PI / 2 + (rnd() - 0.5), 40 + rnd() * 20, 14, [120, 110, 60], [160, 140, 80], rnd, { veins: 4 });
  }
  const bunches = pts.concat(pts.slice(0, 8));
  for (const p of bunches) {
    const n = 3 + Math.floor(rnd() * 3);
    for (let k = 0; k < n; k++) {
      const a = rnd() * Math.PI * 2, d = 14 + rnd() * 34;
      const fx = p.x + Math.cos(a) * d, fy = p.y + Math.sin(a) * d - 8;
      g.strokeStyle = 'rgba(120,80,70,0.8)'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(fx, fy); g.stroke();
      if (rnd() < 0.12) { // bud
        g.fillStyle = rgb([226, 120, 150]);
        g.beginPath(); g.ellipse(fx, fy, 6, 9, a, 0, 7); g.fill();
      } else sakuraFlower(g, fx, fy, 19 + rnd() * 9, rnd() * 7, rnd);
    }
  }
}

function paintPine(g, rnd) {
  g.strokeStyle = rgb([84, 62, 46]); g.lineCap = 'round';
  for (let i = 0; i < 9; i++) { // twigs radiating from the base
    const a = -Math.PI / 2 + (rnd() - 0.5) * 2.2;
    g.lineWidth = 5 - i * 0.3;
    g.beginPath(); g.moveTo(256, 500); g.lineTo(256 + Math.cos(a) * 300, 500 + Math.sin(a) * 300); g.stroke();
  }
  const tufts = [];
  for (let i = 0; i < 46; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 190;
    tufts.push({ x: 256 + Math.cos(a) * r, y: 270 + Math.sin(a) * r * 0.95, depth: rnd() });
  }
  tufts.sort((a, b) => a.depth - b.depth);
  for (const t of tufts) {
    const lum = 0.6 + t.depth * 0.5;
    const n = 60;
    for (let k = 0; k < n; k++) {
      const a = rnd() * Math.PI * 2, l = 34 + rnd() * 48;
      const c0 = scalec(mixc([38, 66, 40], [58, 92, 52], rnd()), lum);
      g.strokeStyle = rgb(c0, 0.95); g.lineWidth = 2 + rnd() * 1.2;
      const ex = t.x + Math.cos(a) * l, ey = t.y + Math.sin(a) * l;
      g.beginPath(); g.moveTo(t.x, t.y); g.quadraticCurveTo(t.x + Math.cos(a + 0.2) * l * 0.5, t.y + Math.sin(a + 0.2) * l * 0.5, ex, ey); g.stroke();
      g.strokeStyle = rgb(scalec(c0, 1.35), 0.6); g.lineWidth = 1;
      g.beginPath(); g.moveTo(t.x + (ex - t.x) * 0.7, t.y + (ey - t.y) * 0.7); g.lineTo(ex, ey); g.stroke();
    }
    g.fillStyle = rgb([96, 76, 52]);
    g.beginPath(); g.arc(t.x, t.y, 3, 0, 7); g.fill();
  }
}

function paintWillow(g, rnd) {
  // strands hang from the top (small py) to the bottom and tile vertically
  const xs = [70, 190, 300, 430];
  for (let s = 0; s < xs.length; s++) {
    const x0 = xs[s] + (rnd() - 0.5) * 40;
    const ph = rnd() * 6;
    g.strokeStyle = 'rgba(120,110,60,0.9)'; g.lineWidth = 1.6;
    g.beginPath();
    for (let y = -10; y <= 522; y += 8) {
      const x = x0 + Math.sin(y * 0.0123 * Math.PI + ph) * 6;
      if (y === -10) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
    for (let y = -30; y < 540; y += 9 + rnd() * 8) {
      if (rnd() < 0.12) continue; // small gaps keep the curtain airy
      const x = x0 + Math.sin(y * 0.0123 * Math.PI + ph) * 6;
      const side = Math.round(y / 13) % 2 ? 1 : -1;
      const ang = Math.PI - side * (0.25 + rnd() * 0.35); // pointing down and out
      const lum = 0.75 + rnd() * 0.4;
      const base = scalec(mixc([112, 150, 60], [150, 180, 80], rnd()), lum);
      const tip = scalec(mixc([170, 196, 100], [200, 210, 120], rnd()), lum);
      const L = 40 + rnd() * 18, w = 5 + rnd() * 2.5;
      for (const oy of [0, 512, -512]) {
        const yy = y + oy;
        if (yy < -60 || yy > 572) continue;
        drawLeaf(g, x, yy, ang, L, w, base, tip, null, { veins: 0, k: 0.35, sharp: 0.6 });
      }
    }
  }
}

function paintBambooLeaves(g2, rnd) {
  const g = g2;
  const sprays = [[160, 470, -0.5], [350, 480, 0.45], [256, 300, 0.05], [110, 260, -0.8], [400, 250, 0.8], [256, 470, 0], [190, 150, -0.3], [330, 140, 0.35]];
  for (const [sx, sy, lean] of sprays) {
    const nLeaves = 5 + Math.floor(rnd() * 3);
    g.strokeStyle = rgb([120, 120, 60]); g.lineWidth = 2.5;
    const tx = sx + Math.sin(lean) * 120, ty = sy - Math.cos(lean) * 120;
    g.beginPath(); g.moveTo(sx, sy + 30); g.lineTo(tx, ty); g.stroke();
    for (let i = 0; i < nLeaves; i++) {
      const t = 0.3 + (i / nLeaves) * 0.7;
      const ax = sx + (tx - sx) * t, ay = sy + 30 + (ty - sy - 30) * t;
      const ang = lean + (i % 2 ? 1 : -1) * (0.5 + rnd() * 0.7);
      const lum = 0.7 + rnd() * 0.4;
      drawLeaf(g, ax, ay, ang, 140 + rnd() * 80, 13 + rnd() * 6,
        scalec([78, 118, 48], lum), scalec(mixc([140, 170, 70], [190, 190, 100], rnd() * 0.6), lum), null,
        { veins: 0, k: 0.28, sharp: 0.7 });
    }
  }
}

function azaleaFlower(g, x, y, r, rot, rnd) {
  g.save(); g.translate(x, y); g.rotate(rot);
  for (let i = 0; i < 5; i++) {
    g.save(); g.rotate((i / 5) * Math.PI * 2);
    g.beginPath(); g.moveTo(0, 0);
    g.bezierCurveTo(r * 0.6, -r * 0.25, r * 0.62, -r * 0.95, 0, -r);
    g.bezierCurveTo(-r * 0.62, -r * 0.95, -r * 0.6, -r * 0.25, 0, 0);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
    gr.addColorStop(0, rgb([200, 175, 180])); gr.addColorStop(0.35, rgb([246, 236, 238])); gr.addColorStop(1, rgb([255, 250, 250]));
    g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(190,160,170,0.45)'; g.lineWidth = 1; g.stroke();
    if (i === 0) { // speckled blotch on the upper petal
      g.fillStyle = 'rgba(150,70,90,0.55)';
      for (let k = 0; k < 14; k++) { g.beginPath(); g.arc((rnd() - 0.5) * r * 0.35, -r * (0.25 + rnd() * 0.35), 1.4, 0, 7); g.fill(); }
    }
    g.restore();
  }
  g.strokeStyle = 'rgba(240,230,230,0.9)'; g.lineWidth = 1.1;
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (rnd() - 0.5) * 1.1, l = r * (0.9 + rnd() * 0.35);
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(Math.cos(a) * l * 0.5, Math.sin(a) * l * 0.6, Math.cos(a) * l, Math.sin(a) * l); g.stroke();
    g.fillStyle = 'rgba(110,70,60,0.9)'; g.beginPath(); g.arc(Math.cos(a) * l, Math.sin(a) * l, 2, 0, 7); g.fill();
  }
  g.restore();
}

function paintAzalea(g, rnd) {
  const fl = [];
  for (let i = 0; i < 13; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 165;
    fl.push({ x: 256 + Math.cos(a) * r, y: 270 + Math.sin(a) * r * 0.9, d: rnd() });
  }
  fl.sort((a, b) => a.d - b.d);
  for (const f of fl) azaleaFlower(g, f.x, f.y, 62 + rnd() * 22, rnd() * 7, rnd);
}

function paintFern(g, rnd) {
  const n = 17;
  const top = 18, base = 506;
  const rach = (t) => [256 + Math.sin(t * 2.4) * 14 * t, base - (base - top) * t];
  g.strokeStyle = rgb([96, 120, 52]); g.lineWidth = 4;
  g.beginPath();
  for (let i = 0; i <= 30; i++) { const [x, y] = rach(i / 30); if (!i) g.moveTo(x, y); else g.lineTo(x, y); }
  g.stroke();
  for (let i = 0; i < n; i++) {
    const t = 0.08 + (i / n) * 0.9;
    const [x, y] = rach(t);
    const len = 215 * Math.pow(Math.sin(Math.min(1, t * 1.25 + 0.12) * Math.PI), 0.8) * (1 - t * 0.55) + 10;
    for (const side of [-1, 1]) {
      const ang = -Math.PI / 2 + side * (1.05 - t * 0.25);
      const lum = 0.75 + rnd() * 0.35;
      const c = scalec(mixc([62, 108, 40], [98, 146, 58], t), lum);
      g.save(); g.translate(x, y); g.rotate(ang + Math.PI / 2);
      // pinna: a row of lobed pinnules
      const np = Math.max(3, Math.floor(len / 13));
      for (let k = 0; k < np; k++) {
        const tt = k / np, yy = -len * tt, w = 9 * (1 - tt * 0.8) + 2;
        g.fillStyle = rgb(scalec(c, 0.92 + rnd() * 0.16));
        for (const s2 of [-1, 1]) {
          g.beginPath(); g.ellipse(s2 * w * 0.62, yy - 4, w * 0.52, 5 * (1 - tt * 0.5) + 1.2, s2 * 0.6, 0, 7); g.fill();
        }
      }
      g.strokeStyle = rgb(scalec(c, 0.8)); g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -len); g.stroke();
      g.restore();
    }
  }
}

function paintGrass(g, rnd) {
  const blade = (x0, h, lean, w, c0, c1) => {
    const x1 = x0 + lean * h * 0.5, x2 = x0 + lean * h;
    const gr = g.createLinearGradient(0, 512, 0, 512 - h);
    gr.addColorStop(0, rgb(scalec(c0, 0.55))); gr.addColorStop(0.5, rgb(c0)); gr.addColorStop(1, rgb(c1));
    g.fillStyle = gr;
    g.beginPath(); g.moveTo(x0 - w, 514);
    g.quadraticCurveTo(x1 - w * 0.6, 512 - h * 0.5, x2, 512 - h);
    g.quadraticCurveTo(x1 + w * 0.6, 512 - h * 0.5, x0 + w, 514);
    g.closePath(); g.fill();
  };
  // left half: lush meadow tuft
  g.save(); g.beginPath(); g.rect(0, 0, 254, 512); g.clip();
  for (let i = 0; i < 95; i++) {
    const x = 20 + rnd() * 214, h = 170 + rnd() * 320, lean = (rnd() - 0.5) * 0.7 + (x - 128) / 300;
    const lum = 0.55 + rnd() * 0.6;
    const c0 = scalec(mixc([70, 112, 40], [96, 140, 52], rnd()), lum);
    const c1 = scalec(mixc([150, 176, 80], [190, 186, 110], rnd() * rnd()), lum);
    blade(x, h, lean, 3 + rnd() * 3, c0, c1);
  }
  g.restore();
  // right half: tall grass with seed heads
  g.save(); g.beginPath(); g.rect(258, 0, 254, 512); g.clip();
  for (let i = 0; i < 60; i++) {
    const x = 280 + rnd() * 210, h = 220 + rnd() * 280, lean = (rnd() - 0.5) * 0.6 + (x - 385) / 320;
    const lum = 0.6 + rnd() * 0.55;
    blade(x, h, lean, 2.5 + rnd() * 2.5, scalec([96, 128, 50], lum), scalec(mixc([170, 180, 96], [206, 190, 120], rnd()), lum));
  }
  for (let i = 0; i < 9; i++) {
    const x0 = 290 + rnd() * 190, h = 380 + rnd() * 120, lean = (rnd() - 0.5) * 0.4;
    const tx = x0 + lean * h, ty = 512 - h;
    g.strokeStyle = rgb([160, 160, 96]); g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(x0, 512); g.quadraticCurveTo(x0 + lean * h * 0.4, 512 - h * 0.6, tx, ty); g.stroke();
    for (let k = 0; k < 26; k++) { // panicle spikelets
      const t = k / 26, yy = ty + t * 110, xx = tx + lean * t * 30 + (rnd() - 0.5) * 26 * (1 - t * 0.3);
      g.fillStyle = rgb(mixc([196, 176, 120], [228, 210, 160], rnd()), 0.95);
      g.beginPath(); g.ellipse(xx, yy, 2.4, 5.5, (rnd() - 0.5), 0, 7); g.fill();
    }
  }
  g.restore();
}

function paintCanopy(g, rnd) {
  // A whole distant crown: thousands of tiny leaves on a lumpy dome.
  const blobs = [];
  for (let i = 0; i < 9; i++) {
    const a = rnd() * Math.PI * 2, r = rnd() * 120;
    blobs.push({ x: 256 + Math.cos(a) * r, y: 250 + Math.sin(a) * r * 0.8, r: 90 + rnd() * 60 });
  }
  const inside = (x, y) => {
    let best = 0;
    for (const b of blobs) { const d = Math.hypot(x - b.x, y - b.y) / b.r; best = Math.max(best, 1 - d); }
    return best;
  };
  for (let i = 0; i < 5200; i++) {
    const x = rnd() * 512, y = rnd() * 512;
    const f = inside(x, y);
    if (f <= 0) continue;
    const light = 0.45 + 0.55 * (1 - y / 512) * 0.8 + f * 0.3 + (rnd() - 0.5) * 0.2;
    const c = scalec([206, 214, 190], Math.min(1.1, light));
    g.fillStyle = rgb(c);
    g.beginPath(); g.ellipse(x, y, 4 + rnd() * 5, 2.5 + rnd() * 3, rnd() * 3, 0, 7); g.fill();
  }
  g.strokeStyle = 'rgba(80,66,50,0.9)'; g.lineWidth = 7;
  g.beginPath(); g.moveTo(256, 512); g.lineTo(256, 400); g.stroke();
}

/* ------------------------------------------------------------------ */
/* build                                                               */
/* ------------------------------------------------------------------ */
export function createAtlas(quality) {
  const size = quality.level <= 0 ? 1024 : 2048;
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, size) : Object.assign(document.createElement('canvas'), { width: size, height: size });
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.scale(size / ATLAS, size / ATLAS);
  const rnd = mulberry(1234567);
  paintBark(g, rnd);
  paintBambooBand(g, rnd);
  paintStem(g, rnd);
  const tiles = [paintBroadleaf, paintMaple, paintSakura, paintPine, paintWillow, paintBambooLeaves,
    paintAzalea, paintFern, paintGrass, paintCanopy, paintPetals, paintMisc];
  tiles.forEach((fn, i) => inTile(g, i, () => fn(g, mulberry(9001 + i * 77))));

  if (typeof location !== 'undefined' && /[?&]floraatlas=1/.test(location.search) && typeof document !== 'undefined') {
    // debug: show the painted atlas over the game (checkerboard shows alpha)
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const cg = c.getContext('2d');
    for (let y = 0; y < size; y += 32) for (let x = 0; x < size; x += 32) { cg.fillStyle = ((x + y) / 32) % 2 ? '#555' : '#888'; cg.fillRect(x, y, 32, 32); }
    cg.drawImage(canvas, 0, 0);
    c.style.cssText = 'position:fixed;left:0;top:0;height:100vh;z-index:99999;background:#666';
    document.body.appendChild(c);
  }
  const img = g.getImageData(0, 0, size, size);
  bleed(img.data, size);
  const tex = new THREE.DataTexture(img.data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = quality.level >= 2 ? 8 : 4;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

/** Fill transparent texels with the average colour of their region so mips do not darken edges. */
function bleed(d, size) {
  const regions = [];
  const s = size / ATLAS;
  regions.push([0, 0, size, 512 * s]);
  for (let i = 0; i < 12; i++) {
    const x = (i % 4) * 512 * s, y = (512 + Math.floor(i / 4) * 512) * s;
    if (i === 10 || i === 11) { // sub tiles
      const n = i === 10 ? 4 : 2, w = (512 * s) / n;
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) regions.push([x + c * w, y + r * w, w, w]);
    } else regions.push([x, y, 512 * s, 512 * s]);
  }
  for (const [x0, y0, w, h] of regions) {
    let r = 0, gg = 0, b = 0, n = 0;
    for (let y = y0 | 0; y < (y0 + h) | 0; y += 2) {
      for (let x = x0 | 0; x < (x0 + w) | 0; x += 2) {
        const k = (y * size + x) * 4;
        if (d[k + 3] > 200) { r += d[k]; gg += d[k + 1]; b += d[k + 2]; n++; }
      }
    }
    if (!n) continue;
    r /= n; gg /= n; b /= n;
    for (let y = y0 | 0; y < (y0 + h) | 0; y++) {
      for (let x = x0 | 0; x < (x0 + w) | 0; x++) {
        const k = (y * size + x) * 4, a = d[k + 3];
        if (a < 250) {
          const f = a / 255;
          d[k] = d[k] * f + r * (1 - f); d[k + 1] = d[k + 1] * f + gg * (1 - f); d[k + 2] = d[k + 2] * f + b * (1 - f);
        }
      }
    }
  }
}
