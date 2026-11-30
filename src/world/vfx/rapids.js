// Swift water above the surface: low spray mist hanging over the white water,
// droplets kicked off the standing waves, foam flecks racing with the current.
// The surface itself (streaks, standing waves, whitecaps) is drawn by the water.
import { CELL } from './atlas.js';
import { MODE, FLAG, prep } from './sprites.js';

const rand = Math.random;

export function createRapids(fx) {
  const { ctx, A, T } = fx;
  const { THREE, water, camera, riverGeo, quality, env } = ctx;
  const dens = quality.density;
  const acc = { mist: 0, drop: 0, fleck: 0, sheet: 0 };
  const flow = new THREE.Vector2();
  const view = new THREE.Vector3();

  /** A random point on swift water in front of the camera, or null. Weighted by strength. */
  const pt = { x: 0, z: 0, k: 0 };
  function pick(near, far) {
    const cz = camera.position.z;
    for (let tries = 0; tries < 3; tries++) {
      const along = near + Math.pow(rand(), 1.25) * (far - near);
      const z = cz + view.z * along + (rand() - 0.5) * 8;
      const k = water.rapidAt(z);
      if (k <= 0 || rand() > k) continue;
      const hw = riverGeo.riverHalfWidth(z), cx = riverGeo.riverCenter(z);
      pt.x = cx + (rand() * 2 - 1) * hw * 0.94; pt.z = z; pt.k = k;
      // keep the big soft things out of the lens
      if (near > 0 && Math.hypot(pt.x - camera.position.x, z - cz) < near) continue;
      return pt;
    }
    return null;
  }

  function active() {
    const cz = camera.position.z;
    for (const r of water.rapids) if (r.on && r.z1 < cz + 30 && r.z0 > cz - 170) return true;
    return false;
  }

  return {
    update(frame) {
      const dt = frame.wdt;
      if (dt <= 0 || !active()) { acc.mist = acc.drop = acc.fleck = acc.sheet = 0; return; }
      camera.getWorldDirection(view);
      view.y = 0;
      if (view.lengthSq() < 1e-4) view.set(0, 0, -1);
      view.normalize();
      const night = 1 - 0.45 * env.night;

      // spray mist: big soft puffs low over the water, moving with the flow
      acc.mist += dt * 11 * dens;
      while (acc.mist >= 1) {
        acc.mist -= 1;
        const p = pick(12, 150);
        if (!p) continue;
        water.flowAt(p.x, p.z, flow);
        prep(T, CELL.PUFF, MODE.BILL, 1);
        T.x = p.x; T.y = water.heightAt(p.x, p.z) + 0.25 + rand() * 0.5; T.z = p.z;
        T.vx = flow.x * 0.8; T.vy = 0.12 + rand() * 0.15; T.vz = flow.y * 0.8;
        T.life = 2.4 + rand() * 1.6; T.size0 = 1.4 + rand(); T.size1 = 3.5 + rand() * 2.5;
        T.r = T.g = T.b = 0.97; T.a = (0.045 + 0.04 * rand()) * p.k * night;
        T.rot = rand() * 6.28; T.rotV = (rand() - 0.5) * 0.3; T.fadeIn = 0.25; T.fadeOut = 0.5;
        A.emit(T);
      }
      // droplets thrown off the standing crests
      acc.drop += dt * 170 * dens;
      while (acc.drop >= 1) {
        acc.drop -= 1;
        const p = pick(-3, 45);
        if (!p) continue;
        water.flowAt(p.x, p.z, flow);
        prep(T, CELL.SPARK, MODE.STREAK, 1);
        T.x = p.x; T.y = water.heightAt(p.x, p.z) + 0.04; T.z = p.z;
        const up = 1 + rand() * 2.4 * p.k;
        T.vx = flow.x * 1.1 + (rand() - 0.5) * 0.9; T.vy = up; T.vz = flow.y * 1.1 + (rand() - 0.5) * 0.9;
        T.life = 1; T.size0 = T.size1 = 0.01 + rand() * 0.016; T.a = 0.75; T.grav = 9.8; T.drag = 0.5;
        T.flags = FLAG.HIT_WATER; T.stretch = 0.04; T.fadeIn = 0.02; T.fadeOut = 0.85;
        A.emit(T);
      }
      // little sheets of white water bursting on the crests
      acc.sheet += dt * 36 * dens;
      while (acc.sheet >= 1) {
        acc.sheet -= 1;
        const p = pick(0, 70);
        if (!p) continue;
        water.flowAt(p.x, p.z, flow);
        prep(T, CELL.SPRAY, MODE.BILL, 1);
        T.x = p.x; T.y = water.heightAt(p.x, p.z) + 0.08; T.z = p.z;
        T.vx = flow.x; T.vy = 0.8 + rand() * 1.2; T.vz = flow.y;
        T.life = 0.45 + rand() * 0.35; T.size0 = 0.15; T.size1 = 0.5 + rand() * 0.5; T.a = 0.4 * p.k;
        T.grav = 4; T.drag = 1.2; T.rot = rand() * 6.28; T.rotV = (rand() - 0.5) * 2;
        T.flags = FLAG.WATER_FADE; T.fadeIn = 0.05; T.fadeOut = 0.4;
        A.emit(T);
      }
      // foam flecks riding the surface (the current carries them: flowAt includes swift water)
      acc.fleck += dt * 80 * dens;
      while (acc.fleck >= 1) {
        acc.fleck -= 1;
        const p = pick(-4, 40);
        if (!p) continue;
        prep(T, CELL.FOAM, MODE.FLAT, 1);
        T.x = p.x; T.y = 0; T.z = p.z;
        T.life = 1.6 + rand() * 1.6; T.size0 = 0.25 + rand() * 0.35; T.size1 = T.size0 * 1.8;
        T.r = T.g = T.b = 0.95; T.a = 0.5 * p.k; T.flags = FLAG.SURFACE;
        T.rot = rand() * 6.28; T.rotV = (rand() - 0.5) * 0.8; T.fadeIn = 0.1; T.fadeOut = 0.5;
        A.emit(T);
      }
    },
    reset() { acc.mist = acc.drop = acc.fleck = acc.sheet = 0; },
  };
}
