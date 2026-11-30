// Species definitions (tree / shrub specs for treeGen), the bamboo clump and the
// clipped azalea mound builders. Colours are linear multipliers on the atlas texels;
// species marked `neutral` (maple, ginkgo) get their hue from the instance colour,
// which is how the seasons change along the river.
import * as THREE from 'three';
import { GeoBuilder, tube, card } from './geom.js';
import { T, BAND, BAMBOO_U_PER_M, tileUV, subUV, mulberry } from './atlas.js';
import { M } from './atlasPetals.js';

const GREEN_V = [[1, 1, 1], [0.88, 0.98, 0.8], [1.1, 1.06, 0.84], [0.82, 0.92, 0.88], [1.06, 1.1, 0.94]];
const NEUTRAL_V = [[1, 1, 1], [1.02, 1.28, 1.1], [0.92, 0.86, 0.92], [1.04, 1.5, 1.2], [0.96, 1.12, 1.0]];

const willow = (v) => ({
  height: v ? [9, 12] : [7, 10], lean: v ? [0.12, 0.25] : [0.32, 0.55],
  trunk: { len: 0.58, r: [0.24, 0.34], segs: 8, up: v ? 0.12 : 0.3, wiggle: 0.05, flare: 1.55, sides: 9 },
  bark: [0.74, 0.68, 0.6], barkTint: 0.3,
  levels: [
    { n: [7, 10], t: [0.4, 1.0], angle: [0.75, 1.2], len: [0.85, 1.15], r: 0.5, g: [0.7, -0.6], segs: 6, flex: 0.12, wiggle: 0.05, outward: 0.55 },
    { n: [4, 6], t: [0.2, 1.0], angle: [0.4, 0.9], len: [0.5, 0.7], r: 0.5, g: [0.1, -0.9], segs: 4, flex: 0.2, wiggle: 0.08 },
  ],
  leaf: { tiles: [T.WILLOW], cards: 150, size: [0.75, 1.05], spread: 0.3, start: 0.45, toTip: 0.45, up: -1.4, faceUp: 0, random: 0.5, levels: 2, normalUp: 0.3,
    colors: GREEN_V, lod1Step: 2 },
  strands: { tile: T.WILLOW, prob: 0.5, len: [2.8, 6.0], width: [0.1, 0.17], repeat: 1.4, swing: 0.24, arch: 1 },
});

const maple = (v) => ({
  height: v ? [6, 8.5] : [4.8, 6.8], lean: [0.04, 0.24], neutral: true,
  trunk: { len: v ? 0.42 : 0.32, r: [0.13, 0.2], segs: 6, up: 0.1, wiggle: 0.1, flare: 1.3, sides: 8 },
  bark: [0.7, 0.68, 0.66], barkTint: 0.04, barkBand: BAND.BARK_SMOOTH,
  levels: [
    { n: [5, 7], t: [0.3, 1.0], angle: v ? [0.5, 0.85] : [0.75, 1.15], len: [0.9, 1.15], r: 0.6, g: [0.12, -0.15], segs: 5, flex: 0.1, wiggle: 0.1, outward: 0.45 },
    { n: [4, 6], t: [0.2, 1.0], angle: [0.6, 1.0], len: [0.5, 0.65], r: 0.55, g: [0.0, -0.2], segs: 3, flex: 0.18, wiggle: 0.12 },
    { n: [3, 4], t: [0.3, 1.0], angle: [0.5, 0.9], len: [0.4, 0.55], r: 0.5, g: [0.0, -0.1], segs: 2, flex: 0.25 },
  ],
  leaf: { tiles: [T.MAPLE], cards: 520, size: [0.6, 0.85], spread: 0.18, start: 0.45, toTip: 0.45, up: 0.1, faceUp: 0.7, random: 0.4, levels: 2, normalUp: 0.45,
    colors: NEUTRAL_V, lod1Step: 2 },
});

