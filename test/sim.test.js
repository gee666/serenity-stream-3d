import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SerenityGame, GamePhase, GameMode, Rock, Butterfly, autopilot, journeySpec, JourneyChallenge,
  WeatherKind, WeatherState, EndlessWeatherSchedule, isEventfulWeather,
  centerX, halfW, centerSlope, nearBridge, inNetReach, bridgeDistance, LandingGeometry,
  riverParams, setRiverParams, blendPalette, BlendedPalette, kPhaseLen, Rng, boatNetPose,
  QUOTES_PURE, DEATH_ROCK,
} from '../src/sim/index.js';

const DT = 1 / 60;

function step(g, seconds, before) {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    before?.(g);
    g.update(DT);
  }
}

test('river functions sanity', () => {
  setRiverParams({});
  for (let d = 0; d < 60000; d += 137) {
    const cx = centerX(d), hw = halfW(d);
    assert.ok(Number.isFinite(cx) && cx > 200 && cx < 800, `centerX(${d}) = ${cx}`);
    assert.ok(hw > 80 && hw < 220, `halfW(${d}) = ${hw}`);
    assert.ok(Math.abs(centerSlope(d)) < 0.5);
  }
  assert.ok(nearBridge(bridgeDistance(0)));
  assert.ok(nearBridge(bridgeDistance(3) + 110));
  assert.ok(!nearBridge(bridgeDistance(3) + 111));
  assert.ok(!nearBridge(4200 - 5000)); // negative slot
  assert.ok(inNetReach(0, 0) && inNetReach(104, 150));
  assert.ok(!inNetReach(0, -1) && !inNetReach(105, 10) && !inNetReach(0, 151));
  const v = riverParams.version;
  setRiverParams({ widthScale: 0.8, widenFrom: 1000 });
  assert.equal(riverParams.version, v + 1);
  assert.ok(halfW(1300) > halfW(1000) * 1.3); // widened pool
  const lg = new LandingGeometry(8000);
  assert.equal(lg.dockD, 8090);
  assert.ok(lg.dockX < lg.bankX && lg.waterTipX === lg.bankX - 70);
  setRiverParams({});
});

test('rng determinism', () => {
  const a = new Rng(42), b = new Rng(42);
  for (let i = 0; i < 100; i++) assert.equal(a.nextDouble(), b.nextDouble());
  const r = new Rng(7);
  for (let i = 0; i < 1000; i++) {
    const x = r.nextInt(5);
    assert.ok(Number.isInteger(x) && x >= 0 && x < 5);
  }
});

test('palettes blend through the day', () => {
  const p = new BlendedPalette();
  blendPalette(0, p);
  assert.equal(p.name, 'dawn');
  assert.equal(p.night, 0);
  blendPalette(4 * kPhaseLen, p);
  assert.equal(p.name, 'night');
  assert.equal(p.night, 1);
  blendPalette(3 * kPhaseLen, p);
  assert.equal(p.dusk, 1);
  assert.ok(p.hi.every((c) => Number.isInteger(c)));
  assert.ok(p.ambient.a > 0 && p.ambient.a < 1);
});

test('journeySpec is deterministic and pars are ordered', () => {
  assert.throws(() => journeySpec(0));
  for (let n = 1; n <= 60; n++) {
    const a = journeySpec(n), b = journeySpec(n);
    assert.deepEqual({ ...a }, { ...b });
    assert.equal(a.par2, b.par2);
    assert.ok(a.par2 < a.par3, `par2 < par3 for ${n}`);
    assert.ok(a.par2 > 50);
    assert.equal(a.length % 500, 0);
    assert.ok(a.difficulty >= 0.06 && a.difficulty <= 0.95);
    assert.ok(Object.values(JourneyChallenge).includes(a.challenge));
    assert.equal(a.weatherPlan[0].kind, WeatherKind.clear);
    assert.equal(a.name, `journey \u2116 ${n}`);
  }
  assert.equal(journeySpec(1).difficulty, 0.08);
  assert.equal(journeySpec(6).difficulty, 0.50);
  assert.equal(journeySpec(3).forecast, WeatherKind.rain);
  assert.equal(journeySpec(7).forecast, WeatherKind.wind);
  assert.equal(journeySpec(11).forecast, WeatherKind.fog);
  assert.equal(journeySpec(15).forecast, WeatherKind.waves);
  assert.ok(isEventfulWeather(WeatherKind.rain) && !isEventfulWeather(WeatherKind.clouds));
});

