// Petal and small-part sub tiles of the foliage atlas (painted in tile-local
// pixels, 512 x 512). PETALS: 4 x 4 cells of 128 px, MISC: 2 x 2 cells of 256 px.
// Every cell is painted with the organ's base at the bottom and tip at the top.
import { rgb, mixc, scalec, drawLeaf } from './atlas.js';

export const P = {
  ROUND: 0, LILY: 1, RAY: 2, IRIS_FALL: 3,
  IRIS_STD: 4, POPPY: 5, COSMOS: 6, DISC: 7,
  POPPY_EYE: 8, LAVENDER: 9, CATTAIL: 10, STAMENS: 11,
  SEPAL: 12, BUD: 13, FEATHER: 14, PLUME: 15,
};
export const M = { PAD: 0, RUSH: 1, LEAVES: 2, ROSETTE: 3 };

function cell(g, j, n, fn) {
  const s = 512 / n;
  const x = (j % n) * s, y = Math.floor(j / n) * s;
  g.save(); g.beginPath(); g.rect(x + 1, y + 1, s - 2, s - 2); g.clip(); g.translate(x, y);
  fn(s);
  g.restore();
}

function veins(g, n, len, spread, col, w = 0.8) {
  g.strokeStyle = col; g.lineWidth = w;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i / (n - 1) - 0.5) * spread;
    g.beginPath(); g.moveTo(64, 124);
    g.quadraticCurveTo(64 + Math.cos(a) * len * 0.4, 124 + Math.sin(a) * len * 0.55, 64 + Math.cos(a) * len, 124 + Math.sin(a) * len);
    g.stroke();
  }
}

function petalShape(g, w, h, round = 0.9, notch = 0) {
  // base at (64,126) tip at (64, 126-h)
  const bx = 64, by = 126;
  g.beginPath(); g.moveTo(bx, by);
  g.bezierCurveTo(bx + w * 0.9, by - h * 0.25, bx + w * round, by - h * 0.9, bx + (notch ? w * 0.18 : 0), by - h);
  if (notch) { g.lineTo(bx, by - h + notch); g.lineTo(bx - w * 0.18, by - h); }
  g.bezierCurveTo(bx - w * round, by - h * 0.9, bx - w * 0.9, by - h * 0.25, bx, by);
  g.closePath();
}

function fillGrad(g, h, c0, c1, c2) {
  const gr = g.createLinearGradient(0, 126, 0, 126 - h);
  gr.addColorStop(0, rgb(c0)); gr.addColorStop(0.35, rgb(c1)); gr.addColorStop(1, rgb(c2));
  g.fillStyle = gr; g.fill();
}

/** Paint a whole flower head seen from above: petal painter drawn n times around the centre. */
function radial(g, n, scale, jitter, rnd, petal) {
  const a0 = rnd() * 6.283;
  for (let i = 0; i < n; i++) {
    g.save();
    g.translate(64, 64); g.rotate(a0 + (i / n) * Math.PI * 2 + (rnd() - 0.5) * jitter);
    const s = scale * (0.93 + rnd() * 0.12);
    g.scale(s, s); g.translate(-64, -126);
    petal();
    g.restore();
  }
}

