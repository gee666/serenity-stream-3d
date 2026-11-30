// Progress and statistics in localStorage (the web stand-in for db_service.dart).
// One versioned JSON document. Settings live in settings.js, not here.
//
// Schema (key 'ss3d.progress.v1'):
// {
//   v: 1,
//   name: 'wanderer',                       // the wanderer's name on the river
//   endless: { bestScore, bestDistance },   // sim units (li = /100); fed back to sim.bestScore/bestDistance
//   journeys: { [n]: { completed, blossoms, bestGrace, bestButterflies, bestTime, attempts } },
//   whispers: { [englishText]: { omen, firstSeen, times } },
//   runs: [ { ts, mode: 'endless'|'journey', level, completed, distanceLi, butterflies,
//             gracePeak, durationSec, cause } ],      // newest first, at most 60
//   totals: { endlessRuns, endlessButterflies, endlessSec, endlessBestLi, endlessBestGrace,
//             butterflies, golden, lotuses, stillness, dragonflies, playSec,
//             wisps, chains, nearMisses, multi, koi, bells, rapids, intentions },  // lifetime, all modes
//   bests: { wisps, chains, nearMisses, multi, koi, bells, rapids, intentions, maxCombo },  // most in one run
//   seen: { gifts }                         // how many runs showed the river's gifts card
// }
const KEY = 'ss3d.progress.v1';
const MAX_RUNS = 60;
/** Counters from sim.extras.stats that are kept as lifetime totals and single-run bests. */
export const EXTRA_KEYS = ['wisps', 'chains', 'nearMisses', 'multi', 'koi', 'bells', 'rapids', 'intentions'];
function zeros(keys) { const o = {}; for (const k of keys) o[k] = 0; return o; }

const fresh = () => ({
  v: 1,
  name: 'wanderer',
  endless: { bestScore: 0, bestDistance: 0 },
  journeys: {},
  whispers: {},
  runs: [],
  totals: {
    endlessRuns: 0, endlessButterflies: 0, endlessSec: 0, endlessBestLi: 0, endlessBestGrace: 0,
    butterflies: 0, golden: 0, lotuses: 0, stillness: 0, dragonflies: 0, playSec: 0,
    ...zeros(EXTRA_KEYS),
  },
  bests: zeros([...EXTRA_KEYS, 'maxCombo']),
  seen: { gifts: 0 },
});

let data = load();

function load() {
  const base = fresh();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!raw || raw.v !== 1) return base;
    return {
      ...base, ...raw,
      endless: { ...base.endless, ...raw.endless },
      totals: { ...base.totals, ...raw.totals },
      bests: { ...base.bests, ...raw.bests },
      seen: { ...base.seen, ...raw.seen },
      journeys: raw.journeys ?? {},
      whispers: raw.whispers ?? {},
      runs: Array.isArray(raw.runs) ? raw.runs : [],
    };
  } catch {
    return base;
  }
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* storage full or blocked */ }
}

const emptyJourney = (level) => ({ level, completed: false, blossoms: 0, bestGrace: 0, bestButterflies: 0, bestTime: null, attempts: 0 });

