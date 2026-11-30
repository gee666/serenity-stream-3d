// River geometry in SIM UNITS, ported 1:1 from serenity_stream/lib/game/palettes.dart.
// Pure module (no three.js, no DOM). OWNED BY THE LEAD: do not change signatures.
//
// Sim space: `d` = distance downstream, `x` = lateral position (river centre ~500).
// The 3D world mapping (metres) lives in src/engine/coords.js.

/** World distance per palette phase (dawn -> morning -> golden -> dusk -> night). */
export const kPhaseLen = 14000;

export function hash1(n) {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}
export const hash2 = (a, b) => hash1(a * 157.31 + b * 113.97);
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * Mutable river parameters (the Dart global `riverParams`). Mutate through
 * setRiverParams so listeners (terrain, water shader uniforms) can react.
 */
export const riverParams = { curveScale: 1, widthScale: 1, dOffset: 0, widenFrom: null, version: 0 };

export function setRiverParams({ curveScale = 1, widthScale = 1, dOffset = 0, widenFrom = null } = {}) {
  riverParams.curveScale = curveScale;
  riverParams.widthScale = widthScale;
  riverParams.dOffset = dOffset;
  riverParams.widenFrom = widenFrom;
  riverParams.version++; // world modules compare this to know they must rebuild
}

export function centerX(d) {
  const q = d + riverParams.dOffset;
  return 500 + riverParams.curveScale * (Math.sin(q * 0.0011) * 130 +
    Math.sin(q * 0.00037 + 1.7) * 68 + Math.sin(q * 0.0023 + 4.0) * 16);
}

export function halfW(d) {
  const q = d + riverParams.dOffset;
  const base = 150 + Math.sin(q * 0.00071 + 2.2) * 45 + Math.sin(q * 0.0017 + 0.6) * 20;
  const from = riverParams.widenFrom;
  const t = from == null ? 0 : clamp((d - from) / 200, 0, 1);
  return base * riverParams.widthScale * (1 + 0.45 * t * t * (3 - 2 * t));
}

export const centerSlope = (d) => (centerX(d + 30) - centerX(d - 30)) / 60;

/* ---------- landmarks: bridges are distance slots ---------- */
export const firstBridgeD = 4200;
export const bridgeSpacing = 5000;
export const bridgeDistance = (slot) => firstBridgeD + slot * bridgeSpacing;
export function nearBridge(d) {
  const slot = Math.round((d - firstBridgeD) / bridgeSpacing);
  return slot >= 0 && Math.abs(d - bridgeDistance(slot)) <= 110;
}

/** Net reach box in front of the boat (sim units, relative to the boat). */
export const inNetReach = (dx, dd) => dd >= 0 && dd <= 150 && Math.abs(dx) < 105;

/** Shared world coordinates for the landing pier and the docking controller. */
export class LandingGeometry {
  static pierReach = 70;
  static dockInset = 46;
  constructor(length) {
    this.pierD = length + 60;
    this.dockD = length + 90;
  }
  get bankX() { return centerX(this.pierD) + halfW(this.pierD); }
  get waterTipX() { return this.bankX - LandingGeometry.pierReach; }
  get dockX() { return centerX(this.dockD) + halfW(this.dockD) - LandingGeometry.dockInset; }
  get leftBankX() { return centerX(this.pierD) - halfW(this.pierD); }
}
