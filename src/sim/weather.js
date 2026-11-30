// Weather simulation, ported 1:1 from serenity_stream/lib/game/weather.dart.
import { Rng } from './rng.js';
import { clamp } from './river.js';

export const WeatherKind = Object.freeze({ clear: 0, sunny: 1, clouds: 2, rain: 3, wind: 4, fog: 5, waves: 6 });
export const WeatherKindNames = Object.freeze(['clear', 'sunny', 'clouds', 'rain', 'wind', 'fog', 'waves']);

/** English display names (journey_conditions.dart). */
export const WeatherDisplayNames = Object.freeze(['calm sky', 'sunny', 'clouds', 'rain', 'wind', 'fog', 'waves']);

/** English weather toast strings (weather_toasts.dart). */
export const WeatherToastText = Object.freeze({
  [WeatherKind.rain]: 'rain begins to fall',
  [WeatherKind.wind]: 'the wind rises',
  [WeatherKind.fog]: 'fog settles on the river',
  [WeatherKind.waves]: 'the water grows restless',
  cleared: 'the sky clears',
});

export const isEventfulWeather = (kind) => kind >= WeatherKind.rain;

/**
 * Seeded quiet intervals separated by one short event. Independent of wildlife
 * and visual randomness, so a headless run has the same weather as play.
 */
export class EndlessWeatherSchedule {
  constructor({ seed = 1 } = {}) {
    this._random = new Rng(1);
    this._eventRemaining = 0;
    this._calmRemaining = 45;
    this._nextDuration = 0;
    this._eventful = false;
    this._introductory = true;
    this._calm = WeatherKind.clear;
    this.reset({ seed });
  }

  reset({ seed }) {
    this._random = new Rng(seed);
    this._eventful = false;
    this._calm = WeatherKind.clear;
    this._calmRemaining = 45;
    this._introductory = true;
    this._nextDuration = 24 + this._random.nextDouble() * 6;
    this._eventRemaining = 90 + this._random.nextDouble() * 30;
  }

  _scheduleEvent() {
    this._nextDuration = 40 + this._random.nextDouble() * 30;
    this._eventRemaining = Math.max(150 + this._random.nextDouble() * 120,
      3 * this._nextDuration + 4 * WeatherState.crossfadeSeconds);
  }

  /** `begin(kind, intensity)` is called on every scheduled change. */
  update(dt, begin) {
    if (!Number.isFinite(dt)) return;
    while (dt > 0) {
      const step = Math.min(dt, this._eventful ? this._eventRemaining
        : Math.min(this._eventRemaining, this._calmRemaining));
      dt -= step;
      this._eventRemaining -= step;
      if (!this._eventful) this._calmRemaining -= step;
      if (this._eventRemaining <= 1e-9) {
        if (this._eventful) {
          this._eventful = false;
          this._calm = WeatherKind.clear;
          begin(this._calm, 1);
          this._calmRemaining = 90;
          this._introductory = false;
          this._scheduleEvent();
        } else {
          this._eventful = true;
          this._eventRemaining = this._nextDuration;
          const kind = 3 + this._random.nextInt(4);
          begin(kind, this._introductory
            ? 0.55 + this._random.nextDouble() * 0.05
            : 0.45 + this._random.nextDouble() * 0.25);
        }
      } else if (!this._eventful && this._calmRemaining <= 1e-9) {
        this._calmRemaining = 90;
        this._calm = (this._calm + 1 + this._random.nextInt(2)) % 3;
        begin(this._calm, 0.65);
      }
    }
  }
}

/** One bounded simulation state; renderers and audio read the same crossfade. */
export class WeatherState {
  static crossfadeSeconds = 8;

