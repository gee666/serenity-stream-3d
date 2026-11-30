// Gameplay added for the 3D game (not in the Flutter original). Pure JS.
//
//   spirit lights   chains of lights on the water; sail over them, finish a chain for a bonus
//   close passes    slipping past a rock within a hull's width
//   double catches  two or more catches in one sweep of the net
//   leaping koi     a golden koi jumps across the bow; net it in the air
//   bridge bells    swing the net under a bridge to ring its bell
//   swift water     stretches of fast current
//   intentions      three small goals per endless run, renewed when all are met
//
// World layout here never draws from the game's own RNGs, so rocks, lotuses and
// butterflies are exactly where they were before this file existed.
import { centerX, halfW, clamp, nearBridge, bridgeDistance, firstBridgeD, bridgeSpacing } from './river.js';
import { GameMode } from './journeys.js';
import { Rng } from './rng.js';
import { removeWhere } from './polish.js';

export const kWispGrace = 3;
export const kWispChainGrace = 12;
export const kNearMissGrace = 6;
export const kNearMissGap = 13; // sim units between hull and stone
export const kMultiCatchGrace = 8;
export const kKoiGrace = 30;
export const kBellGrace = 15;
export const kIntentionGrace = 25;
export const kRapidSpeed = 1.42; // current multiplier at the heart of swift water
export const kRapidLength = 900;
const kHullR = 14;
const kWispReach = 30;
const kWispStep = 44;

export class Wisp {
  constructor(x, d, chain, index, total) {
    this.x = x; this.d = d;
    /** Chain id; `index` of `total` lights in it. */
    this.chain = chain; this.index = index; this.total = total;
    this.ph = (x * 0.37 + d * 0.11) % 6.283;
    this.taken = false;
  }
}

/** A koi in the air. `t < 0` is the warning (a swirl on the water), `0..dur` the leap. */
export class Leaper {
  constructor(x, d, vx, dur) {
    this.x = x; this.d = d; this.vx = vx; this.dur = dur;
    this.x0 = x;
    this.t = -0.7;
    /** 0..1 arc height. */
    this.h = 0;
    this.reach = false;
    this.caught = false;
    this.done = false;
  }
  get airborne() { return this.t >= 0 && this.t <= this.dur; }
}

export class Rapid {
  constructor(d0, d1) { this.d0 = d0; this.d1 = d1; }
  /** 0 outside, 1 in the heart, eased over 140 units at each end. */
  at(d) {
    if (d <= this.d0 || d >= this.d1) return 0;
    const u = clamp(Math.min(d - this.d0, this.d1 - d) / 140, 0, 1);
    return u * u * (3 - 2 * u);
  }
}

/**
 * Goal pool. `tiers` are targets for the first, second, third... set;
 * the last one repeats. `stat` names a counter in `Extras.stats`.
 */
export const INTENTIONS = Object.freeze([
  { id: 'wisps', stat: 'wisps', tiers: [18, 30, 45], text: 'gather {n} spirit lights' },
  { id: 'chains', stat: 'chains', tiers: [2, 3, 5], text: 'follow {n} trails of light to the end' },
  { id: 'graze', stat: 'nearMisses', tiers: [3, 5, 8], text: 'slip past {n} stones within a breath' },
  { id: 'butterflies', stat: 'butterflies', tiers: [10, 18, 28], text: 'net {n} butterflies' },
  { id: 'golden', stat: 'golden', tiers: [2, 3, 5], text: 'net {n} golden butterflies' },
  { id: 'combo', stat: 'maxCombo', tiers: [4, 6, 8], text: 'reach a chain of \u00d7{n}', peak: true },
  { id: 'lotus', stat: 'lotuses', tiers: [2, 3, 4], text: 'gather {n} lotuses' },
  { id: 'double', stat: 'multi', tiers: [1, 2, 4], text: 'catch two in one sweep, {n} times' },
  { id: 'bell', stat: 'bells', tiers: [1, 2, 3], text: 'ring {n} bridge bells' },
  { id: 'koi', stat: 'koi', tiers: [1, 1, 2], text: 'net {n} leaping koi' },
  { id: 'swift', stat: 'rapids', tiers: [1, 2, 3], text: 'ride {n} stretches of swift water' },
].map(Object.freeze));

export class Intention {
  constructor(def, target, base) {
    this.id = def.id; this.text = def.text; this.stat = def.stat; this.peak = !!def.peak;
    this.target = target;
    /** Counter value when the goal was set (peak goals count from zero). */
    this.base = base;
    this.progress = 0;
    this.done = false;
  }
}

