// Fireflies at dusk and night: green-gold lights over the banks and reeds around
// the boat. Most live in loose swarms near the water's edge that flash together
// (genji-botaru), a few drift alone; those over the water glint in it.
// Drawn through the shared sprite pool.
import { hash1 } from './common.js';
import { SHAPE } from './glow.js';

const AHEAD = 80, BEHIND = 45;
const STRIDE = 7; // x, y, z, seed, swarm phase, water flag, generation

export function createFireflies(ctx, shared) {
  const { riverGeo, env } = ctx;
  const N = Math.round(700 * Math.min(1.3, Math.max(0.45, ctx.quality.density)));
  const F = new Float32Array(N * STRIDE);
  let gen = 0;

  function place(i, z) {
    const o = i * STRIDE;
    const g = ++gen;
    const h1 = hash1(g * 1.37 + 0.1), h2 = hash1(g * 2.71 + 0.3), h3 = hash1(g * 3.93 + 0.7), h4 = hash1(g * 4.77 + 0.2);
    const side = h1 < 0.5 ? -1 : 1;
    // swarms: flies snap to a few clumps per 12 m of bank, hugging the edge
    const clump = Math.floor(z / 12);
    const inSwarm = h4 < 0.75;
    let zz = z, off;
    if (inSwarm) {
      const cz = (clump + 0.5 + (hash1(clump * 3.1 + side) - 0.5) * 0.6) * 12;
      zz = cz + (h3 - 0.5) * 4.5;
      off = -1.2 + hash1(clump * 7.7 + side * 2) * 2.5 + (h2 - 0.5) * 2.2;
    } else {
      off = -1.6 + Math.pow(h2, 1.4) * 12;
    }
    const x = riverGeo.riverCenter(zz) + side * (riverGeo.riverHalfWidth(zz) + off);
    const ground = riverGeo.terrainHeight(x, zz);
    const overWater = ground < 0;
    F[o] = x; F[o + 1] = Math.max(0, ground) + 0.2 + Math.pow(h3, 1.6) * (inSwarm ? 1.3 : 2.2); F[o + 2] = zz;
    F[o + 3] = hash1(g * 5.11 + 0.9);
    F[o + 4] = inSwarm ? hash1(clump * 1.9 + side * 5.3) : -1;
    F[o + 5] = overWater ? 1 : 0;
    F[o + 6] = g;
  }

  let ready = false;
  function scatter() {
    const bz = ctx.boat.position.z;
    for (let i = 0; i < N; i++) place(i, bz + BEHIND - ((i + 0.5) / N) * (AHEAD + BEHIND));
    ready = true;
  }

  function update(frame) {
    const vis = Math.min(1, env.night * 1.0 + env.dusk * 0.75) * (1 - 0.85 * env.weather.rain);
    if (!ready) scatter();
    const bz = ctx.boat.position.z;
    for (let i = 0; i < N; i++) {
      const z = F[i * STRIDE + 2];
      if (z > bz + BEHIND + 4) place(i, bz - AHEAD + ((z - bz - BEHIND) % 10));
      else if (z < bz - AHEAD - 20) place(i, bz + BEHIND - hash1(i) * 10);
    }
    if (vis < 0.02) return;
    const t = shared.uFT.value;
    const sprites = shared.sprites;
    const wx = env.wind.x * env.wind.strength, wz = env.wind.z * env.wind.strength;
    for (let i = 0; i < N; i++) {
      const o = i * STRIDE, s = F[o + 3], sw = F[o + 4];
      let flash;
      if (ctx.quality.mobile) {
        flash = .37 + .1 * Math.sin(t * .9 + s * 12);
      } else if (sw >= 0) {
        // swarm: one shared rhythm (about every 2 s), each fly a little late or early
        const ph = (t / 2.1 + sw * 5.0 + s * 0.12) % 1;
        flash = ph < 0.28 ? Math.sin((ph / 0.28) * Math.PI) : 0;
      } else {
        const period = 2.2 + s * 3.5;
        const ph = (t / period + s * 7.3) % 1;
        flash = ph < 0.22 ? Math.sin((ph / 0.22) * Math.PI) : 0;
      }
      const e = (flash * flash + 0.05) * vis;
      if (e < 0.03) continue;
      const a = t * (0.25 + s * 0.2) + s * 40;
      const x = F[o] + Math.sin(a) * 0.7 + Math.sin(a * 2.3 + 1.7) * 0.25 + wx * Math.sin(t * 0.2 + s) * 0.6;
      const y = F[o + 1] + Math.sin(a * 1.7 + s * 9) * 0.3;
      const z = F[o + 2] + Math.cos(a * 0.8 + s * 3) * 0.7 + wz * Math.sin(t * 0.2 + s) * 0.6;
      const k = e * 5.5;
      sprites.push(x, y, z, 0.15 + 0.07 * flash, 0.55 * k, 0.95 * k, 0.18 * k, SHAPE.FIREFLY);
      // the glint on the water below (the FX layer is not reflected)
      if (!ctx.quality.mobile && F[o + 5] > 0.5 && flash > 0.3) {
        const r = k * 0.3;
        sprites.push(x, 0.03, z, 0.24, 0.55 * r, 0.95 * r, 0.18 * r, SHAPE.FIREFLY);
      }
    }
  }

  return {
    update,
    reset() { ready = false; },
  };
}