export function paintPetals(g, rnd) {
  const N = 4;
  cell(g, P.ROUND, N, () => radial(g, 5, 0.47, 0.2, rnd, () => { // buttercup head: 5 glossy rounded petals
    petalShape(g, 52, 118, 1.0);
    fillGrad(g, 118, [200, 200, 190], [245, 245, 238], [255, 255, 250]);
    veins(g, 9, 100, 1.4, 'rgba(190,190,170,0.35)');
    petalShape(g, 52, 118, 1.0); g.strokeStyle = 'rgba(160,160,150,0.35)'; g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.ellipse(52, 70, 9, 22, -0.3, 0, 7); g.fill();
  }));
  cell(g, P.LILY, N, () => { // pointed water lily petal
    petalShape(g, 30, 122, 0.55);
    fillGrad(g, 122, [236, 226, 210], [250, 246, 240], [255, 250, 250]);
    veins(g, 7, 110, 0.6, 'rgba(200,190,190,0.4)');
  });
  cell(g, P.RAY, N, () => radial(g, 21, 0.5, 0.12, rnd, () => { // daisy head: many notched rays
    petalShape(g, 17, 124, 0.95, 7);
    fillGrad(g, 124, [215, 215, 200], [252, 252, 248], [255, 255, 255]);
    veins(g, 3, 110, 0.15, 'rgba(190,190,180,0.4)');
  }));
  cell(g, P.IRIS_FALL, N, () => { // broad drooping iris fall with dark veining
    petalShape(g, 56, 124, 1.08);
    fillGrad(g, 124, [180, 170, 175], [235, 230, 238], [250, 248, 252]);
    veins(g, 15, 112, 1.5, 'rgba(70,40,90,0.35)', 1.1);
    // signal: pale yellow-white blaze at the base (stays light under the tint)
    g.fillStyle = 'rgba(255,250,215,0.95)';
    g.beginPath(); g.ellipse(64, 96, 9, 28, 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(250,220,90,0.85)';
    g.beginPath(); g.ellipse(64, 100, 4, 20, 0, 0, 7); g.fill();
  });
  cell(g, P.IRIS_STD, N, () => {
    petalShape(g, 30, 122, 0.85);
    fillGrad(g, 122, [190, 180, 190], [238, 232, 240], [252, 250, 255]);
    veins(g, 7, 110, 0.7, 'rgba(80,50,100,0.3)');
  });
  cell(g, P.POPPY, N, () => radial(g, 4, 0.5, 0.3, rnd, () => { // poppy head: 4 broad crinkled petals, dark blotches
    petalShape(g, 62, 120, 1.2);
    fillGrad(g, 120, [220, 220, 220], [250, 250, 250], [255, 255, 255]);
    g.save(); petalShape(g, 62, 120, 1.2); g.clip();
    for (let i = 0; i < 16; i++) {
      const x = 4 + i * 8;
      g.strokeStyle = `rgba(120,120,120,${0.08 + rnd() * 0.1})`; g.lineWidth = 2;
      g.beginPath(); g.moveTo(64, 126); g.quadraticCurveTo(x, 70, x + (rnd() - 0.5) * 12, 0); g.stroke();
    }
    g.fillStyle = 'rgba(25,15,20,0.92)';
    g.beginPath(); g.ellipse(64, 118, 26, 20, 0, 0, 7); g.fill();
    g.restore();
  }));
  cell(g, P.COSMOS, N, () => radial(g, 8, 0.5, 0.1, rnd, () => { // cosmos head: 8 toothed wedges
    g.beginPath(); g.moveTo(64, 126);
    g.lineTo(26, 18); g.lineTo(38, 4); g.lineTo(50, 14); g.lineTo(64, 2); g.lineTo(78, 14); g.lineTo(90, 4); g.lineTo(102, 18);
    g.closePath();
    fillGrad(g, 124, [215, 200, 205], [248, 244, 246], [255, 252, 254]);
    veins(g, 9, 118, 0.6, 'rgba(170,140,160,0.35)');
  }));
  cell(g, P.DISC, N, () => { // composite flower centre: packed florets (baked yellow)
    const gr = g.createRadialGradient(64, 64, 4, 64, 64, 60);
    gr.addColorStop(0, rgb([200, 120, 20])); gr.addColorStop(0.6, rgb([242, 180, 40])); gr.addColorStop(1, rgb([230, 170, 40]));
    g.fillStyle = gr; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill();
    for (let i = 0; i < 220; i++) { // phyllotaxis florets
      const r = Math.sqrt(i / 220) * 56, a = i * 2.39996;
      g.fillStyle = rgb(mixc([180, 100, 10], [255, 214, 80], (r / 56) * 0.8 + rnd() * 0.2));
      g.beginPath(); g.arc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 2.6, 0, 7); g.fill();
    }
  });
  cell(g, P.POPPY_EYE, N, () => {
    g.fillStyle = rgb([30, 24, 30]); g.beginPath(); g.arc(64, 64, 58, 0, 7); g.fill();
    for (let i = 0; i < 90; i++) {
      const a = rnd() * 7, r = 34 + rnd() * 22;
      g.strokeStyle = 'rgba(15,10,20,1)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); g.stroke();
      g.fillStyle = rgb([70, 60, 90]); g.beginPath(); g.arc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 2.5, 0, 7); g.fill();
    }
    g.fillStyle = rgb([118, 140, 90]); g.beginPath(); g.arc(64, 64, 20, 0, 7); g.fill();
    g.strokeStyle = rgb([60, 50, 60]); g.lineWidth = 2;
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 7; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(a) * 19, 64 + Math.sin(a) * 19); g.stroke(); }
  });
  cell(g, P.LAVENDER, N, () => { // flower spike: whorls of tiny florets, base bottom
    g.strokeStyle = rgb([110, 130, 90]); g.lineWidth = 3;
    g.beginPath(); g.moveTo(64, 128); g.lineTo(64, 6); g.stroke();
    for (let k = 0; k < 16; k++) {
      const y = 120 - k * 7.4, w = 15 - k * 0.55;
      for (let i = 0; i < 7; i++) {
        const x = 64 + (rnd() - 0.5) * w * 2;
        const l = 0.65 + rnd() * 0.45;
        g.fillStyle = rgb(scalec(mixc([200, 190, 230], [240, 236, 255], rnd()), l));
        g.beginPath(); g.ellipse(x, y - rnd() * 5, 3.6, 4.6, rnd(), 0, 7); g.fill();
      }
    }
  });
  cell(g, P.CATTAIL, N, () => { // velvet brown head (baked)
    const gr = g.createLinearGradient(0, 0, 128, 0);
    gr.addColorStop(0, rgb([70, 44, 28])); gr.addColorStop(0.5, rgb([128, 84, 52])); gr.addColorStop(1, rgb([70, 44, 28]));
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 600; i++) {
      g.fillStyle = `rgba(${40 + rnd() * 60},${26 + rnd() * 40},${16 + rnd() * 20},0.5)`;
      g.fillRect(rnd() * 128, rnd() * 128, 1.5, 1.5);
    }
  });
  cell(g, P.STAMENS, N, () => { // water lily heart (baked)
    for (let i = 0; i < 80; i++) {
      const a = rnd() * 7, r = 20 + rnd() * 38;
      g.strokeStyle = rgb(mixc([230, 170, 40], [255, 220, 90], rnd())); g.lineWidth = 3;
      g.beginPath(); g.moveTo(64 + Math.cos(a) * 12, 64 + Math.sin(a) * 12); g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); g.stroke();
    }
    g.fillStyle = rgb([220, 190, 70]); g.beginPath(); g.arc(64, 64, 16, 0, 7); g.fill();
  });
  cell(g, P.SEPAL, N, () => {
    drawLeaf(g, 64, 126, 0, 118, 30, [70, 110, 40], [110, 150, 60], null, { veins: 4 });
  });
  cell(g, P.BUD, N, () => {
    g.fillStyle = rgb([110, 140, 60]);
    g.beginPath(); g.ellipse(64, 74, 26, 44, 0, 0, 7); g.fill();
    g.fillStyle = rgb([230, 220, 220], 0.9);
    g.beginPath(); g.ellipse(64, 54, 14, 30, 0, 0, 7); g.fill();
  });
  cell(g, P.FEATHER, N, () => { // finely divided leaf (cosmos, yarrow)
    g.strokeStyle = rgb([80, 130, 50]); g.lineWidth = 2.4;
    g.beginPath(); g.moveTo(64, 128); g.lineTo(64, 4); g.stroke();
    for (let i = 0; i < 14; i++) {
      const y = 120 - i * 8.4, l = 46 * (1 - i / 16);
      for (const s of [-1, 1]) {
        g.lineWidth = 1.8; g.strokeStyle = rgb(mixc([70, 120, 46], [110, 160, 70], rnd()));
        g.beginPath(); g.moveTo(64, y); g.quadraticCurveTo(64 + s * l * 0.5, y - 8, 64 + s * l, y - 18); g.stroke();
      }
    }
  });
  cell(g, P.PLUME, N, () => { // feathery reed plume (common reed / susuki)
    for (let i = 0; i < 120; i++) {
      const t = rnd(), y = 124 - t * 118, sp = (1 - Math.abs(t - 0.45) * 1.6) * 40;
      const x = 64 + (rnd() - 0.5) * sp;
      g.strokeStyle = rgb(mixc([170, 140, 110], [235, 220, 190], rnd()), 0.8); g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(64, y + 10); g.quadraticCurveTo((x + 64) / 2, y + 4, x, y - 6); g.stroke();
    }
  });
}

