// Serenity Stream — simulation engine, ported 1:1 from
// serenity_stream/lib/game/serenity_game.dart (pure JS: no three.js, no DOM).
//
// The shell moves `lane` and sets `throttle`, calls `update(dt)` each tick,
// and listens on `events`. Sim units: `d` = distance downstream, `x` = lateral.
//
// 3D adaptations vs. Dart: screen size is replaced by `viewAhead` / `genAhead`;
// screen-space ambient (petals, sparkles, fireflies, touch ripples), adaptive
// quality and languageCode are removed; `onCatchAt` and `onRockHit` events added.
import {
  centerX, halfW, centerSlope, lerp, clamp, setRiverParams, nearBridge, inNetReach, LandingGeometry, kPhaseLen,
} from './river.js';
import { BlendedPalette, blendPalette, kViewW } from './palettes.js';
import { GameMode, JourneyProgress } from './journeys.js';
import { WeatherKind, WeatherState, EndlessWeatherSchedule, isEventfulWeather } from './weather.js';
import { PolishEffects, removeWhere } from './polish.js';
import { Rng } from './rng.js';
import { Extras, kRapidSpeed } from './extras.js';
import {
  QUOTES_PURE, QUOTES_LEFT, QUOTES_RIGHT, QUOTES_ROCKS, QUOTES_NARROW, QUOTES_WHIRL, DEATH_ROCK, DEATH_SPIRIT,
} from './quotes.js';

/* ============================================================
   entities
   ============================================================ */

export class Boat {
  constructor() {
    this.d = 0; this.x = 500; this.vx = 0; this.speed = 150; this.heading = 0; this.rock = 0; this.scrape = 0;
    this.scraping = false;
  }
}

export class Butterfly {
  constructor({ d, x, ph, flap, drift, size, zen, col, heading = 0, speed = null }) {
    this.d = d; this.x = x; this.ph = ph; this.flap = flap; this.drift = drift; this.size = size;
    this.ax = 0; this.ad = 0; // compatibility: x/d are the true position
    this.heading = heading;
    this.speed = speed ?? (zen ? 20 : 28);
    this.turnRate = 0; this.altitude = 0.5;
    this.rotation = Math.atan2(Math.cos(heading), Math.sin(heading));
    this.vx = 0; this.vd = 0; this.anchorD = d;
    this.glide = 0; this.hover = 0; this.behaviourWait = 1.5 + (ph % 3);
    this.zen = zen;
    this.reach = false;
    this.caught = false;
    this.col = col;
  }

  fly(dt) {
    if (dt <= 0) return;
    this.ph += dt * 2.2;
    this.anchorD -= dt * 12;
    this.behaviourWait -= dt;
    this.glide = Math.max(0, this.glide - dt);
    this.hover = Math.max(0, this.hover - dt);
    if (this.behaviourWait <= 0) {
      if (this.zen && Math.sin(this.ph * 0.37) > 0) {
        this.hover = 1.8 + 0.6 * Math.abs(Math.sin(this.ph));
      } else {
        this.glide = 0.3 + 0.5 * Math.abs(Math.sin(this.ph * 0.73));
      }
      this.behaviourWait = 2.5 + 3 * Math.abs(Math.sin(this.ph * 0.29));
    }
    this.turnRate = 0.95 * Math.sin(this.ph * 0.43 + this.drift * 4) +
      0.65 * Math.sin(this.ph * 0.91 + this.drift * 7);
    this.heading += dt * (this.hover > 0 ? this.speed * 0.75 / 20 : this.turnRate);
    const steer = (target, rate) => {
      const delta = Math.atan2(Math.sin(target - this.heading), Math.cos(target - this.heading));
      this.heading += clamp(delta, -rate * dt, rate * dt);
    };
    const offset = this.x - centerX(this.d), hw = halfW(this.d);
    if (Math.abs(offset) > 0.8 * hw) {
      steer(offset > 0 ? Math.PI : 0, 3.2);
    }
    const tether = this.anchorD - this.d;
    if (Math.abs(tether) > 90) {
      steer(Math.atan2(tether, (centerX(this.d) - this.x) * 0.15),
        clamp((Math.abs(tether) - 90) / 35, 0, 3));
    }
    const flightSpeed = this.speed * (this.hover > 0 ? 0.75 : 1);
    this.vx = Math.cos(this.heading) * flightSpeed;
    this.vd = Math.sin(this.heading) * flightSpeed;
    const previousX = this.x;
    this.x += this.vx * dt;
    this.d += this.vd * dt;
    // Safety bounds only at the banks; soft steering does the usual work.
    this.x = clamp(this.x, centerX(this.d) - 0.96 * halfW(this.d), centerX(this.d) + 0.96 * halfW(this.d));
    this.vx = (this.x - previousX) / dt;
    this.ax = this.ad = 0;
    this.altitude = 0.5 + 0.5 * Math.sin(this.ph * 0.61 + this.drift * 2);
    this.flap += dt * (this.glide > 0 ? 2.5 : 14 + Math.sin(this.ph) * 4);
    const target = Math.atan2(this.vx, this.vd);
    this.rotation += Math.atan2(Math.sin(target - this.rotation), Math.cos(target - this.rotation)) *
      (1 - Math.exp(-dt / 0.15));
  }
}

export class Rock {
  constructor({ d, x, r, seed }) {
    this.d = d; this.x = x; this.r = r; this.seed = seed;
    this.hit = false;
    // close-pass bookkeeping (extras.js)
    this.minGap = Infinity; this.grazed = false;
  }
}

export class Whirl {
  constructor({ d, x, r, a }) {
    this.d = d; this.x = x; this.r = r; this.a = a;
  }
}

export class LotusFlower {
  constructor({ d, x, a }) {
    this.d = d; this.x = x; this.a = a;
    this.taken = false;
  }
}

export class DragonflyEnt {
  constructor({ d, x, t }) {
    this.d = d; this.x = x; this.t = t;
    this.reach = false;
    this.caught = false;
    // true visible/catch position including tiny hover jitter
    this.cx = x; this.cd = d;
    this.rotation = 0; this.hoverWait = 0.6 + (t % 0.8); this.dashAge = -1;
    this.targetX = 0; this.targetD = 0;
  }