test('weather crossfade reaches its target after 8 s', () => {
  const w = new WeatherState();
  w.reset({ seed: 3 });
  assert.equal(w.begin(WeatherKind.rain, { intensity: 0.6 }), true);
  assert.equal(w.targetKind, WeatherKind.rain);
  for (let i = 0; i < 40; i++) w.update(0.1);
  assert.ok(Math.abs(w.rain - 0.3) < 1e-9, `halfway rain ${w.rain}`);
  for (let i = 0; i < 40; i++) w.update(0.1);
  assert.ok(Math.abs(w.rain - 0.6) < 1e-9);
  assert.equal(w.kind, WeatherKind.rain);
  w.update(5);
  assert.ok(Math.abs(w.rain - 0.6) < 1e-9);
  // night cannot be sunny
  assert.equal(w.begin(WeatherKind.sunny, { night: true }), true);
  assert.equal(w.targetKind, WeatherKind.clear);
  for (let i = 0; i < 80; i++) w.update(0.1);
  assert.equal(w.rain, 0);
  assert.equal(w.kind, WeatherKind.clear);
});

test('wind gusts come in warned windows', () => {
  const w = new WeatherState();
  w.reset({ seed: 11 });
  w.begin(WeatherKind.wind, { intensity: 1 });
  const dt = 0.02;
  let gusts = 0, prev = 0, lastWarn = -1e9;
  for (let i = 0; i < 3000; i++) {
    w.update(dt);
    const t = i * dt;
    if (w.gustWarn > 0) lastWarn = t;
    assert.ok(Math.abs(w.windX) <= w.wind + 1e-9);
    if (w.windX !== 0) assert.equal(Math.sign(w.windX), w.gustDirection);
    if (prev === 0 && w.windX !== 0) {
      gusts++;
      assert.ok(t - lastWarn <= 0.8 + 2 * dt, `gust at ${t} warned at ${lastWarn}`);
    }
    prev = w.windX;
  }
  assert.ok(gusts >= 5, `gusts ${gusts}`);
});

test('endless weather schedule produces an event', () => {
  const s = new EndlessWeatherSchedule({ seed: 5 });
  const begun = [];
  let t = 0;
  for (let i = 0; i < 400; i++) {
    t += 1;
    s.update(1, (kind, intensity) => begun.push({ t, kind, intensity }));
  }
  const firstEvent = begun.find((b) => isEventfulWeather(b.kind));
  assert.ok(firstEvent, 'an eventful weather began');
  assert.ok(firstEvent.t >= 90 && firstEvent.t <= 121, `first event at ${firstEvent.t}`);
  assert.ok(firstEvent.intensity >= 0.55 && firstEvent.intensity <= 0.6);
  assert.ok(begun.some((b) => b.t === 45 && !isEventfulWeather(b.kind)), 'calm change at 45 s');
  const end = begun.find((b) => b.t > firstEvent.t && b.kind === WeatherKind.clear);
  assert.ok(end && end.t - firstEvent.t <= 31, 'event ends');
});

test('headless endless run with autopilot survives three minutes', () => {
  const g = new SerenityGame({ seed: 3 });
  let catches = 0, swings = 0;
  g.events.onCatch = () => catches++;
  g.events.onZenCatch = () => catches++;
  g.events.onSwing = () => swings++;
  g.start({ weatherSeed: 3 });
  assert.equal(g.mode, GameMode.endless);
  const start = g.score;
  step(g, 180, (q) => autopilot(q, DT));
  assert.equal(g.phase, GamePhase.play);
  assert.ok(!g.sinking && !g.spiritFading);
  assert.ok(g.score > start + 200, `score ${g.score}`);
  assert.ok(g.distance > 15000, `distance ${g.distance}`);
  assert.ok(catches > 20 && swings >= catches / 4);
  assert.ok(g.particles.length <= 240 && g.ripples.length <= 48);
  assert.ok(g.polish.leaves.length === 8 && g.polish.clouds.length === 2);
});

test('same seed gives the same run', () => {
  const run = () => {
    const g = new SerenityGame({ seed: 9 });
    g.start({ weatherSeed: 9 });
    step(g, 30, (q) => autopilot(q, DT));
    return [g.score, g.distance, g.rocks.length, g.caught];
  };
  assert.deepEqual(run(), run());
});