export function paintMisc(g, rnd) {
  const N = 2;
  cell(g, M.PAD, N, () => { // lily pad seen from above, centred, notch towards +x
    const cx = 128, cy = 128, R = 122;
    g.beginPath(); g.moveTo(cx, cy);
    g.arc(cx, cy, R, 0.18, Math.PI * 2 - 0.18);
    g.closePath();
    const gr = g.createRadialGradient(cx, cy, 6, cx, cy, R);
    gr.addColorStop(0, rgb([96, 126, 48])); gr.addColorStop(0.7, rgb([70, 108, 40])); gr.addColorStop(1, rgb([110, 104, 52]));
    g.fillStyle = gr; g.fill();
    g.save(); g.clip();
    for (let i = 0; i < 26; i++) {
      const a = 0.25 + (i / 26) * (Math.PI * 2 - 0.5);
      g.strokeStyle = 'rgba(150,180,90,0.35)'; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke();
    }
    for (let i = 0; i < 40; i++) { // blemishes, sheen
      g.fillStyle = rnd() < 0.5 ? 'rgba(140,90,50,0.18)' : 'rgba(200,220,170,0.12)';
      g.beginPath(); g.arc(cx + (rnd() - 0.5) * R * 1.6, cy + (rnd() - 0.5) * R * 1.6, 3 + rnd() * 10, 0, 7); g.fill();
    }
    g.restore();
    g.strokeStyle = 'rgba(120,70,50,0.6)'; g.lineWidth = 3;
    g.beginPath(); g.arc(cx, cy, R - 1.5, 0.18, Math.PI * 2 - 0.18); g.stroke();
  });
  cell(g, M.RUSH, N, () => { // dark slender rush / sedge blades
    for (let i = 0; i < 46; i++) {
      const x = 30 + rnd() * 196, h = 140 + rnd() * 112, lean = (rnd() - 0.5) * 0.35;
      const c = scalec(mixc([52, 84, 40], [96, 124, 56], rnd()), 0.7 + rnd() * 0.5);
      g.strokeStyle = rgb(c); g.lineWidth = 2 + rnd() * 2;
      g.beginPath(); g.moveTo(x, 256); g.quadraticCurveTo(x + lean * h * 0.3, 256 - h * 0.6, x + lean * h, 256 - h); g.stroke();
      if (rnd() < 0.15) { // tiny brown seed tuft
        g.fillStyle = rgb([120, 90, 60]);
        g.beginPath(); g.ellipse(x + lean * h * 0.8, 256 - h * 0.82, 3, 6, 0, 0, 7); g.fill();
      }
    }
  });
  cell(g, M.LEAVES, N, () => { // small glossy evergreen leaves (azalea, shrubs)
    g.strokeStyle = rgb([90, 70, 50]); g.lineWidth = 3;
    g.beginPath(); g.moveTo(128, 256); g.lineTo(128, 90); g.stroke();
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + rnd() * 0.3, r = 18 + rnd() * 40;
      const lum = 0.6 + rnd() * 0.5;
      drawLeaf(g, 128 + Math.cos(a) * r * 0.3, 130 + Math.sin(a) * r * 0.3, a + Math.PI / 2, 62 + rnd() * 30, 16 + rnd() * 7,
        scalec([40, 76, 34], lum), scalec([80, 116, 50], lum), null, { veins: 4, k: 0.45 });
    }
  });
  cell(g, M.ROSETTE, N, () => { // basal leaves of meadow flowers
    for (let i = 0; i < 16; i++) {
      const a = -Math.PI / 2 + (rnd() - 0.5) * 2.6;
      const lum = 0.65 + rnd() * 0.45;
      drawLeaf(g, 128, 250, a + Math.PI / 2, 120 + rnd() * 90, 18 + rnd() * 9,
        scalec([60, 100, 40], lum), scalec([110, 150, 64], lum), null, { veins: 5, k: 0.42 });
    }
  });
}