  fly(dt) {
    if (dt <= 0) return;
    this.t += dt;
    if (this.dashAge < 0) {
      this.hoverWait -= dt;
      this.cx = this.x + Math.sin(this.t * 19) * 1.3;
      this.cd = this.d + Math.cos(this.t * 23) * 1.3;
      if (this.hoverWait > 0) return;
      const angle = this.t * 2.399 + this.x * 0.031;
      const length = 40 + 50 * (0.5 + 0.5 * Math.sin(this.t * 3.7));
      this.targetD = this.d + Math.sin(angle) * length;
      this.targetX = this.x + Math.cos(angle) * length;
      const left = centerX(this.targetD) - halfW(this.targetD) * 0.9;
      const right = centerX(this.targetD) + halfW(this.targetD) * 0.9;
      // Reflect a bank-bound dart inward, preserving its 40–90 unit length.
      if (this.targetX < left || this.targetX > right) {
        this.targetX = this.x + (this.x > centerX(this.targetD) ? -1 : 1) *
          Math.abs(Math.cos(angle)) * length;
      }
      this.targetX = clamp(this.targetX, left, right);
      this.rotation = Math.atan2(this.targetX - this.x, this.targetD - this.d);
      this.dashAge = 0;
    }
    this.dashAge += dt;
    const fraction = clamp(this.dashAge / 0.25, 0, 1);
    this.cx = this.x + (this.targetX - this.x) * fraction;
    this.cd = this.d + (this.targetD - this.d) * fraction;
    if (fraction >= 1) {
      this.x = this.targetX;
      this.d = this.targetD;
      this.dashAge = -1;
      this.hoverWait = 0.6 + 0.8 * (0.5 + 0.5 * Math.sin(this.t * 5.1));
    }
  }
}

export class Koi {
  constructor({ d, x, ph, sp, off }) {
    this.d = d; this.x = x; this.ph = ph; this.sp = sp; this.off = off;
  }
}

export class Particle {
  constructor({ x, d, vx, vd, life, max, col, r, glow = false, foam = false }) {
    this.x = x; this.d = d; this.vx = vx; this.vd = vd; this.life = life; this.max = max; this.r = r;
    this.col = col;
    this.glow = glow;
    this.foam = foam;
  }
}

export class RippleRing {
  constructor({ x, d, r, max, life }) {
    this.x = x; this.d = d; this.r = r; this.max = max; this.life = life;
  }
}

export class NetState {
  constructor() {
    this.active = false;
    this.t = 0;
    this.cd = 0;
    this.hits = 0;
  }
}

/* ============================================================
   events / phase
   ============================================================ */

export class GameEvents {
  constructor() {
    this.onCatch = null; // normal butterfly caught
    this.onZenCatch = null; // zen butterfly caught
    this.onLotus = null;
    this.onShieldGain = null; // dragonfly caught
    this.onShieldUse = null; // shield absorbed a rock
    this.onSwing = null; // net swung
    this.onDeath = null;
    this.onStillness = null; // stillness activated
    this.onScrape = null; // (on: bool) bank scraping started/stopped
    this.onQuote = null; // (text, omen) zen oracle quote to show in banner
    this.onToast = null; // (text) short toast text
    this.onCrash = null;
    this.onPassBest = null;
    this.onWeather = null; // (kind: WeatherKind int)
    this.onArrive = null;
    // 3D additions
    this.onCatchAt = null; // (x, d, kind: 'butterfly'|'zen'|'dragonfly'|'lotus', base, combo)
    this.onRockHit = null; // (rock, shielded)
    // gameplay extras (extras.js)
    this.onWisp = null; // (wisp, got, total) a spirit light gathered
    this.onWispChain = null; // (total, lastWisp) every light of a chain gathered
    this.onNearMiss = null; // (rock, gap)
    this.onMultiCatch = null; // (hits, bonus)
    this.onLeap = null; // (leaper) a koi is about to jump
    this.onLeapLand = null; // (leaper) it fell back uncaught
    this.onKoiCatch = null; // (leaper)
    this.onBell = null; // (slot, d) a bridge bell was rung
    this.onRapids = null; // (on)
    this.onIntention = null; // (index, intention) fulfilled
    this.onIntentionProgress = null; // (index, intention)
    this.onIntentionsComplete = null; // (round)
    this.onIntentionsDealt = null; // (intentions, round)
  }
}

export const GamePhase = Object.freeze({ title: 'title', play: 'play', dead: 'dead', arrived: 'arrived' });

export const Omen = Object.freeze({
  pure: 'pure', left: 'left', right: 'right', rocks: 'rocks', narrow: 'narrow', whirl: 'whirl',
});

const kHues = Object.freeze([
  Object.freeze([255, 150, 170]),
  Object.freeze([150, 190, 255]),
  Object.freeze([255, 200, 120]),
  Object.freeze([200, 160, 255]),
  Object.freeze([160, 230, 200]),
  Object.freeze([255, 170, 120]),
]);
const kZenCol = Object.freeze([255, 216, 120]);

/* ============================================================
   the game
   ============================================================ */

export class SerenityGame {
  static _bankMargin = 17.0;

  /** @param {{seed?: number}} [opts] optional seed for the visual/endless RNG (3D addition). */
  constructor({ seed = null } = {}) {
    this.phase = GamePhase.title;
    this.mode = GameMode.endless;
    this.level = null;
    this.journey = new JourneyProgress();
    this.weather = new WeatherState();
    this.bestDistance = 0;
    this.passedBest = false;
    this.sinking = false;
    this.sinkT = 0;
    this.crashX = 0; this.crashD = 0; this.crackSeed = 0;
    this._crashSide = 1;
    this.spiritFading = false;
    this.spiritT = 0;
    this._sinkSpeed = 0; this._sinkVx = 0;
    this._weatherSchedule = new EndlessWeatherSchedule();
    this._weatherIndex = 0;
    this._dockTime = 0; this._dockStartD = 0; this._dockStartSpeed = 0;
    this._dockStartX = 0; this._dockStartHeading = 0; this._dockDuration = 2.5;
    this._arrivalSent = false;
    this.butterfliesSpawned = 0;
    this.events = new GameEvents();
    this.journeyWhispers = [];

    // Lane steering; steer is controller output only.
    this.lane = 0;
    this.laneHeld = false;
    this.laneMarkerA = 0;
    this.steer = 0; // -1..1
    this._swingQueue = 0;
    this.throttle = 0; // 1 = fast current, -1 = hold back, 0 = drift

    this._visualRnd = new Rng(seed);
    // Shift the day cycle without advancing distance or difficulty.
    this._phaseStart = 0;
    this.worldRnd = new Rng();
    this._spawningWorld = false;

    /** Sim units of river visible ahead of the boat (old `_h / worldScale`). */
    this.viewAhead = 1170;
    /** The world is generated up to `boat.d + genAhead`. */
    this.genAhead = 5200;

    /** Horizontal camera position (world units). Kept for compatibility. */
    this.camX = centerX(0);

    // state -------------------------------------------------------------
    this.t = 0; // global time
    this.timeScale = 1;
    this.shake = 0;
    this.boat = new Boat();

    this._score = 0;
    this._scorePeak = 0;
    this.bestScore = 0;
    this._combo = 1;
    this.comboTimer = 0;
    this._caught = 0;
    this._serenity = 0;
    this._stillness = 0;
    this._shield = false;
    this._elapsed = 0;

    this.butterflies = [];
    this.rocks = [];
    this.whirls = [];
    this.lotuses = [];
    this.dragonflies = [];
    this.koi = [];
    this.particles = [];
    this.ripples = [];
    this.polish = new PolishEffects();
    /** Spirit lights, leaping koi, swift water, bells, intentions. */
    this.extras = new Extras();

    this.genUpTo = 0;
    this.nextButterfly = 0;
    this.net = new NetState();

    this.pal = new BlendedPalette();

    this._deathTitle = 'The River Keeps You';
    this._deathQuote = '\u201cThe stream does not mourn the leaf it carries away.\u201d';
    this._deathCause = 'rock';

    blendPalette(0, this.pal);
  }

