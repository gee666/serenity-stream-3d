// Continuous emitters: bow spray and wake, bank scrape, sinking bubbles, spirit
// motes, wind spray and gust warnings, stillness motes, golden-hour pollen and
// sun glints on the water. All emit into the shared sprite pools.
import { CELL } from './atlas.js';
import { MODE, FLAG, prep } from './sprites.js';

const rand = Math.random;
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

export function createEmitters(fx) {
  const { ctx, A, X, petals } = fx;
  const { THREE, env, water, boat, riverGeo, quality, HULL, camera, sim } = ctx;
  const T = fx.T;
  const dens = quality.density;
  const v = new THREE.Vector3(), viewDir = new THREE.Vector3();
  const acc = { bow: 0, mist: 0, side: 0, stern: 0, scrape: 0, sink: 0, spirit: 0, pollen: 0, glint: 0, gustS: 0, gustW: 0, still: 0, slam: 0, sheet: 0 };
  let lastPitch = 0, pitchRate = 0, gustPrev = 0, streamed = false;

  function local(x, y, z) { return v.set(x, y, z).applyMatrix4(boat.root.matrixWorld); }

  function droplet(x, y, z, vx, vy, vz, size, alpha, lit = 1) {
    prep(T, CELL.SPARK, MODE.STREAK, lit);
    T.x = x; T.y = y; T.z = z; T.vx = vx; T.vy = vy; T.vz = vz;
    T.life = 0.6 + rand() * 0.6; T.size0 = size; T.size1 = size * 0.8;
    T.r = T.g = T.b = 0.92; T.a = alpha; T.grav = 9.8; T.drag = 0.8;
    T.flags = FLAG.HIT_WATER | FLAG.RIPPLE; T.stretch = 0.035; T.fadeIn = 0.02; T.fadeOut = 0.8;
    A.emit(T);
  }

  function mist(x, y, z, vx, vy, vz, s0, s1, alpha, life) {
    prep(T, CELL.MIST, MODE.BILL, 1);
    T.x = x; T.y = y; T.z = z; T.vx = vx; T.vy = vy; T.vz = vz;
    T.life = life; T.size0 = s0; T.size1 = s1; T.a = alpha; T.drag = 2.2; T.grav = -0.1;
    T.rot = rand() * 6.28; T.rotV = (rand() - 0.5) * 0.8; T.fadeIn = 0.15; T.fadeOut = 0.4;
    T.r = T.g = T.b = 0.95;
    A.emit(T);
  }

  function boatSpray(dt) {
    const fwd = boat.forward, right = boat.right;
    // swift water: the hull ploughs through standing waves, so spray even at drift speed
    const rap = water.rapid ?? 0;
    const sp = boat.speed, k = Math.max(sat(boat.relSpeed / 9), 0.85 * rap);
    const thr = (boat.throttle > 0 ? 1.7 : boat.throttle < 0 ? 0.6 : 1) * (1 + 1.6 * rap);
    // bow slams: pitch rate going bow-down quickly
    const pr = (boat.pitch - lastPitch) / Math.max(dt, 1e-3);
    lastPitch = boat.pitch;
    pitchRate += (pr - pitchRate) * Math.min(1, dt * 20);
    const slam = sat((-pitchRate - 0.12) * 4) * (0.4 + k) * (1 + rap);
    const bvx = fwd.x * sp, bvz = fwd.z * sp;
    if (boat.sink > 0.4) return;

    // bow: fine droplets thrown forward and sideways
    acc.bow += dt * (90 * k * k * thr + 220 * slam) * dens;
    while (acc.bow >= 1) {
      acc.bow -= 1;
      const s = rand() < 0.5 ? -1 : 1;
      local(s * (0.05 + rand() * 0.12), 0.08 + rand() * 0.1, HULL.bowZ + 0.12 + rand() * 0.3);
      const out = (0.8 + rand() * 2.0) * (0.4 + k) * (1 + slam), up = (0.7 + rand() * 2.2) * (0.3 + k) * (1 + slam * 0.8);
      const fw = 0.85 + rand() * 0.12;
      droplet(v.x, v.y, v.z, bvx * fw + right.x * s * out, up, bvz * fw + right.z * s * out, 0.009 + rand() * 0.016, 0.75);
    }
    // bow sheets: clusters of white water peeling off both sides of the stem
    acc.sheet += dt * (34 * k * thr + 80 * slam) * dens;
    while (acc.sheet >= 1) {
      acc.sheet -= 1;
      const s = rand() < 0.5 ? -1 : 1;
      local(s * (0.08 + rand() * 0.18), 0.02 + rand() * 0.08, HULL.bowZ + 0.25 + rand() * 0.35);
      prep(T, CELL.SPRAY, MODE.BILL, 1);
      const out = (1.2 + rand() * 1.6) * (0.5 + k) * (1 + slam), fw = 0.9 + rand() * 0.08;
      T.x = v.x; T.y = v.y; T.z = v.z;
      T.vx = bvx * fw + right.x * s * out; T.vy = (0.9 + rand() * 1.4) * (0.4 + k) * (1 + slam); T.vz = bvz * fw + right.z * s * out;
      T.life = 0.35 + rand() * 0.3; T.size0 = 0.08 + 0.06 * k; T.size1 = 0.3 + 0.25 * k + 0.3 * slam;
      T.a = 0.35 + 0.3 * k; T.grav = 5; T.drag = 1.2; T.rot = rand() * 6.28; T.rotV = (rand() - 0.5) * 3;
      T.r = T.g = T.b = 0.95; T.flags = FLAG.HIT_WATER | FLAG.WATER_FADE; T.fadeIn = 0.05; T.fadeOut = 0.45;
      A.emit(T);
    }
    // bow mist, rim-lit against the light
    acc.mist += dt * (10 * k * thr + 30 * slam) * dens;
    while (acc.mist >= 1) {
      acc.mist -= 1;
      const s = rand() < 0.5 ? -1 : 1;
      local(s * (0.15 + rand() * 0.3), 0.15 + rand() * 0.2, HULL.bowZ + 0.3 + rand() * 0.5);
        mist(v.x, v.y, v.z, bvx * 0.75 + right.x * s * 0.9, 0.35, bvz * 0.75 + right.z * s * 0.9, 0.18, 0.7 + rand() * 0.5, 0.08 + 0.12 * k + 0.12 * slam, 0.7 + rand() * 0.4);
    }
    // along the hull: spray peeling off the chines
    acc.side += dt * 50 * k * k * thr * dens;
    while (acc.side >= 1) {
      acc.side -= 1;
      const s = rand() < 0.5 ? -1 : 1, lz = HULL.bowZ * (0.3 + rand() * 0.6);
      local(s * HULL.beam * 0.5 * (1 - Math.pow(lz / HULL.bowZ, 2) * 0.6), 0.03, lz);
      const out = 0.5 + rand() * 1.2 * k;
      droplet(v.x, v.y, v.z, bvx * 0.85 + right.x * s * out, 0.4 + rand() * 1.1 * k, bvz * 0.85 + right.z * s * out, 0.008 + rand() * 0.01, 0.6);
    }
    // stern: foam flecks and bubbles left on the surface
    acc.stern += dt * (16 + 40 * k) * dens;
    while (acc.stern >= 1) {
      acc.stern -= 1;
      const bubble = rand() < 0.35;
      prep(T, bubble ? CELL.BUBBLE : CELL.FOAM, MODE.FLAT, 1);
      local((rand() - 0.5) * 0.9, 0, HULL.sternZ + 0.15 + rand() * 0.4);
      T.x = v.x; T.y = 0; T.z = v.z; T.vx = (rand() - 0.5) * 0.4 + right.x * (rand() - 0.5); T.vz = (rand() - 0.5) * 0.4;
      T.life = 1.4 + rand() * 1.6; T.size0 = bubble ? 0.03 + rand() * 0.04 : 0.1 + rand() * 0.12; T.size1 = bubble ? T.size0 : T.size0 * 2.4;
      T.a = bubble ? 0.7 : 0.32 + 0.25 * k; T.flags = FLAG.SURFACE; T.drag = 1.5; T.rot = rand() * 6.28; T.rotV = (rand() - 0.5) * 0.5;
      T.fadeIn = 0.08; T.fadeOut = 0.45;
      A.emit(T);
    }
  }

  function scrape(dt) {
    if (!boat.scraping) return;
    const side = Math.sign(boat.position.x - riverGeo.riverCenter(boat.position.z)) || 1;
    const right = boat.right, fwd = boat.forward, sp = boat.speed;
    acc.scrape += dt * 110 * dens;
    while (acc.scrape >= 1) {
      acc.scrape -= 1;
      const lz = HULL.bowZ * 0.5 + rand() * 2.6;
      local(side * HULL.beam * 0.52, 0.05, lz);
      const out = 0.8 + rand() * 2.4, up = 1 + rand() * 2.5;
      const vx = fwd.x * sp * 0.4 + right.x * side * out, vz = fwd.z * sp * 0.4 + right.z * side * out;
      if (rand() < 0.5) {
        prep(T, CELL.MUD, MODE.BILL, 1);
        T.x = v.x; T.y = v.y; T.z = v.z; T.vx = vx; T.vy = up; T.vz = vz;
        T.life = 0.9; T.size0 = T.size1 = 0.04 + rand() * 0.08;
        T.r = 0.16 + rand() * 0.06; T.g = 0.12; T.b = 0.07; T.a = 0.95; T.grav = 9.8; T.drag = 0.6;
        T.rot = rand() * 6.28; T.rotV = (rand() - 0.5) * 8; T.flags = FLAG.HIT_WATER | FLAG.SPLASH; T.fadeIn = 0.02; T.fadeOut = 0.85;
        A.emit(T);
      } else {
        droplet(v.x, v.y, v.z, vx, up * 0.8, vz, 0.012 + rand() * 0.012, 0.7);
      }
      if (rand() < 0.15) mist(v.x, v.y + 0.1, v.z, vx * 0.3, 0.3, vz * 0.3, 0.2, 0.9, 0.12, 0.8);
    }
  }

  function sinking(dt) {
    const s = boat.sink;
    if (s <= 0.02 || s >= 0.99) return;
    acc.sink += dt * (50 + 60 * (1 - s)) * dens;
    const p = boat.position;
    while (acc.sink >= 1) {
      acc.sink -= 1;
      prep(T, CELL.BUBBLE, MODE.FLAT, 1);
      const a = rand() * 6.28, r = Math.sqrt(rand()) * 1.6;
      T.x = p.x + Math.cos(a) * r; T.y = 0; T.z = p.z + Math.sin(a) * r * 1.6;
      T.life = 0.5 + rand() * 1.1; T.size0 = 0.03 + rand() * 0.06; T.size1 = T.size0 * 1.6;
      T.a = 0.8; T.flags = FLAG.SURFACE; T.fadeIn = 0.15; T.fadeOut = 0.7;
      A.emit(T);
      if (rand() < 0.06) water.addRipple(T.x, T.z, 0.12, -0.006, 0.2);
    }
  }

  function spirit(dt) {
    const s = boat.spirit;
    if (s <= 0 || s >= 1) return;
    acc.spirit += dt * 70 * (1 - s * 0.7) * dens;
    while (acc.spirit >= 1) {
      acc.spirit -= 1;
      prep(T, CELL.MOTE, MODE.BILL, 0);
      local((rand() - 0.5) * HULL.beam, HULL.freeboard * rand() * 1.2, HULL.bowZ + rand() * HULL.length);
      T.x = v.x; T.y = v.y; T.z = v.z; T.vx = (rand() - 0.5) * 0.3; T.vy = 0.35 + rand() * 0.7; T.vz = (rand() - 0.5) * 0.3;
      T.life = 2.5 + rand() * 2; T.size0 = 0.04 + rand() * 0.05; T.size1 = T.size0 * 0.5;
      T.r = 1.5; T.g = 1.75; T.b = 2.1; T.a = 0.9; T.grav = -0.08; T.swirl = (rand() - 0.5) * 1.2; T.sparkle = 0.35;
      T.fadeIn = 0.2; T.fadeOut = 0.5;
      X.emit(T);
    }
  }

  function windFx(dt) {
    const wd = env.weather.wind, wnd = env.wind, cp = camera.position;
    const gw = Math.max(env.weather.gustWarn, sim.weather?.gustWarn ?? 0);
    // blown spray streaks across the water in gusts
    const g = sat(wnd.gust * wd * 1.3 + Math.abs(env.weather.windX) * 0.8);
    acc.gustS += dt * 70 * g * dens;
    const ws = 7 + 6 * wnd.gust;
    while (acc.gustS >= 1) {
      acc.gustS -= 1;
      const a = rand() * 6.28, r = 2 + rand() * 26;
      const x = cp.x + Math.cos(a) * r, z = cp.z + Math.sin(a) * r;
      if (riverGeo.shoreDistance(x, z) > -0.5) continue;
      prep(T, CELL.SPARK, MODE.STREAK, 1);
      T.x = x; T.y = water.heightAt(x, z) + 0.06 + rand() * 0.25; T.z = z;
      T.vx = wnd.x * ws + env.weather.windX * 5; T.vy = 0.2 + rand() * 0.5; T.vz = wnd.z * ws;
      T.life = 0.5 + rand() * 0.5; T.size0 = T.size1 = 0.015 + rand() * 0.015; T.a = 0.4; T.grav = 2.5;
      T.stretch = 0.09; T.flags = FLAG.HIT_WATER; T.fadeIn = 0.2; T.fadeOut = 0.5;
      A.emit(T);
    }
    // gust warning: a line of darkened, ruffled air rushing in from the gust side
    if (gw > 0.02) {
      const side = -(sim.weather?.gustDirection ?? 1);
      const b = boat.position;
      const off = side * (4 + 16 * (1 - gw));
      acc.gustW += dt * 90 * gw * dens;
      while (acc.gustW >= 1) {
        acc.gustW -= 1;
        const z = b.z + (rand() - 0.6) * 50;
        const x = b.x + off + (rand() - 0.5) * 3;
        if (riverGeo.shoreDistance(x, z) > 2) continue;
        const dark = rand() < 0.6;
        if (dark) {
          prep(T, CELL.FOAM, MODE.FLAT, 0);
          T.x = x; T.y = 0; T.z = z; T.vx = -side * 16; T.vz = wnd.z * 2;
          T.life = 0.45 + rand() * 0.3; T.size0 = 1.2 + rand(); T.size1 = T.size0 * 1.8;
          T.r = env.fogColor.r * 0.12; T.g = env.fogColor.g * 0.14; T.b = env.fogColor.b * 0.16; T.a = 0.22 * gw;
          T.flags = FLAG.SURFACE; T.rot = rand() * 6.28; T.fadeIn = 0.3; T.fadeOut = 0.4;
          A.emit(T);
        } else {
          prep(T, CELL.SPARK, MODE.STREAK, 1);
          T.x = x; T.y = 0.08 + rand() * 0.6; T.z = z; T.vx = -side * (12 + rand() * 6); T.vy = 0.3; T.vz = wnd.z * 2;
          T.life = 0.4 + rand() * 0.3; T.size0 = T.size1 = 0.015; T.a = 0.45 * gw; T.stretch = 0.08; T.grav = 1;
          T.fadeIn = 0.2; T.fadeOut = 0.5;
          A.emit(T);
        }
      }
      if (!streamed && gw > 0.15) { petals.stream(side, Math.round(30 * dens)); streamed = true; }
    } else if (gustPrev <= 0.02) streamed = false;
    gustPrev = gw;
  }

  function stillnessMotes(dt) {
    const s = env.stillness;
    if (s < 0.03) return;
    acc.still += dt * 26 * s * dens;
    const p = boat.position;
    while (acc.still >= 1) {
      acc.still -= 1;
      prep(T, CELL.MOTE, MODE.BILL, 0);
      const a = rand() * 6.28, r = 1.5 + Math.sqrt(rand()) * 14;
      T.x = p.x + Math.cos(a) * r; T.y = 0.3 + rand() * 3.2; T.z = p.z + Math.sin(a) * r - 4;
      T.vx = (rand() - 0.5) * 0.12; T.vy = (rand() - 0.3) * 0.08; T.vz = (rand() - 0.5) * 0.12;
      T.life = 4 + rand() * 4; T.size0 = T.size1 = 0.03 + rand() * 0.04;
      T.r = 1.7; T.g = 1.6; T.b = 1.3; T.a = 0.85; T.sparkle = 0.4; T.fadeIn = 0.25; T.fadeOut = 0.6;
      X.emit(T);
    }
  }

  function pollen(dt) {
    const p = env.phase;
    const golden = Math.exp(-Math.pow((p - 2.25) / 0.55, 2)) + 0.3 * Math.exp(-Math.pow((p - 1) / 0.6, 2));
    const amt = golden * (1 - env.weather.rain) * (1 - 0.6 * env.overcast) * env.daylight;
    if (amt < 0.02) return;
    acc.pollen += dt * 40 * amt * dens;
    const cp = camera.position;
    camera.getWorldDirection(viewDir);
    const wnd = env.wind;
    while (acc.pollen >= 1) {
      acc.pollen -= 1;
      prep(T, CELL.MOTE, MODE.BILL, 1);
      const r = 2 + rand() * 20, a = (rand() - 0.5) * 2.2 + Math.atan2(viewDir.x, viewDir.z);
      T.x = cp.x + Math.sin(a) * r; T.z = cp.z + Math.cos(a) * r; T.y = Math.max(0.3, cp.y + (rand() - 0.6) * 4);
      T.vx = wnd.x * (0.3 + wnd.strength) + (rand() - 0.5) * 0.15; T.vy = (rand() - 0.5) * 0.1; T.vz = wnd.z * (0.3 + wnd.strength);
      T.life = 5 + rand() * 4; T.size0 = T.size1 = 0.012 + rand() * 0.014;
      T.r = 1.0; T.g = 0.85; T.b = 0.55; T.a = 0.55; T.sparkle = 0.5; T.swirl = (rand() - 0.5) * 0.6;
      T.fadeIn = 0.25; T.fadeOut = 0.6;
      X.emit(T);
    }
  }

  function glints(dt) {
    const sd = env.sunDir;
    if (sd.y < 0.03 || env.night > 0.5) return;
    const amt = sat(env.weather.sun * 1.3 + 0.25 * (1 - env.overcast)) * (1 - env.overcast * 0.8) * sat(sd.y * 8);
    if (amt < 0.03) return;
    acc.glint += dt * 70 * amt * dens;
    const cp = camera.position;
    const el = Math.asin(Math.min(1, sd.y));
    const az = Math.atan2(sd.x, sd.z);
    const camH = Math.max(0.6, cp.y);
    const sc = env.sunColor;
    while (acc.glint >= 1) {
      acc.glint -= 1;
      const e = Math.min(1.45, Math.max(0.025, el + (rand() + rand() + rand() - 1.5) * 0.18));
      const dist = Math.min(70, camH / Math.tan(e));
      if (dist < 1.5) continue;
      const a = az + (rand() + rand() - 1) * (0.06 + 0.35 / (1 + dist * 0.15));
      const x = cp.x + Math.sin(a) * dist, z = cp.z + Math.cos(a) * dist;
      if (riverGeo.shoreDistance(x, z) > -0.6) continue;
      prep(T, CELL.GLINT, MODE.BILL, 0);
      T.x = x; T.y = water.heightAt(x, z) + 0.02; T.z = z;
      T.life = 0.1 + rand() * 0.25; T.size0 = 0.012 + dist * 0.002; T.size1 = T.size0 * 1.3;
      const k = 0.9 + rand() * 0.8;
      T.r = sc.r * k; T.g = sc.g * k; T.b = sc.b * k; T.a = 1; T.fadeIn = 0.3; T.fadeOut = 0.45;
      X.emit(T);
    }
  }

  return {
    update(frame) {
      const dt = frame.wdt;
      if (dt <= 0) return;
      boatSpray(dt);
      scrape(dt);
      sinking(dt);
      spirit(frame.dt);
      windFx(dt);
      stillnessMotes(dt);
      pollen(dt);
      if (!quality.mobile) glints(frame.dt);
    },
    reset() { for (const k in acc) acc[k] = 0; lastPitch = boat.pitch; pitchRate = 0; },
  };
}
