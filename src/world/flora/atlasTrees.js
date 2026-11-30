// Tree foliage tiles (512 px, base of the spray at the bottom centre, tip at the top).
// Each tile is a whole leafy twig: dozens of small leaves at real scale (a card is
// about a metre wide), painted back to front with darker, cooler leaves behind.
import { rgb, mixc, scalec, drawLeaf, spray, clump, depthOrder } from './paint.js';

/* ---------------- broadleaf (oak-like, glossy) ---------------- */
export function paintBroadleaf(g, rnd) {
  spray(g, rnd, { levels: 1, n: 2, main: 340, width: 6, side: 1.0, len: 0.8, col: [88, 68, 48] });
  for (const { p, lum } of depthOrder(clump(rnd, 120), rnd, 0.5, 1.1)) {
    const base = scalec(mixc([60, 98, 36], [92, 128, 44], rnd()), lum);
    const tip = scalec(mixc([112, 150, 58], [150, 170, 68], rnd()), lum);
    drawLeaf(g, p.x, p.y, p.a + Math.PI / 2 + (rnd() - 0.5) * 0.6, 46 + rnd() * 22, 16 + rnd() * 7, base, tip, rnd,
      { petiole: 6, spots: 0.1, veins: 5 });
  }
}

/* ---------------- zelkova (keyaki): fine serrated leaves ---------------- */
export function paintZelkova(g, rnd) {
  spray(g, rnd, { levels: 2, n: 1, main: 340, width: 5, side: 1.0, len: 0.75, col: [96, 80, 62] });
  for (const { p, lum } of depthOrder(clump(rnd, 290), rnd, 0.5, 1.1)) {
    const base = scalec(mixc([70, 106, 40], [104, 136, 50], rnd()), lum);
    const tip = scalec(mixc([130, 160, 64], [164, 176, 76], rnd()), lum);
    drawLeaf(g, p.x, p.y, p.a + Math.PI / 2 + (rnd() - 0.5) * 0.5, 30 + rnd() * 12, 9 + rnd() * 3, base, tip, null,
      { petiole: 3, veins: 4, sharp: 0.6, k: 0.36 });
  }
}

/* ---------------- Japanese maple: small 7-lobed leaves, neutral colour ---------------- */
function maplePath(g, L, rnd) {
  const lobes = [-2.3, -1.55, -0.78, 0, 0.78, 1.55, 2.3];
  const lens = [0.42, 0.8, 0.96, 1.0, 0.96, 0.8, 0.42];
  g.beginPath();
  const sinusR = L * 0.3;
  for (let i = 0; i < lobes.length; i++) {
    const a = lobes[i] - Math.PI / 2;
    const ll = L * lens[i] * (0.9 + rnd() * 0.14);
    const a0 = a - 0.3, a1 = a + 0.3;
    if (i === 0) g.moveTo(0, L * 0.05);
    g.lineTo(Math.cos(a0) * sinusR, Math.sin(a0) * sinusR);
    for (let k = 1; k <= 3; k++) {
      const t = k / 4, r = sinusR + (ll - sinusR) * t, aa = a - 0.3 * (1 - t) - 0.05;
      const tooth = (k % 2 ? 0.05 : 0.02) * L;
      g.lineTo(Math.cos(aa) * r - Math.sin(aa) * tooth, Math.sin(aa) * r + Math.cos(aa) * tooth);
    }
    g.lineTo(Math.cos(a) * ll, Math.sin(a) * ll);
    for (let k = 3; k >= 1; k--) {
      const t = k / 4, r = sinusR + (ll - sinusR) * t, aa = a + 0.3 * (1 - t) + 0.05;
      const tooth = (k % 2 ? 0.05 : 0.02) * L;
      g.lineTo(Math.cos(aa) * r + Math.sin(aa) * tooth, Math.sin(aa) * r - Math.cos(aa) * tooth);
    }
    g.lineTo(Math.cos(a1) * sinusR, Math.sin(a1) * sinusR);
  }
  g.lineTo(0, L * 0.05);
  g.closePath();
  return { lobes, lens };
}