  get crashSide() { return this._crashSide; }

  laneLimit(d) { return halfW(d) - SerenityGame._bankMargin - 4; }
  get boatLaneOffset() { return this.boat.x - centerX(this.boat.d); }
  get stillnessReady() {
    return this.phase === GamePhase.play && !this.sinking && !this.spiritFading &&
      this._serenity >= 1 && this._stillness <= 0;
  }

  /** Touch mode: shift the lane by dx world units, clamped to the banks. */
  moveLane(dxWorld) {
    if (this.phase !== GamePhase.play || this.sinking || this.spiritFading) return;
    const lim = this.laneLimit(this.boat.d);
    this.lane = clamp(this.lane + dxWorld, -lim, lim);
  }

  /** Tilt mode: u in -1..1 sets the lane's lateral velocity. */
  steerLaneVelocity(u, dt) {
    if (this.phase !== GamePhase.play || this.sinking || this.spiritFading) return;
    this.lane += u * 185.0 * dt;
    const bo = this.boatLaneOffset;
    // Leash only in the direction of motion, not when the phone is level.
    if (u > 0) this.lane = Math.min(this.lane, bo + 32);
    if (u < 0) this.lane = Math.max(this.lane, bo - 32);
    const lim = this.laneLimit(this.boat.d);
    this.lane = clamp(this.lane, -lim, lim);
  }

  /** Swing now, or buffer the request if the net is nearly ready. */
  requestSwing() {
    if (this.phase !== GamePhase.play || this.sinking || this.spiritFading) return;
    if (this.net.cd <= 0 && !this.net.active) {
      this.swingNet();
      return;
    }
    if (this.net.cd <= 0.22) this._swingQueue = 0.25;
  }

  // Scope wildlife construction to the seeded source without changing its
  // motion code. Ambient effects always use the visual source.
  get rnd() { return this._spawningWorld ? this.worldRnd : this._visualRnd; }
  get _generationRnd() { return this.mode === GameMode.journey ? this.worldRnd : this.rnd; }

  // readable state for shell -------------------------------------------
  get score() { return this._score; }
  get scorePeak() { return this._scorePeak; }
  get combo() { return this._combo; }
  get caught() { return this._caught; }
  get serenity() { return this._serenity; } // 0..1
  get stillness() { return this._stillness; } // seconds remaining
  get shield() { return this._shield; }
  get distance() { return this.boat.d; } // li = distance/100
  get paletteName() { return this.pal.name; }
  get deathTitle() { return this._deathTitle; }
  get deathQuote() { return this._deathQuote; }
  get deathCause() { return this._deathCause; } // 'rock' | 'spirit'
  get elapsed() { return this._elapsed; }
  get anyInReach() {
    return this.butterflies.some((f) => !f.caught && f.reach) ||
      this.dragonflies.some((f) => !f.caught && f.reach) ||
      this.extras.leapers.some((l) => l.reach);
  }

  get journeyProgress() {
    return this.level == null ? 0 : clamp(this.boat.d / this.level.length, 0, 1);
  }
  get journeyNumber() { return this.level?.number ?? 0; }
  get par2() { return this.level?.par2 ?? 0; }
  get par3() { return this.level?.par3 ?? 0; }
  get blossoms() {
    return this.phase !== GamePhase.arrived || this.level == null ? 0
      : (this.score >= this.par3 ? 3 : (this.score >= this.par2 ? 2 : 1));
  }

  toTitle() {
    this.mode = GameMode.endless;
    this.level = null;
    this._phaseStart = 0;
    setRiverParams({});
    this._resetRun();
    this.phase = GamePhase.title;
    this._blendPalette();
  }

  _blendPalette() {
    const l = this.level;
    blendPalette(this.boat.d + this._phaseStart * kPhaseLen, this.pal,
      this.mode === GameMode.journey && l != null ? lerp(l.phaseStart, l.phaseEnd, this.journeyProgress) : null);
  }

  /* ---------- start / death ---------- */
  start({ weatherSeed = null, dOffset = 0, phaseStart = 0 } = {}) {
    this.mode = GameMode.endless;
    this.level = null;
    this._phaseStart = phaseStart;
    setRiverParams({ dOffset });
    this._resetRun({ weatherSeed });
    this._blendPalette();
  }

  startJourney(l) {
    this.mode = GameMode.journey;
    this.level = l;
    this.worldRnd = new Rng(l.riverSeed);
    setRiverParams({
      curveScale: l.curveScale, widthScale: l.widthScale,
      dOffset: l.riverSeed * 37.0, widenFrom: l.length - 200,
    });
    this._resetRun();
    this._blendPalette();
    const first = l.weatherPlan[0];
    this._beginWeather(first.kind, first.intensity);
  }

  _resetRun({ weatherSeed = null } = {}) {
    if (this.boat.scraping) {
      this.boat.scraping = false;
      this.events.onScrape?.(false);
    }
    this.journey = new JourneyProgress();
    this.weather.reset({ seed: this.level?.riverSeed ?? 1 });
    this.sinking = this.spiritFading = this.passedBest = false;
    this.sinkT = this.spiritT = 0;
    this.crashX = this.crashD = this.crackSeed = 0;
    this._crashSide = 1;
    this._sinkSpeed = this._sinkVx = 0;
    this.shake = 0;
    this._weatherIndex = 0;
    this._weatherSchedule.reset({
      seed: weatherSeed ?? this.level?.riverSeed ?? this._visualRnd.nextInt(0x7fffffff),
    });
    this.throttle = 0;
    this._dockTime = this._dockStartD = this._dockStartSpeed = 0;
    this._dockStartX = this._dockStartHeading = 0;
    this._dockDuration = 2.5;
    this._arrivalSent = false;
    this.butterfliesSpawned = 0;
    this.journeyWhispers.length = 0;
    this.phase = GamePhase.play;
    this.boat = new Boat();
    this.boat.x = centerX(0);
    this.lane = 0;
    this.laneHeld = false;
    this.laneMarkerA = 0;
    this.steer = 0;
    this._swingQueue = 0;
    this.camX = centerX(0);
    this._score = 50;
    this._scorePeak = 50;
    this._combo = 1;
    this.comboTimer = 0;
    this._caught = 0;
    this._serenity = 0;
    this._stillness = 0;
    this._shield = false;
    this.timeScale = 1;
    this.t = 0;
    this._elapsed = 0;
    this._deathTitle = 'The River Keeps You';
    this._deathQuote = '\u201cThe stream does not mourn the leaf it carries away.\u201d';
    this._deathCause = 'rock';
    this.butterflies.length = 0;
    this.rocks.length = 0;
    this.whirls.length = 0;
    this.lotuses.length = 0;
    this.dragonflies.length = 0;
    this.koi.length = 0;
    this.particles.length = 0;
    this.ripples.length = 0;
    this.polish.reset();
    this.genUpTo = 0;
    this.nextButterfly = 1;
    const net = this.net;
    net.active = false;
    net.t = 0;
    net.cd = 0;
    net.hits = 0;
    this.extras.reset(this, this.level?.riverSeed ?? this._visualRnd.nextInt(0x7fffffff));
  }

