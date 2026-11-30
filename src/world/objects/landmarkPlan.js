// Where the riverside landmarks stand. Pure and deterministic (no three.js): the same river
// shape always gives the same sites, so a journey is stable. Flora or terrain may import
// `landmarkClearance` to keep trees out of the footprints.
//
// Sites live in 380-unit bands along the river. `u` is metres from the shore line into the land
// (negative = in the shallows), `w` metres along the shore.
import { centerX, halfW, riverParams, hash1, firstBridgeD, bridgeSpacing, bridgeDistance } from '../../sim/river.js';

export const BAND = 380;
const S = 0.06;

/** Footprints: [uMin, uMax, half length along the shore] in metres. */
export const KINDS = {
  toro: [0.6, 3.6, 2.4],
  yukimi: [-0.35, 1.4, 1.0],
  shrine: [0.4, 7.5, 4.2],
  torii: [-0.45, 4.8, 3.2],
  span: [-0.3, 1.6, 1.6],
  jetty: [-0.45, 4.2, 5.8],
  hut: [-0.45, 5.2, 3.6],
  mill: [-0.5, 8.0, 5.5],
  stones: [-0.4, 4.4, 4.0],
  tree: [0.6, 4.6, 2.8],
  koinobori: [1.5, 6.5, 3.4],
  flags: [0.8, 3.4, 5.2],
};

const MAIN = [
  ['toro', 12], ['shrine', 11], ['torii', 9], ['jetty', 10], ['hut', 8], ['mill', 6],
  ['stones', 9], ['tree', 6], ['koinobori', 5], ['flags', 5], ['yukimi', 6],
];
const SMALL = [['toro', 5], ['yukimi', 3], ['flags', 2], ['koinobori', 1]];
const total = (list) => list.reduce((s, [, w]) => s + w, 0);
const MAIN_W = total(MAIN), SMALL_W = total(SMALL);
function pick(list, sum, r) {
  let x = r * sum;
  for (const [k, w] of list) { x -= w; if (x <= 0) return k; }
  return list[0][0];
}

const seedOf = () => riverParams.curveScale * 17.3 + riverParams.widthScale * 5.1 + riverParams.dOffset * 0.0013;
const h = (b, k) => hash1(b * 12.9898 + k * 78.233 + seedOf());

function blocked(d, levelLength) {
  if (d < 700) return true;
  const slot = Math.round((d - firstBridgeD) / bridgeSpacing);
  if (slot >= 0 && Math.abs(d - bridgeDistance(slot)) < 300) return true;
  if (levelLength && d > levelLength - 700) return true;
  return false;
}

function mainKind(b) { return pick(MAIN, MAIN_W, h(b, 3)); }

/**
 * Sites of band `b`, written into `out` (array of reusable objects); returns the count.
 * Site: { id, kind, side (-1 left, +1 right; 0 for a span), d, seed }.
 */
export function bandSites(b, out, levelLength = 0) {
  let n = 0;
  const put = (k, kind, side, d) => {
    if (blocked(d, levelLength)) return;
    const s = out[n] ??= { id: 0, kind: '', side: 0, d: 0, seed: 0 };
    s.id = b * 4 + k; s.kind = kind; s.side = side; s.d = d; s.seed = Math.floor(h(b, 9 + k) * 1e6);
    n++;
  };
  const d0 = b * BAND;
  // A great torii across a narrow, now and then.
  const dm = d0 + BAND * 0.5;
  if (b % 5 === 0 && halfW(dm) * S < 7.6 && h(b, 7) < 0.6) {
    put(0, 'span', 0, dm);
  } else if (h(b, 1) < 0.64) {
    let kind = mainKind(b);
    if (kind === mainKind(b - 1)) kind = MAIN[(MAIN.findIndex(([k]) => k === kind) + 1) % MAIN.length][0];
    put(0, kind, h(b, 2) < 0.5 ? -1 : 1, d0 + BAND * (0.22 + 0.56 * h(b, 4)));
  }
  if (h(b, 5) < 0.26) {
    const side = n && out[n - 1].side ? -out[n - 1].side : (h(b, 8) < 0.5 ? -1 : 1);
    put(1, pick(SMALL, SMALL_W, h(b, 6)), side, d0 + BAND * (0.15 + 0.7 * h(b, 10)));
  }
  return n;
}

const tmp = [];
/**
 * 0 free, 1 inside a landmark footprint. World z, `s` metres from the shore, `side` -1 / +1.
 * Cheap enough to call per placed plant.
 */
export function landmarkClearance(z, s, side, levelLength = 0) {
  const d = -z / S;
  const b0 = Math.floor(d / BAND);
  for (let b = b0 - 1; b <= b0 + 1; b++) {
    const n = bandSites(b, tmp, levelLength);
    for (let i = 0; i < n; i++) {
      const st = tmp[i];
      if (st.side && st.side !== side) continue;
      const f = KINDS[st.kind];
      if (Math.abs(d - st.d) * S > f[2] + 0.8) continue;
      if (s >= f[0] - 0.5 && s <= f[1] + 0.8) return 1;
    }
  }
  return 0;
}

/** Sim x of the shore on a side at d. */
export const shoreX = (d, side) => centerX(d) + side * halfW(d);
