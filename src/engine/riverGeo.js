// The river and its valley in WORLD space (metres). OWNED BY THE LEAD.
// This is the single source of truth for terrain shape: the terrain mesh, flora
// placement, fauna and the water shader all use these functions.
import { Vector2 } from 'three';
import { centerX, halfW, centerSlope, riverParams } from '../sim/river.js';
import { S, X0 } from './coords.js';
import { fbm, smoothstep } from './noise.js';

/** World X of the river centre line at world Z. */
export const riverCenter = (z) => (centerX(-z / S) - X0) * S;
/** Half width of the water (centre line to shore line) at world Z, metres. */
export const riverHalfWidth = (z) => halfW(-z / S) * S;
/** d(centreX)/d(downstream distance), dimensionless. Positive = river bends to +X. */
export const riverSlope = (z) => centerSlope(-z / S);

/** Unit downstream direction in the XZ plane at world Z: out = (x, z). */
export function riverTangent(z, out = new Vector2()) {
  const m = riverSlope(z);
  const inv = 1 / Math.hypot(m, 1);
  return out.set(m * inv, -inv);
}

/**
 * Signed lateral distance to the shore line, metres: negative on water,
 * positive on land. `side` is -1 for the left bank (-X), +1 for the right.
 */
export function shoreDistance(x, z) {
  return Math.abs(x - riverCenter(z)) - riverHalfWidth(z);
}
export const bankSide = (x, z) => (x < riverCenter(z) ? -1 : 1);

export const BED_DEPTH = 2.6;

/**
 * Ground height (metres, water surface = 0) at a world position.
 * River bed below 0 inside the channel, a low beach lip at the shore, a bank
 * terrace a few metres up, then valley walls rising in the distance.
 * Deterministic and independent of journey seed apart from the channel itself.
 */
export function terrainHeight(x, z) {
  const o = x - riverCenter(z);
  const s = Math.abs(o) - riverHalfWidth(z);
  if (s < 0) {
    const depth = BED_DEPTH + (fbm(x * 0.07, z * 0.07, 3) - 0.5) * 1.1;
    let y = -depth * (1 - Math.exp(s / 4.2));
    y += (fbm(x * 0.33 + 9.1, z * 0.33, 3) - 0.5) * 0.3 * smoothstep(0, -2.5, s);
    return y;
  }
  const side = o < 0 ? -31.7 : 47.3;
  const n1 = fbm(x * 0.03 + side, z * 0.03, 4);
  let y = 0.42 * (1 - Math.exp(-s / 0.9));
  y += smoothstep(1.2, 11, s) * (0.7 + 2.7 * n1);
  y += (fbm(x * 0.24, z * 0.24 + side, 3) - 0.5) * 0.4 * smoothstep(0.3, 4, s);
  if (s > 16) {
    const n2 = fbm(x * 0.008 + side, z * 0.008, 4);
    y += Math.pow((s - 16) / 110, 1.5) * (9 + 34 * n2);
  }
  return y;
}

/** Approximate terrain normal by central differences. out = [nx, ny, nz]. */
export function terrainNormal(x, z, out = [0, 1, 0], e = 0.35) {
  const hx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
  const hz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  const inv = 1 / Math.hypot(hx, 2 * e, hz);
  out[0] = -hx * inv; out[1] = 2 * e * inv; out[2] = -hz * inv;
  return out;
}

/* ------------------------------------------------------------------ */
/* GLSL mirror of the channel (centre line + width), for the water and  */
/* anything else that wants shore-aware shading.                        */
/* ------------------------------------------------------------------ */

const TAU = Math.PI * 2;
const ph = (v) => ((v % TAU) + TAU) % TAU;

/** Shared uniform objects: reference them (do not copy) in ShaderMaterials. */
export const riverUniforms = {
  uRiverPhC: { value: [0, 1.7, 4.0] }, // phases of the three centre-line sines
  uRiverPhW: { value: [2.2, 0.6] }, // phases of the two width sines
  uRiverScale: { value: [1, 1, 1e9] }, // curveScale, widthScale, widenFrom (sim d)
};

let syncedVersion = -1;
/** Called by the engine every frame; cheap when nothing changed. */
export function syncRiverUniforms() {
  if (syncedVersion === riverParams.version) return false;
  syncedVersion = riverParams.version;
  const o = riverParams.dOffset;
  // Phases are reduced in double precision so float32 shaders stay exact even
  // for the huge journey offsets.
  riverUniforms.uRiverPhC.value = [ph(o * 0.0011), ph(o * 0.00037 + 1.7), ph(o * 0.0023 + 4.0)];
  riverUniforms.uRiverPhW.value = [ph(o * 0.00071 + 2.2), ph(o * 0.0017 + 0.6)];
  riverUniforms.uRiverScale.value = [riverParams.curveScale, riverParams.widthScale,
    riverParams.widenFrom == null ? 1e9 : riverParams.widenFrom];
  return true;
}

/** Include in a shader, with `riverUniforms` merged into the material uniforms. */
export const RIVER_GLSL = /* glsl */ `
uniform vec3 uRiverPhC;
uniform vec2 uRiverPhW;
uniform vec3 uRiverScale;
const float RIVER_S = ${S.toFixed(4)};
// World X of the river centre at world Z (metres).
float riverCenter(float wz){
  float d = -wz / RIVER_S;
  return RIVER_S * uRiverScale.x * (sin(d * 0.0011 + uRiverPhC.x) * 130. + sin(d * 0.00037 + uRiverPhC.y) * 68. + sin(d * 0.0023 + uRiverPhC.z) * 16.);
}
// Half width of the water at world Z (metres).
float riverHalfWidth(float wz){
  float d = -wz / RIVER_S;
  float base = 150. + sin(d * 0.00071 + uRiverPhW.x) * 45. + sin(d * 0.0017 + uRiverPhW.y) * 20.;
  float t = clamp((d - uRiverScale.z) / 200., 0., 1.);
  return RIVER_S * base * uRiverScale.y * (1. + .45 * t * t * (3. - 2. * t));
}
// d(centre)/d(downstream), dimensionless.
float riverSlope(float wz){ return (riverCenter(wz - 1.8) - riverCenter(wz + 1.8)) / 3.6; }
// Unit downstream direction in XZ.
vec2 riverTangent(float wz){ return normalize(vec2(riverSlope(wz), -1.)); }
// Signed lateral shore distance: negative on water, positive on land.
float shoreDistance(vec2 xz){ return abs(xz.x - riverCenter(xz.y)) - riverHalfWidth(xz.y); }
`;
