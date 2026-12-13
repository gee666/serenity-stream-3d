import test from 'node:test';
import assert from 'node:assert/strict';
import { SerenityGame, Rng, centerX, halfW, riverParams, kPhaseLen, journeySpec } from '../src/sim/index.js';
import { createEndlessStarts } from '../src/sim/endless.js';
import { createScatter } from '../src/world/flora/scatter.js';
import * as river from '../src/sim/river.js';
import * as noise from '../src/engine/noise.js';
import { S } from '../src/engine/coords.js';

test('Endless exhausts each shuffle before repeating and avoids adjacent repeats', () => {
  const next = createEndlessStarts(new Rng(42));
  const runs = Array.from({ length: 60 }, next);
  for (const [key, count] of [['dOffset', 6], ['phaseStart', 5]]) {
    const values = runs.map(run => run[key]);
    for (let i = 0; i < values.length; i += count) {
      assert.equal(new Set(values.slice(i, i + count)).size, count);
    }
    for (let i = 1; i < values.length; i++) assert.notEqual(values[i], values[i - 1]);
  }
});

test('every opening starts centered at zero, with distinct banks and a moving day cycle', () => {
  const sim = new SerenityGame({ seed: 10 });
  const next = createEndlessStarts(new Rng(11));
  const scatter = createScatter({ sim, river, noise, S, quality: { density: 1 }, params: {} });
  const banks = new Set(), times = new Set();
  for (let i = 0; i < 6; i++) {
    const opening = next();
    sim.start(opening);
    assert.equal(sim.distance, 0);
    assert.equal(sim.boat.x, centerX(0));
    assert.equal(sim.score, 50);
    assert.ok(halfW(0) > 140);
    assert.equal(riverParams.dOffset, opening.dOffset);
    banks.add([scatter.reachAt(-22, -1), scatter.reachAt(-22, 1)].join('/'));
    times.add(sim.paletteName);
    sim.update(1 / 60);
    assert.ok(Math.abs(sim.pal.phase - opening.phaseStart) < .001);
    sim.boat.d = kPhaseLen;
    sim.boat.x = centerX(sim.boat.d);
    sim.update(1 / 60);
    assert.ok(Math.abs(sim.pal.phase - (opening.phaseStart + 1)) < .001);
  }
  assert.equal(times.size, 5);
  assert.equal(banks.size, 6);
});

test('a night opening does not change authored journeys or the title demo', () => {
  const sim = new SerenityGame({ seed: 18 });
  sim.start({ dOffset: 34800, phaseStart: 3.8 });
  const route = journeySpec(1);
  sim.startJourney(route);
  assert.equal(riverParams.dOffset, route.riverSeed * 37);
  assert.ok(Math.abs(sim.pal.phase - route.phaseStart) < 1e-6);
  sim.start();
  assert.equal(riverParams.dOffset, 0);
  assert.equal(sim.pal.phase, 0);
});
