// Undergrowth tiles: azalea blossom, fern frond, grass, hosta leaves, moss,
// lotus leaf and the FUNGI sub tiles (2 x 2 cells of 256 px).
import { rgb, mixc, scalec, drawLeaf } from './paint.js';

export const F = { BRACKET: 0, LOG_END: 1, CAP: 2, MOSS_PATCH: 3 };

function cell(g, j, fn) {
  const x = (j % 2) * 256, y = Math.floor(j / 2) * 256;
  g.save(); g.beginPath(); g.rect(x + 1, y + 1, 254, 254); g.clip(); g.translate(x, y);
  fn();
  g.restore();
}

/* ---------------- azalea ---------------- */
function azaleaFlower(g, x, y, r, rot, rnd) {
  g.save(); g.translate(x, y); g.rotate(rot);
  for (let i = 0; i < 5; i++) {
    g.save(); g.rotate((i / 5) * Math.PI * 2);
    g.beginPath(); g.moveTo(0, 0);
    g.bezierCurveTo(r * 0.6, -r * 0.25, r * 0.62, -r * 0.95, 0, -r);
    g.bezierCurveTo(-r * 0.62, -r * 0.95, -r * 0.6, -r * 0.25, 0, 0);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
    gr.addColorStop(0, rgb([196, 172, 178])); gr.addColorStop(0.35, rgb([246, 236, 238])); gr.addColorStop(1, rgb([255, 250, 250]));
    g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(190,160,170,0.45)'; g.lineWidth = 1; g.stroke();
    if (i === 0) {
      g.fillStyle = 'rgba(150,70,90,0.55)';
      for (let k = 0; k < 10; k++) { g.beginPath(); g.arc((rnd() - 0.5) * r * 0.35, -r * (0.25 + rnd() * 0.35), 1.2, 0, 7); g.fill(); }
    }
    g.restore();
  }
  g.strokeStyle = 'rgba(240,230,230,0.9)'; g.lineWidth = 1;
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (rnd() - 0.5) * 1.1, l = r * (0.9 + rnd() * 0.35);
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(Math.cos(a) * l * 0.5, Math.sin(a) * l * 0.6, Math.cos(a) * l, Math.sin(a) * l); g.stroke();
  }
  g.restore();
}

export function paintAzalea(g, rnd) {
  const fl = [];
  for (let i = 0; i < 30; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 190;
    fl.push({ x: 256 + Math.cos(a) * r, y: 262 + Math.sin(a) * r * 0.9, d: rnd() });
  }
  fl.sort((a, b) => a.d - b.d);
  for (const f of fl) azaleaFlower(g, f.x, f.y, 40 + rnd() * 16, rnd() * 7, rnd);
}

/* ---------------- fern ---------------- */
export function paintFern(g, rnd) {
  const n = 19;
  const top = 14, base = 508;
  const rach = (t) => [256 + Math.sin(t * 2.4) * 14 * t, base - (base - top) * t];
  g.strokeStyle = rgb([96, 120, 52]); g.lineWidth = 4;
  g.beginPath();
  for (let i = 0; i <= 30; i++) { const [x, y] = rach(i / 30); if (!i) g.moveTo(x, y); else g.lineTo(x, y); }
  g.stroke();
  for (let i = 0; i < n; i++) {
    const t = 0.06 + (i / n) * 0.92;
    const [x, y] = rach(t);
    const len = 220 * Math.pow(Math.sin(Math.min(1, t * 1.25 + 0.12) * Math.PI), 0.8) * (1 - t * 0.55) + 10;
    for (const side of [-1, 1]) {
      const ang = -Math.PI / 2 + side * (1.05 - t * 0.25);
      const lum = 0.72 + rnd() * 0.38;
      const c = scalec(mixc([58, 104, 38], [98, 146, 58], t), lum);
      g.save(); g.translate(x, y); g.rotate(ang + Math.PI / 2);
      const np = Math.max(3, Math.floor(len / 11));
      for (let k = 0; k < np; k++) {
        const tt = k / np, yy = -len * tt, w = 9 * (1 - tt * 0.8) + 2;
        g.fillStyle = rgb(scalec(c, 0.9 + rnd() * 0.2));
        for (const s2 of [-1, 1]) {
          g.beginPath(); g.ellipse(s2 * w * 0.62, yy - 4, w * 0.52, 4.6 * (1 - tt * 0.5) + 1.2, s2 * 0.6, 0, 7); g.fill();
        }
      }
      g.strokeStyle = rgb(scalec(c, 0.78)); g.lineWidth = 1.3;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -len); g.stroke();
      g.restore();
    }
  }
}