export function paintMaple(g, rnd) {
  spray(g, rnd, { levels: 2, n: 1, main: 340, width: 4.5, side: 1.05, len: 0.75, col: [120, 70, 60], jitter: 0.5 });
  for (const { p, lum } of depthOrder(clump(rnd, 140, { jitter: 1.6 }), rnd, 0.58, 1.08)) {
    const L = 26 + rnd() * 12;
    g.save();
    g.translate(p.x + Math.cos(p.a) * L * 0.5, p.y + Math.sin(p.a) * L * 0.5);
    g.rotate(p.a + Math.PI / 2 + (rnd() - 0.5) * 0.9);
    g.strokeStyle = 'rgba(160,80,64,0.9)'; g.lineWidth = 1.3;
    g.beginPath(); g.moveTo(0, L * 0.55); g.lineTo(0, 0); g.stroke();
    const { lobes, lens } = maplePath(g, L, rnd);
    // near-white warm leaf: hue comes from vertex and instance colour
    const c0 = scalec(mixc([226, 214, 190], [246, 236, 214], rnd()), lum);
    const gr = g.createRadialGradient(0, 0, 1, 0, 0, L);
    gr.addColorStop(0, rgb(scalec(c0, 0.8))); gr.addColorStop(0.55, rgb(c0)); gr.addColorStop(1, rgb(scalec(c0, 1.06)));
    g.fillStyle = gr; g.fill();
    g.strokeStyle = rgb(scalec(c0, 0.62), 0.45); g.lineWidth = 0.8; g.stroke();
    g.strokeStyle = rgb(scalec(c0, 1.15), 0.45); g.lineWidth = 0.9;
    for (let i = 0; i < lobes.length; i++) {
      const a = lobes[i] - Math.PI / 2, ll = L * lens[i] * 0.88;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * ll, Math.sin(a) * ll); g.stroke();
    }
    g.restore();
  }
}

/* ---------------- ginkgo: fan leaves on spur shoots, neutral-yellowish ---------------- */
function ginkgoLeaf(g, x, y, ang, L, c, lum) {
  g.save(); g.translate(x, y); g.rotate(ang);
  g.strokeStyle = rgb(scalec(c, 0.7 * lum)); g.lineWidth = 1.2;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -L * 0.45); g.stroke();
  g.translate(0, -L * 0.42);
  const R = L * 0.62, a0 = -Math.PI / 2 - 1.05, a1 = -Math.PI / 2 + 1.05;
  g.beginPath(); g.moveTo(0, 0);
  g.lineTo(Math.cos(a0) * R, Math.sin(a0) * R);
  // wavy outer edge with a central notch
  for (let k = 1; k <= 10; k++) {
    const a = a0 + (a1 - a0) * (k / 10);
    const notch = Math.abs(k - 5) < 1 ? 0.78 : 1;
    const r = R * (notch + Math.sin(k * 2.7) * 0.03);
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
  const gr = g.createRadialGradient(0, 0, 1, 0, 0, R);
  gr.addColorStop(0, rgb(scalec(c, 0.78 * lum))); gr.addColorStop(1, rgb(scalec(c, 1.05 * lum)));
  g.fillStyle = gr; g.fill();
  g.strokeStyle = rgb(scalec(c, 0.88 * lum), 0.5); g.lineWidth = 0.7;
  for (let k = 0; k < 9; k++) { // dichotomous veins
    const a = a0 + 0.1 + (a1 - a0 - 0.2) * (k / 8);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * R * 0.95, Math.sin(a) * R * 0.95); g.stroke();
  }
  g.restore();
}

export function paintGinkgo(g, rnd) {
  spray(g, rnd, { levels: 1, n: 2, main: 340, width: 5, side: 1.0, len: 0.8, col: [104, 92, 74] });
  for (const { p, lum } of depthOrder(clump(rnd, 85), rnd, 0.6, 1.06)) {
    const n = 3 + Math.floor(rnd() * 3);
    const c = mixc([226, 228, 196], [240, 236, 206], rnd());
    for (let k = 0; k < n; k++) {
      ginkgoLeaf(g, p.x, p.y, p.a + Math.PI / 2 + (k - (n - 1) / 2) * 0.55 + (rnd() - 0.5) * 0.3, 40 + rnd() * 14, c, lum * (0.92 + rnd() * 0.12));
    }
  }
}

/* ---------------- sakura: dense blossom clusters ---------------- */
function sakuraFlower(g, x, y, r, rot, rnd, lum) {
  g.save(); g.translate(x, y); g.rotate(rot);
  const deep = rnd();
  for (let i = 0; i < 5; i++) {
    g.save(); g.rotate((i / 5) * Math.PI * 2 + (rnd() - 0.5) * 0.15);
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(r * 0.55, -r * 0.18, r * 0.58, -r * 0.85, r * 0.16, -r);
    g.lineTo(0, -r * 0.86);
    g.lineTo(-r * 0.16, -r);
    g.bezierCurveTo(-r * 0.58, -r * 0.85, -r * 0.55, -r * 0.18, 0, 0);
    const gr = g.createLinearGradient(0, 0, 0, -r);
    gr.addColorStop(0, rgb(scalec(mixc([234, 146, 170], [212, 108, 138], deep), lum)));
    gr.addColorStop(0.45, rgb(scalec([250, 212, 224], lum)));
    gr.addColorStop(1, rgb(scalec([255, 242, 246], lum)));
    g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(214,150,170,0.3)'; g.lineWidth = 0.6; g.stroke();
    g.restore();
  }
  g.fillStyle = rgb([190, 70, 100]);
  g.beginPath(); g.arc(0, 0, r * 0.16, 0, 7); g.fill();
  g.fillStyle = rgb([236, 196, 110]);
  for (let i = 0; i < 8; i++) {
    const a = rnd() * 7, l = r * (0.3 + rnd() * 0.2);
    g.beginPath(); g.arc(Math.cos(a) * l, Math.sin(a) * l, 1, 0, 7); g.fill();
  }
  g.restore();
}