const SAKURA_V = [[1, 0.8, 0.8], [1, 0.72, 0.74], [1.02, 0.9, 0.88], [0.98, 0.66, 0.72], [1.02, 0.84, 0.82]];
const sakura = (v) => ({
  height: v ? [6.5, 8.5] : [6, 8], lean: [0.05, 0.25],
  trunk: { len: v ? 0.55 : 0.32, r: [0.26, 0.36], segs: 5, up: 0.05, wiggle: 0.1, flare: 1.4, sides: 9 },
  bark: [0.5, 0.37, 0.38], barkTint: 0.2, barkBand: BAND.BARK_SMOOTH,
  levels: v ? [
    { n: [5, 6], t: [0.55, 1.0], angle: [0.6, 1.0], len: [0.6, 0.8], r: 0.6, g: [0.2, -0.5], segs: 6, flex: 0.1, wiggle: 0.06, outward: 0.4 },
    { n: [5, 7], t: [0.3, 1.0], angle: [0.5, 0.9], len: [0.8, 1.1], r: 0.5, g: [-0.6, -2.4], segs: 5, flex: 0.22, wiggle: 0.06 },
    { n: [3, 4], t: [0.3, 1.0], angle: [0.3, 0.6], len: [0.45, 0.6], r: 0.5, g: [-1.0, -2.0], segs: 3, flex: 0.3 },
  ] : [
    { n: [4, 5], t: [0.75, 1.0], angle: [0.7, 1.05], len: [1.0, 1.3], r: 0.7, g: [0.1, -0.15], segs: 6, flex: 0.08, wiggle: 0.08, outward: 0.5 },
    { n: [5, 7], t: [0.3, 1.0], angle: [0.6, 1.0], len: [0.5, 0.7], r: 0.5, g: [0.05, -0.3], segs: 4, flex: 0.15, wiggle: 0.12 },
    { n: [3, 5], t: [0.3, 1.0], angle: [0.5, 0.9], len: [0.35, 0.55], r: 0.5, g: [0.0, -0.3], segs: 2, flex: 0.25 },
  ],
  leaf: { tiles: [T.SAKURA], cards: v ? 520 : 640, size: [0.65, 0.95], spread: 0.32, up: v ? -0.6 : 0.2, faceUp: v ? 0 : 0.3, random: 0.5,
    levels: 2, normalUp: 0.35, colors: SAKURA_V, lod1Step: 2 },
});

const PINE_V = [[0.86, 0.9, 0.8], [0.8, 0.88, 0.84], [0.94, 0.94, 0.78], [0.74, 0.82, 0.76]];
const pine = (v) => ({
  height: v ? [11, 15] : [7, 10], lean: v ? [0.04, 0.16] : [0.25, 0.5],
  trunk: { len: v ? 0.92 : 0.86, r: [0.2, 0.3], segs: 9, up: v ? 0.12 : 0.04, wiggle: v ? 0.07 : 0.13, flare: 1.3, sides: 8 },
  bark: v ? [0.98, 0.64, 0.5] : [0.78, 0.6, 0.5], barkTint: 0.2, barkBand: v ? BAND.BARK_SMOOTH : BAND.BARK,
  levels: [
    { n: v ? [9, 12] : [7, 10], t: v ? [0.5, 1.0] : [0.36, 1.0], angle: [1.05, 1.45], len: [0.3, 0.45], taper: 0.65, r: 0.45, g: [-0.05, 0.2], segs: 5, flex: 0.1, wiggle: 0.1 },
    { n: [1, 3], t: [0.4, 1.0], angle: [0.6, 1.0], len: [0.35, 0.5], r: 0.5, g: [0.1, 0.25], segs: 2, flex: 0.15 },
  ],
  pads: { tile: T.PINE, radius: [1.1, 1.6], flat: 0.32, cards: 26, size: [0.95, 1.3], colors: PINE_V },
});