  _beginWeather(kind, intensity) {
    if (isEventfulWeather(kind)) intensity = Math.min(0.7, intensity);
    if (this.weather.begin(kind, { intensity, night: this.pal.night >= 0.5 })) {
      this.events.onWeather?.(this.weather.targetKind);
    }
  }

  _updateWeather(dt) {
    const l = this.level;
    if (this.mode === GameMode.journey && l != null) {
      while (this._weatherIndex + 1 < l.weatherPlan.length &&
          this.journeyProgress + 1e-12 >= l.weatherPlan[this._weatherIndex + 1].at) {
        const entry = l.weatherPlan[++this._weatherIndex];
        this._beginWeather(entry.kind, entry.intensity);
      }
    } else {
      this._weatherSchedule.update(dt, (k, i) => this._beginWeather(k, i));
    }
    if (this.weather.targetKind === WeatherKind.sunny && this.pal.night >= 0.5) {
      this._beginWeather(WeatherKind.clear, 1);
    }
    this.weather.update(dt);
  }

  _checkBestDistance() {
    if (this.mode === GameMode.endless && this.bestDistance > 0 && !this.passedBest &&
        this.boat.d > this.bestDistance) {
      this.passedBest = true;
      this.events.onPassBest?.();
    }
  }

  _stopInput() {
    this.net.active = false;
    this._swingQueue = 0;
    this.steer = 0;
    this.laneHeld = false;
    this.throttle = 0;
    if (this.boat.scraping) this.events.onScrape?.(false);
    this.boat.scraping = false;
    this._sinkSpeed = this.boat.speed;
    this._sinkVx = this.boat.vx;
  }

  _beginSink(rock) {
    this.sinking = true;
    this.sinkT = 0;
    this.crashX = rock.x;
    this.crashD = rock.d;
    this.crackSeed = rock.seed;
    this._crashSide = rock.x < this.boat.x ? -1 : 1;
    this._stopInput();
    this.shake = 16;
    this._burst(this.boat.x, this.boat.d, this.pal.hi, 36, 140);
    this._ripple(this.boat.x, this.boat.d, 14, true);
    this.events.onRockHit?.(rock, false);
    this.events.onCrash?.();
  }

  _beginSpiritFade() {
    this.spiritFading = true;
    this.spiritT = 0;
    this._stopInput();
  }

  _updateDying(dt, activeDt) {
    const b = this.boat;
    if (this.sinking) {
      this.sinkT = Math.min(1.0, this.sinkT + activeDt / 2.4);
    } else {
      this.spiritT = Math.min(1.0, this.spiritT + activeDt / 1.2);
    }
    const age = this.sinking ? this.sinkT * 2.4 : this.spiritT * 1.2;
    const slowdown = Math.max(0.0, 1 - age / (this.sinking ? 0.6 : 1.2));
    b.speed = this._sinkSpeed * slowdown * slowdown;
    b.vx = this._sinkVx * slowdown * slowdown;
    b.d += b.speed * dt;
    b.x += b.vx * dt;
    this._checkBestDistance();
    b.rock = Math.sin(this.t * 2.1) * 0.025;
    const weather = this.weather;
    for (const f of this.butterflies) {
      f.reach = false;
      f.fly(dt);
      if (weather.rain > 0) f.altitude *= 1 - 0.65 * weather.rain;
      f.x = clamp(f.x + weather.windX * 35 * dt,
        centerX(f.d) - 0.96 * halfW(f.d), centerX(f.d) + 0.96 * halfW(f.d));
    }
    for (const df of this.dragonflies) { df.reach = false; df.fly(dt); }
    this._blendPalette();
    this.camX += (0.65 * centerX(b.d + 180) + 0.35 * b.x - this.camX) * Math.min(1.0, dt * 2.5);
    this._updateAmbient(dt);
    this._updateParticles(dt);
    this.polish.update(this, dt, dt);
    if ((this.sinking && this.sinkT >= 1 - 1e-10) || (this.spiritFading && this.spiritT >= 1 - 1e-10)) {
      if (this.sinking) this.sinkT = 1;
      if (this.spiritFading) this.spiritT = 1;
      this._die(this.sinking ? 'rock' : 'spirit');
    }
  }

  _die(cause) {
    if (this.phase !== GamePhase.play) return;
    this.phase = GamePhase.dead;
    this.shake = 0;
    if (this.boat.scraping) {
      this.boat.scraping = false;
      this.events.onScrape?.(false);
    }
    const list = cause === 'rock' ? DEATH_ROCK : DEATH_SPIRIT;
    this._deathCause = cause;
    this._deathTitle = cause === 'rock' ? 'The Stone Was Patient' : 'The Spirit Drifted Away';
    this._deathQuote = list[this.rnd.nextInt(list.length)];
    this.bestScore = Math.max(this.bestScore, Math.floor(this._scorePeak));
    this.events.onDeath?.();
  }

