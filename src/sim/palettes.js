// Palettes and blending, ported 1:1 from serenity_stream/lib/game/palettes.dart.
// Colours are [r,g,b] integer arrays (0-255); `ambient` is {r,g,b,a} (a in 0..1).
import { kPhaseLen, lerp } from './river.js';

/** Virtual world width (world units). */
export const kWW = 1000;
/** World units visible across the 2D screen width (kept for the landing camera). */
export const kViewW = 540.0;

/** Lerp between two [r,g,b] colours (component-wise, truncated like `|0`). */
export const lerpC = (a, b, t) => [
  Math.trunc(lerp(a[0], b[0], t)),
  Math.trunc(lerp(a[1], b[1], t)),
  Math.trunc(lerp(a[2], b[2], t)),
];

function lerpInto(a, b, t, out) {
  for (let i = 0; i < 3; i++) out[i] = Math.trunc(lerp(a[i], b[i], t));
}

const rgba = (r, g, b, a) => Object.freeze({ r, g, b, a });

function lerpAmbient(a, b, t) {
  return { r: lerp(a.r, b.r, t), g: lerp(a.g, b.g, t), b: lerp(a.b, b.b, t), a: lerp(a.a, b.a, t) };
}

export const kPalettes = Object.freeze([
  {
    name: 'dawn',
    waterTop: [116, 150, 168], waterBot: [214, 168, 148], hi: [255, 224, 196],
    bankNear: [96, 116, 84], bankFar: [126, 128, 98],
    folA: [104, 124, 90], folB: [206, 146, 154],
    sand: [212, 186, 150], sparkle: [255, 236, 210],
    ambient: rgba(255, 182, 140, 0.10), glow: [255, 196, 150],
  },
  {
    name: 'morning',
    waterTop: [62, 142, 150], waterBot: [140, 200, 190], hi: [226, 255, 242],
    bankNear: [88, 134, 82], bankFar: [118, 158, 100],
    folA: [74, 138, 84], folB: [150, 196, 108],
    sand: [216, 200, 158], sparkle: [240, 255, 248],
    ambient: rgba(200, 236, 220, 0.05), glow: [210, 255, 230],
  },
  {
    name: 'golden',
    waterTop: [96, 128, 118], waterBot: [222, 178, 110], hi: [255, 232, 170],
    bankNear: [110, 118, 66], bankFar: [146, 138, 76],
    folA: [124, 134, 58], folB: [212, 168, 84],
    sand: [226, 192, 138], sparkle: [255, 238, 180],
    ambient: rgba(255, 196, 110, 0.13), glow: [255, 214, 140],
  },
  {
    name: 'dusk',
    waterTop: [64, 76, 124], waterBot: [152, 108, 146], hi: [226, 182, 222],
    bankNear: [64, 84, 84], bankFar: [88, 88, 116],
    folA: [72, 82, 122], folB: [146, 104, 150],
    sand: [170, 150, 150], sparkle: [238, 206, 255],
    ambient: rgba(130, 100, 180, 0.14), glow: [224, 180, 255],
  },
  {
    name: 'night',
    waterTop: [18, 34, 58], waterBot: [40, 66, 96], hi: [168, 210, 236],
    bankNear: [26, 44, 46], bankFar: [36, 52, 68],
    folA: [30, 52, 62], folB: [52, 76, 88],
    sand: [92, 100, 110], sparkle: [214, 238, 255],
    ambient: rgba(10, 20, 46, 0.30), glow: [180, 220, 255],
  },
]);

/** The current blended palette (the original game's mutable `PAL`). */
export class BlendedPalette {
  constructor() {
    this.name = 'dawn';
    this.phase = 0;
    this.waterTop = [0, 0, 0];
    this.waterBot = [0, 0, 0];
    // Particle colours retain this array, so highlights keep snapshot ownership.
    this.hi = [0, 0, 0];
    this.bankNear = [0, 0, 0];
    this.bankFar = [0, 0, 0];
    this.folA = [0, 0, 0];
    this.folB = [0, 0, 0];
    this.sand = [0, 0, 0];
    this.sparkle = [0, 0, 0];
    this.glow = [0, 0, 0];
    this.ambientA = { r: 0, g: 0, b: 0, a: 0 };
    this.ambientB = { r: 0, g: 0, b: 0, a: 0 };
    this.ambientT = 0;
    this.ambient = { r: 0, g: 0, b: 0, a: 0 };
    this.night = 0;
    this.dusk = 0;
  }
}

const kNightIndex = kPalettes.findIndex((x) => x.name === 'night');
const kDuskIndex = kPalettes.findIndex((x) => x.name === 'dusk');

/** Blend the palette for world distance `d` into `out`. */
export function blendPalette(d, out, phaseOverride = null) {
  const n = kPalettes.length;
  const raw = phaseOverride ?? d / kPhaseLen;
  const p = ((raw % n) + n) % n; // Dart `%` is never negative for a positive divisor
  const i = Math.floor(p);
  const f0 = p - i;
  const t = f0 * f0 * (3 - 2 * f0); // smoothstep
  const a = kPalettes[i % n];
  const b = kPalettes[(i + 1) % n];
  out.name = t < 0.5 ? a.name : b.name;
  out.phase = p;
  out.ambient = lerpAmbient(a.ambient, b.ambient, t);
  out.ambientA = a.ambient;
  out.ambientB = b.ambient;
  out.ambientT = t;
  lerpInto(a.waterTop, b.waterTop, t, out.waterTop);
  lerpInto(a.waterBot, b.waterBot, t, out.waterBot);
  out.hi = lerpC(a.hi, b.hi, t);
  lerpInto(a.bankNear, b.bankNear, t, out.bankNear);
  lerpInto(a.bankFar, b.bankFar, t, out.bankFar);
  lerpInto(a.folA, b.folA, t, out.folA);
  lerpInto(a.folB, b.folB, t, out.folB);
  lerpInto(a.sand, b.sand, t, out.sand);
  lerpInto(a.sparkle, b.sparkle, t, out.sparkle);
  lerpInto(a.glow, b.glow, t, out.glow);

  let nf = 0;
  if (i % n === kNightIndex) nf = 1 - t;
  if ((i + 1) % n === kNightIndex) nf = Math.max(nf, t);
  out.night = nf;

  let df = 0;
  if (i % n === kDuskIndex) df = 1 - t;
  if ((i + 1) % n === kDuskIndex) df = Math.max(df, t);
  out.dusk = df;
}
