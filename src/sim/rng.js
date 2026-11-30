// Small seeded PRNG (mulberry32). Replaces Dart's math.Random: the exact Dart
// sequence is not reproduced, only determinism per seed.

export class Rng {
  constructor(seed) {
    if (seed == null) seed = Math.floor(Math.random() * 0x100000000);
    this.seed = seed >>> 0;
    this._s = this.seed;
  }

  nextUint32() {
    let t = (this._s = (this._s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }

  /** Uniform in [0, 1). */
  nextDouble() {
    return this.nextUint32() / 4294967296;
  }

  /** Uniform integer in [0, n). */
  nextInt(n) {
    if (!(n > 0)) throw new RangeError(`nextInt: n must be positive, got ${n}`);
    return Math.floor(this.nextDouble() * n);
  }

  nextBool() {
    return this.nextUint32() >= 0x80000000;
  }
}