  /* ---------- world generation ---------- */
  _ensureWorld(upTo) {
    const l = this.mode === GameMode.journey ? this.level : null;
    if (l != null) upTo = Math.min(upTo, l.length);
    while (this.genUpTo < upTo) {
      const d0 = this.genUpTo;
      this.genUpTo += 400;
      if (d0 < 900) continue; // gentle start
      // Each band has its own seed: speed and visual RNG cannot change layout.
      const random = l == null ? this.rnd : new Rng(l.riverSeed ^ (d0 | 0));
      const diff = l?.difficulty ?? Math.min(1.0, d0 / 22000);
      const safe = (d) => l != null && d >= l.length - 500;
      // rocks
      const rawN = 1 + Math.floor(random.nextDouble() * (1.8 + diff * 2.2));
      const density = l?.rockDensity ?? 1.0;
      const scaled = rawN * density;
      let n = l == null || density === 1 ? rawN
        : Math.floor(scaled) + (random.nextDouble() < scaled % 1 ? 1 : 0);
      // A breather is never an empty river. The first hazard band is well
      // beyond the gentle start and before the first bridge.
      if (l != null && d0 === 1200) n = Math.max(1, n);
      for (let i = 0; i < n; i++) {
        const d = d0 + random.nextDouble() * 400;
        if (nearBridge(d) || safe(d)) continue;
        const h = halfW(d);
        this.rocks.push(new Rock({
          d,
          x: centerX(d) + (random.nextDouble() * 1.5 - 0.75) * h,
          r: 16 + random.nextDouble() * 16 + diff * 5,
          seed: random.nextDouble() * 100,
        }));
      }
      // whirlpool
      if ((d0 > 3500 || (l?.whirlRate ?? 1) > 1) &&
          random.nextDouble() < (0.13 + diff * 0.1) * (l?.whirlRate ?? 1)) {
        const d = d0 + random.nextDouble() * 400;
        if (!nearBridge(d) && !safe(d)) {
          this.whirls.push(new Whirl({
            d,
            x: centerX(d) + (random.nextDouble() * 1.0 - 0.5) * halfW(d),
            r: 62,
            a: random.nextDouble() * 7,
          }));
        }
      }
      // lotus
      if (random.nextDouble() < 0.22 * (l?.lotusRate ?? 1)) {
        const d = d0 + random.nextDouble() * 400;
        this.lotuses.push(new LotusFlower({
          d,
          x: centerX(d) + (random.nextDouble() * 1.3 - 0.65) * halfW(d),
          a: random.nextDouble() * 7,
        }));
      }
      // dragonfly
      if (d0 > 2200 && random.nextDouble() < 0.10 * (l?.dragonflyRate ?? 1)) {
        const d = d0 + random.nextDouble() * 400;
        this.dragonflies.push(new DragonflyEnt({ d, x: centerX(d), t: random.nextDouble() * 9 }));
      }
      // koi shoal (ambient)
      if (random.nextDouble() < 0.3) {
        const d = d0 + random.nextDouble() * 400;
        for (let i = 0; i < 3; i++) {
          this.koi.push(new Koi({
            d: d + i * 26,
            x: centerX(d) + (random.nextDouble() * 0.8 - 0.4) * halfW(d),
            ph: random.nextDouble() * 7,
            sp: 18 + random.nextDouble() * 14,
            off: random.nextDouble() * 60 - 30,
          }));
        }
      }
      this.extras.generateBand(this, d0, l);
    }
  }

  _spawnButterfly() {
    const b = this.boat;
    const rnd = this.rnd;
    const d = b.d + this.viewAhead * 0.78 + rnd.nextDouble() * 260;
    const h = halfW(d);
    const zen = rnd.nextDouble() < 0.22;
    // Dart evaluates named arguments in source order; keep the draw order.
    const x = centerX(d) + (rnd.nextDouble() * 1.6 - 0.8) * h;
    const ph = rnd.nextDouble() * 9;
    const flap = rnd.nextDouble() * 9;
    const col = zen ? kZenCol : kHues[rnd.nextInt(kHues.length)];
    const size = zen ? 13 : 9 + rnd.nextDouble() * 4;
    const drift = rnd.nextDouble() * 2 - 1;
    const heading = rnd.nextDouble() * Math.PI * 2;
    const speed = zen ? 14 + rnd.nextDouble() * 12 : 18 + rnd.nextDouble() * 20;
    this.butterflies.push(new Butterfly({ d, x, ph, flap, zen, col, size, drift, heading, speed }));
  }

  /* ---------- zen oracle : pick a quote that reads the river ahead ------ */
  zenOracle() {
    const d = this.boat.d;
    const rnd = this.rnd;
    const pick = (list) => list[rnd.nextInt(list.length)];
    // whirlpool ahead?
    if (this.whirls.some((w) => w.d > d + 300 && w.d < d + 1900)) {
      return { text: pick(QUOTES_WHIRL), omen: Omen.whirl };
    }
    // rock field?
    let rocksAhead = 0;
    for (const r of this.rocks) if (r.d > d + 250 && r.d < d + 1700) rocksAhead++;
    if (rocksAhead >= 4) {
      return { text: pick(QUOTES_ROCKS), omen: Omen.rocks };
    }
    // narrows?
    let minH = 999;
    for (let q = d + 300; q < d + 2000; q += 100) minH = Math.min(minH, halfW(q));
    if (minH < 118) {
      return { text: pick(QUOTES_NARROW), omen: Omen.narrow };
    }
    // turn?
    const dx = centerX(d + 1500) - centerX(d + 300);
    if (dx < -85) return { text: pick(QUOTES_LEFT), omen: Omen.left };
    if (dx > 85) return { text: pick(QUOTES_RIGHT), omen: Omen.right };
    return { text: pick(QUOTES_PURE), omen: Omen.pure };
  }

  /* ---------- net ---------- */
  swingNet() {
    if (this.phase !== GamePhase.play || this.sinking || this.spiritFading) return;
    const net = this.net;
    if (net.cd > 0 || net.active) return;
    net.active = true;
    net.t = 0;
    net.cd = 0.55;
    net.hits = 0;
    this.events.onSwing?.();
  }

  /** Sweeping catch circle in front of the boat (world units). */
  netZone() {
    const b = this.boat;
    const t = this.net.t; // 0..1
    const ang = (-1.0 + t * 2.0) * 1.15; // sweep left->right
    const dist = 58 + Math.sin(t * Math.PI) * 18;
    return {
      x: b.x + Math.sin(ang + b.heading) * dist * 0.9,
      d: b.d + Math.cos(ang * 0.6) * dist,
      r: 46.0,
    };
  }

  tryStillness() {
    if (this.phase !== GamePhase.play || this.sinking || this.spiritFading) return false;
    if (this._serenity >= 1 && this._stillness <= 0) {
      this._serenity = 0;
      this._stillness = 6.5;
      if (this.mode === GameMode.journey) this.journey.stillnessUsed = true;
      this.events.onStillness?.();
      this.events.onToast?.('s t i l l n e s s');
      return true;
    }
    return false;
  }

  /* ---------- particles ---------- */
  _burst(x, d, col, n = 14, spd = 70) {
    const rnd = this.rnd;
    for (let i = 0; i < n; i++) {
      const a = rnd.nextDouble() * Math.PI * 2;
      const v = spd * (0.3 + rnd.nextDouble() * 0.9);
      this.particles.push(new Particle({
        x, d,
        vx: Math.cos(a) * v,
        vd: Math.sin(a) * v,
        life: 0.6 + rnd.nextDouble() * 0.7,
        max: 1.1,
        col,
        r: 1.5 + rnd.nextDouble() * 2.5,
        glow: true,
      }));
    }
  }

  _ripple(x, d, r0 = 8, big = false) {
    this.ripples.push(new RippleRing({ x, d, r: r0, max: big ? 90 : 46, life: 1 }));
  }

