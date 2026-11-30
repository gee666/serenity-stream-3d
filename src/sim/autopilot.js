// Simple autopilot for attract mode, headless tests and automated visual runs.
// It only uses the public controls: `game.lane`, `game.throttle`,
// `game.requestSwing()` (plus `game.tryStillness()` when the river is blocked).
//
// Planner: dynamic programming over a grid of (distance ahead, lateral offset
// from the river centre). Each row is `kRowD` sim units further downstream;
// moving between rows is limited by the boat's lateral speed. Rocks and
// whirlpools cost, butterflies and lotuses reward, banks cost a little.
import { centerX, halfW, clamp } from './river.js';

const kRows = 40;
const kRowD = 15; // 600 units of look-ahead
const kColW = 5;
const kLateralRate = 140; // the controller caps lateral speed at 175
const kHullR = 14;
const kBlocked = 1000;

/**
 * Steer `game.lane` along the cheapest path, swing when something is in reach.
 * @param {import('./game.js').SerenityGame} game
 * @param {number} _dt frame time (the planner is stateless per frame)
 */
export function autopilot(game, _dt = 0) {
  if (game.phase !== 'play' || game.sinking || game.spiritFading) return;
  const plan = planLane(game);
  game.lane = plan.lane;
  game.throttle = plan.nearDanger > 40 ? -1 : 0;
  if (plan.danger >= kBlocked && game.stillnessReady) game.tryStillness();
  if (game.anyInReach) game.requestSwing();
  if (game.extras.bellInReach(game)) game.requestSwing();
}

/**
 * The planner behind `autopilot`.
 * @returns {{lane:number, cost:number, danger:number, path:number[]}}
 *   `path[i]` is the planned offset `i * 15` units ahead; `danger` is the
 *   hazard cost along it (>= 1000 means the plan crosses a rock).
 */
