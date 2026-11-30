// Sim space <-> 3D world space. OWNED BY THE LEAD.
//
// Sim:   x = lateral (river centre ~500), d = distance downstream. Units: "sim units".
// World: three.js, metres, Y up. Downstream is -Z, sim +x is world +X (right of
//        a viewer looking downstream). Calm water surface is the plane y = 0.
import { Vector3 } from 'three';

/** Metres per sim unit. Boat ~4.2 m, river ~18 m wide, drift ~9 m/s. */
export const S = 0.06;
export const X0 = 500;
export const WATER_LEVEL = 0;

export const wx = (x) => (x - X0) * S;
export const wz = (d) => -d * S;
export const simX = (worldX) => worldX / S + X0;
export const simD = (worldZ) => -worldZ / S;

/** Sim (x, d) -> world position at height y. */
export function toWorld(x, d, y = 0, out = new Vector3()) {
  return out.set((x - X0) * S, y, -d * S);
}

/**
 * Render layers.
 *  DEFAULT (0): opaque + alpha-tested geometry. Rendered in the opaque pass, in
 *               the planar reflection, in shadows, and visible through the water
 *               (refraction). Use this unless a rule below applies.
 *  WATER   (1): the water surface. Lead only.
 *  FX      (2): blended transparents with depthWrite=false that live ABOVE the
 *               water (particles, glows, rain, god-rays, soft sprites). Drawn after
 *               the water, never reflected or refracted.
 *  DETAIL  (3): opaque/alpha-tested small stuff that should NOT be rendered into
 *               the planar reflection (grass blades, pebbles, tiny props). Still
 *               in the main view and in shadows.
 */
export const LAYERS = Object.freeze({ DEFAULT: 0, WATER: 1, FX: 2, DETAIL: 3 });

/** Put an object and all its descendants on exactly one layer. */
export function setLayer(obj, layer) {
  obj.traverse((o) => o.layers.set(layer));
  return obj;
}