  _spawnWorldButterfly() {
    this._spawningWorld = this.mode === GameMode.journey;
    try {
      this._spawnButterfly();
      this.butterfliesSpawned++;
      // Seeded golden wildlife without changing endless spawn draws.
      if (this.mode === GameMode.journey && this.level.zenChance !== 0.22) {
        const f = this.butterflies[this.butterflies.length - 1];
        const wr = this.worldRnd;
        const zen = wr.nextDouble() < this.level.zenChance;
        f.zen = zen;
        f.col = zen ? kZenCol : kHues[wr.nextInt(kHues.length)];
        f.size = zen ? 13 : 9 + wr.nextDouble() * 4;
        f.speed = zen ? 14 + wr.nextDouble() * 12 : 18 + wr.nextDouble() * 20;
      }
    } finally {
      this._spawningWorld = false;
    }
  }

  _beginArrival() {
    const l = this.level;
    const b = this.boat;
    this._scorePeak = Math.max(this._scorePeak, this._score);
    const offset = b.x - centerX(b.d);
    if (Math.abs(offset) > halfW(b.d) - SerenityGame._bankMargin) this.journey.banksTouched = true;
    this.phase = GamePhase.arrived;
    const landing = new LandingGeometry(l.length);
    this._dockStartD = clamp(b.d, l.length, landing.dockD);
    this._dockStartSpeed = b.speed;
    this._dockStartX = b.x;
    this._dockStartHeading = b.heading;
    this._dockDuration = Math.max(2.5,
      2 * (landing.dockD - this._dockStartD) / Math.max(1.0, this._dockStartSpeed));

    this.net.active = false;
    this.steer = 0;
    if (b.scraping) this.events.onScrape?.(false);
    b.scraping = false;
    this._burst(b.x, b.d, [255, 210, 225], 28, 65);
    for (let i = 0; i < 3; i++) {
      this.ripples.push(new RippleRing({ x: b.x, d: b.d, r: 8 + i * 9, max: 100 + i * 20, life: 1 + i * 0.2 }));
    }
  }

  _landingCameraTarget(desired) {
    const l = this.level;
    if (this.mode !== GameMode.journey || l == null) return desired;
    const approach = clamp((this.boat.d - (l.length - 800)) / 600, 0, 1);
    const landing = new LandingGeometry(l.length);
    const rightmost = landing.bankX + 138;
    const target = Math.max(desired, rightmost - kViewW / 2 + 24);
    return lerp(desired, target, approach * approach * (3 - 2 * approach));
  }

  _updateDocking(dt, activeDt) {
    this.weather.update(activeDt);
    const b = this.boat;
    const landing = new LandingGeometry(this.level.length);
    if (!this._arrivalSent) {
      this._dockTime = Math.min(this._dockDuration, this._dockTime + dt);
      const u = this._dockTime / this._dockDuration;
      const remaining = landing.dockD - this._dockStartD;
      const exponent = remaining > 0
        ? Math.max(2.0, this._dockStartSpeed * this._dockDuration / remaining) : 2.0;
      // Both axes finish on their targets with zero velocity. No final snap.
      b.d = lerp(landing.dockD, this._dockStartD, Math.pow(1 - u, exponent));
      b.speed = remaining * exponent / this._dockDuration * Math.pow(1 - u, exponent - 1);
      const ease = u * u * u * (10 + u * (-15 + 6 * u));
      b.x = lerp(landing.dockX, this._dockStartX, 1 - ease);
      b.vx = (landing.dockX - this._dockStartX) * 30 * u * u * (1 - u) * (1 - u) / this._dockDuration;
      this.lane = b.x - centerX(b.d);
      b.heading = this._dockStartHeading * (1 - ease);
      if (this._dockTime >= this._dockDuration) {
        this._arrivalSent = true;
        this.bestScore = Math.max(this.bestScore, Math.floor(this._scorePeak));
        this.events.onArrive?.();
      }
    }
    b.rock = Math.sin(this.t * 2.1) * 0.025;
    this._blendPalette();
    const camTarget = this._landingCameraTarget(0.65 * centerX(b.d + 180) + 0.35 * b.x);
    this.camX += (camTarget - this.camX) * Math.min(1.0, dt * 2.5);
    this._updateAmbient(dt);
    this._updateParticles(dt);
    this.polish.update(this, dt, dt);
  }