/* ---------------- grass (left: meadow tuft, right: tall grass with seed heads) ---------------- */
export function paintGrass(g, rnd) {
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
  g.save(); g.beginPath(); g.rect(0, 0, 254, 512); g.clip();
  for (let i = 0; i < 95; i++) {
    const x = 20 + rnd() * 214, h = 170 + rnd() * 320, lean = (rnd() - 0.5) * 0.7 + (x - 128) / 300;
    const lum = 0.55 + rnd() * 0.6;
    const c0 = scalec(mixc([70, 112, 40], [96, 140, 52], rnd()), lum);
    const c1 = scalec(mixc([150, 176, 80], [190, 186, 110], rnd() * rnd()), lum);
    blade(x, h, lean, 3 + rnd() * 3, c0, c1);
  }
  g.restore();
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
    for (let k = 0; k < 26; k++) {
      const t = k / 26, yy = ty + t * 110, xx = tx + lean * t * 30 + (rnd() - 0.5) * 26 * (1 - t * 0.3);
      g.fillStyle = rgb(mixc([196, 176, 120], [228, 210, 160], rnd()), 0.95);
      g.beginPath(); g.ellipse(xx, yy, 2.4, 5.5, (rnd() - 0.5), 0, 7); g.fill();
    }
  }
  g.restore();
}

/* ---------------- hosta: two broad ribbed leaves (left plain, right variegated) ---------------- */
function hostaLeaf(g, cx, w, L, plain, rnd) {
  const path = () => {
    g.beginPath(); g.moveTo(cx, 508);
    g.bezierCurveTo(cx + w * 1.25, 508 - L * 0.15, cx + w * 1.05, 508 - L * 0.8, cx, 508 - L);
    g.bezierCurveTo(cx - w * 1.05, 508 - L * 0.8, cx - w * 1.25, 508 - L * 0.15, cx, 508);
    g.closePath();
  };
  path();
  const gr = g.createLinearGradient(cx - w, 0, cx + w, 0);
  const c0 = plain ? [62, 100, 74] : [70, 112, 52], c1 = plain ? [92, 132, 100] : [110, 150, 66];
  gr.addColorStop(0, rgb(c0)); gr.addColorStop(0.5, rgb(c1)); gr.addColorStop(1, rgb(scalec(c0, 0.92)));
  g.fillStyle = gr; g.fill();
  g.save(); path(); g.clip();
  if (!plain) { // creamy margin
    g.strokeStyle = 'rgba(236,232,180,0.95)'; g.lineWidth = 26; path(); g.stroke();
  }
  // deep parallel veins curving from the base to the tip
  for (let i = -6; i <= 6; i++) {
    const s = i / 6;
    g.strokeStyle = i ? 'rgba(30,50,34,0.32)' : 'rgba(170,190,150,0.5)'; g.lineWidth = i ? 3 : 4;
    g.beginPath(); g.moveTo(cx, 506);
    g.bezierCurveTo(cx + s * w * 1.25, 508 - L * 0.25, cx + s * w * 0.9, 508 - L * 0.75, cx, 508 - L + 6);
    g.stroke();
    g.strokeStyle = 'rgba(200,220,190,0.14)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(cx + 4, 506);
    g.bezierCurveTo(cx + s * w * 1.25 + 4, 508 - L * 0.25, cx + s * w * 0.9 + 3, 508 - L * 0.75, cx, 508 - L + 8);
    g.stroke();
  }
  for (let i = 0; i < 60; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,240,0.05)' : 'rgba(0,0,0,0.05)';
    g.beginPath(); g.arc(cx + (rnd() - 0.5) * w * 2, 508 - rnd() * L, 6 + rnd() * 14, 0, 7); g.fill();
  }
  g.restore();
}