const CEDAR_V = [[0.82, 0.84, 0.76], [0.74, 0.82, 0.76], [0.9, 0.86, 0.7], [0.7, 0.76, 0.7]];
const cedar = () => ({
  height: [13, 18], lean: [0, 0.05],
  trunk: { len: 1.0, r: [0.22, 0.32], segs: 9, up: 0, wiggle: 0.02, flare: 1.45, sides: 8 },
  bark: [0.78, 0.58, 0.46], barkTint: 0.15,
  levels: [
    { n: [38, 46], t: [0.2, 0.98], angle: [1.2, 1.6], len: [0.85, 1.1], abs: 0.21, taper: 0.85, r: 0.22, g: [-0.15, 0.1], segs: 3, flex: 0.2, wiggle: 0.05 },
  ],
  fronds: { tile: T.CEDAR, spacing: 0.32, size: [1.25, 1.65], droop: 0.45, cross: true, colors: CEDAR_V },
});

const broad = (v) => ({
  height: v ? [9, 12] : [10, 13], lean: [0.0, 0.1],
  trunk: { len: v ? 0.45 : 0.34, r: [0.28, 0.38], segs: 6, up: 0.05, wiggle: 0.05, flare: 1.35, sides: 9 },
  bark: [0.72, 0.67, 0.6], barkTint: 0.25,
  levels: [
    { n: [5, 7], t: v ? [0.45, 1.0] : [0.6, 1.0], angle: v ? [0.5, 0.9] : [0.35, 0.6], len: [0.75, 1.0], r: 0.6, g: [0.05, -0.05], segs: 5, flex: 0.1, wiggle: 0.08, outward: v ? 0.2 : 0.3 },
    { n: [4, 6], t: [0.25, 1.0], angle: [0.5, 0.85], len: [0.5, 0.65], r: 0.55, g: [0.05, -0.1], segs: 3, flex: 0.18, wiggle: 0.1 },
    { n: [3, 4], t: [0.3, 1.0], angle: [0.5, 0.9], len: [0.45, 0.6], r: 0.5, g: [0.0, -0.1], segs: 2, flex: 0.25 },
  ],
  leaf: { tiles: v ? [T.BROADLEAF, T.ZELKOVA] : [T.ZELKOVA], cards: 560, size: [0.85, 1.15], spread: 0.3, start: 0.45, toTip: 0.45, up: 0.25, faceUp: 0.2, random: 0.5,
    levels: 2, normalUp: 0.3, colors: GREEN_V, lod1Step: 2 },
});

const ginkgo = () => ({
  height: [9, 13], lean: [0, 0.06], neutral: true,
  trunk: { len: 0.85, r: [0.22, 0.3], segs: 7, up: 0.02, wiggle: 0.03, flare: 1.3, sides: 8 },
  bark: [0.78, 0.74, 0.68], barkTint: 0.04,
  levels: [
    { n: [7, 10], t: [0.25, 1.0], angle: [0.6, 0.95], len: [0.45, 0.6], taper: 0.7, r: 0.5, g: [0.15, 0.05], segs: 4, flex: 0.1, wiggle: 0.06 },
    { n: [3, 5], t: [0.2, 1.0], angle: [0.5, 0.9], len: [0.45, 0.6], r: 0.55, g: [0.05, -0.05], segs: 2, flex: 0.2, wiggle: 0.1 },
  ],
  leaf: { tiles: [T.GINKGO], cards: 440, size: [0.75, 1.0], spread: 0.25, start: 0.45, toTip: 0.45, up: 0.3, faceUp: 0.25, random: 0.5, levels: 2, normalUp: 0.3,
    colors: [[1, 1, 1], [1.03, 1.1, 1], [0.94, 0.94, 0.9], [1, 1.05, 0.95]], lod1Step: 2 },
});