test('a journey run arrives and fires onArrive once', () => {
  const g = new SerenityGame({ seed: 1 });
  const spec = journeySpec(1);
  let arrive = 0, deaths = 0;
  g.events.onArrive = () => arrive++;
  g.events.onDeath = () => deaths++;
  g.startJourney(spec);
  assert.equal(g.mode, GameMode.journey);
  for (let i = 0; i < 60 * 150 && g.phase === GamePhase.play; i++) {
    autopilot(g, DT);
    g.update(DT);
  }
  assert.equal(g.phase, GamePhase.arrived);
  assert.equal(arrive, 0, 'docking takes time');
  step(g, 10);
  assert.equal(arrive, 1);
  assert.equal(deaths, 0);
  assert.equal(g.phase, GamePhase.arrived);
  assert.equal(g.journeyProgress, 1);
  const lg = new LandingGeometry(spec.length);
  assert.ok(Math.abs(g.boat.d - lg.dockD) < 1e-6 && Math.abs(g.boat.x - lg.dockX) < 1e-6);
  assert.ok(g.blossoms >= 1 && g.blossoms <= 3);
  assert.ok(g.journey.butterflies > 0);
  // journey worlds are seeded: same layout on replay
  const h = new SerenityGame({ seed: 99 });
  h.startJourney(spec);
  h._ensureWorld(spec.length);
  const g2 = new SerenityGame({ seed: 5 });
  g2.startJourney(spec);
  g2._ensureWorld(spec.length);
  assert.deepEqual(h.rocks.map((r) => [r.d, r.x, r.r]), g2.rocks.map((r) => [r.d, r.x, r.r]));
  setRiverParams({});
});

function rockAhead(g, ahead = 420, r = 30) {
  const d = g.boat.d + ahead;
  const rock = new Rock({ d, x: centerX(d), r, seed: 7 });
  g.rocks.push(rock);
  return rock;
}

test('rock collision sinks, then onDeath after ~2.4 s', () => {
  const g = new SerenityGame({ seed: 2 });
  g.start({ weatherSeed: 2 });
  const rock = rockAhead(g);
  let crashAt = -1, deathAt = -1, hit = null;
  g.events.onCrash = () => { crashAt = g.elapsed; };
  g.events.onRockHit = (r, shielded) => { hit = { r, shielded }; };
  g.events.onDeath = () => { deathAt = g.elapsed; };
  for (let i = 0; i < 60 * 10 && g.phase === GamePhase.play; i++) g.update(DT);
  assert.ok(crashAt > 0, 'crashed');
  assert.deepEqual(hit, { r: rock, shielded: false });
  assert.equal(g.crashX, rock.x);
  assert.equal(g.phase, GamePhase.dead);
  assert.ok(Math.abs(deathAt - crashAt - 2.4) < 0.05, `sink lasted ${deathAt - crashAt}`);
  assert.equal(g.sinkT, 1);
  assert.equal(g.deathCause, 'rock');
  assert.equal(g.deathTitle, 'The Stone Was Patient');
  assert.ok(DEATH_ROCK.includes(g.deathQuote));
  assert.ok(g.bestScore >= 50);
  // input is ignored after death
  g.swingNet();
  assert.equal(g.net.active, false);
});

test('shield absorbs one rock', () => {
  const g = new SerenityGame({ seed: 4 });
  g.start({ weatherSeed: 4 });
  g._shield = true;
  const rock = rockAhead(g);
  let used = 0, hit = null;
  g.events.onShieldUse = () => used++;
  g.events.onRockHit = (r, shielded) => { hit = { r, shielded }; };
  step(g, 4);
  assert.equal(used, 1);
  assert.deepEqual(hit, { r: rock, shielded: true });
  assert.equal(g.shield, false);
  assert.equal(g.sinking, false);
  assert.equal(g.phase, GamePhase.play);
  assert.ok(!g.rocks.includes(rock), 'absorbed rock removed');
  // a second rock is fatal
  rockAhead(g);
  for (let i = 0; i < 60 * 6 && !g.sinking; i++) g.update(DT);
  assert.ok(g.sinking);
});