  constructor() {
    this.kind = WeatherKind.clear;
    this._nextKind = WeatherKind.clear;
    this.sun = 0; this.clouds = 0; this.rain = 0; this.wind = 0; this.fog = 0; this.waves = 0;
    this.windX = 0; this.gustWarn = 0;
    this._from = [0, 0, 0, 0, 0, 0];
    this._target = [0, 0, 0, 0, 0, 0];
    this._amounts = [0, 0, 0, 0, 0, 0];
    this._fade = WeatherState.crossfadeSeconds;
    this._gustClock = 0; this._gustStart = 5; this._gustDuration = 3; this._gustSign = 1;
    this._random = new Rng(1);
  }

  /** The named weather being faded toward; `kind` is the visible dominant one. */
  get targetKind() { return this._nextKind; }

  /** Pause copy follows the plan, retaining an event name during clearing. */
  get displayKind() {
    if (this._nextKind !== WeatherKind.clear) return this._nextKind;
    let largest = 0.001;
    let visible = WeatherKind.clear;
    for (let i = 0; i < this._amounts.length; i++) {
      if (this._amounts[i] > largest) {
        largest = this._amounts[i];
        visible = i + 1;
      }
    }
    return visible;
  }

  /** Scheduled warning direction, independent of the current lateral force. */
  get gustDirection() { return this._gustSign; }

  reset({ seed = 1 } = {}) {
    this.kind = this._nextKind = WeatherKind.clear;
    this.sun = this.clouds = this.rain = this.wind = this.fog = this.waves = this.windX = this.gustWarn = 0;
    this._from.fill(0);
    this._target.fill(0);
    this._amounts.fill(0);
    this._fade = WeatherState.crossfadeSeconds;
    this._gustClock = 0;
    this._random = new Rng(seed);
    this._scheduleGust();
  }

  /** Returns true when the named weather changes. Night cannot be sunny. */
  begin(next, { intensity = 1, night = false } = {}) {
    if (night && next === WeatherKind.sunny) next = WeatherKind.clear;
    const changed = next !== this._nextKind;
    const f = this._from;
    f[0] = this.sun; f[1] = this.clouds; f[2] = this.rain; f[3] = this.wind; f[4] = this.fog; f[5] = this.waves;
    this._target.fill(0);
    if (next !== WeatherKind.clear) this._target[next - 1] = clamp(intensity, 0, 1);
    this._nextKind = next;
    this._fade = 0;
    if (changed && next === WeatherKind.wind) {
      this._gustClock = 0;
      this._scheduleGust();
    }
    return changed;
  }

  _scheduleGust() {
    this._gustStart = 3 + this._random.nextDouble() * 4;
    this._gustDuration = 2 + this._random.nextDouble() * 2;
    this._gustSign = this._random.nextBool() ? 1 : -1;
  }

  update(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const cf = WeatherState.crossfadeSeconds;
    this._fade = Math.min(cf, this._fade + dt);
    const u = this._fade / cf;
    const a = u * u * (3 - 2 * u);
    const am = this._amounts;
    for (let i = 0; i < am.length; i++) am[i] = this._from[i] + (this._target[i] - this._from[i]) * a;
    this.sun = am[0]; this.clouds = am[1]; this.rain = am[2];
    this.wind = am[3]; this.fog = am[4]; this.waves = am[5];
    this.kind = WeatherKind.clear;
    let dominant = 1 - this.sun - this.clouds - this.rain - this.wind - this.fog - this.waves;
    for (let i = 0; i < am.length; i++) {
      if (am[i] > dominant) {
        dominant = am[i];
        this.kind = i + 1;
      }
    }
    this._gustClock += dt;
    while (this._gustClock >= this._gustStart + this._gustDuration) {
      this._gustClock -= this._gustStart + this._gustDuration;
      this._scheduleGust();
    }
    const lead = this._gustClock - (this._gustStart - 0.8);
    this.gustWarn = lead >= 0 && lead < 0.8 ? (lead / 0.8) * this.wind : 0;
    const age = this._gustClock - this._gustStart;
    if (age >= 0 && age < this._gustDuration) {
      const envelope = Math.min(1, Math.min(age / 0.3, (this._gustDuration - age) / 0.3));
      this.windX = this._gustSign * this.wind * envelope;
    } else {
      this.windX = 0;
    }
  }
}