export class ExtraStats {
  constructor() {
    this.wisps = 0; this.chains = 0; this.nearMisses = 0; this.multi = 0; this.koi = 0;
    this.bells = 0; this.rapids = 0; this.butterflies = 0; this.golden = 0; this.lotuses = 0;
    this.maxCombo = 0; this.intentions = 0;
  }
}

export class Extras {
  constructor() {
    this.wisps = [];
    this.leapers = [];
    this.rapids = [];
    /** chain id -> { total, got, lost } */
    this.chains = new Map();
    this.intentions = [];
    this.stats = new ExtraStats();
    /** 0..1 strength of swift water under the boat. */
    this.rapid = 0;
    this.inRapid = false;
    /** How many sets of intentions were completed this run. */
    this.round = 0;
    this._seed = 1;
    this._leapWait = 16;
    this._lastRapidEnd = 0;
    this._rapidRide = null;
    this._bellSlot = -1; // last bridge slot already rung or passed
    this._chainId = 0;
  }

  reset(g, seed) {
    this.wisps.length = 0;
    this.leapers.length = 0;
    this.rapids.length = 0;
    this.chains.clear();
    this.intentions.length = 0;
    this.stats = new ExtraStats();
    this.rapid = 0;
    this.inRapid = false;
    this.round = 0;
    this._seed = seed >>> 0;
    this._leapWait = 16;
    this._lastRapidEnd = 0;
    this._rapidRide = null;
    this._bellSlot = -1;
    this._chainId = 0;
    if (g.mode === GameMode.endless) this._dealIntentions(g);
  }

  /* ---------- world generation (called once per 400-unit band) ---------- */
  generateBand(g, d0, level) {
    if (d0 < 1200) return;
    const rnd = new Rng((this._seed ^ Math.imul((d0 / 400) | 0, 0x9e3779b1) ^ 0x51ed270b) >>> 0);
    const end = level?.length ?? Infinity;

    // swift water
    if (d0 >= 3200 && d0 - this._lastRapidEnd >= 2400 && d0 + kRapidLength < end - 1400 &&
        rnd.nextDouble() < 0.16 + 0.1 * (level?.difficulty ?? Math.min(1, d0 / 22000))) {
      this.rapids.push(new Rapid(d0, d0 + kRapidLength));
      this._lastRapidEnd = d0 + kRapidLength;
    }

    // A chain of spirit lights weaving through the band BEFORE this one: its
    // stones and the stones of both neighbours exist by now.
    const w0 = d0 - 400;
    if (w0 >= 1200 && rnd.nextDouble() < 0.6) {
      const n = 5 + rnd.nextInt(4);
      const start = w0 + rnd.nextDouble() * 40;
      const amp = 0.18 + rnd.nextDouble() * 0.3;
      const freq = (0.7 + rnd.nextDouble() * 0.9) * Math.PI / (n * kWispStep);
      const phase = rnd.nextDouble() * Math.PI * 2;
      const bias = (rnd.nextDouble() * 2 - 1) * 0.3;
      const id = ++this._chainId;
      const placed = [];
      for (let i = 0; i < n; i++) {
        const d = start + i * kWispStep;
        if (d >= end - 120) break;
        const hw = halfW(d);
        let x = centerX(d) + (bias + amp * Math.sin(phase + (d - start) * freq)) * hw;
        // keep clear of stones: step sideways, away from the nearest one
        let ok = true;
        for (let pass = 0; pass < 3; pass++) {
          ok = true;
          for (const r of g.rocks) {
            if (Math.abs(r.d - d) > 90) continue;
            const need = r.r + kHullR + 22;
            const dx = x - r.x, dd = d - r.d;
            const dist = Math.sqrt(dx * dx + dd * dd);
            if (dist < need) {
              ok = false;
              x = r.x + (dx >= 0 ? 1 : -1) * Math.sqrt(Math.max(0, need * need - dd * dd)) * 1.05;
            }
          }
          if (ok) break;
        }
        const lim = hw - 17 - 14;
        if (!ok || Math.abs(x - centerX(d)) > lim) continue;
        placed.push(new Wisp(x, d, id, 0, 0));
      }
      if (placed.length >= 4) {
        placed.forEach((w, i) => { w.index = i; w.total = placed.length; this.wisps.push(w); });
        this.chains.set(id, { total: placed.length, got: 0, lost: 0 });
      }
    }
  }

  rapidAt(d) {
    let v = 0;
    for (const r of this.rapids) v = Math.max(v, r.at(d));
    return v;
  }

  /** True while a swing of the net would ring the next bridge bell. */
  bellInReach(g) {
    const b = g.boat;
    const slot = Math.round((b.d - firstBridgeD) / bridgeSpacing) + 0; // + 0: no negative zero
    if (slot < 0 || slot <= this._bellSlot) return false;
    const bd = bridgeDistance(slot), off = b.d - bd;
    return off > -80 && off < 60 && Math.abs(b.x - centerX(bd)) < 75;
  }

