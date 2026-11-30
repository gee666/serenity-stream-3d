// One-shot feedback: rock impacts, crash, catch labels and motes, lotus petals,
// shield glints, the stillness ring. Also draws the sim's own particle list
// (catch bursts, foam flecks, scrape splinters) every frame.
import { CELL } from './atlas.js';
import { MODE, FLAG, prep } from './sprites.js';

const rand = Math.random;
const lin = (c) => Math.pow(c / 255, 2.2);

export function createBursts(fx) {
  const { ctx, A, X, petals, labels, debris } = fx;
  const { THREE, env, water, boat, sim, coords, S, quality, HULL } = ctx;
  const T = fx.T;
  const dens = Math.min(1.2, quality.density);
  const v = new THREE.Vector3();
  const unsub = [];
  const timers = { shield: 0, shieldA: 0, ring2: -1, ringX: 0, ringZ: 0 };

  /* ---------------- splash and impacts ---------------- */
  function splashColumn(x, z, radius, power) {
    const h = water.heightAt(x, z);
    for (let i = 0; i < 4; i++) {
      prep(T, i < 2 ? CELL.SPRAY : CELL.CROWN, MODE.COLUMN, 1);
      const a = rand() * 6.28, r = radius * 0.3 * rand();
      T.x = x + Math.cos(a) * r; T.y = h - 0.05; T.z = z + Math.sin(a) * r;
      T.life = 0.8 + rand() * 0.5; T.size0 = radius * 0.8 * power; T.size1 = radius * (2 + rand() * 1.2) * power;
      T.a = 0.75; T.r = T.g = T.b = 0.95; T.fadeIn = 0.03; T.fadeOut = 0.35;
      A.emit(T);
    }
    const nDrops = Math.round(80 * power * dens);
    for (let i = 0; i < nDrops; i++) {
      const a = rand() * 6.28, sp = (1.5 + rand() * 4) * power;
      prep(T, CELL.SPARK, MODE.STREAK, 1);
      T.x = x + Math.cos(a) * radius * 0.8; T.y = h + 0.1 + rand() * 0.4; T.z = z + Math.sin(a) * radius * 0.8;
      T.vx = Math.cos(a) * sp; T.vy = (2.5 + rand() * 4.5) * power; T.vz = Math.sin(a) * sp;
      T.life = 1.6; T.size0 = T.size1 = 0.015 + rand() * 0.03; T.a = 0.85; T.grav = 9.8; T.drag = 0.6;
      T.flags = FLAG.HIT_WATER | FLAG.SPLASH | FLAG.RIPPLE; T.stretch = 0.04; T.fadeIn = 0.01; T.fadeOut = 0.9;
      A.emit(T);
    }
    for (let i = 0; i < 10; i++) {
      prep(T, CELL.MIST, MODE.BILL, 1);
      const a = rand() * 6.28;
      T.x = x + Math.cos(a) * radius; T.y = h + 0.3 + rand() * 0.8; T.z = z + Math.sin(a) * radius;
      T.vx = Math.cos(a) * 1.5; T.vy = 0.6; T.vz = Math.sin(a) * 1.5;
      T.life = 1.4 + rand(); T.size0 = 0.6; T.size1 = 2 + rand() * 1.5; T.a = 0.22; T.drag = 1.2;
      T.rot = rand() * 6.28; T.rotV = (rand() - 0.5) * 0.6; T.fadeIn = 0.08; T.fadeOut = 0.3;
      A.emit(T);
    }
    // a white foam ring left on the surface
    prep(T, CELL.RING, MODE.FLAT, 1);
    T.x = x; T.y = h; T.z = z; T.life = 1.8; T.size0 = radius * 1.6; T.size1 = radius * 5;
    T.a = 0.6; T.flags = FLAG.SURFACE; T.fadeIn = 0.02; T.fadeOut = 0.3;
    A.emit(T);
    water.addRipple(x, z, radius * 0.8, -0.06 * power, 0.8);
  }

  function splinters(x, y, z, n) {
    for (let i = 0; i < n; i++) {
      prep(T, CELL.SHARD, MODE.BILL, 1);
      const a = rand() * 6.28, sp = 1.5 + rand() * 3.5;
      T.x = x; T.y = y; T.z = z; T.vx = Math.cos(a) * sp; T.vy = 2 + rand() * 3.5; T.vz = Math.sin(a) * sp;
      T.life = 1.5; T.size0 = T.size1 = 0.06 + rand() * 0.1; T.r = 0.45; T.g = 0.3; T.b = 0.17; T.a = 1;
      T.grav = 9.8; T.drag = 0.4; T.rot = rand() * 6.28; T.rotV = (rand() - 0.5) * 18;
      T.flags = FLAG.HIT_WATER | FLAG.SPLASH; T.fadeIn = 0.01; T.fadeOut = 0.9;
      A.emit(T);
    }
  }

  function shock(x, y, z) {
    for (let k = 0; k < 2; k++) {
      prep(T, CELL.SHOCK, MODE.FLAT, 0);
      T.x = x; T.y = y + 0.05 + k * 0.4; T.z = z; T.life = 0.7 + k * 0.25; T.size0 = 0.6; T.size1 = 7 + k * 3;
      T.r = 0.5; T.g = 2.0; T.b = 2.8; T.a = k ? 0.5 : 0.9; T.fadeIn = 0.02; T.fadeOut = 0.3;
      X.emit(T);
    }
    for (let i = 0; i < 32; i++) {
      prep(T, CELL.SPARK, MODE.STREAK, 0);
      const a = rand() * 6.28, el = rand() * 0.9, sp = 7 + rand() * 7;
      T.x = x; T.y = y + 0.6; T.z = z;
      T.vx = Math.cos(a) * Math.cos(el) * sp; T.vy = Math.sin(el) * sp; T.vz = Math.sin(a) * Math.cos(el) * sp;
      T.life = 0.35 + rand() * 0.35; T.size0 = 0.035; T.size1 = 0.015; T.drag = 3.5; T.stretch = 0.06;
      T.r = 0.8; T.g = 2.6; T.b = 3.4; T.a = 1; T.fadeIn = 0.01; T.fadeOut = 0.4;
      X.emit(T);
    }
    prep(T, CELL.SPARK, MODE.BILL, 0);
    T.x = x; T.y = y + 0.7; T.z = z; T.life = 0.35; T.size0 = 1.2; T.size1 = 3.5;
    T.r = 0.6; T.g = 1.8; T.b = 2.6; T.a = 0.8; T.fadeIn = 0.02; T.fadeOut = 0.1;
    X.emit(T);
  }

  function onRockHit(rock, shielded) {
    const x = coords.wx(rock.x), z = coords.wz(rock.d), r = rock.r * S;
    splashColumn(x, z, r * 0.7, shielded ? 0.9 : 1.2);
    fx.post?.splashNear(x, z, 0.4);
    if (shielded) shock(x, 0, z);
    else splinters(x, 0.5, z, Math.round(26 * dens));
  }

  function onCrash() {
    const p = boat.position;
    debris.spawn(p.x, p.z);
    splinters(p.x, 0.4, p.z, Math.round(18 * dens));
    splashColumn(p.x + boat.forward.x * 1.5, p.z + boat.forward.z * 1.5, 0.9, 1.1);
    fx.post?.splash(0.6);
  }

  /* ---------------- catches ---------------- */
  const css = (rgb) => `rgb(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0})`;
  function onCatchAt(e) {
    const x = coords.wx(e.x), z = coords.wz(e.d);
    if (e.kind === 'zen') {
      labels.add(`+${e.base}${e.combo > 1 ? ` \u00d7${e.combo}` : ''}`, x, 1.1, z, '#ffd878', 1.9);
      goldenMotes(x, 0.9, z);
    } else if (e.kind === 'lotus') {
      labels.add(`+${e.base}`, x, 0.9, z, '#ffb2c8', 1.6);
    } else if (e.kind === 'butterfly') {
      labels.add(`+${e.base}${e.combo > 1 ? ` \u00d7${e.combo}` : ''}`, x, 1.1, z, css(sim.pal?.hi ?? [255, 240, 220]), 1.5);
    } else if (e.base > 0) {
      labels.add(`+${e.base}`, x, 1.1, z, '#bdf4ff', 1.5);
    }
  }

  function goldenMotes(x, y, z) {
    const n = Math.round(36 * dens);
    for (let i = 0; i < n; i++) {
      prep(T, i % 3 ? CELL.MOTE : CELL.STAR, MODE.BILL, 0);
      const a = (i / n) * 6.28 * 2, sp = 0.5 + rand() * 0.5;
      T.x = x + Math.cos(a) * 0.15; T.y = y + rand() * 0.2; T.z = z + Math.sin(a) * 0.15;
      T.vx = -Math.sin(a) * sp + Math.cos(a) * 0.3; T.vy = 0.4 + rand() * 0.8; T.vz = Math.cos(a) * sp + Math.sin(a) * 0.3;
      T.swirl = 3.6 + rand() * 1.5; T.grav = -0.55; T.drag = 0.5;
      T.life = 1.5 + rand() * 0.8; T.size0 = i % 3 ? 0.03 + rand() * 0.03 : 0.09; T.size1 = T.size0 * 0.4;
      T.r = 3.2; T.g = 2.3; T.b = 0.9; T.a = 1; T.sparkle = 0.5; T.fadeIn = 0.04; T.fadeOut = 0.55;
      X.emit(T);
    }
  }

  function onLotus() {
    // nearest lotus that was just picked: the sim reports position in catchAt; use the boat's net reach
    const p = boat.position, f = boat.forward;
    const x = lotusAt.x ?? p.x + f.x * 3.5, z = lotusAt.z ?? p.z + f.z * 3.5;
    const y = water.heightAt(x, z);
    petals.burst(x, y, z, Math.round(14 * dens) + 4, 1);
    for (let i = 0; i < 16; i++) {
      prep(T, CELL.MOTE, MODE.BILL, 0);
      const a = (i / 16) * 6.28;
      T.x = x + Math.cos(a) * 0.4; T.y = y + 0.2; T.z = z + Math.sin(a) * 0.4;
      T.vx = Math.cos(a) * 0.5; T.vy = 0.8 + rand() * 0.6; T.vz = Math.sin(a) * 0.5; T.drag = 0.8;
      T.life = 1.2 + rand() * 0.6; T.size0 = 0.07; T.size1 = 0.03;
      T.r = 2.4; T.g = 1.2; T.b = 1.6; T.a = 0.9; T.sparkle = 0.4; T.fadeIn = 0.05;
      X.emit(T);
    }
    lotusAt.x = lotusAt.z = null;
  }
  const lotusAt = { x: null, z: null };

  function onStillness() {
    const p = boat.position;
    stillRing(p.x, p.z);
    timers.ring2 = 0.7; timers.ringX = p.x; timers.ringZ = p.z;
  }
  function stillRing(x, z) {
    prep(T, CELL.RING, MODE.FLAT, 0);
    T.x = x; T.y = 0; T.z = z; T.life = 5; T.size0 = 1.5; T.size1 = 40;
    T.r = 1.1; T.g = 1.25; T.b = 1.5; T.a = 0.55; T.flags = FLAG.SURFACE; T.fadeIn = 0.06; T.fadeOut = 0.35;
    X.emit(T);
  }

  /* ---------------- sim particles ---------------- */
  const wm = new WeakMap();
  const recs = [], free = [];
  function record(p, frameIndex) {
    let r = wm.get(p);
    if (!r) {
      r = free.pop() ?? { p: null, life0: 1, seed: 0, r: 1, g: 1, b: 1, seen: 0, y0: 0 };
      r.p = p; r.life0 = Math.max(0.05, p.life); r.seed = rand();
      const c = p.col ?? [255, 255, 255];
      r.r = lin(c[0]); r.g = lin(c[1]); r.b = lin(c[2]);
      r.y0 = p.glow ? 0.55 + rand() * 0.35 : 0.25;
      wm.set(p, r); recs.push(r);
    }
    r.seen = frameIndex;
    return r;
  }

  function drawSim(frame) {
    const list = sim.particles, t = frame.time;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (p.life <= 0) continue;
      const r = record(p, frame.index);
      const k = Math.min(1, Math.max(0, 1 - p.life / r.life0));
      const x = coords.wx(p.x), z = coords.wz(p.d);
      const fade = Math.pow(Math.max(0, p.life / r.life0), 0.7);
      if (p.glow) {
        prep(T, CELL.SPARK, MODE.BILL, 0);
        T.x = x; T.z = z; T.y = r.y0 + 1.9 * k - 1.2 * k * k;
        const tw = 0.6 + 0.4 * Math.sin(t * 31 + r.seed * 50);
        const hdr = 3.2 * tw;
        T.r = r.r * hdr + 0.3; T.g = r.g * hdr + 0.3; T.b = r.b * hdr + 0.3;
        T.size0 = p.r * S * (1.5 - 0.7 * k); T.a = fade; T.rot = r.seed * 6;
        X.direct(T);
      } else if (p.foam) {
        prep(T, CELL.FOAM, MODE.FLAT, 1);
        T.x = x; T.z = z; T.y = water.heightAt(x, z) + 0.015;
        T.size0 = p.r * S * 3.2 * (1 + 0.6 * k); T.r = T.g = T.b = 0.92; T.a = 0.55 * fade * Math.min(1, k * 8);
        T.rot = r.seed * 6.28 + k * 0.6;
        A.direct(T);
      } else {
        const splinter = r.seed < 0.5;
        prep(T, splinter ? CELL.SHARD : CELL.SPARK, splinter ? MODE.BILL : MODE.STREAK, 1);
        T.x = x; T.z = z; T.y = r.y0 + 1.6 * k - 2.2 * k * k;
        if (T.y < 0.02) continue;
        T.vx = p.vx * S; T.vz = -p.vd * S; T.vy = 1.6 - 4.4 * k;
        T.size0 = p.r * S * (splinter ? 1.6 : 0.5); T.rot = r.seed * 12 + k * 9;
        if (splinter) { T.r = r.r * 0.45; T.g = r.g * 0.36; T.b = r.b * 0.24; } else { T.r = T.g = T.b = 0.9; }
        T.a = fade; T.stretch = 0.04;
        A.direct(T);
      }
    }
    // release records whose particle has left the list
    for (let i = recs.length - 1; i >= 0; i--) {
      const r = recs[i];
      if (r.seen !== frame.index) {
        wm.delete(r.p); r.p = null; free.push(r);
        recs[i] = recs[recs.length - 1]; recs.pop();
      }
    }
  }

  /* ---------------- timed effects ---------------- */
  function timed(frame) {
    const dt = frame.wdt;
    if (timers.ring2 > 0) { timers.ring2 -= dt; if (timers.ring2 <= 0) stillRing(timers.ringX, timers.ringZ); }
    if (timers.shield > 0) {
      timers.shield -= frame.dt;
      const prog = 1 - timers.shield / 1.3;
      const per = Math.round(4 * dens) + 1;
      const fwd = boat.forward, sp = boat.speed;
      for (let i = 0; i < per; i++) {
        timers.shieldA += 0.22;
        const a = timers.shieldA * 2.2;
        v.set(Math.cos(a) * HULL.beam * 0.85, 0.15 + prog * 1.1 + rand() * 0.1, Math.sin(a) * HULL.length * 0.58).applyMatrix4(boat.root.matrixWorld);
        prep(T, rand() < 0.4 ? CELL.STAR : CELL.SPARK, MODE.BILL, 0);
        T.x = v.x; T.y = v.y; T.z = v.z; T.vx = fwd.x * sp; T.vz = fwd.z * sp; T.vy = 0.3;
        T.life = 0.5 + rand() * 0.4; T.size0 = 0.09 + rand() * 0.06; T.size1 = 0.02;
        T.r = 0.7; T.g = 2.2; T.b = 3.0; T.a = 1; T.sparkle = 0.5; T.fadeIn = 0.05; T.fadeOut = 0.4;
        X.emit(T);
      }
    }
  }

  const ev = ctx.events;
  unsub.push(ev.on('rockHit', onRockHit));
  unsub.push(ev.on('crash', onCrash));
  unsub.push(ev.on('catchAt', (e) => { if (e.kind === 'lotus') { lotusAt.x = coords.wx(e.x); lotusAt.z = coords.wz(e.d); } onCatchAt(e); }));
  unsub.push(ev.on('lotus', onLotus));
  unsub.push(ev.on('shieldGain', () => { timers.shield = 1.3; }));
  unsub.push(ev.on('stillness', onStillness));

  /** Water hits from pooled droplets. */
  let rippleBudget = 0;
  A.onHit = (x, y, z, flags) => {
    if ((flags & FLAG.SPLASH) && A.free > 50) {
      prep(T, CELL.CROWN, MODE.COLUMN, 1);
      T.x = x; T.y = y; T.z = z; T.life = 0.22; T.size0 = 0.05; T.size1 = 0.16; T.a = 0.6; T.fadeIn = 0.05; T.fadeOut = 0.3;
      A.emit(T);
    }
    if ((flags & FLAG.RIPPLE) && rippleBudget > 0 && rand() < 0.2) { rippleBudget--; water.addRipple(x, z, 0.06, -0.004, 0.1); }
  };

  return {
    update(frame) { rippleBudget = 4; timed(frame); },
    drawSim,
    reset() { timers.shield = 0; timers.ring2 = -1; },
    dispose() { for (const u of unsub) u(); },
    splashColumn,
  };
}
