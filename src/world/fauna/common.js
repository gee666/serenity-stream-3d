// Shared fauna helpers: fauna clock, hashing, colour conversion, entity slots.

/** Deterministic hash 0..1 of a number. */
export function hash1(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/** Wrap an angle to -PI..PI. */
export function wrapAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/** sRGB 0..255 triple -> linear [0..1] into `out` (array or Color), with a saturation boost. */
export function simColorToLinear(rgb, out, sat = 1.25, gain = 1) {
  let r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255;
  const l = (r + g + b) / 3;
  r = Math.max(0, l + (r - l) * sat); g = Math.max(0, l + (g - l) * sat); b = Math.max(0, l + (b - l) * sat);
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  out[0] = lin(Math.min(1, r)) * gain; out[1] = lin(Math.min(1, g)) * gain; out[2] = lin(Math.min(1, b)) * gain;
  return out;
}

/**
 * Fixed pool of per-entity render state, keyed by identity of a sim object.
 * No allocation after construction: `acquire` reuses idle slots.
 */
export class SlotPool {
  constructor(n, make) {
    this.slots = [];
    for (let i = 0; i < n; i++) { const s = make(); s.ent = null; s.seen = false; s.fresh = true; this.slots.push(s); }
  }
  beginFrame() { for (const s of this.slots) s.seen = false; }
  /** Slot for entity `e` (creating it if needed); null when the pool is full. */
  get(e) {
    const slots = this.slots;
    for (let i = 0; i < slots.length; i++) if (slots[i].ent === e) { slots[i].seen = true; slots[i].fresh = false; return slots[i]; }
    for (let i = 0; i < slots.length; i++) {
      if (slots[i].ent === null) { const s = slots[i]; s.ent = e; s.seen = true; s.fresh = true; return s; }
    }
    return null;
  }
  /** Release slots whose entities were not seen this frame. */
  endFrame() { for (const s of this.slots) if (!s.seen) s.ent = null; }
  clear() { for (const s of this.slots) s.ent = null; }
}

/** Patch a ShaderMaterial-friendly fog uniform set (cloned, so not shared). */
export function fogUniforms(THREE) {
  return THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
}

/** GLSL: additive fog attenuation. Use after `gl_FragColor` is set and <fog_fragment> ran. */
export const ADDITIVE_FOG = /* glsl */ `
#ifdef USE_FOG
  gl_FragColor.rgb = _addCol * (1.0 - clamp(fogFactor, 0.0, 1.0));
#endif`;
