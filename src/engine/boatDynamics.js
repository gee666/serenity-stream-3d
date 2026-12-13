// How the hull sits and moves on the water. OWNED BY THE LEAD.
// The sim decides where the boat is (x, d); this turns that into a believable
// six-degree-of-freedom pose: buoyancy against the real wave field, pitch from
// acceleration, heel into turns, shudder on the bank, list and founder on a rock.
import * as THREE from 'three';
import { S, wx, wz } from './coords.js';
import { damp, saturate } from './noise.js';

/** Hull reference dimensions (metres, boat-local: +X starboard, +Y up, -Z bow). */
export const HULL = Object.freeze({
  length: 4.3, beam: 1.34, bowZ: -2.25, sternZ: 2.05, freeboard: 0.4, draft: 0.2,
  /** First-person eye point (seated on the stern thwart). */
  eye: Object.freeze({ x: 0, y: 1.0, z: 1.05 }),
  /** Net swivel post on the foredeck (pivot of the sim's bow-mounted net). */
  netPivot: Object.freeze({ x: 0, y: 0.62, z: -0.6 }),
});

class Spring {
  constructor(k, c) { this.k = k; this.c = c; this.x = 0; this.v = 0; }
  step(target, dt) {
    // semi-implicit Euler, sub-stepped for stability at low frame rates
    const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += (this.k * (target - this.x) - this.c * this.v) * h; this.x += this.v * h; }
    return this.x;
  }
}

