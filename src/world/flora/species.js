// Species definitions (tree / shrub specs for treeGen) and the bamboo clump builder.
// Colours are linear multipliers on the atlas texels.
import * as THREE from 'three';
import { GeoBuilder, tube, card } from './geom.js';
import { T, BAND, BAMBOO_U_PER_M, tileUV, subUV, mulberry } from './atlas.js';
import { M } from './atlasPetals.js';

const BARK = {
  willow: [0.78, 0.72, 0.64], sakura: [0.5, 0.37, 0.38], pine: [0.82, 0.6, 0.5],
  maple: [0.8, 0.77, 0.7], broad: [0.72, 0.67, 0.6], shrub: [0.6, 0.52, 0.45],
};
const GREEN_V = [[1, 1, 1], [0.86, 0.98, 0.78], [1.12, 1.06, 0.82], [0.8, 0.9, 0.86], [1.05, 1.1, 0.95]];

const willow = (v) => ({
  height: v ? [9, 12] : [7, 10], lean: v ? [0.12, 0.25] : [0.32, 0.55],
  trunk: { len: 0.58, r: [0.24, 0.34], segs: 8, up: v ? 0.12 : 0.3, wiggle: 0.05, flare: 1.55, sides: 9 },
  bark: BARK.willow,
  levels: [
    { n: [7, 10], t: [0.4, 1.0], angle: [0.75, 1.2], len: [0.85, 1.15], r: 0.5, g: [0.7, -0.6], segs: 6, flex: 0.12, wiggle: 0.05, outward: 0.55 },
    { n: [4, 6], t: [0.2, 1.0], angle: [0.4, 0.9], len: [0.5, 0.7], r: 0.5, g: [0.1, -0.9], segs: 4, flex: 0.2, wiggle: 0.08 },
  ],
  leaf: { tiles: [T.WILLOW], density: 2.6, size: [0.7, 1.1], spread: 0.3, up: -1.1, levels: 2, normalUp: 0.3,
    colors: GREEN_V, lod1Step: 3 },
  strands: { tile: T.WILLOW, prob: 0.42, len: [2.4, 5.6], width: [0.1, 0.17], repeat: 1.4, swing: 0.24, clear: 0.55, arch: 1 },
});

const MAPLE_RED = [[0.62, 0.035, 0.03], [0.74, 0.1, 0.035], [0.83, 0.26, 0.05], [0.55, 0.03, 0.04], [0.8, 0.16, 0.04]];
const MAPLE_ORANGE = [[0.85, 0.34, 0.05], [0.8, 0.5, 0.07], [0.88, 0.25, 0.04], [0.5, 0.56, 0.09], [0.75, 0.42, 0.06]];
const MAPLE_GREEN = [[0.16, 0.36, 0.07], [0.24, 0.44, 0.08], [0.38, 0.52, 0.1], [0.14, 0.3, 0.06], [0.6, 0.2, 0.05]];
const maple = (v) => ({
  height: [5, 8], lean: [0.04, 0.22],
  trunk: { len: 0.42, r: [0.15, 0.22], segs: 6, up: 0.1, wiggle: 0.09, flare: 1.3, sides: 8 },
  bark: BARK.maple,
  levels: [
    { n: [5, 7], t: [0.35, 1.0], angle: [0.55, 0.95], len: [0.8, 1.05], r: 0.6, g: [0.15, -0.05], segs: 5, flex: 0.1, wiggle: 0.1, outward: 0.4 },
    { n: [4, 6], t: [0.25, 1.0], angle: [0.5, 0.9], len: [0.45, 0.6], r: 0.55, g: [0.0, -0.15], segs: 3, flex: 0.18, wiggle: 0.12 },
    { n: [3, 4], t: [0.3, 1.0], angle: [0.5, 0.9], len: [0.4, 0.55], r: 0.5, g: [0.0, -0.1], segs: 2, flex: 0.25 },
  ],
  leaf: { tiles: [T.MAPLE], density: 2.7, size: [0.5, 0.78], spread: 0.25, up: 0.55, flat: 0.55, levels: 2, normalUp: 0.5, fold: 0.12,
    colors: [MAPLE_RED, MAPLE_ORANGE, MAPLE_GREEN][v] },
});