export function paintHosta(g, rnd) {
  hostaLeaf(g, 128, 92, 470, true, rnd);
  hostaLeaf(g, 384, 88, 460, false, rnd);
}

/* ---------------- moss (opaque, tileable cushion texture) ---------------- */
export function paintMoss(g, rnd) {
  g.fillStyle = rgb([70, 98, 40]); g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i++) {
    const x = rnd() * 512, y = rnd() * 512, r = 16 + rnd() * 46, l = 0.75 + rnd() * 0.5;
    for (const ox of [0, -512, 512]) for (const oy of [0, -512, 512]) {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      gr.addColorStop(0, rgb(scalec([92, 124, 48], l), 0.55)); gr.addColorStop(1, rgb([80, 110, 44], 0));
      g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
  for (let i = 0; i < 9000; i++) { // tiny fronds
    const x = rnd() * 512, y = rnd() * 512, a = rnd() * 7, l = 2 + rnd() * 4;
    const c = scalec(mixc([60, 92, 34], [150, 178, 74], rnd() * rnd()), 0.8 + rnd() * 0.4);
    g.strokeStyle = rgb(c, 0.85); g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  for (let i = 0; i < 300; i++) { // sporophytes
    g.fillStyle = rgb(mixc([170, 140, 70], [200, 180, 100], rnd()), 0.9);
    g.beginPath(); g.arc(rnd() * 512, rnd() * 512, 1.2, 0, 7); g.fill();
  }
}

/* ---------------- lotus leaf (Nelumbo), seen from above ---------------- */
export function paintLotus(g, rnd) {
  const cx = 256, cy = 256, R = 248;
  g.beginPath();
  for (let k = 0; k <= 64; k++) {
    const a = (k / 64) * Math.PI * 2, r = R * (0.96 + Math.sin(a * 9 + 1) * 0.02 + Math.sin(a * 23) * 0.01);
    if (!k) g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); else g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  g.closePath();
  const gr = g.createRadialGradient(cx, cy, 8, cx, cy, R);
  gr.addColorStop(0, rgb([150, 170, 110])); gr.addColorStop(0.15, rgb([92, 128, 72])); gr.addColorStop(0.8, rgb([76, 114, 64])); gr.addColorStop(1, rgb([96, 124, 70]));
  g.fillStyle = gr; g.fill();
  g.save(); g.clip();
  for (let i = 0; i < 21; i++) { // radiating, forking veins
    const a = (i / 21) * Math.PI * 2;
    g.strokeStyle = 'rgba(176,200,140,0.4)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R * 0.6, cy + Math.sin(a) * R * 0.6);
    g.lineTo(cx + Math.cos(a - 0.06) * R, cy + Math.sin(a - 0.06) * R);
    g.moveTo(cx + Math.cos(a) * R * 0.6, cy + Math.sin(a) * R * 0.6); g.lineTo(cx + Math.cos(a + 0.07) * R, cy + Math.sin(a + 0.07) * R);
    g.stroke();
  }
  for (let i = 0; i < 80; i++) { // waxy bloom
    g.fillStyle = `rgba(190,210,200,${0.05 + rnd() * 0.08})`;
    g.beginPath(); g.arc(cx + (rnd() - 0.5) * R * 1.8, cy + (rnd() - 0.5) * R * 1.8, 10 + rnd() * 30, 0, 7); g.fill();
  }
  g.restore();
  g.fillStyle = rgb([180, 190, 120]); g.beginPath(); g.arc(cx, cy, 10, 0, 7); g.fill();
}

/* ---------------- fungi and log parts ---------------- */
export function paintFungi(g, rnd) {
  cell(g, F.BRACKET, () => { // bracket fungus shelf, attached edge at the bottom
    g.beginPath(); g.moveTo(8, 250); g.bezierCurveTo(10, 60, 246, 60, 248, 250); g.closePath();
    const gr = g.createRadialGradient(128, 250, 10, 128, 250, 200);
    gr.addColorStop(0, rgb([96, 64, 40])); gr.addColorStop(0.5, rgb([168, 112, 60])); gr.addColorStop(0.85, rgb([214, 170, 110])); gr.addColorStop(1, rgb([236, 222, 196]));
    g.fillStyle = gr; g.fill();
    g.save(); g.clip();
    for (let k = 1; k < 9; k++) {
      g.strokeStyle = `rgba(70,46,30,${0.2 + rnd() * 0.2})`; g.lineWidth = 2;
      g.beginPath(); g.ellipse(128, 250, k * 15, k * 21, 0, Math.PI, Math.PI * 2); g.stroke();
    }
    g.restore();
  });
  cell(g, F.LOG_END, () => { // sawn or broken log end: rings, bark rim
    g.fillStyle = rgb([92, 72, 54]); g.beginPath(); g.arc(128, 128, 124, 0, 7); g.fill();
    g.fillStyle = rgb([170, 140, 102]); g.beginPath(); g.arc(128, 128, 108, 0, 7); g.fill();
    for (let k = 1; k < 16; k++) {
      g.strokeStyle = `rgba(110,84,60,${0.3 + rnd() * 0.3})`; g.lineWidth = 1.5;
      g.beginPath(); g.arc(128 + (rnd() - 0.5) * 3, 128 + (rnd() - 0.5) * 3, k * 6.8, 0, 7); g.stroke();
    }
    for (let i = 0; i < 6; i++) { // radial checks
      const a = rnd() * 7;
      g.strokeStyle = 'rgba(60,40,30,0.7)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(a) * 100, 128 + Math.sin(a) * 100); g.stroke();
    }
    for (let i = 0; i < 40; i++) { // moss creeping onto the cut
      g.fillStyle = `rgba(80,110,46,${0.3 + rnd() * 0.4})`;
      const a = rnd() * 7, r = 90 + rnd() * 30;
      g.beginPath(); g.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 4 + rnd() * 8, 0, 7); g.fill();
    }
  });
  cell(g, F.CAP, () => { // mushroom cap from above
    const gr = g.createRadialGradient(118, 118, 6, 128, 128, 120);
    gr.addColorStop(0, rgb([150, 96, 56])); gr.addColorStop(0.7, rgb([190, 140, 90])); gr.addColorStop(1, rgb([224, 200, 160]));
    g.fillStyle = gr; g.beginPath(); g.arc(128, 128, 120, 0, 7); g.fill();
    for (let i = 0; i < 26; i++) {
      g.fillStyle = 'rgba(240,230,210,0.7)';
      const a = rnd() * 7, r = rnd() * 90;
      g.beginPath(); g.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 3 + rnd() * 5, 0, 7); g.fill();
    }
  });
  cell(g, F.MOSS_PATCH, () => { // ragged moss patch (alpha edge) for logs and stones
    const blobs = [];
    for (let i = 0; i < 14; i++) blobs.push([40 + rnd() * 176, 40 + rnd() * 176, 30 + rnd() * 50]);
    for (const [x, y, r] of blobs) {
      g.fillStyle = rgb(scalec([78, 108, 42], 0.85 + rnd() * 0.3));
      g.beginPath();
      for (let k = 0; k <= 24; k++) {
        const a = (k / 24) * 7, rr = r * (0.8 + rnd() * 0.3);
        if (!k) g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); else g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      g.fill();
    }
    g.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 2600; i++) {
      const x = rnd() * 256, y = rnd() * 256, a = rnd() * 7, l = 2 + rnd() * 3;
      g.strokeStyle = rgb(scalec(mixc([60, 92, 34], [150, 178, 74], rnd() * rnd()), 0.8 + rnd() * 0.4), 0.9); g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
  });
}

