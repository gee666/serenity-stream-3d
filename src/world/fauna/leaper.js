// The golden leaping koi (sim.extras.leapers): a dark shape and a swirl under the
// surface while it warns, a big shining arc across the bow, then either a dive
// back in (leapLand) or a flight into the net (koiCatch). One draw call.
import { fishGeometry, koiMaterial } from './koi.js';
import { SHAPE } from './glow.js';

const LEN = 1.3;          // body length (m)
const ARC = 1.9;          // centre rises this much above the start (top about 1.6 m)
const Y0 = -0.3;          // body centre at the surface line
const GLINTS = 12;

const NONE = 0, WARN = 1, AIR = 2, DIVE = 3, CAUGHT = 4;

export function createLeaper(ctx, shared) {
  const { THREE, sim, coords, env } = ctx;
  const geo = fishGeometry(THREE);
  const aKoi = new THREE.InstancedBufferAttribute(new Float32Array(4), 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aKoi', aKoi);
  const U = { uShade: { value: 1 }, uGlow: { value: 0 }, uGlint: { value: 1 }, uCurl: { value: 0 } };
  const mat = koiMaterial(ctx, shared, U);
  const mesh = new THREE.InstancedMesh(geo, mat, 1);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = false;
  mesh.name = 'fauna.leaper';
  coords.setLayer(mesh, ctx.LAYERS.DEFAULT);
  ctx.scene.add(mesh);

  const st = { mode: NONE, l: null, tau: 0, dir: 1, x0: 0, x: 0, y: 0, z: 0, vxm: 0, dur: 1.5, ph: 0, swirl: 0, ripT: 0, cx: 0, cy: 0, cz: 0, scale: LEN, pitch: 0 };
  const glints = new Float32Array(GLINTS * 3); // t along the body, side, life
  let gi = 0, gT = 0, rs = 24681;
  const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eul = new THREE.Euler(0, 0, 0, 'YXZ');
  const p3 = new THREE.Vector3(), s3 = new THREE.Vector3(), tip = new THREE.Vector3(), fwd = new THREE.Vector3();

  function start(l) {
    st.mode = l.t < 0 ? WARN : AIR; st.l = l; st.tau = 0;
    st.dir = l.vx >= 0 ? 1 : -1; st.vxm = l.vx * ctx.S; st.dur = l.dur;
    st.x0 = coords.wx(l.x0); st.z = coords.wz(l.d); st.ph = 0; st.swirl = rnd() * 6.283; st.ripT = 0;
    gi = 0; glints.fill(0);
  }
  const offs = [
    ctx.events.on('leap', (l) => start(l)),
    ctx.events.on('leapLand', (l) => { if (st.l === l) { st.mode = DIVE; st.tau = 0; ctx.water.addRipple(st.x, st.z, 0.7, -0.07, 0.7); } }),
    ctx.events.on('koiCatch', (l) => { if (st.l === l) { st.mode = CAUGHT; st.tau = 0; st.cx = st.x; st.cy = st.y; st.cz = st.z; } }),
  ];

  // Debug: `leapdemo=1` loops a leap ahead of the boat; `leapt=0.5` holds it at that time.
  const demo = ctx.params?.leapdemo || ctx.params?.leapt != null
    ? { list: [], l: { x: 0, d: 0, x0: 0, vx: 62, t: -0.7, dur: 1.5, h: 0 }, hold: ctx.params.leapt != null ? Number(ctx.params.leapt) : null }
    : null;
  function runDemo(frame) {
    const l = demo.l, b = sim.boat;
    if (demo.hold != null) l.t = demo.hold; else l.t += frame.wdt;
    if (l.t > l.dur + 1.5 || demo.list.length === 0) {
      l.t = demo.hold ?? -0.7; l.d = b.d + 150; l.vx = 62 * (Math.random() < 0.5 ? -1 : 1);
      l.x0 = b.x - l.vx * 0.75; demo.list[0] = l;
      if (l.t < 0) start(l);
    }
    if (demo.hold != null) { l.d = b.d + 130; l.x0 = b.x - l.vx * 0.75; st.x0 = coords.wx(l.x0); }
    l.x = l.x0 + l.vx * Math.max(0, l.t);
    l.h = l.t < 0 ? 0 : Math.sin(Math.min(1, l.t / l.dur) * Math.PI);
    if (l.t >= l.dur && st.mode === AIR) { st.mode = DIVE; st.tau = 0; }
    if (demo.hold != null && st.mode === NONE) start(l);
    if (demo.hold != null) st.z = coords.wz(l.d);
  }

  function update(frame) {
    const wdt = frame.wdt;
    if (demo) runDemo(frame);
    const ls = demo ? demo.list : sim.extras?.leapers;
    if (st.mode === NONE && !demo && ls && ls.length) start(ls[0]);
    if (st.mode === WARN || st.mode === AIR) {
      // removed without an event (passed far behind, reset)
      if (!ls || ls.indexOf(st.l) < 0) st.mode = NONE;
    }
    if (st.mode === NONE) { mesh.count = 0; return; }
    const l = st.l, water = ctx.water, sprites = shared.sprites;
    const night = env.night, day = env.daylight;
    let yaw = st.dir > 0 ? Math.PI / 2 : -Math.PI / 2, pitch = 0, roll = 0, scale = LEN;
    let amp = 1, rate = 16, curl = 0, shade = 0;
    U.uGlint.value = 2.2 * (0.25 + 0.75 * day);
    U.uGlow.value = 0.06 + 0.55 * night + 0.25 * env.dusk;

    if (st.mode === WARN) {
      st.mode = l.t >= 0 ? AIR : WARN;
    }
    if (st.mode === WARN) {
      const k = Math.min(1, Math.max(0, (l.t + 0.7) / 0.7));
      st.x = st.x0 - st.dir * (1 - k) * 1.4;
      st.y = -1.25 + (Y0 + 1.25) * Math.pow(k, 1.4);
      pitch = 0.12 + 0.66 * k * k;
      shade = 1 - 0.6 * k * k;
      amp = 1.3; rate = 15 + 8 * k;
      // swirl: ripples circling the point where it will break the surface
      st.ripT -= wdt;
      if (st.ripT <= 0 && wdt > 0) {
        st.ripT = 0.07;
        st.swirl += 1.25;
        const r = 0.95 - 0.45 * k;
        water.addRipple(st.x0 + Math.cos(st.swirl) * r, st.z + Math.sin(st.swirl) * r, 0.34, -0.03 - 0.03 * k, 0.15 + 0.2 * k);
        if (k > 0.5) water.addRipple(st.x0, st.z, 0.55, 0.035 * k, 0.3);
      }
      const a = (0.4 + 0.8 * k) * (1.6 - 0.6 * night);
      const wy = water.heightAt(st.x0, st.z) + 0.03;
      shared.rings.push(st.x0, wy, st.z, 1.25 - 0.3 * k, 1.0 * a, 0.62 * a, 0.18 * a, shared.uFT.value * 4);
      // a gold gleam rising from below
      const g = k * k * (0.5 + 0.6 * night);
      shared.sprites.push(st.x0, wy + 0.05, st.z, 1.6, 0.9 * g, 0.5 * g, 0.1 * g, SHAPE.GLOW);
    } else if (st.mode === AIR) {
      const t = Math.min(l.t, l.dur), u = t / l.dur;
      st.x = coords.wx(l.x);
      st.y = Y0 + ARC * l.h;
      const vy = ARC * Math.PI / l.dur * Math.cos(u * Math.PI);
      pitch = Math.atan2(vy, Math.abs(st.vxm));
      // thrust out, one big flick at the top, a last kick as it re-enters
      amp = 1.7 * Math.exp(-u * 7) + 1.5 * Math.exp(-Math.pow((u - 0.5) / 0.08, 2)) + 1.3 * Math.exp(-Math.pow((u - 0.9) / 0.06, 2)) + 0.15;
      rate = 22;
      curl = 0.22 + 0.12 * Math.sin(u * Math.PI);
      roll = 0.25 * Math.sin(u * Math.PI) * st.dir;
      shade = Math.max(0, 0.4 - u * 4);
      if (l.t < 0.1) {
        // surface breaking
        if (wdt > 0 && frame.index % 3 === 0) water.addRipple(st.x - st.dir * 0.3, st.z, 0.5, -0.04, 0.5);
      }
      // drops of light off the scales
      gT -= wdt;
      if (gT <= 0 && wdt > 0) {
        gT = 0.035;
        const o = gi * 3; gi = (gi + 1) % GLINTS;
        glints[o] = rnd() * 0.85; glints[o + 1] = rnd() * 2 - 1; glints[o + 2] = 0.22 + rnd() * 0.2;
      }
    } else if (st.mode === DIVE) {
      st.tau += wdt;
      const u = 1 + st.tau / st.dur;
      st.x += st.vxm * wdt;
      st.y = Y0 + ARC * Math.sin(u * Math.PI);
      pitch = Math.atan2(ARC * Math.PI / st.dur * Math.cos(u * Math.PI), Math.abs(st.vxm));
      amp = 0.9; rate = 20; curl = 0.15;
      shade = Math.min(1, st.tau * 2.5);
      if (st.tau > 0.12 && st.tau - wdt <= 0.12) water.addRipple(st.x - st.dir * 0.5, st.z, 1.0, -0.04, 0.4);
      if (st.tau > 0.5) { st.mode = NONE; mesh.count = 0; return; }
    } else if (st.mode === CAUGHT) {
      st.tau += wdt;
      const net = ctx.mods?.boat?.netTip;
      if (net) { net.getWorldPosition(tip); tip.y -= 0.28; } else tip.set(ctx.boat.position.x, 1.0, ctx.boat.position.z - 3.5);
      const k = Math.min(1, st.tau / 0.22), e = k * k * (3 - 2 * k);
      st.x = st.cx + (tip.x - st.cx) * e; st.y = st.cy + (tip.y - st.cy) * e; st.z = st.cz + (tip.z - st.cz) * e;
      const fade = Math.max(0, Math.min(1, (st.tau - 1.15) / 0.4));
      scale = LEN * (1 - 0.5 * e) * (1 - fade);
      pitch = -0.9 * e + 0.35 * Math.sin(st.tau * 9) * e;
      yaw += st.tau * 1.3 * e;
      roll = 0.5 * Math.sin(st.tau * 7);
      amp = 1.6; rate = 26; curl = 0.3 * Math.sin(st.tau * 11);
      U.uGlow.value += 2.5 * fade + 0.3 * e;
      const g = (0.3 + 0.6 * night) * (1 + 3 * fade) * (1 - Math.max(0, (st.tau - 1.45) / 0.1));
      if (g > 0) sprites.push(st.x, st.y, st.z, 1.2 + 1.4 * fade, 0.9 * g, 0.55 * g, 0.15 * g, SHAPE.GLOW);
      if (st.tau > 1.55) { st.mode = NONE; mesh.count = 0; return; }
    }

    st.ph += wdt * rate;
    st.pitch = pitch;
    U.uShade.value = shade; U.uCurl.value = curl;
    eul.set(-pitch, yaw, roll, 'YXZ'); q.setFromEuler(eul);
    m4.compose(p3.set(st.x, st.y, st.z), q, s3.setScalar(scale));
    m4.toArray(mesh.instanceMatrix.array, 0);
    const K = aKoi.array;
    K[0] = st.ph; K[1] = 7; K[2] = 0.37; K[3] = amp;
    mesh.count = scale > 0.01 ? 1 : 0;
    mesh.instanceMatrix.needsUpdate = true;
    aKoi.needsUpdate = true;

    // halo (always a little, more at night) and scale glints
    if (st.mode !== WARN && st.mode !== CAUGHT) {
      const above = Math.min(1, Math.max(0, (st.y + 0.2) / 0.4));
      const h = (0.08 + 0.5 * night + 0.2 * env.dusk) * above;
      if (h > 0.01) sprites.push(st.x, st.y, st.z, 2.6, 0.9 * h, 0.55 * h, 0.14 * h, SHAPE.GLOW);
      fwd.set(0, 0, 1).applyQuaternion(q);
      const gl = 1.2 + 1.5 * day + 0.8 * night;
      for (let i = 0; i < GLINTS; i++) {
        const o = i * 3;
        if (glints[o + 2] <= 0) continue;
        glints[o + 2] -= wdt;
        const life = Math.max(0, glints[o + 2]) / 0.3;
        const along = (0.45 - glints[o]) * scale;
        const gx = st.x + fwd.x * along, gy = st.y + fwd.y * along + 0.04, gz = st.z + fwd.z * along + glints[o + 1] * 0.09 * scale;
        if (gy < 0.02) continue;
        const e = Math.sin(Math.min(1, life) * Math.PI) * gl * above;
        sprites.push(gx, gy, gz, 0.22 + 0.12 * life, 2.0 * e, 1.5 * e, 0.6 * e, SHAPE.SPARKLE);
      }
    }
  }

  let seen = 0, caught = 0, landed = 0;
  offs.push(ctx.events.on('leap', () => seen++), ctx.events.on('koiCatch', () => caught++), ctx.events.on('leapLand', () => landed++));
  return {
    update,
    debug() { return `mode ${st.mode} leaps ${seen} caught ${caught} landed ${landed}`; },
    reset() { st.mode = NONE; st.l = null; mesh.count = 0; },
    dispose() { offs.forEach((f) => f?.()); geo.dispose(); mat.dispose(); mesh.removeFromParent(); },
  };
}
