// Procedural canvas textures shared by the bridge and the landing (built once, cached).
import { canvas, canvasTexture, normalFromHeight, tfbm, tnoise, rng } from './util.js';

const cache = new Map();
const once = (key, fn) => { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); };

/** Wood grain: streaks along U. kind 'deck' (weathered grey-brown), 'dark', 'lacquer' (worn red). */
export function woodTextures(kind) {
  return once('wood-' + kind, () => {
    const S = 512;
    const { c, g } = canvas(S);
    const img = g.createImageData(S, S);
    const hgt = new Float32Array(S * S);
    const base = kind === 'lacquer' ? [0.56, 0.12, 0.075] : kind === 'dark' ? [0.26, 0.18, 0.13] : [0.47, 0.40, 0.33];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const warp = tfbm(x / 64, y / 64, 8, 3, 2) * 4;
      const ring = Math.sin((y / S) * 2 * Math.PI * 9 + warp * 3 + tnoise(x / 128, y / 16, 4, 9) * 3);
      const fine = tfbm(x / 128, y / 2, 4, 3, 5);
      const g1 = 0.5 + 0.5 * ring;
      let k;
      if (kind === 'lacquer') {
        const wear = Math.max(0, tfbm(x / 40, y / 40, 12, 4, 7) - 0.62) * 2.2;
        k = 0.92 + 0.08 * fine - wear * 0.35;
        const o = (y * S + x) * 4;
        const r = base[0] * k + wear * 0.06, gg = base[1] * k + wear * 0.05, b = base[2] * k + wear * 0.04;
        img.data[o] = r * 255; img.data[o + 1] = gg * 255; img.data[o + 2] = b * 255; img.data[o + 3] = 255;
        hgt[y * S + x] = 0.5 + 0.1 * fine - wear * 0.2;
        continue;
      }
      k = 0.78 + 0.22 * g1 * (0.6 + 0.4 * fine) + 0.12 * (fine - 0.5);
      const grey = kind === 'deck' ? 0.15 * tfbm(x / 30, y / 90, 8, 3, 11) : 0;
      const o = (y * S + x) * 4;
      img.data[o] = Math.min(255, (base[0] * k + grey) * 255);
      img.data[o + 1] = Math.min(255, (base[1] * k + grey) * 255);
      img.data[o + 2] = Math.min(255, (base[2] * k + grey * 1.05) * 255);
      img.data[o + 3] = 255;
      hgt[y * S + x] = g1 * 0.6 + fine * 0.4;
    }
    g.putImageData(img, 0, 0);
    const map = canvasTexture(c);
    const normal = canvasTexture(normalFromHeight(hgt, S, kind === 'lacquer' ? 1.2 : 3), { srgb: false });
    return { map, normal };
  });
}

/** Ashlar masonry: blocks about 0.55 x 0.32 m when the texture spans 2 m. */
export function stoneTextures() {
  return once('stone', () => {
    const S = 512;
    const { c, g } = canvas(S);
    const img = g.createImageData(S, S);
    const hgt = new Float32Array(S * S);
    const rows = 6, R = rng(5);
    const rowOff = Array.from({ length: rows }, () => R());
    const cols = 4;
    const tone = Array.from({ length: rows * cols * 2 }, () => 0.7 + R() * 0.45);
    const warm = Array.from({ length: rows * cols * 2 }, () => (R() - 0.5) * 0.08);
    for (let y = 0; y < S; y++) {
      const ry = (y / S) * rows, row = Math.floor(ry), fy = ry - row;
      for (let x = 0; x < S; x++) {
        const rx = (x / S) * cols + rowOff[row] * cols, col = Math.floor(rx) % cols, fx = rx - Math.floor(rx);
        const ex = Math.min(fx, 1 - fx) * (S / cols), ey = Math.min(fy, 1 - fy) * (S / rows);
        const e = Math.min(ex * 0.6, ey);
        const mortar = Math.min(1, e / 6);
        const n = tfbm(x / 32, y / 32, 16, 4, 3);
        const chip = tfbm(x / 12, y / 12, 42.6667, 2, 8);
        const t = tone[(row * cols + col) % tone.length];
        const bevel = Math.min(1, e / 14);
        let v = (0.33 + 0.16 * n + 0.08 * (chip - 0.5)) * t * (0.72 + 0.28 * bevel);
        if (mortar < 1) v = v * mortar + 0.2 * (1 - mortar);
        const wm = warm[(row * cols + col) % warm.length];
        const moss = Math.max(0, tfbm(x / 50, y / 50, 10.24, 3, 21) - 0.58) * 2.5 * (y / S);
        const o = (y * S + x) * 4;
        img.data[o] = Math.max(0, Math.min(255, (v * (0.98 + wm) - moss * 0.12) * 255));
        img.data[o + 1] = Math.max(0, Math.min(255, (v * 0.96 + moss * 0.05) * 255));
        img.data[o + 2] = Math.max(0, Math.min(255, (v * (0.9 - wm) - moss * 0.14) * 255));
        img.data[o + 3] = 255;
        hgt[y * S + x] = mortar * (0.6 + 0.4 * bevel) + chip * 0.15;
      }
    }
    g.putImageData(img, 0, 0);
    return { map: canvasTexture(c), normal: canvasTexture(normalFromHeight(hgt, S, 5), { srgb: false }) };
  });
}

/** Grey clay roof tiles (hongawara rows) along V. */
export function tileTextures() {
  return once('tiles', () => {
    const S = 256;
    const { c, g } = canvas(S);
    const img = g.createImageData(S, S);
    const hgt = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = (x / S) * 8, fu = u - Math.floor(u);
      const v = (y / S) * 6, fv = v - Math.floor(v);
      const roll = Math.sin(fu * Math.PI);
      const lap = Math.pow(fv, 3);
      const n = tfbm(x / 16, y / 16, 16, 3, 4);
      const h = roll * 0.7 + (1 - lap) * 0.3;
      const k = 0.3 + 0.12 * h + 0.06 * n - 0.1 * (fv > 0.93 ? 1 : 0);
      const o = (y * S + x) * 4;
      img.data[o] = k * 255; img.data[o + 1] = k * 1.02 * 255; img.data[o + 2] = k * 1.08 * 255; img.data[o + 3] = 255;
      hgt[y * S + x] = h;
    }
    g.putImageData(img, 0, 0);
    return { map: canvasTexture(c), normal: canvasTexture(normalFromHeight(hgt, S, 4), { srgb: false }) };
  });
}

/** Indigo noren cloth with a white crest, alpha cut for the slits. */
export function norenTexture() {
  return once('noren', () => {
    const W = 256, H = 256;
    const { c, g } = canvas(W, H);
    g.fillStyle = '#23345a'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`; g.fillRect(Math.random() * W, Math.random() * H, 1, 3); }
    g.strokeStyle = '#ece6d6'; g.lineWidth = 9;
    g.beginPath(); g.arc(W / 2, H * 0.45, 46, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#ece6d6';
    for (let k = 0; k < 3; k++) { const a = k * 2.094 - 1.57; g.beginPath(); g.ellipse(W / 2 + Math.cos(a) * 18, H * 0.45 + Math.sin(a) * 18, 16, 9, a, 0, 7); g.fill(); }
    g.clearRect(W / 3 - 2, H * 0.12, 4, H);
    g.clearRect((2 * W) / 3 - 2, H * 0.12, 4, H);
    return canvasTexture(c, { repeat: false });
  });
}

export function disposeTextures() {
  for (const v of cache.values()) {
    if (v.isTexture) v.dispose(); else for (const t of Object.values(v)) t.dispose?.();
  }
  cache.clear();
}