export function paintSakura(g, rnd) {
  spray(g, rnd, { levels: 2, n: 1, main: 330, width: 5.5, side: 1.0, len: 0.75, col: [70, 46, 48], jitter: 0.45 });
  const pts = clump(rnd, 125);
  for (let i = 0; i < 18; i++) { // fresh bronze leaves behind the flowers
    const p = pts[Math.floor(rnd() * pts.length)];
    drawLeaf(g, p.x, p.y, p.a + Math.PI / 2 + (rnd() - 0.5), 30 + rnd() * 14, 10, [118, 108, 58], [158, 138, 78], null, { veins: 3 });
  }
  for (const { p, lum } of depthOrder(pts, rnd, 0.68, 1.04)) {
    const n = 2 + Math.floor(rnd() * 3);
    for (let k = 0; k < n; k++) {
      const a = rnd() * Math.PI * 2, d = 6 + rnd() * 16;
      const fx = p.x + Math.cos(a) * d, fy = p.y + Math.sin(a) * d - 4;
      g.strokeStyle = 'rgba(120,80,70,0.8)'; g.lineWidth = 0.9;
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(fx, fy); g.stroke();
      if (rnd() < 0.1) {
        g.fillStyle = rgb([226, 120, 150]);
        g.beginPath(); g.ellipse(fx, fy, 4, 6, a, 0, 7); g.fill();
      } else sakuraFlower(g, fx, fy, 11 + rnd() * 6, rnd() * 7, rnd, lum * (0.94 + rnd() * 0.1));
    }
  }
}

/* ---------------- pine bough: dense needle brushes seen from above ---------------- */
export function paintPine(g, rnd) {
  spray(g, rnd, { levels: 1, n: 2, main: 300, width: 6, side: 1.1, len: 0.8, col: [86, 62, 46], jitter: 0.3 });
  const tufts = clump(rnd, 52, { rx: 215, ry: 205, jitter: 0.8 }).map((p, i) => ({ ...p, d: p.depth, tip: i % 3 === 0 }));
  for (const t of tufts) {
    const lum = 0.62 + t.d * 0.5;
    const n = 34;
    for (let k = 0; k < n; k++) {
      // needles in pairs radiate forwards from the shoot, longest towards its tip
      const a = t.a + (rnd() - 0.5) * 2.6, l = 26 + rnd() * 30;
      const c0 = scalec(mixc([40, 70, 42], [64, 98, 56], rnd()), lum);
      const ex = t.x + Math.cos(a) * l, ey = t.y + Math.sin(a) * l;
      g.strokeStyle = rgb(c0, 0.95); g.lineWidth = 1.6 + rnd() * 1.1;
      g.beginPath(); g.moveTo(t.x, t.y); g.quadraticCurveTo(t.x + Math.cos(a + 0.15) * l * 0.5, t.y + Math.sin(a + 0.15) * l * 0.5, ex, ey); g.stroke();
      g.strokeStyle = rgb(scalec(c0, 1.4), 0.55); g.lineWidth = 0.8;
      g.beginPath(); g.moveTo(t.x + (ex - t.x) * 0.65, t.y + (ey - t.y) * 0.65); g.lineTo(ex, ey); g.stroke();
    }
    if (t.tip) { // pale candle bud at the shoot tip
      g.fillStyle = rgb([176, 160, 118]);
      g.beginPath(); g.ellipse(t.x + Math.cos(t.a) * 8, t.y + Math.sin(t.a) * 8, 3, 7, t.a + Math.PI / 2, 0, 7); g.fill();
    }
  }
}

