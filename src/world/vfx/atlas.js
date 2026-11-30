// Procedural sprite atlas for the shared particle systems: a 4x4 grid of soft
// greyscale shapes (white RGB, shape in alpha). Colour comes from the instance.

export const CELL = Object.freeze({
  DOT: 0, SPARK: 1, STREAK: 2, CROWN: 3,
  RING: 4, FOAM: 5, MIST: 6, STAR: 7,
  SHARD: 8, BUBBLE: 9, GLINT: 10, SPRAY: 11,
  SHOCK: 12, MUD: 13, MOTE: 14, PUFF: 15,
});

const N = 4, CS = 128;

function rnd(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** Draw into an offscreen cell by setting alpha from a function of (u, v) in -1..1. */
function field(img, cx, cy, f) {
  const d = img.data, W = N * CS;
  for (let y = 0; y < CS; y++) {
    for (let x = 0; x < CS; x++) {
      const u = (x + 0.5) / CS * 2 - 1, v = (y + 0.5) / CS * 2 - 1;
      const a = Math.max(0, Math.min(1, f(u, v)));
      const i = ((cy * CS + y) * W + cx * CS + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = 255;
      d[i + 3] = Math.round(a * 255);
    }
  }
}

const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Small value noise for the cloudy cells.
function makeNoise(seed) {
  const r = rnd(seed), G = 16, g = new Float32Array(G * G);
  for (let i = 0; i < g.length; i++) g[i] = r();
  const at = (x, y) => g[((y % G + G) % G) * G + ((x % G + G) % G)];
  const n = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  return (x, y) => n(x, y) * 0.5 + n(x * 2.1, y * 2.1) * 0.3 + n(x * 4.3, y * 4.3) * 0.2;
}

export function createAtlas(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = N * CS;
  const g = canvas.getContext('2d');
  const img = g.createImageData(N * CS, N * CS);
  const cell = (i, f) => field(img, i % N, Math.floor(i / N), f);
  const noiseA = makeNoise(7), noiseB = makeNoise(19), noiseC = makeNoise(31);

  // DOT: gaussian
  cell(CELL.DOT, (u, v) => Math.exp(-(u * u + v * v) * 4.5) * sstep(1, 0.85, Math.hypot(u, v)));
  // SPARK: hot core + halo
  cell(CELL.SPARK, (u, v) => { const r = Math.hypot(u, v); return (Math.exp(-r * r * 40) + 0.35 * Math.exp(-r * r * 6)) * sstep(1, 0.8, r); });
  // STREAK: u across, v along. Soft across, tapered at both ends, brighter head (v<0).
  cell(CELL.STREAK, (u, v) => {
    const across = Math.exp(-u * u * 9);
    const along = sstep(1, 0.55, Math.abs(v)) * (0.65 + 0.35 * sstep(1, -1, v));
    return across * along;
  });
  // CROWN: splash crown seen from the side (bottom of cell = water).
  {
    const r = rnd(3), spikes = [];
    for (let i = 0; i < 15; i++) spikes.push({ x: -0.75 + i * 0.107 + (r() - 0.5) * 0.06, h: 0.2 + r() * 0.6 * (1 - Math.abs(i - 7) / 9), w: 0.035 + r() * 0.03 });
    cell(CELL.CROWN, (u, v) => {
      const y = (1 - v) * 0.5; // 0 bottom .. 1 top
      let a = 0;
      for (const s of spikes) {
        const lean = s.x * (0.25 + y * 0.5);
        const dx = u - s.x - lean * y;
        const w = s.w * (1 - y / s.h * 0.6);
        if (y < s.h) a = Math.max(a, Math.exp(-(dx * dx) / (w * w)) * (0.25 + 0.5 * y / s.h));
        const ty = y - s.h - 0.06, d2 = dx * dx + ty * ty;
        a = Math.max(a, 0.8 * Math.exp(-d2 / (s.w * s.w * 0.9)));
      }
      const base = Math.exp(-y * y * 120) * sstep(1, 0.6, Math.abs(u)) * 0.8;
      return Math.max(a, base) * sstep(1, 0.92, Math.abs(u));
    });
  }
  // RING: thin soft ring
  cell(CELL.RING, (u, v) => { const r = Math.hypot(u, v); return Math.exp(-((r - 0.82) ** 2) * 260) * 0.9 + Math.exp(-((r - 0.82) ** 2) * 30) * 0.18 * (r < 0.82 ? 1 : 0); });
  // FOAM: irregular cluster of bubbles
  cell(CELL.FOAM, (u, v) => {
    const r = Math.hypot(u, v);
    const n = noiseA(u * 3 + 4, v * 3 + 4), n2 = noiseB(u * 9 + 2, v * 9 + 7);
    const body = sstep(0.75, 0.15, r + (n - 0.5) * 0.7);
    return body * (0.45 + 0.55 * sstep(0.35, 0.7, n2));
  });
  // MIST: soft cloudy puff
  cell(CELL.MIST, (u, v) => {
    const r = Math.hypot(u, v), n = noiseA(u * 2.2 + 9, v * 2.2 + 1);
    return Math.exp(-r * r * 2.6) * (0.35 + 0.65 * n) * sstep(1, 0.7, r);
  });
  // STAR: four-point sparkle
  cell(CELL.STAR, (u, v) => {
    const r = Math.hypot(u, v);
    const rays = Math.exp(-Math.abs(u) * 26) * Math.exp(-Math.abs(v) * 2.6) + Math.exp(-Math.abs(v) * 26) * Math.exp(-Math.abs(u) * 2.6);
    return (rays * 0.8 + Math.exp(-r * r * 30)) * sstep(1, 0.85, r);
  });
  // SHARD: elongated sliver (wood splinter / light shard)
  cell(CELL.SHARD, (u, v) => {
    const y = (v + 1) * 0.5; const w = 0.16 * (1 - y) + 0.02;
    return sstep(w, w * 0.4, Math.abs(u + (y - 0.5) * 0.12)) * sstep(0.98, 0.9, y) * sstep(0.0, 0.06, y);
  });
  // BUBBLE: ring with highlight
  cell(CELL.BUBBLE, (u, v) => {
    const r = Math.hypot(u, v);
    const rim = Math.exp(-((r - 0.7) ** 2) * 90);
    const hl = Math.exp(-((u + 0.3) ** 2 + (v + 0.3) ** 2) * 40);
    return Math.min(1, rim * 0.85 + hl + 0.08 * (r < 0.7 ? 1 : 0));
  });
  // GLINT: sun glint on water, wide horizontal flare with a tiny vertical
  cell(CELL.GLINT, (u, v) => {
    const core = Math.exp(-(u * u * 18 + v * v * 60));
    const flare = Math.exp(-Math.abs(v) * 40) * Math.exp(-u * u * 2.2) * 0.5;
    const vert = Math.exp(-Math.abs(u) * 50) * Math.exp(-v * v * 5) * 0.35;
    return (core + flare + vert) * sstep(1, 0.85, Math.hypot(u, v * 0.9));
  });
  // SPRAY: cluster of fine droplets
  {
    const r = rnd(11), drops = [];
    for (let i = 0; i < 70; i++) {
      const a = r() * Math.PI * 2, d = Math.pow(r(), 0.8) * 0.8;
      drops.push([Math.cos(a) * d, Math.sin(a) * d, 0.012 + r() * r() * 0.04, 0.4 + 0.6 * r()]);
    }
    cell(CELL.SPRAY, (u, v) => {
      const n = noiseB(u * 3 + 5, v * 3 + 2);
      let a = Math.exp(-(u * u + v * v) * 2.8) * (0.25 + 0.4 * n);
      for (const [x, y, s, k] of drops) { const d2 = (u - x) ** 2 + (v - y) ** 2; a = Math.max(a, k * Math.exp(-d2 / (s * s))); }
      return a * sstep(1, 0.8, Math.hypot(u, v));
    });
  }
  // SHOCK: crisp ring with inner glow
  cell(CELL.SHOCK, (u, v) => { const r = Math.hypot(u, v); return Math.exp(-((r - 0.86) ** 2) * 600) + Math.exp(-((r - 0.86) ** 2) * 40) * 0.35; });
  // MUD: irregular dense blob
  cell(CELL.MUD, (u, v) => { const r = Math.hypot(u, v), n = noiseC(u * 2.6 + 3, v * 2.6 + 5); return sstep(0.7, 0.35, r + (n - 0.5) * 0.6); });
  // MOTE: tiny soft mote with gentle halo
  cell(CELL.MOTE, (u, v) => { const r = Math.hypot(u, v); return (Math.exp(-r * r * 22) * 0.9 + Math.exp(-r * r * 4) * 0.22) * sstep(1, 0.8, r); });
  // PUFF: large soft billow with darker wisps (mist banks / haze)
  cell(CELL.PUFF, (u, v) => {
    const r = Math.hypot(u, v * 1.1), n = noiseB(u * 1.6 + 2, v * 1.6 + 6), m = noiseC(u * 3.5 + 1, v * 3.5);
    return Math.exp(-r * r * 2.2) * sstep(1, 0.6, r) * (0.3 + 0.5 * n + 0.2 * m);
  });

  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  return tex;
}