  /* ============================================================
     UPDATE
     ============================================================ */
  /**
   * `activeDt` is uncapped foreground time. Omit it when `dt` is already the
   * raw frame delta; callers that cap physics must pass it separately.
   * Pause/background time must not be included. Physics remains <= 50ms.
   */
  update(dt, activeDt = null) {
    const activeStep = activeDt ?? dt;
    if (!Number.isFinite(dt) || !Number.isFinite(activeStep) || dt <= 0 || activeStep <= 0) return;
    dt = Math.min(0.05, dt);
    this.t += dt;
    // screen shake decays in every phase (otherwise death shakes forever)
    this.shake *= Math.pow(0.001, dt);
    if (this.shake < 0.05) this.shake = 0;
    if (this.phase === GamePhase.arrived) {
      this._updateDocking(dt, activeStep);
      return;
    }
    if (this.phase !== GamePhase.play) {
      this._blendPalette();
      this.camX += (centerX(this.boat.d + 180) - this.camX) * Math.min(1.0, dt * 2.5);
      this._updateAmbient(dt);
      this.polish.update(this, dt, dt);
      return;
    }
    const terminalStep = this.sinking ? Math.min(activeStep, (1 - this.sinkT) * 2.4)
      : (this.spiritFading ? Math.min(activeStep, (1 - this.spiritT) * 1.2) : activeStep);
    this._elapsed += terminalStep;
    this._blendPalette();
    this._updateWeather(terminalStep);
    if (this.sinking || this.spiritFading) {
      this._updateDying(dt, terminalStep);
      return;
    }

    const weather = this.weather;
    const events = this.events;
    const net = this.net;
    const ts = this._stillness > 0 ? 0.38 : 1.0;
    this.timeScale += (ts - this.timeScale) * Math.min(1.0, dt * 5);
    const wdt = dt * this.timeScale; // world dt (slowed in stillness)
    if (this._stillness > 0) this._stillness -= dt;

    const b = this.boat;
    this._ensureWorld(b.d + this.genAhead);

    /* --- boat control --- */
    const accel = 1150.0 * (1 - 0.15 * weather.rain) * (1 - 0.2 * weather.waves);
    const lam = 6.3226;
    const cl0 = centerX(b.d);
    const lim = this.laneLimit(b.d);
    this.lane = clamp(this.lane, -lim, lim);
    const tx = cl0 + this.lane;
    const drift = centerSlope(b.d) * b.speed * 0.55;
    const tvel = centerSlope(b.d) * b.speed;
    const e = tx - b.x;
    const vDes = clamp(e * 5.0 + tvel, -175.0, 175.0);
    const vWant = vDes - drift;
    const st = clamp((lam * vWant + (vWant - b.vx) * 8.0) / accel, -1.0, 1.0);
    this.steer = st;
    b.vx += st * accel * wdt;
    b.vx *= Math.pow(0.0018, wdt);
    const targetSpeed = this.throttle > 0 ? 265.0 : (this.throttle < 0 ? 70.0 : 155.0);
    const diffBoost = this.mode === GameMode.journey ? this.level.difficulty * 45
      : Math.min(45.0, b.d / 600);
    const currentSpeed = (targetSpeed + diffBoost) * (1 + 0.15 * weather.rain) *
      (1 + 0.08 * weather.waves * Math.sin(this.t * 2.4)) *
      (1 + (kRapidSpeed - 1) * this.extras.rapidAt(b.d));
    b.speed += (currentSpeed - b.speed) * Math.min(1.0, wdt * 1.6);
    b.heading += (st * 0.34 - b.heading) * Math.min(1.0, wdt * 6);
    b.rock = Math.sin(this.t * 2.1) * (0.04 + 0.06 * weather.waves) + b.heading * 0.4;

    // river current nudges along the bend
    b.x += centerSlope(b.d) * b.speed * wdt * 0.55;
    // whirlpool pull
    for (const w of this.whirls) {
      const dd = w.d - b.d, dx = w.x - b.x;
      const dist = Math.sqrt(dd * dd + dx * dx);
      if (dist < 240 && dist > 0.0001) {
        const f = (1 - dist / 240) * 130;
        b.x += (dx / dist) * f * wdt;
        b.d += (dd / dist) * f * wdt * 0.4;
        if (dist < 34) {
          if (this.mode === GameMode.journey) this.journey.whirlEyeEntered = true;
          this._score -= 9 * wdt;
          this.shake = Math.max(this.shake, 2);
        }
      }
    }
    b.x += (b.vx + 55 * weather.windX + 25 * weather.waves * Math.sin(this.t * 3.1)) * wdt;
    b.d += b.speed * wdt;
    this._checkBestDistance();
    if (this.mode === GameMode.journey && b.d >= this.level.length) {
      this._beginArrival();
      return;
    }

    const want = this.laneHeld ? 1.0
      : (Math.abs(centerX(b.d) + this.lane - b.x) > 14 ? 0.55 : 0.0);
    this.laneMarkerA += (want - this.laneMarkerA) * Math.min(1.0, dt * 8);

    // camera tracks the river ahead, biased toward the boat
    const camTarget = this._landingCameraTarget(0.65 * centerX(b.d + 180) + 0.35 * b.x);
    this.camX += (camTarget - this.camX) * Math.min(1.0, dt * 2.5);

    /* --- banks --- */
    const margin = SerenityGame._bankMargin;
    const cl = centerX(b.d), hw = halfW(b.d);
    const left = cl - hw + margin, right = cl + hw - margin;
    let scraping = false;
    if (b.x < left) {
      b.x = left;
      b.vx = Math.max(b.vx, 0);
      scraping = true;
    }
    if (b.x > right) {
      b.x = right;
      b.vx = Math.min(b.vx, 0);
      scraping = true;
    }
    if (scraping) {
      if (this.mode === GameMode.journey) this.journey.banksTouched = true;
      b.speed = Math.min(b.speed, 70);
      this._score -= 11 * wdt;
      this.shake = Math.max(this.shake, 1.6);
      const rnd = this.rnd;
      if (rnd.nextDouble() < wdt * 22) {
        const px = b.x + (b.x < cl ? -14 : 14);
        const pd = b.d - 10 + rnd.nextDouble() * 30;
        const pvx = (b.x < cl ? -1 : 1) * 40 * rnd.nextDouble();
        this.particles.push(new Particle({
          x: px, d: pd, vx: pvx, vd: -30, life: 0.5, max: 0.5, col: [230, 225, 205], r: 2,
        }));
      }
    }
    if (scraping !== b.scraping) {
      events.onScrape?.(scraping);
      b.scraping = scraping;
    }
    if (this._score <= 0) {
      this._score = 0;
      this._beginSpiritFade();
      return;
    }
    this._scorePeak = Math.max(this._scorePeak, this._score);

    /* --- rocks --- */
    for (const r of this.rocks) {
      if (r.d < b.d - 300 || r.d > b.d + 400) continue;
      const dd = r.d - b.d, dx = r.x - b.x;
      const dist = Math.sqrt(dd * dd + dx * dx);
      if (dist < r.r + 14) {
        if (this._shield) {
          this._shield = false;
          r.hit = true;
          this._burst(r.x, r.d, [180, 230, 255], 26, 130);
          this._ripple(r.x, r.d, 10, true);
          events.onRockHit?.(r, true);
          events.onShieldUse?.();
          this.shake = 9;
          events.onToast?.('the dragonfly\u2019s gift is spent');
          // gently push off
          const a = Math.atan2(b.x - r.x, b.d - r.d);
          b.vx += Math.sin(a) * 220;
          b.speed = 60;
        } else {
          this._beginSink(r);
          return;
        }
      }
    }
    removeWhere(this.rocks, (r) => r.hit || r.d <= b.d - this.viewAhead);

    /* --- net & butterflies --- */
    if (net.cd > 0) net.cd -= dt;
    if (net.active) {
      net.t += dt / 0.34;
      if (net.t >= 1) {
        net.active = false;
        if (net.hits === 0) this._combo = 1;
        else this.extras.onSwingEnd(this, net.hits);
      }
    }
    if (this._swingQueue > 0) {
      this._swingQueue -= dt;
      if (net.cd <= 0 && !net.active) {
        this._swingQueue = 0;
        this.swingNet();
      }
    }
    this.nextButterfly -= wdt * (1 + 0.25 * weather.sun - 0.4 * weather.rain);
    if (this.nextButterfly <= 0) {
      this._spawnWorldButterfly();
      this.nextButterfly = 0.9 + this._generationRnd.nextDouble() * 1.5;
    }
    const catchCombo = this._combo;
    const nz = net.active ? this.netZone() : null;
    for (const f of this.butterflies) {
      if (f.caught) continue;
      f.fly(wdt);
      if (weather.rain > 0) f.altitude *= 1 - 0.65 * weather.rain;
      if (weather.windX !== 0) {
        f.x = clamp(f.x + weather.windX * 35 * wdt,
          centerX(f.d) - 0.96 * halfW(f.d), centerX(f.d) + 0.96 * halfW(f.d));
      }
      f.reach = inNetReach(f.x + f.ax - b.x, f.d + f.ad - b.d);
      if (nz != null) {
        const fx = f.x + f.ax, fd = f.d + f.ad;
        const ddx = fx - nz.x, ddd = fd - nz.d;
        if (Math.sqrt(ddx * ddx + ddd * ddd) < nz.r + f.size) {
          f.caught = true;
          f.reach = false;
          net.hits++;
          this._caught++;
          this.comboTimer = 5;
          const base = f.zen ? 25 : 10;
          this._score += base * this._combo;
          this.polish.catchFeedback(this, fx, fd, base, this._combo, { zen: f.zen });
          this._burst(fx, fd, f.col, f.zen ? 26 : 16, f.zen ? 120 : 80);
          this._ripple(fx, fd);
          events.onCatchAt?.(fx, fd, f.zen ? 'zen' : 'butterfly', base, this._combo);
          this.extras.onCatch(this, f.zen);
          if (f.zen) {
            this._serenity = Math.min(1.0, this._serenity + 0.34);
            events.onZenCatch?.();
            const whisper = this.zenOracle();
            this.journeyWhispers.push(whisper.text);
            events.onQuote?.(whisper.text, whisper.omen);
            if (this._serenity >= 1) {
              events.onToast?.('the lotus is full \u2014 double-tap the water');
            }
          } else {
            events.onCatch?.();
          }
          this._combo = Math.min(8, this._combo + 1);
        }
      }
    }
    if (this.comboTimer > 0) {
      this.comboTimer -= wdt;
      if (this.comboTimer <= 0) this._combo = 1;
    }
    if (this.mode === GameMode.journey) {
      let catches = 0, golden = 0;
      for (const f of this.butterflies) {
        if (!f.caught) continue;
        catches++;
        if (f.zen) golden++;
      }
      this.journey.butterflies += catches;
      this.journey.golden += golden;
      if (catches > 0) {
        this.journey.maxCombo = Math.max(this.journey.maxCombo, Math.min(8, catchCombo + catches - 1));
      }
    }
    removeWhere(this.butterflies,
      (f) => f.caught || f.d <= b.d - 300 || f.d >= b.d + this.viewAhead + 600);

    /* --- dragonflies (net-catch for shield) --- */
    for (const df of this.dragonflies) {
      if (df.caught) continue;
      df.fly(wdt);
      df.reach = inNetReach(df.cx - b.x, df.cd - b.d);
      if (nz != null) {
        const ddx = df.cx - nz.x, ddd = df.cd - nz.d;
        if (Math.sqrt(ddx * ddx + ddd * ddd) < nz.r + 14) {
          df.caught = true;
          df.reach = false;
          this._shield = true;
          this._caught++;
          this._burst(df.cx, df.cd, [160, 240, 255], 22, 110);
          events.onCatchAt?.(df.cx, df.cd, 'dragonfly', 0, 1);
          events.onShieldGain?.();
          events.onToast?.('a dragonfly shields your hull');
        }
      }
    }
    removeWhere(this.dragonflies, (d) => d.caught || d.d <= b.d - 300);

    /* --- lotuses --- */
    for (const l of this.lotuses) {
      if (l.taken) continue;
      const dd = l.d - b.d, dx = l.x - b.x;
      if (Math.sqrt(dd * dd + dx * dx) < 34) {
        l.taken = true;
        if (this.mode === GameMode.journey) this.journey.lotuses++;
        this.extras.onLotus();
        this._score += 20;
        this.polish.catchFeedback(this, l.x, l.d, 20, 1);
        this._burst(l.x, l.d, [255, 210, 225], 18, 70);
        this._ripple(l.x, l.d, 6, true);
        events.onCatchAt?.(l.x, l.d, 'lotus', 20, 1);
        events.onLotus?.();
        events.onToast?.('the lotus restores you \u00b7 +20');
      }
    }
    removeWhere(this.lotuses, (l) => l.taken || l.d <= b.d - 300);
    removeWhere(this.whirls, (w) => w.d <= b.d - 400);

    /* --- spirit lights, close passes, koi, bells, swift water --- */
    this.extras.update(this, dt, wdt, nz);

    /* --- koi --- */
    for (const k of this.koi) {
      k.ph += wdt * 2;
      k.d += k.sp * wdt * 0.3;
      k.x += Math.sin(k.ph * 0.5) * 12 * wdt;
      if (this.rnd.nextDouble() < wdt / 6) {
        this._ripple(k.x + Math.sin(k.ph) * 4, k.d + 10, 3);
      }
    }
    removeWhere(this.koi, (k) => k.d <= b.d - 400 || k.d >= b.d + this.viewAhead + 500);

    /* --- wake --- */
    const rnd = this.rnd;
    if (rnd.nextDouble() < wdt * 30 * (b.speed / 150)) {
      const x = b.x + (rnd.nextDouble() * 16 - 8);
      const d = b.d - 26 - rnd.nextDouble() * 8;
      const vx = rnd.nextDouble() * 30 - 15;
      this.particles.push(new Particle({
        x, d, vx, vd: -b.speed * 0.45, life: 0.9, max: 0.9, col: this.pal.hi,
        r: 1.2 + rnd.nextDouble() * 2.2, foam: true,
      }));
    }
    for (const w of this.whirls) w.a += 2.4 * wdt;
    this._ripplePassive(wdt);
    this._updateAmbient(dt);
    this._updateParticles(wdt);
    this.polish.update(this, dt, wdt);
    if (this.particles.length > 240) this.particles.splice(0, this.particles.length - 240);
    if (this.ripples.length > 48) this.ripples.splice(0, this.ripples.length - 48);
  }

