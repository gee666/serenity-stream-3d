// Simulation-side state of serenity_stream/lib/game/polish_effects.dart.
// Paint caches, paths, shaders and TextPainters are dropped; renderers build
// their own visuals from these plain records.
import { centerX, halfW, centerSlope } from './river.js';

/** The original bow-mounted net, independent of the catch zone. */
export function boatNetPose(net) {
  const angle = net.active ? (-1 + net.t * 2) * 1.15 : 0.9;
  const length = 52 * (net.active ? 1 + Math.sin(net.t * Math.PI) * 0.25 : 0.72);
  return { pivot: { x: 0, y: -10 }, angle, length };
}

export class DriftingDecor {
  constructor(x, d, angle, seed) {
    this.x = x; this.d = d; this.angle = angle; this.seed = seed;
  }
}

/** Floating "+10 ×3" label. `col` is the Dart label colour as [r,g,b]. */
export class CatchLabel {
  constructor(x, d, text, zen, col) {
    this.x = x; this.d = d; this.text = text; this.zen = zen; this.col = col; this.age = 0;
  }
}

/** Golden mote flying from a zen catch to the serenity lotus (world position). */
export class ZenMote {
  constructor(x, d) { this.x = x; this.d = d; this.age = 0; }
}

const kZenGold = Object.freeze([255, 216, 120]);

/** Bounded ambient and catch feedback state. No gameplay forces live here. */
export class PolishEffects {
  constructor() {
    this.leaves = [];
    this.lanterns = [];
    this.clouds = [];
    this.labels = [];
    this.motes = [];
    this.lotusPulse = 0;
    this.birdWait = 30; this.birdAge = -1; this.birdSeed = 0;
    this.birdCount = 0;
    this._stillnessWait = 0;
  }

  reset() {
    this.labels.length = 0;
    this.motes.length = 0;
    this.leaves.length = 0;
    this.lanterns.length = 0;
    this.clouds.length = 0;
    this.lotusPulse = 0;
    this.birdWait = 30;
    this.birdAge = -1;
    this._stillnessWait = 0;
  }

  catchFeedback(g, x, d, base, combo, { zen = false } = {}) {
    if (this.labels.length >= 16) this.labels.shift();
    this.labels.push(new CatchLabel(x, d, `+${base}${combo > 1 ? ` \u00d7${combo}` : ''}`,
      zen, zen ? kZenGold : g.pal.hi));
    if (zen) {
      if (this.motes.length >= 8) this.motes.shift();
      this.motes.push(new ZenMote(x, d));
    }
  }

  _spawn(g, d, { bank = false } = {}) {
    const r = g.rnd.nextDouble();
    const offset = bank ? (r < 0.5 ? -1 : 1) * (halfW(d) - 24 - r * 12)
      : (r - 0.5) * halfW(d) * 1.5;
    return new DriftingDecor(centerX(d) + offset, d, r * Math.PI * 2, r);
  }

  update(g, dt, wdt) {
    // Keep world decor in view on stationary title/death scenes.
    if (g.phase !== 'play') wdt = 0;
    const ahead = g.boat.d + 0.85 * g.viewAhead;
    const behind = g.boat.d - 0.35 * g.viewAhead - 70;
    const leaves = this.leaves;
    while (leaves.length < 8) {
      leaves.push(this._spawn(g, behind + g.rnd.nextDouble() * (ahead - behind)));
    }
    for (let i = 0; i < leaves.length; i++) {
      const l = leaves[i];
      l.d += 22 * wdt;
      l.x += centerSlope(l.d) * 22 * wdt;
      l.angle += 0.16 * wdt;
      if (l.d < behind) leaves[i] = this._spawn(g, ahead + g.rnd.nextDouble() * 120);
    }
    const lanterns = this.lanterns;
    const want = Math.round(5 * Math.max(g.pal.night, g.pal.dusk * 0.6));
    while (lanterns.length < want) {
      lanterns.push(this._spawn(g, behind + g.rnd.nextDouble() * (ahead - behind), { bank: true }));
    }
    if (lanterns.length > want) lanterns.length = want;
    for (let i = 0; i < lanterns.length; i++) {
      const l = lanterns[i];
      l.d += 14 * wdt;
      l.x += centerSlope(l.d) * 14 * wdt;
      if (l.d < behind) lanterns[i] = this._spawn(g, ahead + 40, { bank: true });
    }
    const clouds = this.clouds;
    while (clouds.length < 2) {
      clouds.push(this._spawn(g, behind + (ahead - behind) * (clouds.length + 0.5) / 2));
    }
    for (let i = 0; i < clouds.length; i++) {
      clouds[i].x += 7 * wdt;
      clouds[i].d += 9 * wdt;
      if (clouds[i].d < behind - 220) clouds[i] = this._spawn(g, ahead + 220);
    }
    for (const l of this.labels) l.age += dt;
    removeWhere(this.labels, (l) => l.age >= 1.1);
    this.lotusPulse = Math.max(0, this.lotusPulse - dt);
    for (const m of this.motes) m.age += dt;
    removeWhere(this.motes, (m) => {
      if (m.age < 0.8) return false;
      this.lotusPulse = 0.4;
      return true;
    });
    this.birdWait -= dt;
    if (this.birdAge >= 0) {
      this.birdAge += dt;
      if (this.birdAge > 6) this.birdAge = -1;
    }
    if (this.birdAge < 0) {
      if (this.birdWait <= 0) {
        this.birdWait = 25 + g.rnd.nextDouble() * 20;
        if (g.pal.night < 0.35) {
          this.birdAge = 0;
          this.birdSeed = g.rnd.nextDouble();
          this.birdCount = 5 + g.rnd.nextInt(3);
        }
      }
    }
    if (g.phase === 'play' && g.stillness > 0) {
      this._stillnessWait -= dt;
      if (this._stillnessWait <= 0) {
        this._stillnessWait = 0.8;
        g._ripple(g.boat.x, g.boat.d, 16, true); // RippleRing(r: 16, max: 90, life: 1)
      }
    } else {
      this._stillnessWait = 0;
    }
  }
}

/** In-place Dart `removeWhere` (keeps array identity for renderers). */
export function removeWhere(arr, pred) {
  let j = 0;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (!pred(v)) arr[j++] = v;
  }
  arr.length = j;
}
