// Atlas bands (full atlas width, u repeats along the length of a tube):
//   rows   0..127  rough fissured bark (pine, cedar, zelkova, willow)
//   rows 128..255  smooth bark with lenticels (sakura, maple, ginkgo)
//   rows 256..383  bamboo culm with nodes
//   rows 384..511  green stem
// The bump map reads the red channel, so ridges are painted light and cracks dark.
import { rgb, scalec, wrapDraw } from './paint.js';

const W = 2048;

function region(g, y0, H, fn) {
  g.save(); g.beginPath(); g.rect(0, y0, W, H); g.clip(); g.translate(0, y0);
  fn(H);
  g.restore();
}

function blotches(g, rnd, H, n, base, rMin, rMax, spread = 0.35, alpha = 0.35) {
  for (let i = 0; i < n; i++) {
    const x = rnd() * W, y = rnd() * H, r = rMin + rnd() * (rMax - rMin);
    const l = 1 - spread / 2 + rnd() * spread;
    wrapDraw(x, y, W, H, r, (X, Y) => {
      const gr = g.createRadialGradient(X, Y, 0, X, Y, r);
      gr.addColorStop(0, rgb(scalec(base, l), alpha)); gr.addColorStop(1, rgb(base, 0));
      g.fillStyle = gr; g.fillRect(X - r, Y - r, r * 2, r * 2);
    });
  }
}