const LEAVES_UV = subUV(T.MISC, M.LEAVES);
const shrub = () => ({
  height: [1.3, 2.2], lean: [0, 0.15],
  trunk: { len: 0.25, r: [0.04, 0.06], segs: 2, up: 0, wiggle: 0.1, sides: 5 },
  bark: [0.6, 0.52, 0.45], barkTint: 0.3,
  levels: [
    { n: [6, 8], t: [0.0, 1.0], angle: [0.5, 1.15], len: [2.4, 3.2], taper: 0.3, r: 0.8, g: [0.1, -0.2], segs: 3, flex: 0.12, wiggle: 0.15, outward: 0.3 },
    { n: [3, 4], t: [0.3, 1.0], angle: [0.5, 0.9], len: [0.4, 0.55], r: 0.6, g: [0.0, -0.1], segs: 2, flex: 0.2 },
  ],
  leaf: { tiles: [T.BROADLEAF, LEAVES_UV], cards: 110, size: [0.55, 0.8], spread: 0.18, start: 0.45, toTip: 0.45, up: 0.3, faceUp: 0.3, levels: 2, normalUp: 0.4, colors: GREEN_V, lod1Step: 2 },
});

export const SPECIES = {
  willow: [willow(0), willow(1)],
  maple: [maple(0), maple(1)],
  sakura: [sakura(0), sakura(1)],
  pine: [pine(0), pine(1)],
  cedar: [cedar()],
  broad: [broad(0), broad(1)],
  ginkgo: [ginkgo()],
  shrub: [shrub()],
};

/* ------------------------------------------------------------------ */
/* bamboo                                                              */
/* ------------------------------------------------------------------ */
const UP = new THREE.Vector3(0, 1, 0);
export function buildBamboo(seed) {
  const out = {};
  for (const lod of [0, 1]) {
    const rnd = mulberry(seed);
    const b = new GeoBuilder();
    const culms = 14;
    const uv = tileUV(T.BAMBOO);
    const ax = new THREE.Vector3(), ay = new THREE.Vector3(), n = new THREE.Vector3(), p = new THREE.Vector3();
    for (let c = 0; c < culms; c++) {
      const a = rnd() * 6.283, r0 = Math.sqrt(rnd()) * 1.4;
      const H = 8 + rnd() * 5.5, rad = 0.045 + rnd() * 0.04;
      const lean = 0.03 + rnd() * 0.12 + r0 * 0.04;
      const out2 = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const segs = lod === 0 ? 8 : 4;
      const pts = [], radii = [], bend = [];
      for (let k = 0; k <= segs; k++) {
        const t = k / segs;
        const off = lean * H * t * t * 0.9 + lean * H * t * 0.3;
        pts.push(new THREE.Vector3(out2.x * (r0 + off), t * H - (k === 0 ? 0.2 : 0), out2.z * (r0 + off)));
        radii.push(rad * (1 - t * 0.55));
        bend.push(t * t * H * 3.2); // culms sway far more than trunks
      }
      const age = rnd();
      b.col = age < 0.22 ? [0.95, 0.9, 0.6] : age < 0.8 ? [0.9, 1, 0.85] : [0.72, 0.8, 0.62];
      b.tint = 0.5;
      const phase = rnd() * 6.283;
      tube(b, pts, radii, lod === 0 ? 6 : 3, BAND.BAMBOO, BAMBOO_U_PER_M, (k) => [bend[k], 0, phase], rnd());
      const sprays = lod === 0 ? 20 : 7;
      for (let i = 0; i < sprays; i++) {
        const t = 0.4 + Math.pow(rnd(), 0.7) * 0.6;
        const f = t * segs, k = Math.min(segs - 1, Math.floor(f));
        p.copy(pts[k]).lerp(pts[k + 1], f - k);
        const az = rnd() * 6.283;
        const dir = new THREE.Vector3(Math.cos(az), 0, Math.sin(az)).addScaledVector(out2, 0.6);
        dir.y = 0.1 + rnd() * 0.45 - t * 0.3; dir.normalize();
        const bw = t * t * H * 3.2;
        if (lod === 0 && i % 3 === 0) { // thin side branch carrying the spray
          const q = p.clone().addScaledVector(dir, 0.55);
          b.col = [0.8, 0.85, 0.6]; b.tint = 0.4;
          tube(b, [p.clone(), q], [0.008, 0.004], 3, BAND.BAMBOO, BAMBOO_U_PER_M, () => [bw, 0.05, phase]);
          p.copy(q);
        }
        const s = (0.95 + rnd() * 0.6) * (lod === 0 ? 1 : 1.6);
        ay.copy(dir).multiplyScalar(s);
        ax.crossVectors(dir, UP).normalize().applyAxisAngle(dir, (rnd() - 0.5) * 1.4).multiplyScalar(s * 0.5);
        n.copy(dir).addScaledVector(UP, 0.7).normalize();
        const ao = 0.58 + 0.5 * t;
        b.col = [ao * (0.95 + rnd() * 0.15), ao, ao * (0.85 + rnd() * 0.2)];
        b.tint = 1;
        card(b, p, ax, ay, uv, n, [bw, 0.1, 0.2, phase + i], [bw, 0.1 + s * 0.3, 1, phase + i], 0);
      }
    }
    out['geo' + lod] = b.build();
    out['tris' + lod] = b.triangles;
  }
  out.height = 13;
  return out;
}

