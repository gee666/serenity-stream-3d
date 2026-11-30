// Whirlpools above the surface: foam flecks spiralling down the funnel (drawn
// analytically each frame, so they never drift off the vortex) and a faint mist
// over the throat. The funnel, filaments and suction lines are in the water shader.
import { CELL } from './atlas.js';
import { MODE, prep } from './sprites.js';

const rand = Math.random;
const SLOTS = 3, K = 56;

export function createWhirls(fx) {
  const { ctx, A, T } = fx;
  const { water, camera, quality, env } = ctx;
  const n = Math.max(16, Math.round(K * Math.min(1, quality.density)));
  const slots = [];
  for (let i = 0; i < SLOTS; i++) {
    slots.push({ on: false, x: 0, z: 0, R: 1, th: new Float32Array(K), r: new Float32Array(K), age: new Float32Array(K), s: new Float32Array(K), mist: 0 });
  }
  function seed(s, k, rim) {
    s.th[k] = rand() * 6.28;
    s.r[k] = rim ? 2.6 + rand() * 1.2 : 0.2 + rand() * 3.4;
    s.age[k] = rim ? 0 : 1;
    s.s[k] = 0.16 + rand() * 0.3;
  }

  function match(w) {
    for (const s of slots) if (s.on && Math.abs(s.x - w.x) < 1 && Math.abs(s.z - w.z) < 1) return s;
    for (const s of slots) {
      if (s.on) continue;
      s.on = true; s.x = w.x; s.z = w.z; s.R = w.r; s.mist = 0;
      for (let k = 0; k < K; k++) seed(s, k, false);
      return s;
    }
    return null;
  }

  return {
    update(frame) {
      const dt = frame.wdt;
      for (const s of slots) s.seen = false;
      const cp = camera.position;
      for (const w of water.whirls) {
        if (Math.hypot(w.x - cp.x, w.z - cp.z) > 170) continue;
        const s = match(w);
        if (!s) continue;
        s.seen = true; s.x = w.x; s.z = w.z; s.R = w.r;
        if (dt <= 0) continue;
        // mist breathing out of the throat
        s.mist += dt * 3 * quality.density;
        while (s.mist >= 1) {
          s.mist -= 1;
          prep(T, CELL.PUFF, MODE.BILL, 1);
          const a = rand() * 6.28, rr = rand() * w.r * 0.8;
          T.x = w.x + Math.cos(a) * rr; T.y = 0.1 + rand() * 0.3; T.z = w.z + Math.sin(a) * rr;
          T.vy = 0.18; T.vx = -Math.sin(a) * 0.6; T.vz = Math.cos(a) * 0.6; T.swirl = -0.9;
          T.life = 3 + rand() * 2; T.size0 = w.r * 0.5; T.size1 = w.r * 1.3;
          T.r = T.g = T.b = 0.95; T.a = 0.07 * (1 - 0.5 * env.night); T.rot = rand() * 6.28; T.rotV = -0.25;
          T.fadeIn = 0.3; T.fadeOut = 0.5;
          A.emit(T);
        }
      }
      for (const s of slots) if (!s.seen) s.on = false;
    },
    /** After the pools simulate: draw the spiralling flecks. */
    draw(frame) {
      const dt = frame.wdt;
      for (const s of slots) {
        if (!s.on) continue;
        const R = s.R;
        for (let k = 0; k < n; k++) {
          let r = s.r[k];
          if (dt > 0) {
            // faster near the throat; the spiral winds them inwards
            s.th[k] -= dt * 2.4 * (1.3 / (r + 0.3));
            r -= dt * (0.12 + 0.35 / (r + 0.4));
            s.age[k] += dt;
            if (r < 0.14) { seed(s, k, true); r = s.r[k]; }
            s.r[k] = r;
          }
          const th = s.th[k], x = s.x + Math.cos(th) * r * R, z = s.z + Math.sin(th) * r * R;
          const a = Math.min(1, s.age[k] * 1.5) * Math.min(1, (r - 0.14) * 4) * Math.min(1, (3.9 - r) * 1.2);
          if (a <= 0.01) continue;
          prep(T, CELL.FOAM, MODE.FLAT, 1);
          T.x = x; T.y = water.heightAt(x, z) + 0.025; T.z = z;
          T.size0 = s.s[k] * R * (0.5 + 0.25 * r); T.rot = th * 2 + k;
          T.r = T.g = T.b = 0.93; T.a = 0.6 * a;
          A.direct(T);
        }
      }
    },
    reset() { for (const s of slots) s.on = false; },
  };
}