export const storage = {
  get name() { return data.name; },
  setName(v) { data.name = String(v ?? '').trim().slice(0, 32) || 'wanderer'; save(); },

  get bestScore() { return data.endless.bestScore; },
  get bestDistance() { return data.endless.bestDistance; },

  /** Journey record, never null. */
  journey(n) { return { ...emptyJourney(n), ...data.journeys[n] }; },
  unlocked(n) { return n === 1 || this.journey(n - 1).completed; },
  /** First journey not yet landed (the frontier). */
  get nextJourney() { let n = 1; while (data.journeys[n]?.completed) n++; return n; },
  get journeyTotals() {
    let blossoms = 0, completed = 0, attempts = 0;
    for (const k in data.journeys) {
      const r = data.journeys[k];
      blossoms += r.blossoms | 0; completed += r.completed ? 1 : 0; attempts += r.attempts | 0;
    }
    return { blossoms, completed, attempts };
  },

  get whispers() { return data.whispers; },
  recordWhisper(text, omen) {
    const w = data.whispers[text] ?? (data.whispers[text] = { omen, firstSeen: Date.now(), times: 0 });
    w.times++;
    save();
  },

  get runs() { return data.runs; },
  get totals() { return data.totals; },
  bump(key, n = 1) { data.totals[key] = (data.totals[key] ?? 0) + n; save(); },

  /** Endless run finished. Returns the bests before this run. */
  recordEndless({ score, distance, butterflies, gracePeak, durationSec, cause }) {
    const before = { bestScore: data.endless.bestScore, bestDistance: data.endless.bestDistance };
    const distanceLi = Math.floor(distance / 100);
    data.endless.bestScore = Math.max(data.endless.bestScore, Math.floor(gracePeak), Math.floor(score));
    data.endless.bestDistance = Math.max(data.endless.bestDistance, distance);
    const T = data.totals;
    T.endlessRuns++; T.endlessButterflies += butterflies; T.endlessSec += Math.round(durationSec);
    T.endlessBestLi = Math.max(T.endlessBestLi, distanceLi);
    T.endlessBestGrace = Math.max(T.endlessBestGrace, Math.round(gracePeak));
    pushRun({ mode: 'endless', level: null, completed: false, distanceLi, butterflies,
      gracePeak: Math.round(gracePeak), durationSec: Math.round(durationSec), cause });
    save();
    return before;
  },

  /** Journey attempt finished (landed or lost). Returns which bests were beaten. */
  recordJourney({ level, completed, blossoms, grace, butterflies, durationSec, distanceLi, gracePeak, cause }) {
    const old = this.journey(level);
    const bests = {
      grace: grace > old.bestGrace,
      butterflies: butterflies > old.bestButterflies,
      time: completed && (old.bestTime == null || durationSec < old.bestTime),
      blossoms: completed && blossoms > old.blossoms,
    };
    data.journeys[level] = {
      completed: completed || old.completed,
      blossoms: completed ? Math.max(old.blossoms, Math.min(3, Math.max(1, blossoms))) : old.blossoms,
      bestGrace: bests.grace ? grace : old.bestGrace,
      bestButterflies: bests.butterflies ? butterflies : old.bestButterflies,
      bestTime: bests.time ? durationSec : old.bestTime,
      attempts: old.attempts + 1,
    };
    pushRun({ mode: 'journey', level, completed, distanceLi, butterflies,
      gracePeak: Math.round(gracePeak), durationSec: Math.round(durationSec), cause });
    save();
    return { bests, previous: old };
  },

  get bests() { return data.bests; },
  /**
   * Add a finished run's extras.stats to the lifetime totals and bests.
   * Returns the bests before this run, so screens can mark new ones.
   */
  recordExtras(stats) {
    const before = { ...data.bests };
    if (!stats) return before;
    for (const k of EXTRA_KEYS) {
      const v = Math.max(0, stats[k] | 0);
      data.totals[k] = (data.totals[k] ?? 0) + v;
      data.bests[k] = Math.max(data.bests[k] ?? 0, v);
    }
    data.bests.maxCombo = Math.max(data.bests.maxCombo ?? 0, stats.maxCombo | 0);
    save();
    return before;
  },

  get giftsSeen() { return data.seen.gifts | 0; },
  markGiftsSeen() { data.seen.gifts = (data.seen.gifts | 0) + 1; save(); },

  reset() { const name = data.name; data = fresh(); data.name = name; save(); },
};

function pushRun(run) {
  data.runs.unshift({ ts: Date.now(), ...run });
  if (data.runs.length > MAX_RUNS) data.runs.length = MAX_RUNS;
  data.totals.playSec += run.durationSec;
  data.totals.butterflies += run.butterflies;
}