/* ------------------------------------------------------------------ */
/* clipped azalea mound (satsuki): a dome of small leaves under blossom */
/* ------------------------------------------------------------------ */
export function buildAzalea(seed) {
  const out = {};
  for (const lod of [0, 1]) {
    const rnd = mulberry(seed);
    const b = new GeoBuilder();
    const leafUV = LEAVES_UV, flUV = tileUV(T.AZALEA);
    const R = 0.75, Hh = 0.62;
    const ax = new THREE.Vector3(), ay = new THREE.Vector3(), nf = new THREE.Vector3(), c = new THREE.Vector3();
    // a few stub stems at the base
    b.col = [0.5, 0.42, 0.36]; b.tint = 0;
    for (let i = 0; i < (lod ? 0 : 4); i++) {
      const a = i * 1.6;
      tube(b, [new THREE.Vector3(0, -0.05, 0), new THREE.Vector3(Math.cos(a) * 0.3, 0.35, Math.sin(a) * 0.3)], [0.025, 0.012], 3, BAND.BARK, 1, () => [0, 0, 0]);
    }
    const layers = [[lod ? 16 : 48, leafUV, 0.85, 0], [lod ? 14 : 40, flUV, 1.0, 1]];
    for (const [count, uv, shell, isFlower] of layers) {
      for (let i = 0; i < count; i++) {
        // points on an upper dome (cosine weighted towards the top)
        const a = rnd() * 6.283, el = Math.asin(Math.sqrt(rnd())) * (isFlower ? 0.95 : 1);
        const ce = Math.cos(el), se = Math.sin(el);
        nf.set(Math.cos(a) * ce, se, Math.sin(a) * ce);
        c.set(nf.x * R * shell, 0.05 + nf.y * Hh * shell, nf.z * R * shell);
        const s = (isFlower ? 0.42 + rnd() * 0.16 : 0.5 + rnd() * 0.2) * (lod ? 1.7 : 1);
        ay.set(-Math.sin(a), 0, Math.cos(a)).applyAxisAngle(nf, rnd() * 6.283);
        ax.crossVectors(nf, ay).normalize().multiplyScalar(s * 0.5); ay.multiplyScalar(s);
        const ao = 0.55 + 0.45 * se;
        b.col = isFlower ? [ao * 1.05, ao, ao] : [ao * 0.95, ao, ao * 0.9];
        b.tint = isFlower ? 1 : 0.15;
        const n2 = nf.clone().addScaledVector(UP, 0.4).normalize();
        card(b, c.clone().addScaledVector(ay, -0.5), ax, ay, uv, n2, [0, 0.02, 0.15, i], [0, 0.04, 0.5, i], 0);
      }
    }
    out['geo' + lod] = b.build();
    out['tris' + lod] = b.triangles;
  }
  return out;
}