/* ---------------- cedar (sugi): drooping fronds of awl-shaped scale needles ---------------- */
export function paintCedar(g, rnd) {
  g.lineCap = 'round';
  const rope = (x0, y0, x1, y1, w, lum) => { // a branchlet densely clothed in tiny needles
    const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(4, Math.floor(len / 3));
    const a = Math.atan2(y1 - y0, x1 - x0);
    for (let i = 0; i < n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, ww = w * (1 - t * 0.6);
      for (const s of [-1, 1]) {
        const na = a + s * (0.7 + rnd() * 0.3);
        const c = scalec(mixc([46, 78, 44], [84, 118, 60], rnd() * 0.8 + t * 0.2), lum * (0.9 + rnd() * 0.2));
        g.strokeStyle = rgb(c); g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(na) * ww, y + Math.sin(na) * ww); g.stroke();
      }
    }
  };
  const fronds = [];
  for (let i = 0; i < 14; i++) fronds.push({ x: 256 + (rnd() - 0.5) * 300, y: 500 - rnd() * 60, a: -Math.PI / 2 + (rnd() - 0.5) * 1.3, d: rnd() });
  fronds.sort((a, b) => a.d - b.d);
  for (const f of fronds) {
    const lum = 0.6 + f.d * 0.5;
    const L = 300 + rnd() * 160;
    let x = f.x, y = f.y, a = f.a;
    const segs = 10;
    for (let s = 0; s < segs; s++) {
      const l = L / segs;
      a += (rnd() - 0.5) * 0.12;
      const nx = x + Math.cos(a) * l, ny = y + Math.sin(a) * l;
      rope(x, y, nx, ny, 19 - s * 0.8, lum);
      const t = s / segs;
      if (s > 0 && s < segs - 1) for (const side of [-1, 1]) {
        const ba = a + side * (0.75 + rnd() * 0.3), bl = (115 - t * 70) * (0.7 + rnd() * 0.5);
        rope(x, y, x + Math.cos(ba) * bl, y + Math.sin(ba) * bl, 15 - t * 5, lum * 0.95);
      }
      x = nx; y = ny;
    }
  }
}

/* ---------------- willow strands (tile vertically) ---------------- */
export function paintWillow(g, rnd) {
  const xs = [60, 150, 250, 350, 450];
  for (let s = 0; s < xs.length; s++) {
    const x0 = xs[s] + (rnd() - 0.5) * 30;
    const ph = rnd() * 6;
    g.strokeStyle = 'rgba(120,110,60,0.9)'; g.lineWidth = 1.4;
    g.beginPath();
    for (let y = -10; y <= 522; y += 8) {
      const x = x0 + Math.sin(y * 0.0123 * Math.PI + ph) * 6;
      if (y === -10) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
    for (let y = -30; y < 540; y += 7 + rnd() * 7) {
      if (rnd() < 0.1) continue;
      const x = x0 + Math.sin(y * 0.0123 * Math.PI + ph) * 6;
      const side = Math.round(y / 11) % 2 ? 1 : -1;
      const ang = Math.PI - side * (0.25 + rnd() * 0.35);
      const lum = 0.72 + rnd() * 0.42;
      const base = scalec(mixc([108, 148, 58], [148, 178, 78], rnd()), lum);
      const tip = scalec(mixc([168, 194, 98], [198, 208, 118], rnd()), lum);
      const L = 36 + rnd() * 16, w = 4.5 + rnd() * 2;
      for (const oy of [0, 512, -512]) {
        const yy = y + oy;
        if (yy < -60 || yy > 572) continue;
        drawLeaf(g, x, yy, ang, L, w, base, tip, null, { veins: 0, k: 0.35, sharp: 0.6 });
      }
    }
  }
}

/* ---------------- bamboo leaf sprays ---------------- */
export function paintBambooLeaves(g, rnd) {
  const sprays = [[160, 470, -0.5], [350, 480, 0.45], [256, 300, 0.05], [110, 260, -0.8], [400, 250, 0.8], [256, 470, 0],
    [190, 150, -0.3], [330, 140, 0.35], [80, 400, -1.0], [440, 390, 1.0]];
  for (const [sx, sy, lean] of sprays) {
    const nLeaves = 5 + Math.floor(rnd() * 3);
    g.strokeStyle = rgb([120, 120, 60]); g.lineWidth = 2;
    const tx = sx + Math.sin(lean) * 110, ty = sy - Math.cos(lean) * 110;
    g.beginPath(); g.moveTo(sx, sy + 30); g.lineTo(tx, ty); g.stroke();
    for (let i = 0; i < nLeaves; i++) {
      const t = 0.3 + (i / nLeaves) * 0.7;
      const ax = sx + (tx - sx) * t, ay = sy + 30 + (ty - sy - 30) * t;
      const ang = lean + (i % 2 ? 1 : -1) * (0.5 + rnd() * 0.8) + Math.PI * 0.1;
      const lum = 0.68 + rnd() * 0.42;
      drawLeaf(g, ax, ay, ang, 120 + rnd() * 70, 10 + rnd() * 5,
        scalec([76, 116, 46], lum), scalec(mixc([140, 170, 70], [190, 190, 100], rnd() * 0.6), lum), null,
        { veins: 0, k: 0.26, sharp: 0.75 });
    }
  }
}
