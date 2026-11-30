// Bronze temple bells (bonsho) hanging on a twisted rope under the crown of every bridge.
// Idle: a slow sway in the wind. While the bell is in reach of the net (and not rung yet) a
// soft shimmer runs down the bronze as a hint. On the sim event `bell` it swings hard (damped
// pendulum), glows warm and fades over a few seconds. One InstancedMesh, one draw per pass.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices, vnoise3, rng } from './util.js';
import { patchMaterial } from './patch.js';
import { GLOW, MOTE } from './glow.js';

const CAP = 3;
const ROPE = 0.5; // rope length under the hanger
const BODY_TOP = -(ROPE + 0.13);
const BODY_H = 0.9;
const lin = (r, g, b) => [Math.pow(r, 2.2), Math.pow(g, 2.2), Math.pow(b, 2.2)];
const BRONZE = lin(0.58, 0.42, 0.24), BRONZE_DK = lin(0.34, 0.24, 0.14), VERDI = lin(0.34, 0.47, 0.4);
const ROPE_C = lin(0.66, 0.55, 0.36), CORD_R = lin(0.72, 0.14, 0.1);

function attr(g, col, met, jitter = 0, rnd = Math.random) {
  g = g.index ? g : mergeVertices(g);
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3), m = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const j = 1 + (rnd() - 0.5) * jitter;
    c[i * 3] = col[0] * j; c[i * 3 + 1] = col[1] * j; c[i * 3 + 2] = col[2] * j; m[i] = met;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('aMet', new THREE.BufferAttribute(m, 1));
  return g;
}

/** Bell, crown loop and rope in hanger-local space (origin at the hanger, bell hangs down -Y, strike faces +-Z). */
function bellGeometry() {
  const rnd = rng(77);
  const parts = [];
  // Body: lathe with a rounded shoulder, slight waist, flared lip and two raised belts.
  const prof = [];
  const outer = [[0, 0], [0.12, -0.004], [0.2, -0.016], [0.25, -0.038], [0.272, -0.07], [0.282, -0.12]];
  for (let i = 0; i <= 18; i++) {
    const t = i / 18, y = -0.12 - t * (BODY_H - 0.2);
    let r = 0.282 + 0.012 * Math.sin(t * Math.PI) * -1 + 0.045 * Math.pow(t, 3);
    if (Math.abs(t - 0.3) < 0.03 || Math.abs(t - 0.62) < 0.025) r += 0.01; // belts
    outer.push([r, y]);
  }
  outer.push([0.335, -BODY_H + 0.06], [0.34, -BODY_H + 0.02], [0.332, -BODY_H], [0.3, -BODY_H + 0.005], [0.29, -BODY_H + 0.08], [0.262, -0.2], [0.2, -0.07], [0, -0.05]);
  for (const [r, y] of outer) prof.push(new THREE.Vector2(r, y));
  const body = new THREE.LatheGeometry(prof, 36);
  body.translate(0, BODY_TOP, 0);
  const b = attr(body, BRONZE, 1);
  // Patina: verdigris in the belts and near the top, darker bronze in the waist.
  {
    const p = b.attributes.position, c = b.attributes.color, m = b.attributes.aMet;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i) - BODY_TOP, z = p.getZ(i);
      const n = vnoise3(x * 9, y * 9, z * 9) * 0.6 + vnoise3(x * 23, y * 23, z * 23) * 0.4;
      const band = Math.exp(-Math.pow((y + 0.29) / 0.04, 2)) + Math.exp(-Math.pow((y + 0.56) / 0.04, 2)) + Math.exp(-Math.pow((y + 0.02) / 0.06, 2));
      const drip = Math.max(0, vnoise3(x * 4, y * 1.2, z * 4) - 0.6) * 1.5 * Math.max(0, 1 + y / 0.3);
      const v = Math.min(0.85, Math.max(0, (n - 0.62) * 1.6 + band * 0.55 + drip));
      const dk = 0.82 + 0.22 * n;
      c.setXYZ(i, (BRONZE[0] * dk) * (1 - v) + VERDI[0] * v, (BRONZE[1] * dk) * (1 - v) + VERDI[1] * v, (BRONZE[2] * dk) * (1 - v) + VERDI[2] * v);
      m.setX(i, 1 - v * 0.9);
    }
  }
  parts.push(b);
  // Vertical bands (four) and the nipple bosses (nyu) in the four upper panels.
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4;
    const band = new THREE.BoxGeometry(0.035, BODY_H - 0.22, 0.014);
    band.translate(0, BODY_TOP - 0.12 - (BODY_H - 0.22) / 2, 0.29);
    band.rotateY(a);
    parts.push(attr(band, BRONZE_DK, 1, 0.1, rnd));
    for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
      const aa = a + Math.PI / 4 + (col - 1) * 0.24;
      const y = BODY_TOP - 0.15 - row * 0.065;
      const s = new THREE.SphereGeometry(0.018, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2);
      s.rotateX(Math.PI / 2);
      s.translate(0, y, 0.283);
      s.rotateY(aa);
      parts.push(attr(s, BRONZE, 1, 0.15, rnd));
    }
  }
  // Striking seats (tsukiza): lotus bosses front and back.
  for (const sz of [-1, 1]) {
    const d = new THREE.CylinderGeometry(0.07, 0.075, 0.02, 16);
    d.rotateX(Math.PI / 2);
    d.translate(0, BODY_TOP - 0.62, sz * 0.312);
    parts.push(attr(d, BRONZE_DK, 1));
    const c = new THREE.SphereGeometry(0.03, 10, 6);
    c.scale(1, 1, 0.5);
    c.translate(0, BODY_TOP - 0.62, sz * 0.325);
    parts.push(attr(c, BRONZE, 1));
  }
  // Crown loop (ryuzu) and its base.
  const loop = new THREE.TorusGeometry(0.075, 0.026, 8, 18);
  loop.translate(0, BODY_TOP + 0.1, 0);
  parts.push(attr(loop, BRONZE_DK, 1));
  const base = new THREE.CylinderGeometry(0.06, 0.09, 0.05, 14);
  base.translate(0, BODY_TOP + 0.02, 0);
  parts.push(attr(base, BRONZE_DK, 1));
  // Twisted rope: two strands round each other from the hanger to the loop.
  for (let s = 0; s < 2; s++) {
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16, a = t * Math.PI * 7 + s * Math.PI;
      pts.push(new THREE.Vector3(Math.cos(a) * 0.016, 0.02 - t * (ROPE - 0.02), Math.sin(a) * 0.016));
    }
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.017, 6, false);
    parts.push(attr(tube, ROPE_C, 0, 0.1, rnd));
  }
  // Rope wraps through the loop.
  const wrap = new THREE.TorusGeometry(0.06, 0.02, 6, 14);
  wrap.rotateY(Math.PI / 2);
  wrap.translate(0, BODY_TOP + 0.13, 0);
  parts.push(attr(wrap, ROPE_C, 0));
  // A short red cord with a tassel tied round the rope.
  const knot = new THREE.TorusGeometry(0.03, 0.009, 5, 12);
  knot.rotateX(Math.PI / 2);
  knot.translate(0, -0.12, 0);
  parts.push(attr(knot, CORD_R, 0));
  const cord = new THREE.CylinderGeometry(0.006, 0.006, 0.28, 5);
  cord.translate(0.03, -0.26, 0);
  parts.push(attr(cord, CORD_R, 0));
  const tassel = new THREE.ConeGeometry(0.025, 0.09, 8);
  tassel.translate(0.03, -0.42, 0);
  parts.push(attr(tassel, CORD_R, 0));
  const g = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  return g;
}

