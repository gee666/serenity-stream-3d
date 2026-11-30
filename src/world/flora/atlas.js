// Procedural foliage atlas (2048 x 3072 px, painted on a canvas once at start-up).
//
// Layout (pixel rows, v = py / ATLAS_H, no flip):
//   0..511     bands (see atlasBands.js): rough bark, smooth bark, bamboo culm, green stem.
//              u repeats along the tube, v goes once around it.
//   512..3071  4 x 5 tiles of 512 px. Every tile is painted with its base at the
//              bottom of the tile (large py) growing towards the top (small py).
import * as THREE from 'three';
import { paintPetals, paintMisc } from './atlasPetals.js';
import { paintBands } from './atlasBands.js';
import * as TR from './atlasTrees.js';
import * as GR from './atlasGround.js';
import { mulberry } from './paint.js';

export { mulberry };
export const ATLAS = 2048, ATLAS_H = 3072;
export const T = {
  BROADLEAF: 0, MAPLE: 1, SAKURA: 2, PINE: 3,
  WILLOW: 4, BAMBOO: 5, AZALEA: 6, FERN: 7,
  GRASS: 8, CEDAR: 9, PETALS: 10, MISC: 11,
  GINKGO: 12, HOSTA: 13, MOSS: 14, LOTUS: 15,
  FUNGI: 16, ZELKOVA: 17,
};
const pxu = (x) => x / ATLAS, pxv = (y) => y / ATLAS_H;
export const BAND = {
  BARK: [pxv(2), pxv(126)],
  BARK_SMOOTH: [pxv(130), pxv(254)],
  BAMBOO: [pxv(258), pxv(382)],
  STEM: [pxv(386), pxv(510)],
};
/** u per metre along the trunk for the bark bands (2048 px = 2.4 m of bark). */
export const BARK_U_PER_M = 1 / 2.4;
export const BAMBOO_U_PER_M = 1 / 2.4; // node spacing 0.3 m (256 px)

/** [u0, v0(top), u1, v1(base)] of a 512 tile, optional sub-rect in tile fractions. */
export function tileUV(i, s0 = 0, t0 = 0, s1 = 1, t1 = 1) {
  const x = (i % 4) * 512, y = 512 + Math.floor(i / 4) * 512;
  const m = 3;
  const w = 512 - 2 * m;
  return [pxu(x + m + s0 * w), pxv(y + m + (1 - t1) * w), pxu(x + m + s1 * w), pxv(y + m + (1 - t0) * w)];
}
/** Sub tiles: PETALS is 4x4 of 128 px; MISC and FUNGI 2x2 of 256 px (row-major from top-left). */
export function subUV(tile, j) {
  const n = tile === T.PETALS ? 4 : 2;
  const c = j % n, r = Math.floor(j / n);
  const s0 = c / n, s1 = (c + 1) / n;
  const t1 = 1 - r / n, t0 = 1 - (r + 1) / n;
  const e = 0.006;
  return tileUV(tile, s0 + e, t0 + e, s1 - e, t1 - e);
}

function inTile(g, i, fn) {
  const x = (i % 4) * 512, y = 512 + Math.floor(i / 4) * 512;
  g.save(); g.beginPath(); g.rect(x + 2, y + 2, 508, 508); g.clip(); g.translate(x, y);
  fn();
  g.restore();
}

const PAINTERS = {
  [T.BROADLEAF]: TR.paintBroadleaf, [T.MAPLE]: TR.paintMaple, [T.SAKURA]: TR.paintSakura, [T.PINE]: TR.paintPine,
  [T.WILLOW]: TR.paintWillow, [T.BAMBOO]: TR.paintBambooLeaves, [T.AZALEA]: GR.paintAzalea, [T.FERN]: GR.paintFern,
  [T.GRASS]: GR.paintGrass, [T.CEDAR]: TR.paintCedar, [T.PETALS]: paintPetals, [T.MISC]: paintMisc,
  [T.GINKGO]: TR.paintGinkgo, [T.HOSTA]: GR.paintHosta, [T.MOSS]: GR.paintMoss, [T.LOTUS]: GR.paintLotus,
  [T.FUNGI]: GR.paintFungi, [T.ZELKOVA]: TR.paintZelkova,
};
const SUB = { [T.PETALS]: 4, [T.MISC]: 2, [T.FUNGI]: 2, [T.HOSTA]: [2, 1] };

export function createAtlas(quality) {
  const k = quality.level <= 0 ? 0.5 : 1;
  const W = ATLAS * k, H = ATLAS_H * k;
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H });
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.scale(k, k);
  paintBands(g, mulberry(1234567));
  for (const [i, fn] of Object.entries(PAINTERS)) inTile(g, +i, () => fn(g, mulberry(9001 + i * 77)));

  if (typeof location !== 'undefined' && /[?&]floraatlas=1/.test(location.search) && typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const cg = c.getContext('2d');
    for (let y = 0; y < H; y += 32) for (let x = 0; x < W; x += 32) { cg.fillStyle = ((x + y) / 32) % 2 ? '#555' : '#888'; cg.fillRect(x, y, 32, 32); }
    cg.drawImage(canvas, 0, 0);
    c.style.cssText = 'position:fixed;left:0;top:0;height:100vh;z-index:99999;background:#666';
    document.body.appendChild(c);
  }
  const img = g.getImageData(0, 0, W, H);
  bleed(img.data, W, H, k);
  const tex = new THREE.DataTexture(img.data, W, H, THREE.RGBAFormat);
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
function bleed(d, W, H, s) {
  const regions = [[0, 0, W, 512 * s]];
  for (let i = 0; i < 20; i++) {
    const x = (i % 4) * 512 * s, y = (512 + Math.floor(i / 4) * 512) * s;
    const sub = SUB[i];
    const nx = Array.isArray(sub) ? sub[0] : sub ?? 1, ny = Array.isArray(sub) ? sub[1] : sub ?? 1;
    const w = (512 * s) / nx, h = (512 * s) / ny;
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) regions.push([x + c * w, y + r * h, w, h]);
  }
  for (const [x0, y0, w, h] of regions) {
    let r = 0, gg = 0, b = 0, n = 0;
    for (let y = y0 | 0; y < (y0 + h) | 0; y += 2) {
      for (let x = x0 | 0; x < (x0 + w) | 0; x += 2) {
        const k = (y * W + x) * 4;
        if (d[k + 3] > 200) { r += d[k]; gg += d[k + 1]; b += d[k + 2]; n++; }
      }
    }
    if (!n) continue;
    r /= n; gg /= n; b /= n;
    for (let y = y0 | 0; y < (y0 + h) | 0; y++) {
      for (let x = x0 | 0; x < (x0 + w) | 0; x++) {
        const k = (y * W + x) * 4, a = d[k + 3];
        if (a < 250) {
          const f = a / 255;
          d[k] = d[k] * f + r * (1 - f); d[k + 1] = d[k + 1] * f + gg * (1 - f); d[k + 2] = d[k + 2] * f + b * (1 - f);
        }
      }
    }
  }
}