  /* ---------- intentions ---------- */
  _dealIntentions(g) {
    const rnd = new Rng((this._seed ^ Math.imul(this.round + 1, 0x85ebca6b)) >>> 0);
    const pool = INTENTIONS.slice();
    this.intentions.length = 0;
    // The first set never asks for the rare things.
    const rare = new Set(['bell', 'koi', 'swift', 'double']);
    while (this.intentions.length < 3 && pool.length) {
      const def = pool.splice(rnd.nextInt(pool.length), 1)[0];
      if (this.round === 0 && rare.has(def.id)) continue;
      const target = def.tiers[Math.min(this.round, def.tiers.length - 1)];
      this.intentions.push(new Intention(def, target, def.peak ? 0 : this.stats[def.stat]));
    }
    if (this.round > 0) g.events.onIntentionsDealt?.(this.intentions, this.round);
  }

  _checkIntentions(g) {
    if (!this.intentions.length) return;
    let open = 0;
    for (let i = 0; i < this.intentions.length; i++) {
      const it = this.intentions[i];
      if (it.done) continue;
      const v = Math.min(it.target, this.stats[it.stat] - it.base);
      if (v !== it.progress) {
        it.progress = v;
        if (v >= it.target) {
          it.done = true;
          this.stats.intentions++;
          g._score += kIntentionGrace;
          g.events.onIntention?.(i, it);
          g.events.onToast?.(`an intention fulfilled \u00b7 +${kIntentionGrace}`);
        } else {
          g.events.onIntentionProgress?.(i, it);
        }
      }
      if (!it.done) open++;
    }
    if (open === 0) {
      this.round++;
      g._serenity = 1;
      g.events.onIntentionsComplete?.(this.round);
      this._dealIntentions(g);
    }
  }

  /* ---------- hooks from the game ---------- */
  onCatch(g, zen) {
    this.stats.butterflies++;
    if (zen) this.stats.golden++;
    this.stats.maxCombo = Math.max(this.stats.maxCombo, g._combo);
  }

  onLotus() { this.stats.lotuses++; }

  /** The net finished a sweep with `hits` catches. */
  onSwingEnd(g, hits) {
    if (hits < 2) return;
    const bonus = kMultiCatchGrace * (hits - 1);
    this.stats.multi++;
    g._score += bonus;
    g.polish.catchFeedback(g, g.boat.x, g.boat.d + 60, bonus, 1);
    g.events.onMultiCatch?.(hits, bonus);
    g.events.onToast?.(hits === 2 ? `two in one sweep \u00b7 +${bonus}` : `${hits} in one sweep \u00b7 +${bonus}`);
  }