export function planLane(game) {
  const b = game.boat;
  const speed = Math.max(60, b.speed);
  const cur = b.x - centerX(b.d);
  let maxHalf = 0;
  const rowD = new Float64Array(kRows), rowC = new Float64Array(kRows), rowLim = new Float64Array(kRows);
  for (let r = 0; r < kRows; r++) {
    const d = b.d + r * kRowD;
    rowD[r] = d;
    rowC[r] = centerX(d);
    rowLim[r] = halfW(d) - 17;
    maxHalf = Math.max(maxHalf, rowLim[r]);
  }
  const half = Math.ceil(maxHalf / kColW);
  const nCols = 2 * half + 1;
  const offOf = (c) => (c - half) * kColW;

  const whirls = game.whirls.filter((w) => w.d - b.d > -250 && w.d - b.d < kRows * kRowD + 250);
  // Rocks near a whirlpool get a wider berth: the pull drags the hull inward.
  const rocks = [];
  for (const k of game.rocks) {
    const dd = k.d - b.d;
    if (dd <= -60 || dd >= kRows * kRowD + 60) continue;
    let extra = 0;
    for (const w of whirls) {
      const dist = Math.hypot(w.d - k.d, w.x - k.x);
      if (dist < 240) extra += (1 - dist / 240) * 60;
    }
    rocks.push({ x: k.x, d: k.d, rad: k.r + kHullR + 6 + extra });
  }
  const treats = [];
  for (const f of game.butterflies) if (!f.caught) treats.push({ x: f.x, d: f.d, rad: 70, v: f.zen ? 6 : 2.5 });
  for (const df of game.dragonflies) if (!df.caught) treats.push({ x: df.cx, d: df.cd, rad: 70, v: game.shield ? 1 : 8 });
  for (const l of game.lotuses) if (!l.taken) treats.push({ x: l.x, d: l.d, rad: 26, v: 12 });
  for (const w of game.extras.wisps) if (!w.taken) treats.push({ x: w.x, d: w.d, rad: 30, v: 4 });

  // cell cost
  const danger = new Float64Array(kRows * nCols);
  const reward = new Float64Array(kRows * nCols);
  for (let r = 0; r < kRows; r++) {
    const d = rowD[r];
    for (let c = 0; c < nCols; c++) {
      const off = offOf(c);
      const x = rowC[r] + off;
      let h = 0;
      // beyond halfW-17 the hull is clamped to the bank: unreachable; the
      // last 4 units before it scrape.
      if (Math.abs(off) > rowLim[r]) h += 2 * kBlocked;
      else if (Math.abs(off) > rowLim[r] - 4) h += 25;
      for (const k of rocks) {
        const dd = k.d - d, dx = k.x - x;
        const dist = Math.sqrt(dd * dd + dx * dx) - k.rad;
        if (dist < 0) h += kBlocked;
        else if (dist < 24) h += (24 - dist) * 3;
      }
      for (const w of whirls) {
        const dd = w.d - d, dx = w.x - x;
        const dist = Math.sqrt(dd * dd + dx * dx);
        if (dist < 240) h += (240 - dist) * 1.2;
      }
      danger[r * nCols + c] = h;
      let g = 0;
      for (const t of treats) {
        const dd = t.d - d, dx = t.x - x;
        if (Math.abs(dd) < t.rad && Math.abs(dx) < t.rad) {
          g += t.v * (1 - Math.abs(dx) / t.rad) * (1 - Math.abs(dd) / t.rad);
        }
      }
      reward[r * nCols + c] = g;
    }
  }

  // cost-to-go, far rows first
  const step = Math.max(1, Math.floor(kLateralRate * kRowD / speed / kColW));
  const J = new Float64Array(kRows * nCols);
  const next = new Int32Array(kRows * nCols);
  for (let c = 0; c < nCols; c++) {
    J[(kRows - 1) * nCols + c] = danger[(kRows - 1) * nCols + c] - reward[(kRows - 1) * nCols + c];
  }
  for (let r = kRows - 2; r >= 0; r--) {
    // nearer rows matter a little more: the far future will be replanned
    const wNear = 1 + (kRows - r) / kRows;
    for (let c = 0; c < nCols; c++) {
      let bestJ = Infinity, bestC = c;
      for (let k = Math.max(0, c - step); k <= Math.min(nCols - 1, c + step); k++) {
        const j = J[(r + 1) * nCols + k] + 0.02 * Math.abs(k - c);
        if (j < bestJ) { bestJ = j; bestC = k; }
      }
      const i = r * nCols + c;
      J[i] = wNear * (danger[i] - reward[i]) + bestJ;
      next[i] = bestC;
    }
  }

  // follow the plan from the boat's current cell
  let c = clamp(Math.round(cur / kColW) + half, 0, nCols - 1);
  const path = [offOf(c)];
  let total = 0;
  let hazard = 0, nearHazard = 0;
  for (let r = 0; r < kRows - 1; r++) {
    const i = r * nCols + c;
    total += danger[i] - reward[i];
    hazard = Math.max(hazard, danger[i]);
    if (r * kRowD < 260) nearHazard = Math.max(nearHazard, danger[i]);
    c = next[i];
    path.push(offOf(c));
  }
  // Lead the target slightly: the controller converges with gain 5/s.
  const lead = clamp(Math.round(speed * 0.22 / kRowD), 1, kRows - 1);
  // Feed-forward the lateral forces the controller only corrects with gain 5:
  // whirlpool pull and wind gusts.
  let pushX = 55 * game.weather.windX;
  for (const w of game.whirls) {
    const dd = w.d - b.d, dx = w.x - b.x;
    const dist = Math.sqrt(dd * dd + dx * dx);
    if (dist < 240 && dist > 0.0001) pushX += (dx / dist) * (1 - dist / 240) * 130;
  }
  const lim = game.laneLimit(b.d);
  return { lane: clamp(path[lead] - pushX / 5, -lim, lim), cost: total, danger: hazard, nearDanger: nearHazard, path };
}