const SAKURA_V = [[1, 0.8, 0.8], [1, 0.72, 0.74], [1.02, 0.9, 0.88], [0.98, 0.66, 0.72], [1.02, 0.84, 0.82]];
const sakura = (v) => ({
  height: v ? [6.5, 8.5] : [6, 8], lean: [0.05, 0.25],
  trunk: { len: v ? 0.55 : 0.32, r: [0.26, 0.36], segs: 5, up: 0.05, wiggle: 0.1, flare: 1.4, sides: 9 },
  bark: BARK.sakura,
  levels: v ? [
    { n: [5, 6], t: [0.55, 1.0], angle: [0.6, 1.0], len: [0.6, 0.8], r: 0.6, g: [0.2, -0.5], segs: 6, flex: 0.1, wiggle: 0.06, outward: 0.4 },
    { n: [5, 7], t: [0.3, 1.0], angle: [0.5, 0.9], len: [0.8, 1.1], r: 0.5, g: [-0.6, -2.4], segs: 5, flex: 0.22, wiggle: 0.06 },
    { n: [3, 4], t: [0.3, 1.0], angle: [0.3, 0.6], len: [0.45, 0.6], r: 0.5, g: [-1.0, -2.0], segs: 3, flex: 0.3 },
  ] : [
    { n: [4, 5], t: [0.75, 1.0], angle: [0.7, 1.05], len: [1.0, 1.3], r: 0.7, g: [0.1, -0.15], segs: 6, flex: 0.08, wiggle: 0.08, outward: 0.5 },
    { n: [5, 7], t: [0.3, 1.0], angle: [0.6, 1.0], len: [0.5, 0.7], r: 0.5, g: [0.05, -0.3], segs: 4, flex: 0.15, wiggle: 0.12 },
    { n: [3, 5], t: [0.3, 1.0], angle: [0.5, 0.9], len: [0.35, 0.55], r: 0.5, g: [0.0, -0.3], segs: 2, flex: 0.25 },
  ],
  leaf: { tiles: [T.SAKURA], density: v ? 2.4 : 3.4, size: [0.6, 0.95], spread: 0.35, up: v ? -0.4 : 0.3, levels: 2, normalUp: 0.35, fold: 0.1,
    colors: SAKURA_V },
  strands: null,
});

const PINE_V = [[1.35, 1.35, 1.2], [1.2, 1.3, 1.25], [1.5, 1.45, 1.2], [1.1, 1.2, 1.1]];
const pine = (v) => ({
  height: v ? [10, 13] : [7, 10], lean: v ? [0.06, 0.2] : [0.25, 0.5],
  trunk: { len: 0.86, r: [0.2, 0.3], segs: 9, up: v ? 0.12 : 0.04, wiggle: 0.13, flare: 1.3, sides: 8 },
  bark: BARK.pine,
  levels: [
    { n: v ? [8, 11] : [6, 9], t: [0.4, 1.0], angle: [1.05, 1.45], len: [0.3, 0.45], taper: 0.65, r: 0.45, g: [-0.05, 0.2], segs: 5, flex: 0.1, wiggle: 0.1 },
    { n: [2, 4], t: [0.4, 1.0], angle: [0.5, 0.9], len: [0.35, 0.5], r: 0.5, g: [0.1, 0.25], segs: 2, flex: 0.15 },
  ],
  leaf: { tiles: [T.PINE], density: 0, size: [1, 1], spread: 0, colors: PINE_V },
  pads: { tile: T.PINE, radius: [0.8, 1.25], cards: 15, size: [0.7, 1.05], colors: PINE_V },
});

const broad = (v) => ({
  height: v ? [10, 14] : [9, 12], lean: [0.0, 0.12],
  trunk: { len: 0.5, r: [0.28, 0.4], segs: 6, up: 0.05, wiggle: 0.05, flare: 1.35, sides: 9 },
  bark: BARK.broad,
  levels: [
    { n: [5, 7], t: [0.45, 1.0], angle: v ? [0.3, 0.55] : [0.45, 0.8], len: [0.55, 0.75], r: 0.6, g: [0.1, 0.0], segs: 5, flex: 0.1, wiggle: 0.08, outward: 0.2 },
    { n: [4, 6], t: [0.25, 1.0], angle: [0.5, 0.9], len: [0.5, 0.65], r: 0.55, g: [0.05, -0.1], segs: 3, flex: 0.18, wiggle: 0.1 },
    { n: [3, 3], t: [0.3, 1.0], angle: [0.5, 0.9], len: [0.45, 0.6], r: 0.5, g: [0.0, -0.1], segs: 2, flex: 0.25 },
  ],
  leaf: { tiles: [T.BROADLEAF], density: 2.1, size: [0.9, 1.3], spread: 0.45, up: 0.35, levels: 2, fold: 0.12, colors: GREEN_V },
});

