// Feedback for the gameplay extras and a nicer butterfly catch:
//   wisp / wispChain      rising sparkle + soft ring; a double ribbon of light spiralling up the boat
//   nearMiss              a fan of spray thrown between hull and stone, slow air streaks
//   multiCatch            a second burst and a ring at the net
//   leap / leapLand / koi a warning swirl, splash columns, droplets, a gold burst into the net
//   bell                  rings of light expanding from under the bridge, ripples below
//   intention(s)          a calm bloom of petals and light around the boat
//   butterfly catch       wing-coloured motes that drift into the net, a flash on the hoop
// Everything is emitted into the shared sprite pools; homing motes and ribbons are
// small fixed pools of their own, drawn with `direct()` (no extra draw calls).
import { CELL } from './atlas.js';
import { MODE, FLAG, prep } from './sprites.js';

const rand = Math.random;
const HOVER = 0.5;        // spirit lights float this high (objects/wisps.js)
const KOI_Y0 = -0.3, KOI_ARC = 1.9; // leaping koi body centre (fauna/leaper.js)
const BELL_Y = 3.1;       // bell under the bridge deck, metres above the water
const MOTES = 96, RIBBONS = 2;

// warm palette for wisps: cool spirit blue at the first light, gold at the last
const W0 = [0.55, 0.86, 1.0], W1 = [1.0, 0.78, 0.38];

