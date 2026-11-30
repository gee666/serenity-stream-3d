// Tileable procedural ground detail map (linear data, mipmapped).
//  R: pebble / gravel height (rounded Voronoi domes with dark gaps)
//  G: per-pebble random value (colour variation, pale stones)
//  B: rock height (ridged cracks + horizontal strata, good for triplanar)
//  A: fine fibrous noise (soil crumbs, grass streaks, leaf litter)
import * as THREE from 'three';

function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Periodic value-noise fbm sampler on [0,1)^2. */
function periodicFbm(base, octaves, seed, aniso = 1) {
  const layers = [];
  for (let o = 0; o < octaves; o++) {
    const px = (base << o) * aniso, py = base << o;
    const r = prng(seed + o * 977);
    const g = new Float32Array(px * py);
    for (let i = 0; i < g.length; i++) g[i] = r();
    layers.push({ px, py, g });
  }
  return (u, v) => {
    let s = 0, a = 0.5, n = 0;
    for (const L of layers) {
      const x = u * L.px, y = v * L.py;
      const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const x0 = ix % L.px, x1 = (x0 + 1) % L.px, y0 = iy % L.py, y1 = (y0 + 1) % L.py;
      const p = L.g[y0 * L.px + x0], q = L.g[y0 * L.px + x1], r = L.g[y1 * L.px + x0], t = L.g[y1 * L.px + x1];
      s += a * (p + (q - p) * ux + (r - p) * uy + (p - q - r + t) * ux * uy);
      n += a; a *= 0.5;
    }
    return s / n;
  };
}

export function makeDetailTexture(size = 512) {
  const data = new Uint8Array(size * size * 4);
  // Jittered Voronoi cells (periodic), with per-cell elongation for pebble shapes.
  const C = 14;
  const r = prng(4242);
  const cx = new Float32Array(C * C), cy = new Float32Array(C * C), cv = new Float32Array(C * C);
  const ca = new Float32Array(C * C), ce = new Float32Array(C * C);
  for (let i = 0; i < C * C; i++) {
    cx[i] = 0.15 + 0.7 * r(); cy[i] = 0.15 + 0.7 * r(); cv[i] = r();
    ca[i] = r() * Math.PI; ce[i] = 1 + r() * 0.8;
  }
  const warp = periodicFbm(4, 3, 99);
  const crack = periodicFbm(4, 5, 311);
  const strata = periodicFbm(2, 4, 523, 1);
  const fine = periodicFbm(32, 3, 733);
  const streak = periodicFbm(16, 3, 881, 4);
  const blob = periodicFbm(8, 3, 1201);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const wu = u + (warp(u, v) - 0.5) * 0.04, wv = v + (warp(v + 0.37, u + 0.11) - 0.5) * 0.04;
      const gx = wu * C, gy = wv * C;
      const ix = Math.floor(gx), iy = Math.floor(gy);
      let f1 = 9, f2 = 9, id = 0;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const kx = ix + ox, ky = iy + oy;
          const k = (((ky % C) + C) % C) * C + (((kx % C) + C) % C);
          let dx = kx + cx[k] - gx, dy = ky + cy[k] - gy;
          // elongated pebbles
          const c = Math.cos(ca[k]), s = Math.sin(ca[k]);
          const rx = (dx * c + dy * s), ry = (-dx * s + dy * c) * ce[k];
          const d = Math.sqrt(rx * rx + ry * ry);
          if (d < f1) { f2 = f1; f1 = d; id = k; } else if (d < f2) f2 = d;
        }
      }
      const edge = f2 - f1; // 0 at the gap between pebbles
      const dome = Math.sqrt(Math.max(0, 1 - Math.pow(Math.min(1, f1 / 0.75), 2)));
      let peb = Math.min(1, edge / 0.22);
      peb = peb * peb * (3 - 2 * peb);
      const hPeb = peb * (0.45 + 0.55 * dome) * (0.8 + 0.2 * fine(u, v));

      // Rock: ridged crack network + horizontal strata (v axis is "up" in side projections).
      const cr = 1 - Math.abs(crack(u, v) * 2 - 1);
      const st = strata(u * 0.25, v * 3.0);
      const hRock = Math.min(1, 0.55 * Math.pow(1 - cr, 0.6) + 0.35 * st + 0.2 * fine(u * 2, v * 2)) ;

      const fib = 0.45 * fine(u, v) + 0.35 * streak(u, v) + 0.2 * blob(u, v);
      const i = (y * size + x) * 4;
      data[i] = Math.max(0, Math.min(255, hPeb * 255));
      data[i + 1] = cv[id] * 255;
      data[i + 2] = Math.max(0, Math.min(255, hRock * 255));
      data[i + 3] = Math.max(0, Math.min(255, (fib - 0.5) * 1.6 * 255 + 128));
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}