  /** @param nz net zone {x, d, r} or null */
  update(g, dt, wdt, nz) {
    const b = g.boat;
    const ev = g.events;
    const st = this.stats;

    /* --- spirit lights --- */
    for (const w of this.wisps) {
      if (w.taken) continue;
      const dd = w.d - b.d;
      if (dd > 120) continue;
      if (dd < -kWispReach - 10) {
        // missed: the chain can no longer be completed
        w.taken = true;
        const c = this.chains.get(w.chain);
        if (c) c.lost++;
        continue;
      }
      const dx = w.x - b.x;
      if (dx * dx + dd * dd < kWispReach * kWispReach) {
        w.taken = true;
        const c = this.chains.get(w.chain);
        st.wisps++;
        g._score += kWispGrace;
        if (c) c.got++;
        g._ripple(w.x, w.d, 4);
        ev.onWisp?.(w, c ? c.got : 1, c ? c.total : 1);
        ev.onCatchAt?.(w.x, w.d, 'wisp', kWispGrace, 1);
        if (c && c.got === c.total) {
          st.chains++;
          g._score += kWispChainGrace;
          g._serenity = Math.min(1, g._serenity + 0.12);
          g.polish.catchFeedback(g, w.x, w.d, kWispChainGrace, 1, { zen: true });
          g._burst(w.x, w.d, [190, 235, 255], 22, 100);
          ev.onWispChain?.(c.total, w);
          ev.onToast?.(`the lights follow you \u00b7 +${kWispChainGrace}`);
        }
      }
    }
    removeWhere(this.wisps, (w) => {
      if (!w.taken && w.d > b.d - 60) return false;
      const c = this.chains.get(w.chain);
      if (c && c.got + c.lost >= c.total) this.chains.delete(w.chain);
      return true;
    });

    /* --- close passes --- */
    for (const r of g.rocks) {
      if (r.grazed) continue;
      const dd = r.d - b.d;
      if (dd > 80 || dd < -120) continue;
      const gap = Math.hypot(r.x - b.x, dd) - r.r - kHullR;
      if (gap < r.minGap) r.minGap = gap;
      if (dd < -(r.r + kHullR)) {
        r.grazed = true;
        if (r.minGap < kNearMissGap) {
          st.nearMisses++;
          g._score += kNearMissGrace;
          g.polish.catchFeedback(g, (r.x + b.x) / 2, b.d, kNearMissGrace, 1);
          ev.onNearMiss?.(r, r.minGap);
          if (st.nearMisses === 1 || st.nearMisses % 4 === 0) ev.onToast?.(`a breath from the stone \u00b7 +${kNearMissGrace}`);
        }
      }
    }

    /* --- swift water --- */
    this.rapid = this.rapidAt(b.d);
    const inside = this.rapid > 0;
    if (inside !== this.inRapid) {
      this.inRapid = inside;
      if (inside) {
        this._rapidRide = this.rapids.find((r) => r.at(b.d) > 0) ?? null;
        ev.onToast?.('swift water');
      } else if (this._rapidRide) {
        st.rapids++;
        g._score += 10;
        ev.onToast?.('the river settles \u00b7 +10');
        this._rapidRide = null;
      }
      ev.onRapids?.(inside);
    }
    removeWhere(this.rapids, (r) => r.d1 < b.d - 400);

    /* --- bridge bells --- */
    const slot = Math.round((b.d - firstBridgeD) / bridgeSpacing) + 0; // + 0: no negative zero
    if (slot >= 0 && slot > this._bellSlot) {
      const bd = bridgeDistance(slot);
      const off = b.d - bd;
      if (off > 80) {
        this._bellSlot = slot; // passed in silence
      } else if (g.net.active && off > -95 && Math.abs(b.x - centerX(bd)) < 75) {
        this._bellSlot = slot;
        st.bells++;
        g._score += kBellGrace;
        g.polish.catchFeedback(g, centerX(bd), bd, kBellGrace, 1, { zen: true });
        ev.onBell?.(slot, bd);
        ev.onToast?.(`the bridge bell sings \u00b7 +${kBellGrace}`);
      }
    }

    /* --- leaping koi --- */
    this._leapWait -= wdt;
    if (this._leapWait <= 0 && this.leapers.length === 0) {
      this._leapWait = 4; // try again soon if this spot is no good
      const d = b.d + b.speed * 1.45 + 70;
      const side = b.x > centerX(b.d) ? -1 : 1; // jump towards the roomier side
      const hw = halfW(d);
      const x = clamp(b.x - side * 46, centerX(d) - hw + 50, centerX(d) + hw - 50);
      let clear = !nearBridge(d) && !this.rapidAt(d) && !(g.level && d > g.level.length - 400);
      for (const r of g.rocks) if (Math.abs(r.d - d) < 120 && Math.abs(r.x - x) < 120) clear = false;
      if (clear) {
        const l = new Leaper(x, d, side * 62, 1.5);
        this.leapers.push(l);
        this._leapWait = 20 + g.rnd.nextDouble() * 16;
        g._ripple(x, d, 5);
        ev.onLeap?.(l);
      }
    }
    for (const l of this.leapers) {
      const was = l.t;
      l.t += wdt;
      l.reach = false;
      if (l.t < 0) continue;
      if (was < 0) g._ripple(l.x, l.d, 6, true);
      const u = clamp(l.t / l.dur, 0, 1);
      l.x = l.x0 + l.vx * l.t;
      l.h = Math.sin(u * Math.PI);
      if (l.t >= l.dur) {
        l.done = true;
        g._ripple(l.x, l.d, 8, true);
        ev.onLeapLand?.(l);
        continue;
      }
      const dd = l.d - b.d, dx = l.x - b.x;
      l.reach = u > 0.12 && u < 0.92 && dd >= 0 && dd <= 150 && Math.abs(dx) < 105;
      if (nz && l.reach && Math.hypot(l.x - nz.x, l.d - nz.d) < nz.r + 20) {
        l.caught = l.done = true;
        l.reach = false;
        g.net.hits++;
        st.koi++;
        g._score += kKoiGrace;
        g._serenity = Math.min(1, g._serenity + 0.2);
        g.polish.catchFeedback(g, l.x, l.d, kKoiGrace, 1, { zen: true });
        g._burst(l.x, l.d, [255, 196, 96], 26, 120);
        ev.onCatchAt?.(l.x, l.d, 'koi', kKoiGrace, 1);
        ev.onKoiCatch?.(l);
        ev.onToast?.(`the golden koi blesses you \u00b7 +${kKoiGrace}`);
      }
    }
    removeWhere(this.leapers, (l) => l.done || l.d < b.d - 200);

    this._checkIntentions(g);
  }
}