test('scraping the bank drains score until the spirit fades', () => {
  const g = new SerenityGame({ seed: 6 });
  g.start({ weatherSeed: 6 });
  const scrape = [];
  let death = 0;
  g.events.onScrape = (on) => scrape.push(on);
  g.events.onDeath = () => death++;
  const pin = (q) => {
    if (q.phase !== GamePhase.play || q.spiritFading) return;
    q.lane = 1e9;
    q.boat.x = centerX(q.boat.d) + halfW(q.boat.d) + 5;
  };
  step(g, 1, pin);
  assert.deepEqual(scrape, [true]);
  assert.ok(g.boat.scraping);
  assert.ok(g.score < 50 && g.score > 35, `score ${g.score}`);
  assert.ok(g.boat.speed <= 70 + 1e-9);
  for (let i = 0; i < 60 * 12 && g.phase === GamePhase.play; i++) { pin(g); g.update(DT); }
  assert.equal(g.phase, GamePhase.dead);
  assert.equal(g.score, 0);
  assert.ok(g.spiritFading);
  assert.equal(g.deathCause, 'spirit');
  assert.equal(g.deathTitle, 'The Spirit Drifted Away');
  assert.equal(death, 1);
  assert.deepEqual(scrape, [true, false]);
});

test('stillness slows time toward 0.38', () => {
  const g = new SerenityGame({ seed: 8 });
  g.start({ weatherSeed: 8 });
  step(g, 0.5);
  assert.equal(g.stillnessReady, false);
  assert.equal(g.tryStillness(), false);
  g._serenity = 1;
  assert.equal(g.stillnessReady, true);
  let fired = 0, toast = '';
  g.events.onStillness = () => fired++;
  g.events.onToast = (t) => { toast = t; };
  assert.equal(g.tryStillness(), true);
  assert.equal(fired, 1);
  assert.equal(toast, 's t i l l n e s s');
  assert.equal(g.serenity, 0);
  step(g, 1.5);
  assert.ok(Math.abs(g.timeScale - 0.38) < 0.005, `timeScale ${g.timeScale}`);
  assert.ok(g.stillness > 4.9 && g.stillness < 5.1);
  assert.ok(g.ripples.some((r) => r.max === 90), 'stillness pulse ripples');
  step(g, 6);
  assert.equal(g.stillness <= 0, true);
  assert.ok(g.timeScale > 0.99);
});

test('world generation never places rocks near bridges', () => {
  const g = new SerenityGame({ seed: 12 });
  g.start({ weatherSeed: 12 });
  g._ensureWorld(120000);
  assert.ok(g.rocks.length > 500);
  for (const r of g.rocks) assert.ok(!nearBridge(r.d), `rock at ${r.d}`);
  for (const w of g.whirls) assert.ok(!nearBridge(w.d), `whirl at ${w.d}`);
  assert.ok(g.rocks.every((r) => r.d >= 900), 'gentle start');
  for (const n of [4, 9, 23]) {
    const spec = journeySpec(n);
    g.startJourney(spec);
    g._ensureWorld(1e9);
    assert.ok(g.genUpTo >= spec.length && g.genUpTo < spec.length + 400);
    for (const r of g.rocks) {
      assert.ok(!nearBridge(r.d));
      assert.ok(r.d < spec.length - 500, 'safe landing approach');
    }
  }
  setRiverParams({});
});

test('net swing catches a butterfly and reports onCatchAt', () => {
  const g = new SerenityGame({ seed: 13 });
  g.start({ weatherSeed: 13 });
  step(g, 0.5);
  let swings = 0, catches = 0;
  const at = [];
  g.events.onSwing = () => swings++;
  g.events.onCatch = () => catches++;
  g.events.onCatchAt = (x, d, kind, base, combo) => at.push({ kind, base, combo });
  g.butterflies.length = 0;
  g.nextButterfly = 100;
  g.requestSwing();
  assert.equal(swings, 1);
  assert.ok(g.net.active && g.net.cd === 0.55);
  assert.ok(Math.abs(boatNetPose(g.net).angle + 1.15) < 1e-9);
  g.requestSwing(); // buffered? cd 0.55 > 0.22, so ignored
  const z = g.netZone();
  assert.equal(z.r, 46);
  assert.ok(z.d > g.boat.d);
  g.butterflies.push(new Butterfly({ d: z.d, x: z.x, ph: 1, flap: 0, drift: 0, size: 10, zen: false,
    col: [255, 150, 170], heading: 0, speed: 20 }));
  g.update(DT);
  assert.equal(catches, 1);
  assert.deepEqual(at, [{ kind: 'butterfly', base: 10, combo: 1 }]);
  assert.equal(g.score, 60);
  assert.equal(g.combo, 2);
  assert.equal(g.caught, 1);
  assert.equal(g.polish.labels.at(-1).text, '+10');
  step(g, 0.6);
  assert.equal(g.net.active, false);
  assert.equal(swings, 1);
  assert.equal(g.combo, 2, 'combo survives a swing that hit');
  assert.equal(QUOTES_PURE.length, 16);
});
