// Cameras. OWNED BY THE LEAD.
//   first      seated in the boat, free look that eases back to the bow
//   chase      over-the-stern third person
//   cinematic  slow drone orbit, low over the water
//   top        high tracking shot, the original game's point of view
//   bow        skimming the surface from the stem
import * as THREE from 'three';
import { HULL } from './boatDynamics.js';
import { riverCenter, terrainHeight } from './riverGeo.js';
import { damp, saturate, vnoise } from './noise.js';

export const CAMERA_MODES = ['first', 'chase', 'cinematic', 'top', 'bow'];
const MOBILE_MODES = ['chase', 'top', 'first', 'bow', 'cinematic'];
const FOV = { first: 72, chase: 49, cinematic: 42, top: 46, bow: 62 };

export function createCameraRig({ camera, water, mobile = false, onChange }) {
  const pos = new THREE.Vector3(), quat = new THREE.Quaternion();
  const fromPos = new THREE.Vector3(), fromQuat = new THREE.Quaternion();
  const tgt = new THREE.Vector3(), tmp = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const m = new THREE.Matrix4(), e = new THREE.Euler(0, 0, 0, 'YXZ'), q2 = new THREE.Quaternion();
  const look = { yaw: 0, pitch: 0, idle: 99 };
  const chase = { yaw: 0, dist: 7.2, height: 2.35, init: false, p: new THREE.Vector3() };
  let orbitA = 0.6, blend = 1, fromFov = 60, fov = 60, shakeT = 0, bobT = 0;

  const rig = {
    mode: 'chase',
    modes: mobile ? MOBILE_MODES : CAMERA_MODES,
    /** Unit view direction on the XZ plane (for culling / streaming decisions). */
    viewDir: new THREE.Vector3(0, 0, -1),
    /** Multiplier on look sensitivity (settings). */
    sensitivity: 1,
    /** When false the first-person view does not ease back to the bow. */
    autoCenter: true,
    setMode(name, instant = false) {
      if (!rig.modes.includes(name) || name === rig.mode) return;
      fromPos.copy(camera.position); fromQuat.copy(camera.quaternion); fromFov = camera.fov;
      blend = instant ? 1 : 0;
      rig.mode = name;
      look.yaw = look.pitch = 0;
      onChange?.(name);
    },
    next() { rig.setMode(rig.modes[(rig.modes.indexOf(rig.mode) + 1) % rig.modes.length]); },
    /** Free look. dx, dy in CSS pixels of pointer travel (positive dx looks right, positive dy looks down). */
    look(dx, dy) {
      const k = 0.0032 * rig.sensitivity;
      look.yaw += dx * k; look.pitch += dy * k; look.idle = 0;
      const maxYaw = rig.mode === 'first' || rig.mode === 'bow' ? 2.7 : Math.PI;
      if (rig.mode !== 'chase' && rig.mode !== 'cinematic') look.yaw = THREE.MathUtils.clamp(look.yaw, -maxYaw, maxYaw);
      look.pitch = THREE.MathUtils.clamp(look.pitch, -1.05, 1.15);
    },
    /** Dolly for chase / cinematic / top. Positive = further away. */
    zoom(delta) { chase.dist = THREE.MathUtils.clamp(chase.dist * Math.exp(delta * 0.12), 3.6, 22); },
    resetLook() { look.yaw = look.pitch = 0; },
    snap() { blend = 1; chase.init = false; },
    update,
  };

  function lookAtFrom(p, target) {
    m.lookAt(p, target, up);
    return quat.setFromRotationMatrix(m);
  }

  function update(frame, boat, sim) {
    const dt = frame.dtRaw;
    const B = boat.position, yaw = boat.yaw;
    const sp01 = saturate(boat.speed / 16);
    look.idle += dt;
    const recenter = rig.autoCenter && look.idle > 2.2 && (rig.mode === 'first' || rig.mode === 'bow' || rig.mode === 'chase');
    if (recenter) {
      const k = damp(1.6, dt);
      look.yaw -= look.yaw * k; look.pitch -= look.pitch * k;
    }
    // Where the river goes: look a little into the coming bend.
    const aheadX = riverCenter(B.z - 26) - B.x;
    const bend = Math.atan2(aheadX, 26);
    let targetFov = FOV[rig.mode];
    const rapid = sim?.extras?.rapid ?? 0; // swift water widens the view

    if (rig.mode === 'first' || rig.mode === 'bow') {
      const eye = rig.mode === 'first' ? HULL.eye : { x: 0, y: 0.76, z: HULL.bowZ - 0.34 };
      bobT += dt;
      // Head is carried by the hull but keeps most of its own horizon.
      tmp.set(eye.x, eye.y, eye.z).applyQuaternion(boat.quaternion).add(B);
      pos.copy(tmp);
      const yawLook = -(yaw * 0.85 + bend * 0.3) - look.yaw;
      const lean = rig.mode === 'first' ? 0.3 : 0.45;
      e.set(-0.075 - look.pitch + boat.pitch * lean, yawLook, -boat.roll * lean - boat.yawRate * 0.02);
      quat.setFromEuler(e);
      if (rig.mode === 'first') {
        // Lean the head with free look so you can peer over the gunwale.
        tmp.set(Math.sin(look.yaw) * 0.16, -0.03 * Math.abs(Math.sin(look.yaw)), 0).applyQuaternion(boat.quaternion);
        pos.add(tmp);
      }
      targetFov += 7 * sp01 * sp01 + 4 * Math.max(0, boat.throttle) + 7 * rapid;
    } else if (rig.mode === 'chase') {
      const want = yaw * (mobile ? 0.28 : 0.55) + bend * 0.6;
      if (!chase.init) { chase.yaw = want; }
      chase.yaw += (want - chase.yaw) * damp(2.2, dt);
      const a = chase.yaw + look.yaw;
      const d = chase.dist * (1 + 0.1 * sp01), h = chase.height * (chase.dist / 7.2) * (1 + look.pitch * 0.9);
      tmp.set(B.x - Math.sin(a) * d, Math.max(0.5, h), B.z + Math.cos(a) * d);
      if (!chase.init) { chase.p.copy(tmp); chase.init = true; }
      chase.p.lerp(tmp, damp(7, dt));
      chase.p.y += (tmp.y + boat.heave * 0.4 - chase.p.y) * damp(3, dt);
      pos.copy(chase.p);
      tgt.set(B.x + Math.sin(a) * 5.5, 0.75, B.z - Math.cos(a) * 5.5);
      lookAtFrom(pos, tgt);
      targetFov += (6 * sp01 * sp01 + 8 * rapid) * (mobile ? .35 : 1);
    } else if (rig.mode === 'cinematic') {
      orbitA += dt * 0.085;
      const a = orbitA + look.yaw;
      const r = chase.dist * (1.45 + 0.35 * Math.sin(orbitA * 0.37));
      const h = Math.max(0.55, 1.5 + 1.25 * Math.sin(orbitA * 0.53 + 1) + look.pitch * 4);
      pos.set(B.x + Math.sin(a) * r, h, B.z + Math.cos(a) * r);
      tgt.set(B.x, 0.55, B.z).addScaledVector(boat.forward, 1.2);
      lookAtFrom(pos, tgt);
    } else if (rig.mode === 'top') {
      const h = chase.dist * 3.1;
      pos.set(B.x * 0.4 + riverCenter(B.z - 8) * 0.6, h, B.z + 5 - look.pitch * 6);
      tgt.set(pos.x, 0, B.z - 7);
      up.set(0, 0, -1);
      lookAtFrom(pos, tgt);
      up.set(0, 1, 0);
    }

    // Stay out of the water and the ground.
    const floor = Math.max(water.heightAt(pos.x, pos.z) + 0.22, terrainHeight(pos.x, pos.z) + 0.45);
    if (pos.y < floor) pos.y = floor;

    if (blend < 1) {
      blend = Math.min(1, blend + dt / 1.25);
      const k = blend * blend * (3 - 2 * blend);
      camera.position.lerpVectors(fromPos, pos, k);
      camera.quaternion.slerpQuaternions(fromQuat, quat, k);
      fov = fromFov + (targetFov - fromFov) * k;
    } else {
      camera.position.copy(pos);
      camera.quaternion.copy(quat);
      fov += (targetFov - fov) * damp(4, dt);
    }

    // Impacts and bank scraping shake the frame.
    const shake = ((sim.shake ?? 0) * 0.0045 + (boat.scraping ? 0.004 : 0)) * (mobile ? .2 : 1);
    if (shake > 1e-4) {
      shakeT += dt * 38;
      e.set((vnoise(shakeT, 1.3) - 0.5) * shake * 2, (vnoise(shakeT, 7.7) - 0.5) * shake * 2, (vnoise(shakeT, 13.1) - 0.5) * shake);
      camera.quaternion.multiply(q2.setFromEuler(e));
      camera.position.y += (vnoise(shakeT, 21.4) - 0.5) * shake * 1.4;
    }
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    camera.getWorldDirection(rig.viewDir);
    rig.viewDir.y = 0;
    if (rig.viewDir.lengthSq() < 1e-4) rig.viewDir.set(0, 0, -1); else rig.viewDir.normalize();
  }
  return rig;
}
