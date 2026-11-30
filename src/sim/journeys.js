// Journeys, ported 1:1 from serenity_stream/lib/game/journeys.dart.
// Dart's math.Random is replaced by Rng, so the concrete plans differ from the
// Flutter build, but every journey number is still stable.
import { Rng } from './rng.js';
import { clamp } from './river.js';
import { WeatherKind, isEventfulWeather } from './weather.js';

export const GameMode = Object.freeze({ endless: 'endless', journey: 'journey' });
export const JourneyChallenge = Object.freeze({ gentle: 'gentle', flowing: 'flowing', lively: 'lively' });

export class JourneyWeather {
  constructor(kind, { at = 0, intensity = 1 } = {}) {
    this.kind = kind;
    /** Fraction of total distance at which this weather begins. */
    this.at = at;
    this.intensity = intensity;
    Object.freeze(this);
  }
}

export class JourneySpec {
  constructor({ number, riverSeed, length, phaseStart, difficulty, rockDensity, whirlRate,
    dragonflyRate, lotusRate, widthScale, curveScale, weatherPlan }) {
    Object.assign(this, { number, riverSeed, length, phaseStart, difficulty, rockDensity,
      whirlRate, dragonflyRate, lotusRate, widthScale, curveScale, weatherPlan });
    Object.freeze(this);
  }
  get name() { return `journey \u2116 ${this.number}`; }
  get id() { return this.number; }
  get phaseEnd() { return this.phaseStart + 0.20; }
  get challenge() {
    return this.difficulty <= 0.25 ? JourneyChallenge.gentle
      : this.difficulty < 0.50 ? JourneyChallenge.flowing : JourneyChallenge.lively;
  }
  get forecast() {
    for (const w of this.weatherPlan) if (isEventfulWeather(w.kind)) return w.kind;
    return WeatherKind.clear;
  }
  get zenChance() { return 0.22; }

  /** Drift-speed census, including the planned weather and spawn cutoff. */
  get expectedSpawns() {
    let total = 0;
    const speed = 155 + this.difficulty * 45;
    const plan = this.weatherPlan;
    const catchableEnd = Math.max(0, this.length - 1000);
    for (let i = 0; i < plan.length; i++) {
      const w = plan[i];
      const from = w.at * this.length;
      const to = Math.min(catchableEnd, i + 1 < plan.length ? plan[i + 1].at * this.length : this.length);
      const sun = w.kind === WeatherKind.sunny ? w.intensity : 0;
      const rain = w.kind === WeatherKind.rain ? w.intensity : 0;
      total += Math.max(0, to - from) / (speed * (1 + 0.15 * rain)) / 1.65 * (1 + 0.25 * sun - 0.4 * rain);
    }
    return total;
  }
  /** Spirit lights, close passes and the other 3D-only sources, per 400-unit band. */
  get _extraBands() { return Math.max(0, this.length - 1600) / 400; }
  get par2() { return Math.round(50 + 15 * this.expectedSpawns * 1.05 + 8 * this._extraBands); }
  get par3() { return Math.round(50 + 15 * this.expectedSpawns * 3.0 + 20 * this._extraBands); }
}

const kDiffOffsets = [-0.12, 0.0, 0.08, -0.05, 0.14, -0.22];

/** A stable seeded plan for every positive journey number. */
export function journeySpec(n) {
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`journeySpec: n must be a positive integer, got ${n}`);
  const seed = (n * 104729 + 1301) & 0x7fffffff;
  const r = new Rng(seed);
  const jitter = (r.nextDouble() * 2 - 1) * 0.06;
  const originalDifficulty = n <= 3 ? [0.08, 0.14, 0.20][n - 1]
    : clamp(0.12 + 0.6 * (1 - Math.exp(-n / 18)) + kDiffOffsets[n % 6] + jitter, 0.06, 0.95);
  const length = Math.round((5000 + 7000 * r.nextDouble() + 2500 * originalDifficulty) / 500) * 500;
  const d = n === 6 ? 0.50 : originalDifficulty;
  const calm = r.nextInt(3);
  const plan = [new JourneyWeather(WeatherKind.clear)];
  if (calm !== WeatherKind.clear) {
    plan.push(new JourneyWeather(calm, { at: 0.10, intensity: 0.5 + 0.5 * d }));
  }
  if (n > 4 && r.nextDouble() < 0.30) {
    // Preserve the legacy draw sequence for width, bends, lotus and light.
    r.nextInt(4);
    r.nextDouble();
    r.nextDouble();
  }
  if (n >= 3 && n % 4 === 3) {
    const kind = 3 + (Math.trunc((n - 3) / 4) % 4);
    plan.push(new JourneyWeather(kind, { at: 0.20, intensity: n === 3 ? 0.55 : 0.55 + 0.10 * d }));
    plan.push(new JourneyWeather(WeatherKind.clear, { at: 0.75 }));
  }
  const harsh = plan.some((w) => w.kind >= WeatherKind.rain);
  return new JourneySpec({
    number: n, riverSeed: seed, length,
    difficulty: d, rockDensity: (0.4 + 1.1 * d) * (harsh ? 0.85 : 1),
    whirlRate: d > 0.25 ? 0.5 + 1.5 * d : 0,
    widthScale: 1.15 - 0.35 * d + (r.nextDouble() * 2 - 1) * 0.08,
    curveScale: 0.9 + 0.5 * r.nextDouble(), dragonflyRate: 0.8 + 1.2 * d,
    lotusRate: 1 + 0.6 * r.nextDouble(), phaseStart: r.nextDouble() * 4.9,
    weatherPlan: Object.freeze(plan),
  });
}

/** Attempt statistics, not goals. */
export class JourneyProgress {
  constructor() {
    this.butterflies = 0; this.golden = 0; this.lotuses = 0; this.maxCombo = 0;
    this.banksTouched = false; this.whirlEyeEntered = false; this.stillnessUsed = false;
  }
}