const LEAVES_UV = subUV(T.MISC, M.LEAVES);
const shrub = (azalea) => ({
  height: azalea ? [1.1, 1.6] : [1.3, 2.2], lean: [0, 0.15],
  trunk: { len: 0.25, r: [0.04, 0.06], segs: 2, up: 0, wiggle: 0.1, sides: 5 },
  bark: BARK.shrub,
  levels: [
    { n: [6, 8], t: [0.0, 1.0], angle: [0.5, 1.15], len: [2.4, 3.2], taper: 0.3, r: 0.8, g: [0.1, -0.2], segs: 3, flex: 0.12, wiggle: 0.15, outward: 0.3 },
    { n: [3, 4], t: [0.3, 1.0], angle: [0.5, 0.9], len: [0.4, 0.55], r: 0.6, g: [0.0, -0.1], segs: 2, flex: 0.2 },
  ],
  leaf: { tiles: azalea ? [LEAVES_UV] : [T.BROADLEAF, LEAVES_UV], density: azalea ? 5 : 4, size: azalea ? [0.45, 0.62] : [0.6, 0.85],
    spread: 0.18, up: 0.3, levels: 2, normalUp: 0.4, colors: azalea ? [[1.2, 1.2, 1.1], [1, 1.1, 0.95]] : GREEN_V, tint: azalea ? 0.15 : 1, lod1Step: 2 },
  flowers: azalea ? { tiles: [T.AZALEA], density: 6, size: [0.34, 0.5], spread: 0.22, up: 0.8, levels: 1, normalUp: 0.6,
    colors: [[1, 1, 1], [0.95, 0.92, 0.95]], tint: 1, lod1Step: 2, start: 0.5 } : null,
});

export const SPECIES = {
  willow: [willow(0), willow(1)],
  maple: [maple(0), maple(1), maple(2)],
  sakura: [sakura(0), sakura(1)],
  pine: [pine(0), pine(1)],
  broad: [broad(0), broad(1)],
  shrub: [shrub(false)],
  azalea: [shrub(true)],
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
    const culms = 13;
    const uv = tileUV(T.BAMBOO);
    const ax = new THREE.Vector3(), ay = new THREE.Vector3(), n = new THREE.Vector3(), p = new THREE.Vector3();
    for (let c = 0; c < culms; c++) {
      const a = rnd() * 6.283, r0 = Math.sqrt(rnd()) * 1.3;
      const H = 8 + rnd() * 5, rad = 0.045 + rnd() * 0.035;
      const lean = 0.03 + rnd() * 0.14 + r0 * 0.04;
      const out2 = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const skip = lod === 1 && c % 2 === 1; // LOD1: half the culms carry the same crown
      const segs = lod === 0 ? 7 : 4;
      const pts = [], radii = [], bend = [];
      for (let k = 0; k <= segs; k++) {
        const t = k / segs;
        const off = lean * H * t * t * 0.9 + lean * H * t * 0.3;
        pts.push(new THREE.Vector3(out2.x * (r0 + off), t * H - (k === 0 ? 0.2 : 0), out2.z * (r0 + off)));
        radii.push(rad * (1 - t * 0.55));
        bend.push(t * t * H * 1.7);
      }
      const age = rnd();
      b.col = age < 0.25 ? [0.95, 0.9, 0.62] : age < 0.8 ? [0.9, 1, 0.85] : [0.72, 0.8, 0.62];
      b.tint = 0.5;
      const phase = rnd() * 6.283;
      if (!skip) tube(b, pts, radii, lod === 0 ? 5 : 3, BAND.BAMBOO, BAMBOO_U_PER_M, (k) => [bend[k], 0, phase], rnd());
      // leaf sprays from the upper culm
      const sprays = lod === 0 ? 14 : 6;
      for (let i = 0; i < sprays; i++) {
        const t = 0.42 + Math.pow(rnd(), 0.7) * 0.58;
        const f = t * segs, k = Math.min(segs - 1, Math.floor(f));
        p.copy(pts[k]).lerp(pts[k + 1], f - k);
        const az = rnd() * 6.283;
        const dir = new THREE.Vector3(Math.cos(az), 0, Math.sin(az)).addScaledVector(out2, 0.6);
        dir.y = 0.25 + rnd() * 0.5 - t * 0.3; dir.normalize();
        const s = (0.9 + rnd() * 0.6) * (lod === 0 ? 1 : 1.55);
        ay.copy(dir).multiplyScalar(s);
        ax.crossVectors(dir, UP).normalize().applyAxisAngle(dir, (rnd() - 0.5) * 1.4).multiplyScalar(s * 0.5);
        n.copy(dir).addScaledVector(UP, 0.6).normalize();
        const ao = 0.6 + 0.5 * t;
        b.col = [ao * (0.95 + rnd() * 0.15), ao, ao * (0.85 + rnd() * 0.2)];
        b.tint = 1;
        const bw = t * t * H * 1.7;
        card(b, p, ax, ay, uv, n, [bw, 0.1, 0.2, phase + i], [bw, 0.1 + s * 0.25, 1, phase + i], 0);
      }
    }
    out['geo' + lod] = b.build();
    out['tris' + lod] = b.triangles;
    out.height = 12;
  }
  return out;
}
