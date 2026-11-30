// Bank features shared by the ground shader (GLSL) and the CPU side (steps,
// walls, roots, and the query API other modules use to keep plants off the
// footpath and out of the rice paddies). The two versions must stay identical.
import { smoothstep } from '../../engine/noise.js';

/** Shore distance (m) of the footpath centre line on a bank side (-1 / +1). */
export function pathCenter(z, side) {
  return 7.2 + 2.2 * Math.sin(z * 0.0113 + side * 1.7) + 1.1 * Math.sin(z * 0.037 + side);
}
/** 0..1: the footpath exists along this stretch of the bank. */
export function pathOn(z, side) {
  return smoothstep(-0.25, 0.15, Math.sin(z * 0.0071 + side * 2.1) + 0.55 * Math.sin(z * 0.0173 + side * 0.7));
}
export const PATH_HALF_WIDTH = 0.6;
/** 0..1: this stretch of the bank is terraced into rice paddies (between PADDY_S0 and PADDY_S1 m from the shore). */
export function paddyOn(z, side) {
  return smoothstep(0.5, 0.75, 0.6 * Math.sin(z * 0.0097 + side * 4.1 + 1.3) + 0.4 * Math.sin(z * 0.0233 + side * 1.9));
}
export const PADDY_S0 = 10, PADDY_S1 = 44;
/** 0..1: a dry-stone retaining wall lines the bank top here. */
export function wallOn(z, side) {
  return smoothstep(0.55, 0.7, 0.55 * Math.sin(z * 0.0151 + side * 2.9 + 0.4) + 0.45 * Math.sin(z * 0.0389 + side * 0.3));
}
/** Height of one paddy terrace step (m). */
export const TERRACE_H = 0.75;

export const FEATURES_GLSL = /* glsl */ `
float ftPathCenter(float z, float side){ return 7.2 + 2.2 * sin(z * .0113 + side * 1.7) + 1.1 * sin(z * .037 + side); }
float ftPathOn(float z, float side){ return smoothstep(-.25, .15, sin(z * .0071 + side * 2.1) + .55 * sin(z * .0173 + side * .7)); }
float ftPaddyOn(float z, float side){ return smoothstep(.5, .75, .6 * sin(z * .0097 + side * 4.1 + 1.3) + .4 * sin(z * .0233 + side * 1.9)); }
float ftWallOn(float z, float side){ return smoothstep(.55, .7, .55 * sin(z * .0151 + side * 2.9 + .4) + .45 * sin(z * .0389 + side * .3)); }
`;

/**
 * Query API for other modules (exposed as ctx.mods.terrain).
 * @param {object} riverGeo ctx.riverGeo
 * @param {(x:number, z:number) => boolean} [blocked] landmark footprints (no path there)
 */
export function createFeatureQueries(riverGeo, blocked = null) {
  const nrm = [0, 1, 0];
  return {
    /** 0..1, how much the footpath covers this point (1 on the trodden part). */
    pathAt(x, z) {
      const s = riverGeo.shoreDistance(x, z);
      if (s < 2) return 0;
      const side = riverGeo.bankSide(x, z);
      const on = pathOn(z, side);
      if (on <= 0 || (blocked && blocked(x, z))) return 0;
      const d = Math.abs(s - pathCenter(z, side));
      return on * (1 - smoothstep(PATH_HALF_WIDTH - 0.1, PATH_HALF_WIDTH + 0.35, d));
    },
    /** 0..1, how much this point is a flooded rice terrace (keep trees and tall grass out). */
    paddyAt(x, z) {
      const s = riverGeo.shoreDistance(x, z);
      if (s < PADDY_S0 - 2 || s > PADDY_S1 + 4) return 0;
      const side = riverGeo.bankSide(x, z);
      const on = paddyOn(z, side);
      if (on <= 0) return 0;
      riverGeo.terrainNormal(x, z, nrm, 0.6);
      return on * smoothstep(PADDY_S0 - 2, PADDY_S0 + 1, s) * (1 - smoothstep(PADDY_S1 - 6, PADDY_S1 + 4, s))
        * (1 - smoothstep(0.25, 0.45, 1 - nrm[1]));
    },
    /** True where plants should not grow (path or paddy). */
    isClear(x, z) { return this.pathAt(x, z) > 0.3 || this.paddyAt(x, z) > 0.3; },
  };
}