export function createBells(ctx, glow, api) {
  const { sim, env, events } = ctx;
  const bridges = api.bridges;
  if (!bridges) return {};
  const u = env.uniforms;
  const geo = bellGeometry();
  const iBell = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 2), 2).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iBell', iBell);
  const bu = { uRimK: { value: 0 }, uTime: u.uTime, uWetness: u.uWetness };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 1, envMapIntensity: 1.4 });
  patchMaterial(mat, {
    vPars: 'attribute float aMet; attribute vec2 iBell; varying float vMet; varying vec2 vBell; varying float vLy;',
    vMain: 'vMet = aMet; vBell = iBell; vLy = position.y;',
    fPars: 'uniform float uRimK; uniform float uTime; uniform float uWetness; varying float vMet; varying vec2 vBell; varying float vLy;',
    fNormal: `metalnessFactor = vMet;
      roughnessFactor = mix(.82, .3, vMet) * mix(1., .6, uWetness);`,
    fEmis: `
      float bFr = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 2.5);
      vec3 bWarm = vec3(1., .62, .25);
      float bSh = vBell.y * (.15 + .85 * pow(.5 + .5 * sin(vLy * 18. + uTime * 4.), 10.)) * (.3 + .7 * bFr);
      totalEmissiveRadiance += bWarm * (uRimK * bFr * vMet + vBell.x * (.6 + 2.6 * bFr) * (.3 + .7 * vMet) + bSh * .8);`,
  }, bu, 'bell');
  const mesh = new THREE.InstancedMesh(geo, mat, CAP);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.name = 'riverObjects.bells';
  ctx.scene.add(mesh);

  const states = new Map(); // slot -> swing state
  const pool = [];
  const getState = (slot) => {
    let s = states.get(slot);
    if (!s) {
      s = pool.pop() ?? { th: 0, om: 0, tw: 0, ring: 0, shim: 0, rung: false };
      s.th = 0; s.om = 0; s.tw = 0; s.ring = 0; s.shim = 0; s.rung = false;
      states.set(slot, s);
    }
    return s;
  };
  const off = events.on('bell', (slot) => {
    const s = getState(slot);
    s.om += 1.55; s.tw = 0.25; s.ring = 1; s.rung = true;
  });

  const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m4 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
  const yAxis = new THREE.Vector3(0, 1, 0), c = new THREE.Vector3(), tmp = new THREE.Vector3(), sw = new THREE.Vector3();

  let dt = 0, t = 0, near = 0, reach = false, n = 0, dbgT = 0;
  const dbg = Number(ctx.params.roBell) || 0;
  const prune = (s, slot) => { if (!bridges.live.has(slot)) { states.delete(slot); pool.push(s); } };
  function perBridge(b, slot) {
    if (n >= CAP || !b.bell) return;
    const s = getState(slot);
    // Damped pendulum (period about 2 s) with a light idle forcing from the wind.
    const w = env.wind;
    const force = (0.02 + 0.06 * w.strength + 0.05 * w.gust) * Math.sin(t * 1.3 + slot) * 9.6;
    s.om += (-9.6 * s.th - 0.75 * s.om + force * 0.1) * dt;
    s.th += s.om * dt;
    s.tw *= Math.exp(-dt * 0.6);
    s.ring *= Math.exp(-dt * 0.9);
    const want = slot === near && reach && !s.rung ? 1 : 0;
    s.shim += (want - s.shim) * Math.min(1, dt * 3);
    const bl = b.bell;
    // Swing plane turned off the flow so the swing also reads from the boat looking downstream.
    sw.copy(bl.axis).multiplyScalar(0.8).addScaledVector(bl.down, 0.6);
    q.setFromAxisAngle(sw, s.th);
    // Strike faces (local +-Z) along the flow.
    q2.setFromAxisAngle(yAxis, Math.atan2(bl.down.x, bl.down.z) + s.tw * Math.sin(t * 2.3));
    q.multiply(q2);
    m4.compose(bl.pos, q, one);
    mesh.setMatrixAt(n, m4);
    iBell.array[n * 2] = s.ring * s.ring * 1.6;
    iBell.array[n * 2 + 1] = s.shim * (0.55 + 0.45 * Math.sin(t * 3.1));
    n++;
    // Glow: a warm bloom when struck, a soft breathing light and rising motes as a hint.
    c.set(0, BODY_TOP - 0.45, 0).applyQuaternion(q).add(bl.pos);
    if (s.ring > 0.01) {
      const k = s.ring;
      glow.add(c.x, c.y, c.z, 1.4 + 0.8 * (1 - k), 1.4 + 0.8 * (1 - k), 1.4 * k, 0.85 * k, 0.35 * k, 1, GLOW, 0, 0, 0.6);
      glow.add(c.x, c.y, c.z, 4.5, 4.5, 0.25 * k, 0.15 * k, 0.06 * k, 1, GLOW);
    }
    if (s.shim > 0.01) {
      const k = s.shim * (0.6 + 0.4 * Math.sin(t * 3.1));
      glow.add(c.x, c.y, c.z, 1.6, 1.6, 0.28 * k, 0.18 * k, 0.07 * k, 1, GLOW);
      for (let m = 0; m < 5; m++) {
        const ph = (t * 0.45 + m * 0.2) % 1;
        const a = m * 1.257 + t * 0.7;
        tmp.set(Math.cos(a) * 0.42, -0.5 + ph * 0.9, Math.sin(a) * 0.42).add(c);
        const mk = k * Math.sin(Math.PI * ph) * 1.4;
        glow.add(tmp.x, tmp.y, tmp.z, 0.05, 0.05, 1.6 * mk, 1.1 * mk, 0.5 * mk, 1, MOTE);
      }
    }
  }

  function update(frame) {
    dt = frame.dt > 0 ? frame.wdt : frame.paused ? 0 : Math.min(0.05, frame.dtRaw); // keeps swinging under ?freeze
    t = frame.time;
    near = Math.round((sim.boat.d - ctx.river.firstBridgeD) / ctx.river.bridgeSpacing) + 0;
    reach = sim.extras?.bellInReach?.(sim) ?? false;
    bu.uRimK.value = 0.05 + 0.05 * env.night + 0.04 * env.weather.fog;
    n = 0;
    // Debug: ?roBell=1 rings the nearest bell every 3 s, ?roBell=2 shows the in-reach hint.
    if (dbg === 1 && t - dbgT > 3) { dbgT = t; const s = getState(near); s.om += 1.55; s.tw = 0.25; s.ring = 1; }
    if (dbg === 2) reach = true;
    states.forEach(prune);
    bridges.live.forEach(perBridge);
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    iBell.needsUpdate = true;
  }

  return {
    update,
    reset() { for (const s of states.values()) pool.push(s); states.clear(); mesh.count = 0; },
    dispose() { off?.(); ctx.scene.remove(mesh); geo.dispose(); mat.dispose(); },
  };
}