export function createBoatDynamics({ scene, water }) {
  const root = new THREE.Group();
  root.name = 'boatRoot';
  root.rotation.order = 'YXZ';
  scene.add(root);

  const heave = new Spring(34, 6.5), pitch = new Spring(30, 6), roll = new Spring(26, 5.2);
  let yaw = 0, lastX = null, lastD = 0, lastSpeed = 0, accelS = 0, yawRate = 0, t = 0, bobSeed = Math.random() * 10;
  const fwd = new THREE.Vector3(), right = new THREE.Vector3();

  const state = {
    /** Parent for the boat model. Its world transform IS the boat pose. */
    root,
    position: root.position, quaternion: root.quaternion,
    /** Radians, 0 = pointing downstream (-Z), positive = bow towards +X. */
    yaw: 0, pitch: 0, roll: 0, heave: 0,
    /** Unit forward / right vectors in world space (y ignored). */
    forward: fwd, right,
    /** Metres per second over ground, and relative to the current. */
    speed: 0, relSpeed: 0,
    /** Smoothed forward acceleration, m/s^2. */
    accel: 0,
    /** Radians per second. */
    yawRate: 0,
    /** -1..1 steering effort and -1/0/1 throttle straight from the sim. */
    steer: 0, throttle: 0,
    /** 0..1 how far the boat has foundered (rock) or dissolved (spirit). */
    sink: 0, spirit: 0,
    scraping: false,
    reset() { lastX = null; heave.x = heave.v = pitch.x = pitch.v = roll.x = roll.v = 0; accelS = 0; yawRate = 0; },
    update,
  };

  function update(frame, sim) {
    const b = sim.boat;
    const dt = Math.max(frame.dt, 1e-4), wdt = frame.wdt;
    t += wdt;
    const px = wx(b.x), pz = wz(b.d);

    // Heading follows the actual velocity over ground, with a touch of rudder lead.
    if (lastX === null) { lastX = b.x; lastD = b.d; yaw = Math.atan2(b.vx, Math.max(b.speed, 30)); }
    let targetYaw = yaw;
    if (wdt > 1e-5) {
      const vx = (b.x - lastX) / wdt, vd = (b.d - lastD) / wdt;
      if (Math.abs(vd) + Math.abs(vx) > 4) targetYaw = Math.atan2(vx, Math.max(vd, 25)) + b.heading * 0.3;
      const sp = b.speed * S;
      accelS += ((sp - lastSpeed) / wdt - accelS) * damp(3, wdt);
      lastSpeed = sp;
    }
    lastX = b.x; lastD = b.d;
    const prevYaw = yaw;
    yaw += (targetYaw - yaw) * damp(5.5, dt);
    yawRate += (((yaw - prevYaw) / dt) - yawRate) * damp(6, dt);

    const sy = Math.sin(yaw), cy = Math.cos(yaw);
    fwd.set(sy, 0, -cy); right.set(cy, 0, sy);

    // Buoyancy: probe the surface under bow, stern and both chines.
    const bowX = px + fwd.x * 1.75, bowZ = pz + fwd.z * 1.75;
    const stX = px - fwd.x * 1.6, stZ = pz - fwd.z * 1.6;
    const hBow = water.heightAt(bowX, bowZ), hStern = water.heightAt(stX, stZ);
    const hPort = water.heightAt(px - right.x * 0.58, pz - right.z * 0.58);
    const hStar = water.heightAt(px + right.x * 0.58, pz + right.z * 0.58);
    const speed = b.speed * S;
    const sp01 = saturate(speed / 16);

    const sinkT = sim.sinking ? sim.sinkT : 0;
    const sinkE = sinkT * sinkT * (3 - 2 * sinkT);
    const scrape = b.scraping ? 1 : 0;
    const jitter = scrape * (Math.sin(t * 61) * 0.5 + Math.sin(t * 97 + 1.3) * 0.5);
    const idle = Math.sin(t * 1.15 + bobSeed) * 0.012 + Math.sin(t * 0.73) * 0.008;

    const heaveT = (hBow + hStern + hPort + hStar) * 0.25 + 0.012 * sp01 - sinkE * 1.25 - scrape * 0.01;
    const pitchT = Math.atan2(hBow - hStern, 3.35) * 0.8 + THREE.MathUtils.clamp(accelS * 0.016, -0.07, 0.09) + 0.022 * sp01
      - sinkE * 0.3 + jitter * 0.006;
    const rollT = Math.atan2(hStar - hPort, 1.16) * 0.55 + sim.steer * 0.075 * (0.5 + sp01) + idle
      + sinkE * 0.62 * (sim.crashSide ?? 1) + jitter * 0.022 + (b.scraping ? Math.sign(b.x - 500) * 0.0 : 0);
    // roll: positive = starboard down
    state.heave = heave.step(heaveT, dt);
    state.pitch = pitch.step(pitchT, dt);
    state.roll = roll.step(rollT, dt);

    root.position.set(px, state.heave, pz);
    root.rotation.set(state.pitch, -yaw, -state.roll);
    root.updateMatrixWorld(true);

    state.yaw = yaw; state.speed = speed; state.accel = accelS; state.yawRate = yawRate;
    state.steer = sim.steer; state.throttle = sim.throttle;
    state.sink = sinkT; state.spirit = sim.spiritFading ? sim.spiritT : 0; state.scraping = b.scraping;
    const flowAlong = water.flow.x * fwd.x + water.flow.y * fwd.z;
    state.relSpeed = Math.max(0, speed - flowAlong);

    // Disturb the water: bow wave, hull displacement, stern turbulence.
    if (wdt > 0 && sim.phase !== 'dead') {
      const rs = state.relSpeed, k = saturate(rs / 9);
      const bx = px + fwd.x * 1.95, bz = pz + fwd.z * 1.95;
      water.addWake(bx + right.x * 0.2, bz + right.z * 0.2, 0.3, 0.42 * k + 0.05, 0.5 * k);
      water.addWake(bx - right.x * 0.2, bz - right.z * 0.2, 0.3, 0.42 * k + 0.05, 0.5 * k);
      water.addWake(px, pz, 0.62, -0.42 * k - 0.04, 0);
      // Shear off both quarters rather than painting a straight foam trail.
      for (const side of [-1, 1]) {
        const eddy = Math.sin(pz * 2.6 + side * 1.2);
        const offset = side * (.46 + .14 * eddy);
        water.addWake(px - fwd.x * 1.98 + right.x * offset, pz - fwd.z * 1.98 + right.z * offset,
          .37 + .09 * eddy, -.19 * k, (.17 + .08 * eddy) * k + .14 * scrape);
      }
      if (sinkT > 0.05 && sinkT < 0.95) water.addWake(px, pz, 1.0, 0.5 * Math.sin(sinkT * 40), 0.9);
    }
  }
  return state;
}