  _ripplePassive(wdt) {
    // foam around rocks
    const rnd = this.rnd;
    const b = this.boat;
    for (const r of this.rocks) {
      if (r.d < b.d - 100 || r.d > b.d + this.viewAhead) continue;
      if (rnd.nextDouble() < wdt * 6) {
        const a = rnd.nextDouble() * Math.PI * 2;
        this.particles.push(new Particle({
          x: r.x + Math.cos(a) * (r.r + 4),
          d: r.d + Math.sin(a) * (r.r + 4),
          vx: Math.cos(a) * 18,
          vd: -34,
          life: 0.8,
          max: 0.8,
          col: [240, 240, 230],
          r: 1.6,
          foam: true,
        }));
      }
    }
  }

  _updateParticles(wdt) {
    for (const p of this.particles) {
      p.x += p.vx * wdt;
      p.d += p.vd * wdt;
      p.life -= wdt;
      p.vx *= 0.96;
    }
    removeWhere(this.particles, (p) => p.life <= 0);
    for (const r of this.ripples) {
      r.r += (r.max - r.r) * wdt * 2.4;
      r.life -= wdt * 0.9;
    }
    removeWhere(this.ripples, (r) => r.life <= 0);
  }

  /** Screen-space ambient (petals, sparkles, fireflies) lives in the 3D layer. */
  _updateAmbient(dt) {
    if (this.phase !== GamePhase.play) {
      this.laneMarkerA += (0 - this.laneMarkerA) * Math.min(1.0, dt * 8);
    }
  }
}
