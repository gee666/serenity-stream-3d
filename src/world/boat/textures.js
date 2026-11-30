// Small procedural canvases: rope, washi paper, net mesh, basket weave + cloth,
// dragonfly wing veins, soft glow.
import * as THREE from 'three';

function hash(x, y, s) {
  let h = (Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul((y | 0) + 0x3c6ef372, 0x165667b1) ^ s) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vn(x, y, px, py, s) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px, y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
  const a = hash(x0, y0, s), b = hash(x1, y0, s), c = hash(x0, y1, s), d = hash(x1, y1, s);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function canvasTex(W, H, fill, srgb = true, wrap = true) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const img = g.createImageData(W, H);
  fill(img.data, g);
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function normalFromHeight(h, W, H, k) {
  return (d) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const dx = (h[y * W + (x + 1) % W] - h[y * W + (x + W - 1) % W]) * k;
      const dy = (h[((y + 1) % H) * W + x] - h[((y + H - 1) % H) * W + x]) * k;
      const nx = -dx, ny = dy, l = 1 / Math.hypot(nx, ny, 1), i = (y * W + x) * 4;
      d[i] = (nx * l * 0.5 + 0.5) * 255; d[i + 1] = (ny * l * 0.5 + 0.5) * 255; d[i + 2] = (l * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
  };
}

/** Three-strand laid rope. u: along (one texture = one full twist of the lay), v: around. */
export function ropeTextures() {
  const W = 256, H = 128, h = new Float32Array(W * H), col = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H;
    const ph = u * 1 + v * 3;                 // 3 strands helix
    const f = ph - Math.floor(ph);
    const strand = Math.pow(Math.sin(Math.PI * f), 0.55);
    const yarn = 0.5 + 0.5 * Math.sin((u * 12 - v * 18 + f * 0.3) * Math.PI * 2); // yarns twisted the other way
    const fib = vn(u * 64 - v * 40, v * 96 + u * 30, 64, 96, 5);
    const hh = strand * 0.8 + yarn * 0.15 * strand + (fib - 0.5) * 0.2;
    h[y * W + x] = hh;
    col[y * W + x] = (0.45 + 0.55 * strand) * (0.85 + 0.3 * fib) * (0.9 + 0.1 * yarn);
  }
  const map = canvasTex(W, H, (d) => {
    for (let i = 0; i < W * H; i++) { const c = col[i]; d[i * 4] = 182 * c; d[i * 4 + 1] = 150 * c; d[i * 4 + 2] = 102 * c; d[i * 4 + 3] = 255; }
  });
  const normalMap = canvasTex(W, H, normalFromHeight(h, W, H, 4), false);
  return { map, normalMap };
}

/** Washi paper lantern: u around, v up. Caps (v<.07, v>.93) are black lacquer. */
export function paperTextures() {
  const W = 512, H = 512;
  const ribs = 13;
  const fill = (emissive) => (d, g) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x / W, v = 1 - y / H;
      const fib = vn(u * 90, v * 90, 90, 90, 11) * 0.5 + vn(u * 260, v * 30, 260, 30, 12) * 0.5;
      const cloud = vn(u * 8, v * 8, 8, 8, 13);
      const rv = (v - 0.07) / 0.86 * ribs; const rf = Math.abs(rv - Math.round(rv));
      const rib = sm(0.06, 0.0, rf);
      const cap = v < 0.07 || v > 0.93 ? 1 : 0;
      let r, gg, b;
      if (emissive) {
        let t = (0.75 + 0.35 * cloud) * (0.85 + 0.3 * fib) * (1 - 0.75 * rib);
        r = t; gg = t; b = t;
      } else {
        const t = (0.92 + 0.08 * fib) * (0.96 + 0.06 * cloud) * (1 - 0.35 * rib);
        r = 0.93 * t; gg = 0.86 * t; b = 0.70 * t;
      }
      if (cap) { r = gg = b = emissive ? 0 : 0.05 + 0.03 * fib; }
      const i = (y * W + x) * 4;
      d[i] = r * 255; d[i + 1] = gg * 255; d[i + 2] = b * 255; d[i + 3] = 255;
    }
  };
  const mon = (g, emissive) => {
    // vermilion bands and a black family crest (mon) on two sides
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = emissive ? 'rgba(90,30,10,0.9)' : 'rgba(176,34,22,0.92)';
    g.fillRect(0, H * 0.135, W, H * 0.03); g.fillRect(0, H * 0.835, W, H * 0.03);
    for (const cx of [0.25, 0.75]) {
      const x = cx * W, y = H * 0.5, R = H * 0.13;
      g.strokeStyle = emissive ? 'rgba(20,10,5,0.95)' : 'rgba(18,14,12,0.95)';
      g.lineWidth = R * 0.16;
      g.beginPath(); g.arc(x, y, R, 0, Math.PI * 2); g.stroke();
      g.fillStyle = g.strokeStyle;
      for (let k = 0; k < 3; k++) { // mitsudomoe: three commas
        const a = k * Math.PI * 2 / 3;
        g.beginPath();
        g.arc(x + Math.cos(a) * R * 0.34, y + Math.sin(a) * R * 0.34, R * 0.3, 0, Math.PI * 2);
        g.fill();
        g.beginPath();
        g.arc(x + Math.cos(a + 0.9) * R * 0.45, y + Math.sin(a + 0.9) * R * 0.45, R * 0.42, a + 0.6, a + 2.0);
        g.lineWidth = R * 0.12; g.stroke();
      }
    }
  };
  const map = canvasTex(W, H, (d, g) => { fill(false)(d, g); });
  const emap = canvasTex(W, H, (d, g) => { fill(true)(d, g); });
  mon(map.image.getContext('2d'), false); mon(emap.image.getContext('2d'), true);
  map.needsUpdate = emap.needsUpdate = true;
  return { map, emissiveMap: emap };
}