function paintRough(g, rnd) {
  region(g, 0, 128, (H) => {
    g.fillStyle = rgb([128, 116, 102]); g.fillRect(0, 0, W, H);
    blotches(g, rnd, H, 160, [140, 126, 110], 14, 50);
    // raised bark plates between deep fissures (fissures run along the trunk = along u)
    for (let i = 0; i < 520; i++) {
      const x = rnd() * W, y = rnd() * H, len = 40 + rnd() * 160, h = 5 + rnd() * 9;
      const l = 0.95 + rnd() * 0.4;
      wrapDraw(x, y, W, H, len, (X, Y) => {
        const gr = g.createLinearGradient(0, Y - h, 0, Y + h);
        gr.addColorStop(0, rgb(scalec([178, 164, 146], l), 0.0));
        gr.addColorStop(0.3, rgb(scalec([178, 164, 146], l), 0.75));
        gr.addColorStop(0.75, rgb(scalec([120, 106, 92], l), 0.6));
        gr.addColorStop(1, rgb([90, 78, 66], 0));
        g.fillStyle = gr;
        g.beginPath();
        g.moveTo(X, Y);
        g.bezierCurveTo(X + len * 0.2, Y - h, X + len * 0.8, Y - h, X + len, Y);
        g.bezierCurveTo(X + len * 0.8, Y + h, X + len * 0.2, Y + h, X, Y);
        g.fill();
      });
    }
    for (let i = 0; i < 300; i++) { // deep dark fissures
      const x = rnd() * W, y = rnd() * H, len = 80 + rnd() * 340, wd = 1.5 + rnd() * 3.5, wav = (rnd() - 0.5) * 8;
      wrapDraw(x, y, W, H, len, (X, Y) => {
        g.strokeStyle = `rgba(36,27,21,${0.35 + rnd() * 0.4})`; g.lineWidth = wd; g.lineCap = 'round';
        g.beginPath(); g.moveTo(X, Y);
        g.bezierCurveTo(X + len * 0.33, Y + wav, X + len * 0.66, Y - wav, X + len, Y + wav * 0.5); g.stroke();
      });
    }
    for (let i = 0; i < 700; i++) { // lichen and moss specks
      const x = rnd() * W, y = rnd() * H, r = 0.8 + rnd() * 3;
      g.fillStyle = rnd() < 0.5 ? `rgba(168,178,150,${0.2 + rnd() * 0.3})` : `rgba(86,106,58,${0.2 + rnd() * 0.3})`;
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
  });
}

function paintSmooth(g, rnd) {
  region(g, 128, 128, (H) => {
    g.fillStyle = rgb([132, 118, 112]); g.fillRect(0, 0, W, H);
    blotches(g, rnd, H, 220, [140, 126, 118], 10, 46, 0.4, 0.4);
    // faint longitudinal grain
    for (let i = 0; i < 260; i++) {
      const x = rnd() * W, y = rnd() * H, len = 120 + rnd() * 500;
      g.strokeStyle = rnd() < 0.5 ? 'rgba(80,66,60,0.16)' : 'rgba(190,176,166,0.14)'; g.lineWidth = 1 + rnd() * 1.5;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y + (rnd() - 0.5) * 3); g.stroke();
      g.beginPath(); g.moveTo(x - W, y); g.lineTo(x + len - W, y); g.stroke();
    }
    // horizontal lenticels (around the trunk = along v): the cherry-bark signature
    for (let i = 0; i < 900; i++) {
      const x = rnd() * W, y = rnd() * H, l = 6 + rnd() * 20, wd = 1.6 + rnd() * 2.4;
      wrapDraw(x, y, W, H, l, (X, Y) => {
        g.strokeStyle = `rgba(52,38,34,${0.35 + rnd() * 0.3})`; g.lineWidth = wd; g.lineCap = 'round';
        g.beginPath(); g.moveTo(X, Y); g.lineTo(X + (rnd() - 0.5) * 2, Y + l); g.stroke();
        g.strokeStyle = 'rgba(205,190,180,0.22)'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(X - wd * 0.8, Y); g.lineTo(X - wd * 0.8, Y + l); g.stroke();
      });
    }
    for (let i = 0; i < 500; i++) {
      const x = rnd() * W, y = rnd() * H, r = 1 + rnd() * 5;
      g.fillStyle = rnd() < 0.6 ? `rgba(170,180,160,${0.15 + rnd() * 0.25})` : `rgba(96,112,66,${0.15 + rnd() * 0.2})`;
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
  });
}

function paintBamboo(g, rnd) {
  region(g, 256, 128, (H) => {
    g.fillStyle = rgb([150, 176, 88]); g.fillRect(0, 0, W, H);
    for (let i = 0; i < 420; i++) {
      const y = rnd() * H, x = rnd() * W, len = 100 + rnd() * 500;
      g.strokeStyle = rnd() < 0.5 ? `rgba(86,118,48,${0.15 + rnd() * 0.2})` : `rgba(214,224,152,${0.1 + rnd() * 0.16})`;
      g.lineWidth = 1 + rnd() * 2;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y); g.stroke();
      g.beginPath(); g.moveTo(x - W, y); g.lineTo(x + len - W, y); g.stroke();
    }
    // waxy white bloom under each node, dark node ring, lit ridge above it
    for (let n = 0; n < 8; n++) {
      const x = n * 256 + 4;
      const gr = g.createLinearGradient(x - 40, 0, x + 18, 0);
      gr.addColorStop(0, 'rgba(230,235,205,0)'); gr.addColorStop(0.6, 'rgba(234,238,210,0.6)');
      gr.addColorStop(0.82, 'rgba(60,70,34,0.95)'); gr.addColorStop(0.9, 'rgba(206,214,150,0.8)'); gr.addColorStop(1, 'rgba(120,140,70,0.0)');
      g.fillStyle = gr; g.fillRect(x - 40, 0, 58, H);
    }
    for (let i = 0; i < 90; i++) { // occasional dark age spots
      g.fillStyle = `rgba(80,74,40,${0.15 + rnd() * 0.2})`;
      g.beginPath(); g.ellipse(rnd() * W, rnd() * H, 4 + rnd() * 10, 2 + rnd() * 4, 0, 0, 7); g.fill();
    }
  });
}

function paintStem(g, rnd) {
  region(g, 384, 128, (H) => {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, rgb([108, 148, 68])); gr.addColorStop(0.5, rgb([150, 185, 95])); gr.addColorStop(1, rgb([104, 144, 66]));
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 300; i++) {
      const y = rnd() * H, x = rnd() * W, len = 200 + rnd() * 900;
      g.strokeStyle = rnd() < 0.6 ? `rgba(70,110,45,${0.15 + rnd() * 0.2})` : `rgba(200,220,150,${0.1 + rnd() * 0.12})`;
      g.lineWidth = 1 + rnd() * 1.5;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y); g.stroke();
      g.beginPath(); g.moveTo(x - W, y); g.lineTo(x + len - W, y); g.stroke();
    }
  });
}

export function paintBands(g, rnd) {
  paintRough(g, rnd);
  paintSmooth(g, rnd);
  paintBamboo(g, rnd);
  paintStem(g, rnd);
}