export function createFeedback(fx) {
  const { ctx, A, X, T, petals, post } = fx;
  const { THREE, water, boat, coords, S, quality, HULL, river, sim, events } = ctx;
  const dens = Math.min(1.2, quality.density);
  const v = new THREE.Vector3(), tip = new THREE.Vector3();
  const unsub = [];

  /* ---------------- homing motes (fly into the net) ---------------- */
  const M = new Float32Array(MOTES * 12); // x y z vx vy vz age life r g b size
  let mN = 0;
  function mote(x, y, z, vx, vy, vz, life, r, g, b, size) {
    if (mN >= MOTES) return;
    const o = mN++ * 12;
    M[o] = x; M[o + 1] = y; M[o + 2] = z; M[o + 3] = vx; M[o + 4] = vy; M[o + 5] = vz;
    M[o + 6] = 0; M[o + 7] = life; M[o + 8] = r; M[o + 9] = g; M[o + 10] = b; M[o + 11] = size;
  }
  function netTip() {
    const t = ctx.mods.boat?.netTip;
    if (t) return t.getWorldPosition(tip);
    return tip.set(HULL.netPivot.x, HULL.netPivot.y, HULL.bowZ - 1.6).applyMatrix4(boat.root.matrixWorld);
  }
  function drawMotes(frame) {
    const dt = frame.wdt;
    if (!mN) return;
    netTip();
    let i = 0;
    while (i < mN) {
      const o = i * 12;
      M[o + 6] += dt;
      const age = M[o + 6], life = M[o + 7];
      if (age >= life) { mN--; if (i !== mN) M.copyWithin(o, mN * 12, mN * 12 + 12); continue; }
      const k = age / life;
      if (dt > 0) {
        // spring towards the hoop that tightens with age: a drift, then a soft swallow
        const pull = 4 + 26 * k * k, damp = Math.exp(-(2.2 + 4 * k) * dt);
        M[o + 3] = (M[o + 3] + (tip.x - M[o]) * pull * dt) * damp;
        M[o + 4] = (M[o + 4] + (tip.y - M[o + 1]) * pull * dt) * damp;
        M[o + 5] = (M[o + 5] + (tip.z - M[o + 2]) * pull * dt) * damp;
        M[o] += (M[o + 3] + boat.forward.x * boat.speed * k) * dt;
        M[o + 1] += M[o + 4] * dt;
        M[o + 2] += (M[o + 5] + boat.forward.z * boat.speed * k) * dt;
      }
      prep(T, i & 3 ? CELL.MOTE : CELL.STAR, MODE.BILL, 0);
      T.x = M[o]; T.y = M[o + 1]; T.z = M[o + 2];
      const tw = 0.75 + 0.25 * Math.sin(frame.time * 19 + i * 2.1);
      const env = Math.min(1, age * 8) * (1 - k * k * k);
      T.r = M[o + 8] * tw; T.g = M[o + 9] * tw; T.b = M[o + 10] * tw; T.a = env;
      T.size0 = M[o + 11] * (1 - 0.5 * k); T.rot = i;
      X.direct(T);
      i++;
    }
  }

  /* ---------------- ribbons of light (wisp chain) ---------------- */
  const rib = [];
  for (let i = 0; i < RIBBONS; i++) rib.push({ t: -1, dur: 1.7, acc: 0, ph: 0, side: 1 });
  function ribbons(dt) {
    for (const r of rib) {
      if (r.t < 0) continue;
      r.t += dt;
      if (r.t > r.dur) { r.t = -1; continue; }
      r.acc += dt * 120 * dens;
      const n = r.acc | 0; r.acc -= n;
      for (let k = 0; k < n; k++) {
        const u = Math.min(1, (r.t - dt * (k / Math.max(n, 1))) / r.dur);
        for (let s = 0; s < 2; s++) {
          const a = r.ph + s * Math.PI + u * Math.PI * 3.2 * r.side;
          const rad = HULL.beam * (0.95 - 0.35 * u);
          v.set(Math.cos(a) * rad, 0.25 + 2.3 * u * u, HULL.sternZ + 0.4 + (HULL.bowZ - 0.8 - HULL.sternZ) * u).applyMatrix4(boat.root.matrixWorld);
          const c = s ? W1 : W0;
          prep(T, CELL.MOTE, MODE.BILL, 0);
          T.x = v.x + (rand() - 0.5) * 0.05; T.y = v.y; T.z = v.z + (rand() - 0.5) * 0.05;
          T.vx = boat.forward.x * boat.speed * 0.92; T.vz = boat.forward.z * boat.speed * 0.92; T.vy = 0.35;
          T.life = 0.7 + rand() * 0.5; T.size0 = 0.07; T.size1 = 0.02;
          T.r = c[0] * 2.6; T.g = c[1] * 2.6; T.b = c[2] * 2.6; T.a = 0.8; T.sparkle = 0.3; T.fadeIn = 0.02; T.fadeOut = 0.3;
          X.emit(T);
        }
      }
      if (r.t + dt > r.dur && r.t <= r.dur) starBurst(v.x, v.y, v.z, 1.0, 0.85, 0.5, 30);
    }
  }

  /* ---------------- building blocks ---------------- */
  function ringOnWater(x, z, s0, s1, life, r, g, b, a, add = true) {
    prep(T, CELL.RING, MODE.FLAT, add ? 0 : 1);
    T.x = x; T.y = water.heightAt(x, z) + 0.02; T.z = z; T.life = life; T.size0 = s0; T.size1 = s1;
    T.r = r; T.g = g; T.b = b; T.a = a; T.flags = FLAG.SURFACE; T.fadeIn = 0.04; T.fadeOut = 0.3;
    (add ? X : A).emit(T);
  }
  function airRing(x, y, z, s0, s1, life, r, g, b, a) {
    prep(T, CELL.SHOCK, MODE.BILL, 0);
    T.x = x; T.y = y; T.z = z; T.life = life; T.size0 = s0; T.size1 = s1;
    T.r = r; T.g = g; T.b = b; T.a = a; T.fadeIn = 0.03; T.fadeOut = 0.25;
    X.emit(T);
  }
  function starBurst(x, y, z, r, g, b, n, speed = 2.2) {
    n = Math.round(n * dens);
    for (let i = 0; i < n; i++) {
      prep(T, i % 4 ? CELL.MOTE : CELL.STAR, MODE.BILL, 0);
      const a = rand() * 6.28, e = (rand() - 0.3) * 1.4, sp = speed * (0.4 + rand() * 0.6);
      T.x = x; T.y = y; T.z = z;
      T.vx = Math.cos(a) * Math.cos(e) * sp + boat.forward.x * boat.speed * 0.8;
      T.vy = Math.sin(e) * sp + 0.4;
      T.vz = Math.sin(a) * Math.cos(e) * sp + boat.forward.z * boat.speed * 0.8;
      T.drag = 2.6; T.grav = -0.25; T.life = 0.8 + rand() * 0.7;
      T.size0 = i % 4 ? 0.04 + rand() * 0.04 : 0.12; T.size1 = T.size0 * 0.3;
      T.r = r * 3; T.g = g * 3; T.b = b * 3; T.a = 1; T.sparkle = 0.45; T.fadeIn = 0.02; T.fadeOut = 0.45;
      X.emit(T);
    }
  }
  function droplets(x, y, z, n, vx, vy, vz, spread, up, size = 0.02) {
    n = Math.round(n * dens);
    for (let i = 0; i < n; i++) {
      prep(T, CELL.SPARK, MODE.STREAK, 1);
      const a = rand() * 6.28;
      T.x = x; T.y = y; T.z = z;
      T.vx = vx + Math.cos(a) * spread * rand(); T.vy = vy + up * (0.4 + rand() * 0.6); T.vz = vz + Math.sin(a) * spread * rand();
      T.life = 1.4; T.size0 = T.size1 = size * (0.5 + rand()); T.a = 0.85; T.grav = 9.8; T.drag = 0.5;
      T.flags = FLAG.HIT_WATER | FLAG.SPLASH | FLAG.RIPPLE; T.stretch = 0.04; T.fadeIn = 0.01; T.fadeOut = 0.9;
      A.emit(T);
    }
  }
  /** Flash and a ring of sparks on the hoop of the net. */
  function hoopFlash(r, g, b, n) {
    netTip();
    // the hoop can be a metre from the eye in first person: keep the flash small there
    const near = Math.min(1, Math.max(0.35, ctx.camera.position.distanceTo(tip) / 5));
    airRing(tip.x, tip.y, tip.z, 0.25, 1.1 * near, 0.3, r * 1.8, g * 1.8, b * 1.8, 0.7 * near);
    prep(T, CELL.SPARK, MODE.BILL, 0);
    T.x = tip.x; T.y = tip.y; T.z = tip.z; T.life = 0.22; T.size0 = 0.35 * near; T.size1 = 0.75 * near;
    T.r = r * 1.6; T.g = g * 1.6; T.b = b * 1.6; T.a = 0.6 * near; T.fadeIn = 0.02; T.fadeOut = 0.1;
    T.vx = boat.forward.x * boat.speed; T.vz = boat.forward.z * boat.speed;
    X.emit(T);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28;
      prep(T, CELL.SPARK, MODE.STREAK, 0);
      T.x = tip.x + Math.cos(a) * 0.3; T.y = tip.y + Math.sin(a) * 0.3; T.z = tip.z;
      T.vx = Math.cos(a) * 1.6 + boat.forward.x * boat.speed; T.vy = Math.sin(a) * 1.6; T.vz = boat.forward.z * boat.speed;
      T.life = 0.35; T.size0 = 0.03; T.size1 = 0.01; T.drag = 4; T.stretch = 0.05;
      T.r = r * 3; T.g = g * 3; T.b = b * 3; T.a = 1; T.fadeIn = 0.01; T.fadeOut = 0.4;
      X.emit(T);
    }
  }

  /* ---------------- events ---------------- */
  function onWisp(w, got, total) {
    const x = coords.wx(w.x), z = coords.wz(w.d), y = HOVER;
    const k = total > 1 ? (got - 1) / (total - 1) : 1;
    const r = W0[0] + (W1[0] - W0[0]) * k, g = W0[1] + (W1[1] - W0[1]) * k, b = W0[2] + (W1[2] - W0[2]) * k;
    const n = Math.round((14 + 8 * k) * dens);
    for (let i = 0; i < n; i++) {
      prep(T, i % 5 ? CELL.MOTE : CELL.STAR, MODE.BILL, 0);
      const a = rand() * 6.28, rr = 0.05 + rand() * 0.25;
      T.x = x + Math.cos(a) * rr; T.y = y + rand() * 0.2; T.z = z + Math.sin(a) * rr;
      T.vx = -Math.sin(a) * 0.5; T.vy = 0.9 + rand() * 1.4; T.vz = Math.cos(a) * 0.5;
      T.swirl = 3 + rand() * 2; T.drag = 1.2; T.grav = -0.2;
      T.life = 0.9 + rand() * 0.8; T.size0 = i % 5 ? 0.035 + rand() * 0.03 : 0.11; T.size1 = T.size0 * 0.3;
      T.r = r * 3; T.g = g * 3; T.b = b * 3; T.a = 1; T.sparkle = 0.5; T.fadeIn = 0.03; T.fadeOut = 0.5;
      X.emit(T);
    }
    ringOnWater(x, z, 0.3, 2.6 + 1.2 * k, 1.1, r * 0.9, g * 0.9, b * 0.9, 0.55);
    water.addRipple(x, z, 0.3, -0.022, 0.15);
  }

  function onWispChain(total, last) {
    for (let i = 0; i < RIBBONS; i++) {
      const r = rib[i];
      r.t = i * 0.12; r.dur = 1.6 + i * 0.15; r.acc = 0; r.ph = rand() * 6.28; r.side = i ? -1 : 1;
    }
    const p = boat.position;
    ringOnWater(p.x, p.z, 1.5, 9, 1.6, W1[0], W1[1], W1[2], 0.5);
    water.addRipple(p.x, p.z, 0.9, -0.03, 0.2);
    if (last) starBurst(coords.wx(last.x), HOVER, coords.wz(last.d), 1.0, 0.85, 0.55, 26);
  }

  function onNearMiss(rock) {
    const rx = coords.wx(rock.x), rz = coords.wz(rock.d), rr = rock.r * S;
    const p = boat.position;
    let nx = p.x - rx, nz = p.z - rz;
    const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    const gap = Math.max(0.15, l - rr - HULL.beam * 0.5);
    const cx = rx + nx * (rr + gap * 0.5), cz = rz + nz * (rr + gap * 0.5);
    const h = water.heightAt(cx, cz);
    const fx = boat.forward.x, fz = boat.forward.z, sp = boat.speed;
    // fan of spray squeezed up out of the gap, thrown back along the hull
    const n = Math.round(46 * dens);
    for (let i = 0; i < n; i++) {
      const u = (i / n - 0.5) * 2;
      prep(T, CELL.SPARK, MODE.STREAK, 1);
      T.x = cx + fx * u * 0.8; T.y = h + 0.05; T.z = cz + fz * u * 0.8;
      const up = 2.2 + rand() * 2.6, side = (rand() - 0.5) * 1.4;
      T.vx = fx * sp * (0.35 + 0.3 * rand()) + (-fz) * side + fx * u * 1.5;
      T.vy = up * (1 - 0.4 * Math.abs(u));
      T.vz = fz * sp * (0.35 + 0.3 * rand()) + fx * side + fz * u * 1.5;
      T.life = 1.3; T.size0 = T.size1 = 0.012 + rand() * 0.022; T.a = 0.85; T.grav = 9.8; T.drag = 0.7;
      T.flags = FLAG.HIT_WATER | FLAG.SPLASH | FLAG.RIPPLE; T.stretch = 0.045; T.fadeIn = 0.01; T.fadeOut = 0.9;
      A.emit(T);
    }
    for (let i = 0; i < 6; i++) {
      prep(T, CELL.SPRAY, MODE.BILL, 1);
      T.x = cx + fx * (i - 2.5) * 0.3; T.y = h + 0.25; T.z = cz + fz * (i - 2.5) * 0.3;
      T.vx = fx * sp * 0.5; T.vy = 1.4 + rand(); T.vz = fz * sp * 0.5;
      T.life = 0.6 + rand() * 0.3; T.size0 = 0.2; T.size1 = 0.8 + rand() * 0.4; T.a = 0.45; T.grav = 3; T.drag = 1.4;
      T.rot = rand() * 6.28; T.rotV = (rand() - 0.5) * 2; T.flags = FLAG.WATER_FADE; T.fadeIn = 0.04; T.fadeOut = 0.4;
      A.emit(T);
    }
    // slow air streaks sliding past on the stone side
    for (let i = 0; i < 9; i++) {
      prep(T, CELL.STREAK, MODE.STREAK, 1);
      const off = HULL.beam * 0.5 + 0.1 + rand() * gap;
      T.x = p.x - nx * off + fx * (HULL.bowZ * -0.5 + rand() * 2); T.y = 0.35 + rand() * 0.9; T.z = p.z - nz * off + fz * (rand() * 2);
      T.vx = fx * sp * 0.25; T.vy = 0; T.vz = fz * sp * 0.25;
      T.life = 0.55 + rand() * 0.3; T.size0 = T.size1 = 0.01 + rand() * 0.008; T.stretch = 0.2; T.a = 0.5;
      T.r = T.g = T.b = 1.1; T.fadeIn = 0.25; T.fadeOut = 0.5;
      A.emit(T);
    }
    water.addRipple(cx, cz, 0.4, -0.04, 0.8);
    post?.pulse(0.6);
  }

  function onMultiCatch(hits) {
    netTip();
    hoopFlash(1.0, 0.92, 0.7, 14);
    starBurst(tip.x, tip.y, tip.z, 1.0, 0.9, 0.62, 22 + 8 * hits, 3);
    airRing(tip.x, tip.y, tip.z, 0.4, 3.2, 0.5, 1.6, 1.4, 1.0, 0.7);
    const wx = tip.x, wz = tip.z;
    ringOnWater(wx, wz, 0.5, 4.5, 1.2, 1.0, 0.9, 0.7, 0.45);
    water.addRipple(wx, wz, 0.5, -0.025, 0.2);
  }

  /** Leaping koi: follow the jump to place the exit splash and dripping water. */
  const koi = { l: null, out: false, drip: 0 };
  function onLeap(l) {
    koi.l = l; koi.out = false; koi.drip = 0;
    const x = coords.wx(l.x0), z = coords.wz(l.d);
    // warning: the water bulges and swirls where it will break the surface
    for (let i = 0; i < 3; i++) ringOnWater(x, z, 0.2 + i * 0.15, 1.4 + i * 0.5, 0.8 + i * 0.25, 0.9, 0.9, 0.9, 0.35, false);
    water.addRipple(x, z, 0.45, 0.03, 0.3);
  }
  function koiPos(l, out) {
    return out.set(coords.wx(l.x), KOI_Y0 + KOI_ARC * l.h, coords.wz(l.d));
  }
  function koiTrack(dt) {
    const l = koi.l;
    if (!l) return;
    if (!koi.out && l.t >= 0) {
      koi.out = true;
      const x = coords.wx(l.x0), z = coords.wz(l.d);
      fx.bursts.splashColumn(x, z, 0.35, 0.7);
      post?.splashNear(x, z, 0.35);
    }
    if (koi.out && !l.done && !l.caught && l.t < l.dur) {
      // water streaming off the fish
      koi.drip += dt * 60 * dens;
      koiPos(l, v);
      if (v.y > 0.15) {
        while (koi.drip >= 1) {
          koi.drip -= 1;
          prep(T, CELL.SPARK, MODE.STREAK, 1);
          T.x = v.x + (rand() - 0.5) * 0.3; T.y = v.y; T.z = v.z + (rand() - 0.5) * 0.2;
          T.vx = coords.S * l.vx * 0.6 + (rand() - 0.5) * 0.5; T.vy = (rand() - 0.2) * 1.2; T.vz = (rand() - 0.5) * 0.5;
          T.life = 1.2; T.size0 = T.size1 = 0.01 + rand() * 0.015; T.a = 0.8; T.grav = 9.8;
          T.flags = FLAG.HIT_WATER | FLAG.SPLASH; T.stretch = 0.04; T.fadeIn = 0.01; T.fadeOut = 0.9;
          A.emit(T);
        }
      } else koi.drip = 0;
    }
    if (l.done || l.t > l.dur + 0.5) koi.l = null;
  }
  function onLeapLand(l) {
    const x = coords.wx(l.x), z = coords.wz(l.d);
    fx.bursts.splashColumn(x, z, 0.45, 0.85);
    ringOnWater(x, z, 0.4, 3.5, 1.4, 0.95, 0.95, 0.95, 0.4, false);
    water.addRipple(x, z, 0.6, -0.05, 0.7);
    post?.splashNear(x, z, 0.5);
    if (koi.l === l) koi.l = null;
  }
  function onKoiCatch(l) {
    koiPos(l, v);
    const gx = v.x, gy = Math.max(0.3, v.y), gz = v.z;
    starBurst(gx, gy, gz, 1.0, 0.72, 0.3, 44, 3.2);
    airRing(gx, gy, gz, 0.4, 4.2, 0.7, 2.4, 1.7, 0.7, 0.5);
    hoopFlash(1.0, 0.75, 0.35, 18);
    const n = Math.round(24 * dens);
    for (let i = 0; i < n; i++) {
      const a = rand() * 6.28, sp = 1.5 + rand() * 2;
      mote(gx, gy, gz, Math.cos(a) * sp, rand() * 2, Math.sin(a) * sp, 0.9 + rand() * 0.5, 3.2, 2.2, 0.8, 0.05 + rand() * 0.05);
    }
    // the water it carried rains back down
    droplets(gx, gy, gz, 40, boat.forward.x * boat.speed * 0.7, 0.5, boat.forward.z * boat.speed * 0.7, 1.6, 1.5);
    ringOnWater(gx, gz, 0.6, 6, 1.6, 1.0, 0.75, 0.35, 0.5);
    water.addRipple(gx, gz, 0.5, -0.04, 0.5);
    if (koi.l === l) koi.l = null;
  }

  function onBell(slot, d) {
    const x = coords.wx(river.centerX(d)), z = coords.wz(d);
    for (let i = 0; i < 3; i++) bellQueue.push(i * 0.3);
    bellAt.x = x; bellAt.z = z;
    starBurst(x, BELL_Y, z, 1.0, 0.82, 0.5, 26, 1.6);
    // a fine dust of light drifting down from the deck
    for (let i = 0; i < Math.round(30 * dens); i++) {
      prep(T, CELL.MOTE, MODE.BILL, 0);
      T.x = x + (rand() - 0.5) * 4; T.y = BELL_Y + 0.4 + rand() * 0.6; T.z = z + (rand() - 0.5) * 2;
      T.vx = (rand() - 0.5) * 0.2; T.vy = -0.25 - rand() * 0.3; T.vz = (rand() - 0.5) * 0.2;
      T.life = 2.5 + rand() * 1.5; T.size0 = T.size1 = 0.02 + rand() * 0.02; T.swirl = (rand() - 0.5);
      T.r = 2.2; T.g = 1.8; T.b = 1.1; T.a = 0.8; T.sparkle = 0.5; T.fadeIn = 0.1; T.fadeOut = 0.6;
      X.emit(T);
    }
  }
  const bellQueue = [], bellAt = { x: 0, z: 0 };
  function bellRings(dt) {
    for (let i = bellQueue.length - 1; i >= 0; i--) {
      bellQueue[i] -= dt;
      if (bellQueue[i] > 0) continue;
      bellQueue[i] = bellQueue[bellQueue.length - 1]; bellQueue.pop();
      const { x, z } = bellAt;
      airRing(x, BELL_Y, z, 0.6, 16, 1.5, 1.6, 1.35, 0.85, 0.5);
      airRing(x, BELL_Y, z, 0.4, 9, 1.1, 1.2, 1.1, 0.9, 0.35);
      ringOnWater(x, z, 1, 14, 2.2, 1.2, 1.05, 0.75, 0.4);
      water.addRipple(x, z, 1.1, -0.04, 0.25);
      water.addRipple(x - 2.5, z, 0.5, -0.02, 0.1);
      water.addRipple(x + 2.5, z, 0.5, -0.02, 0.1);
    }
  }

  function bloom(big) {
    const p = boat.position;
    petals.ring(p.x, water.heightAt(p.x, p.z), p.z, HULL.length * (big ? 0.62 : 0.45), Math.round((big ? 30 : 12) * dens) + 4);
    const m = Math.round((big ? 60 : 26) * dens);
    for (let i = 0; i < m; i++) {
      prep(T, CELL.MOTE, MODE.BILL, 0);
      const a = (i / m) * 6.28 * 3, rr = HULL.beam * (1.2 + rand() * (big ? 2.5 : 1.4));
      T.x = p.x + Math.cos(a) * rr; T.y = 0.2 + rand() * 0.5; T.z = p.z + Math.sin(a) * rr * 1.4;
      T.vx = boat.forward.x * boat.speed * 0.9; T.vz = boat.forward.z * boat.speed * 0.9; T.vy = 0.5 + rand() * 0.9;
      T.swirl = 0.8; T.drag = 0.4; T.life = 1.8 + rand() * 1.4; T.size0 = 0.04 + rand() * 0.04; T.size1 = 0.015;
      T.r = 2.4; T.g = 1.9; T.b = 1.3; T.a = 0.85; T.sparkle = 0.45; T.fadeIn = 0.15; T.fadeOut = 0.55;
      X.emit(T);
    }
    ringOnWater(p.x, p.z, 2, big ? 22 : 11, big ? 3 : 2, 1.4, 1.15, 0.85, big ? 0.45 : 0.3);
    if (big) { ringOnWater(p.x, p.z, 1.5, 15, 2.4, 1.0, 0.95, 1.2, 0.3); water.addRipple(p.x, p.z, 1.0, -0.035, 0.2); }
  }

  /** Butterfly / dragonfly / lotus catch: motes in the colours of the catch drift into the net. */
  const cTmp = new THREE.Color();
  function onCatchAt(e) {
    if (e.kind !== 'butterfly' && e.kind !== 'zen' && e.kind !== 'dragonfly') return;
    const x = coords.wx(e.x), z = coords.wz(e.d), y = 0.9;
    const zen = e.kind === 'zen';
    const hi = sim.pal?.hi ?? [255, 236, 200], gl = sim.pal?.glow ?? [255, 210, 150];
    const n = Math.round((zen ? 26 : 18) * dens);
    for (let i = 0; i < n; i++) {
      const c = zen ? null : (i & 1 ? hi : gl);
      if (c) cTmp.setRGB(Math.pow(c[0] / 255, 2.2), Math.pow(c[1] / 255, 2.2), Math.pow(c[2] / 255, 2.2));
      else cTmp.setRGB(1.0, 0.72, 0.28);
      const a = rand() * 6.28, sp = 0.8 + rand() * 1.5;
      mote(x, y + (rand() - 0.5) * 0.3, z, Math.cos(a) * sp + boat.forward.x * boat.speed, (rand() - 0.2) * 1.5,
        Math.sin(a) * sp + boat.forward.z * boat.speed, 0.7 + rand() * 0.5, cTmp.r * 2.6 + 0.2, cTmp.g * 2.6 + 0.2, cTmp.b * 2.6 + 0.2, 0.035 + rand() * 0.035);
    }
    if (zen) hoopFlash(1.0, 0.78, 0.4, 12); else hoopFlash(0.95, 0.95, 0.9, 8);
  }

  function onRapids(on) {
    const p = boat.position;
    if (on) { droplets(p.x + boat.forward.x * 2, 0.1, p.z + boat.forward.z * 2, 30, boat.forward.x * boat.speed, 1.5, boat.forward.z * boat.speed, 2, 2.5); post?.splash(0.25); }
  }

  unsub.push(events.on('wisp', onWisp));
  unsub.push(events.on('wispChain', onWispChain));
  unsub.push(events.on('nearMiss', onNearMiss));
  unsub.push(events.on('multiCatch', onMultiCatch));
  unsub.push(events.on('leap', onLeap));
  unsub.push(events.on('leapLand', onLeapLand));
  unsub.push(events.on('koiCatch', onKoiCatch));
  unsub.push(events.on('bell', onBell));
  unsub.push(events.on('intention', () => bloom(false)));
  unsub.push(events.on('intentionsComplete', () => bloom(true)));
  unsub.push(events.on('catchAt', onCatchAt));
  unsub.push(events.on('rapids', onRapids));

  /** Debug (?vfxtest=1): fire one effect with synthetic data in front of the boat. */
  const fake = { x: 0, d: 0, x0: 0, vx: 0, t: 0, dur: 1.5, h: 0, done: false, caught: false, r: 22, chain: 0 };
  function test(kind) {
    const b = sim.boat;
    fake.d = b.d + 90; fake.x = fake.x0 = b.x + 40; fake.t = -0.7; fake.h = 0.6; fake.done = false; fake.vx = -60;
    if (kind === 'wisp') onWisp(fake, 1 + (rand() * 5 | 0), 6);
    else if (kind === 'wispChain') onWispChain(6, fake);
    else if (kind === 'nearMiss') { fake.d = b.d; fake.x = b.x + 40; onNearMiss(fake); }
    else if (kind === 'multiCatch') onMultiCatch(2);
    else if (kind === 'leap') onLeap(fake);
    else if (kind === 'leapLand') onLeapLand(fake);
    else if (kind === 'koiCatch') onKoiCatch(fake);
    else if (kind === 'bell') onBell(0, b.d + 120);
    else if (kind === 'intention') bloom(false);
    else if (kind === 'intentionsComplete') bloom(true);
    else if (kind === 'butterfly') onCatchAt({ kind: 'butterfly', x: b.x + 10, d: b.d + 65 });
    else if (kind === 'zen') onCatchAt({ kind: 'zen', x: b.x - 10, d: b.d + 65 });
  }

  return {
    test,
    update(frame) {
      const dt = frame.wdt;
      if (dt <= 0) return;
      ribbons(dt);
      bellRings(dt);
      koiTrack(dt);
    },
    /** After the pools simulate: draw the homing motes. */
    draw: drawMotes,
    reset() { mN = 0; for (const r of rib) r.t = -1; bellQueue.length = 0; koi.l = null; },
    dispose() { for (const u of unsub) u(); },
  };
}