/** Knotted net mesh (diamond), alpha in A. */
export function netTexture() {
  const W = 256, H = 256, N = 16;
  return canvasTex(W, H, (d) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x / W * N, v = y / H * N;
      const a1 = (u + v) % 1, a2 = ((u - v) % 1 + 1) % 1;
      const d1 = Math.min(a1, 1 - a1), d2 = Math.min(a2, 1 - a2);
      const line = Math.max(sm(0.12, 0.05, d1), sm(0.12, 0.05, d2)) * 0.7 + 0.07;
      const knot = sm(0.16, 0.08, Math.hypot(d1, d2));
      const a = Math.max(line, knot);
      const t = 0.8 + 0.2 * hash(x, y, 3);
      const i = (y * W + x) * 4;
      d[i] = 222 * t; d[i + 1] = 214 * t; d[i + 2] = 190 * t; d[i + 3] = a * 255;
    }
  });
}

/** Left half: woven bamboo (basket). Right half: indigo cotton with asanoha-like pattern. */
export function fabricTextures() {
  const W = 1024, H = 512, h = new Float32Array(W * H), c = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (x < W / 2) {
      const u = x / (W / 2) * 24, v = y / H * 24;
      const iu = Math.floor(u), iv = Math.floor(v), fu = u - iu, fv = v - iv;
      const over = (iu + iv) & 1;
      const across = over ? fv : fu;
      const strip = Math.pow(Math.sin(Math.PI * across), 0.4);
      const along = over ? fu : fv;
      const bend = Math.sin(Math.PI * along);
      const fib = vn(x * (over ? 0.1 : 1.2), y * (over ? 1.2 : 0.1), 1e5, 1e5, 21);
      const t = (0.5 + 0.5 * strip) * (0.75 + 0.25 * bend) * (0.85 + 0.3 * fib);
      h[i] = strip * (0.5 + 0.5 * bend);
      c[i * 3] = 0.64 * t; c[i * 3 + 1] = 0.5 * t; c[i * 3 + 2] = 0.3 * t;
    } else {
      const u = (x - W / 2) / (W / 2), v = y / H;
      const weave = ((x + y) & 1) ? 1 : 0.9;
      const fib = vn(u * 300, v * 300, 300, 300, 31);
      // simple asanoha-ish star lattice
      const gx = u * 8, gy = v * 8 * 1.1547;
      const fx = gx - Math.floor(gx) - 0.5, fy = gy - Math.floor(gy) - 0.5;
      const l1 = Math.abs(fx), l2 = Math.abs(fy), l3 = Math.abs(fx * 0.866 + fy * 0.5), l4 = Math.abs(fx * 0.866 - fy * 0.5);
      const pat = Math.max(sm(0.025, 0.008, l1 * (Math.abs(fy) < 0.5 ? 1 : 1)), sm(0.02, 0.006, l3), sm(0.02, 0.006, l4)) * (1 - sm(0.45, 0.5, Math.max(Math.abs(fx), Math.abs(fy)) * 1.0));
      const fade = 0.75 + 0.25 * vn(u * 6, v * 6, 6, 6, 32);
      const t = weave * (0.9 + 0.2 * fib) * fade;
      const ink = 1 - pat * 0.85;
      c[i * 3] = (0.07 * ink + 0.78 * (1 - ink)) * t; c[i * 3 + 1] = (0.12 * ink + 0.76 * (1 - ink)) * t; c[i * 3 + 2] = (0.26 * ink + 0.7 * (1 - ink)) * t;
      h[i] = weave * 0.4 + fib * 0.3;
      void l2;
    }
  }
  const map = canvasTex(W, H, (d) => {
    for (let i = 0; i < W * H; i++) { d[i * 4] = c[i * 3] * 255; d[i * 4 + 1] = c[i * 3 + 1] * 255; d[i * 4 + 2] = c[i * 3 + 2] * 255; d[i * 4 + 3] = 255; }
  });
  const normalMap = canvasTex(W, H, normalFromHeight(h, W, H, 3), false);
  return { map, normalMap };
}

/** Dragonfly wing: veins and pterostigma (u along the wing, v across). RGB glow, A coverage. */
export function wingTexture() {
  const W = 256, H = 64;
  return canvasTex(W, H, (d) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x / W, v = y / H;
      const cell = vn(u * 40, v * 10, 1e5, 1e5, 41);
      const lv = Math.abs(((v * 7 + Math.sin(u * 6) * 0.3) % 1) - 0.5);
      const cross = Math.abs(((u * 30 + cell * 0.6) % 1) - 0.5);
      const vein = Math.max(sm(0.47, 0.5, lv), sm(0.45, 0.5, cross) * 0.6, sm(0.1, 0.0, Math.abs(v - 0.12)) * 1.0);
      const stig = u > 0.78 && u < 0.86 && v < 0.2 ? 1 : 0;
      const base = 0.2 + 0.15 * cell;
      const i = (y * W + x) * 4;
      const g = Math.min(1, base + vein * 0.7);
      d[i] = (g * 0.7 + stig * 0.2) * 255; d[i + 1] = g * 0.95 * 255; d[i + 2] = g * 255; d[i + 3] = 255;
    }
  }, true, false);
}

export function glowTexture() {
  const W = 64;
  return canvasTex(W, W, (d) => {
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const r = Math.hypot(x + 0.5 - W / 2, y + 0.5 - W / 2) / (W / 2);
      const a = Math.max(0, 1 - r); const v = a * a * (0.6 + 0.4 * Math.exp(-r * r * 18));
      const i = (y * W + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255 * v; d[i + 3] = 255 * v;
    }
  }, false, false);
}
