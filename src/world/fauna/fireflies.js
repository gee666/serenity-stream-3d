// Fireflies at dusk and night: soft green-yellow lights drifting and blinking
// over the banks and reeds around the boat. Drawn through the shared sprite pool.
import { hash1 } from './common.js';
import { SHAPE } from './glow.js';

const AHEAD = 75, BEHIND = 45;

export function createFireflies(ctx, shared) {
  const { riverGeo, env } = ctx;
  const N = Math.round(520 * Math.min(1.3, Math.max(0.45, ctx.quality.density)));
  // per fly: home x, y, z, seed, generation
  const F = new Float32Array(N * 5);
  let gen = 0;

  function place(i, z) {
    const o = i * 5;
    const g = ++gen;
    const h1 = hash1(g * 1.37 + 0.1), h2 = hash1(g * 2.71 + 0.3), h3 = hash1(g * 3.93 + 0.7);
    const side = h1 < 0.5 ? -1 : 1;
    // most over the bank and reeds, a few out over the shallows
    const off = -1.6 + Math.pow(h2, 1.4) * 12;
    const x = riverGeo.riverCenter(z) + side * (riverGeo.riverHalfWidth(z) + off);
    const ground = Math.max(0, riverGeo.terrainHeight(x, z));
    F[o] = x; F[o + 1] = ground + 0.25 + Math.pow(h3, 1.6) * 2.2; F[o + 2] = z; F[o + 3] = hash1(g * 5.11 + 0.9); F[o + 4] = g;
  }

  let ready = false;
  function scatter() {
    const bz = ctx.boat.position.z;
    for (let i = 0; i < N; i++) place(i, bz + BEHIND - ((i + 0.5) / N) * (AHEAD + BEHIND));
    ready = true;
  }

  function update(frame) {
    const vis = Math.min(1, env.night * 1.0 + env.dusk * 0.75) * (1 - 0.8 * env.weather.rain);
    if (!ready) scatter();
    const bz = ctx.boat.position.z;
    // stream: recycle flies left behind to the far end ahead (and vice versa after a warp)
    for (let i = 0; i < N; i++) {
      const z = F[i * 5 + 2];
      if (z > bz + BEHIND) place(i, bz - AHEAD + (z - bz - BEHIND) % 10);
      else if (z < bz - AHEAD - 20) place(i, bz + BEHIND - hash1(i) * 10);
    }
    if (vis < 0.02) return;
    const t = shared.uFT.value;
    const sprites = shared.sprites;
    const wx = env.wind.x * env.wind.strength, wz = env.wind.z * env.wind.strength;
    for (let i = 0; i < N; i++) {
      const o = i * 5, s = F[o + 3];
      // slow independent blink: a short flash, a dim ember in between
      const period = 2.2 + s * 3.5;
      const ph = (t / period + s * 7.3) % 1;
      const flash = ph < 0.22 ? Math.sin((ph / 0.22) * Math.PI) : 0;
      const e = (flash * flash * 1.0 + 0.05) * vis;
      if (e < 0.03) continue;
      const a = t * (0.25 + s * 0.2) + s * 40;
      const x = F[o] + Math.sin(a) * 0.9 + Math.sin(a * 2.3 + 1.7) * 0.3 + wx * Math.sin(t * 0.2 + s) * 0.6;
      const y = F[o + 1] + Math.sin(a * 1.7 + s * 9) * 0.35;
      const z = F[o + 2] + Math.cos(a * 0.8 + s * 3) * 0.9 + wz * Math.sin(t * 0.2 + s) * 0.6;
      const k = e * 5.5;
      sprites.push(x, y, z, 0.16 + 0.06 * flash, 0.55 * k, 0.95 * k, 0.18 * k, SHAPE.FIREFLY);
    }
  }

  return {
    update,
    reset() { ready = false; },
  };
}
