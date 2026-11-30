// Birds: a skein of red-crowned cranes crossing the sky when the sim calls for
// it (sim.polish.birdAge), and grey herons standing in the shallows that take
// off when the boat comes close. One instanced mesh, posed in the vertex shader.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash1 } from './common.js';

const MAX_FLOCK = 8;
const MAX_HERON = 3;
const MAX = MAX_FLOCK + MAX_HERON;
const HERON_SPACING = 230; // metres between possible heron spots

// parts: 0 body, 1 neck, 2 head, 3 crown, 4 beak, 5 legs, 6 wing coverts, 7 secondaries, 8 primaries, 9 tail
function birdGeometry(THREE) {
  const parts = [];
  const push = (g, part, side, seg, paramFn) => {
    g = g.index ? g.toNonIndexed() : g;
    const pos = g.attributes.position, n = pos.count;
    const ab = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { ab[i * 4] = part; ab[i * 4 + 1] = side; ab[i * 4 + 2] = seg; ab[i * 4 + 3] = paramFn ? paramFn(pos, i) : 0; }
    g.setAttribute('aB', new THREE.BufferAttribute(ab, 4));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'aB'].includes(k)) g.deleteAttribute(k);
    parts.push(g);
  };
  // body and tail
  const body = new THREE.SphereGeometry(1, 14, 10); body.scale(0.12, 0.125, 0.34); push(body, 0, 0, 0);
  const tail = new THREE.ConeGeometry(0.07, 0.2, 6); tail.rotateX(-Math.PI / 2); tail.scale(1, 0.35, 1); tail.translate(0, 0.02, -0.4); push(tail, 9, 0, 0);
  // neck: cylinder along param n (z holds n, xy the radial offset)
  const neck = new THREE.CylinderGeometry(0.026, 0.045, 1, 7, 8, true); neck.rotateX(Math.PI / 2); neck.translate(0, 0, 0.5);
  push(neck, 1, 0, 3, (p, i) => p.getZ(i));
  for (const g of parts) if (g.attributes.aB.array[0] === 1) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, 0); }
  // head, crown, beak: offsets from the end of the neck curve
  const head = new THREE.SphereGeometry(0.048, 9, 7); head.scale(1, 0.95, 1.25); head.translate(0, 0.0, 0.015); push(head, 2, 0, 3, () => 1);
  const crown = new THREE.SphereGeometry(0.03, 7, 5); crown.scale(1, 0.6, 1.2); crown.translate(0, 0.034, 0.01); push(crown, 3, 0, 3, () => 1);
  const beak = new THREE.ConeGeometry(0.016, 0.17, 6); beak.rotateX(Math.PI / 2); beak.translate(0, -0.006, 0.13); push(beak, 4, 0, 3, () => 1);
  // legs trailing behind (param = distance from the hip)
  for (const s of [-1, 1]) {
    const leg = new THREE.CylinderGeometry(0.009, 0.012, 0.9, 4, 3, true); leg.rotateX(Math.PI / 2); leg.translate(s * 0.05, -0.07, -0.15 - 0.45);
    push(leg, 5, s, 4, (p, i) => -0.15 - p.getZ(i));
    const foot = new THREE.ConeGeometry(0.03, 0.12, 4); foot.rotateX(-Math.PI / 2); foot.scale(1, 0.25, 1); foot.translate(s * 0.05, -0.07, -1.1);
    push(foot, 5, s, 4, (p, i) => -0.15 - p.getZ(i));
  }
  // wings: inner (arm) and outer (hand), each split into coverts (front) and flight feathers (rear)
  for (const side of [1, -1]) {
    const strip = (s0, s1, f0, f1, part, seg) => {
      const pos = [], idx = [], N = 4;
      for (let i = 0; i <= N; i++) {
        const s = s0 + (s1 - s0) * (i / N);
        const span = s / 1.15;
        const lead = 0.13 - 0.05 * span - (span > 0.6 ? (span - 0.6) * 0.35 : 0);
        const chord = span < 0.45 ? 0.42 : 0.42 - (span - 0.45) * 0.42;
        for (const f of [f0, f1]) pos.push(side * s, 0, lead - chord * f);
      }
      for (let i = 0; i < N; i++) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        if (side > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
      g.setIndex(idx);
      push(g, part, side, seg, (p, i) => Math.abs(p.getX(i)));
    };
    strip(0.06, 0.5, 0, 0.55, 6, 1);
    strip(0.06, 0.5, 0.55, 1.0, 7, 1);
    strip(0.5, 1.15, 0, 0.45, 6, 2);
    strip(0.5, 1.15, 0.45, 1.0, 8, 2);
    // splayed primary fingers at the tip
    for (let k = 0; k < 4; k++) {
      const g = new THREE.PlaneGeometry(0.2, 0.035);
      g.rotateX(-Math.PI / 2); g.rotateY(side * (-0.15 - k * 0.16)); g.translate(side * (1.17 + 0.03 * k), 0, 0.02 - k * 0.05);
      if (side < 0) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } }
      push(g, 8, side, 2, (p, i) => Math.abs(p.getX(i)));
    }
  }
  const g = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return g;
}

const VERT_PARS = /* glsl */ `
attribute vec4 aB;     // part, side, segment (0 body 1 arm 2 hand 3 neck/head 4 leg), param
attribute vec4 aPose;  // flap phase, stand 0..1, neck tuck 0..1, scheme 0 crane 1 heron
attribute vec4 aPose2; // flap amplitude, fold 0..1, head bob, body pitch
uniform vec3 uPalA[10];
uniform vec3 uPalB[10];
varying vec3 vBCol;
vec3 neckCurve(float n) {
  vec3 straight = vec3(0.0, 0.03 + 0.04 * n, 0.3 + 0.62 * n);
  vec3 tucked = vec3(0.0, 0.06 + 0.15 * sin(n * 3.14159), 0.27 + 0.22 * n);
  vec3 upright = vec3(0.0, 0.08 + 0.6 * n, 0.26 + 0.14 * n + 0.08 * sin(n * 6.283) + aPose2.z * n);
  return mix(mix(straight, tucked, aPose.z), upright, aPose.y);
}
`;
const VERT_BEGIN = /* glsl */ `
  vec3 transformed = vec3(position);
  vec3 objectNormal = vec3(normal);
  int part = int(aB.x + 0.5);
  float seg = aB.z, side = aB.y, prm = aB.w;
  float ph = aPose.x, amp = aPose2.x, fold = aPose2.y;
  if (seg > 2.5 && seg < 3.5) {
    transformed = neckCurve(prm) + position;
  } else if (seg > 3.5) {
    // legs: trail behind in flight, hang straight down when standing
    vec3 hip = vec3(side * 0.05, -0.07, -0.15);
    vec3 d = position - hip;
    float a = -aPose.y * (1.5708 - aPose2.w) - 0.12 * (1.0 - aPose.y);
    float c = cos(a), s = sin(a);
    d = vec3(d.x, d.y * c - d.z * s, d.y * s + d.z * c);
    transformed = hip + d;
  } else if (seg > 0.5) {
    float th1 = 0.12 + amp * sin(ph);
    float th2 = th1 + amp * 0.6 * sin(ph - 0.9);
    float sp = prm;
    vec3 p;
    vec3 n;
    if (seg < 1.5) {
      p = vec3(side * sp * cos(th1), sp * sin(th1), position.z);
      n = vec3(-side * sin(th1), cos(th1), 0.0);
    } else {
      vec3 wrist = vec3(side * 0.5 * cos(th1), 0.5 * sin(th1), 0.0);
      float r = sp - 0.5;
      p = wrist + vec3(side * r * cos(th2), r * sin(th2), position.z);
      p.x += (position.x - side * sp) * cos(th2);
      n = vec3(-side * sin(th2), cos(th2), 0.0);
    }
    // folded along the flank
    vec3 folded = vec3(side * (0.115 + 0.01 * sp), 0.045 + position.z * 0.12, 0.06 - sp * 0.42 + position.z * 0.3);
    // arched (cambered) wing, deepest at mid-chord
    p.y -= 0.045 * sin(3.14159 * clamp((0.13 - position.z) / 0.42, 0.0, 1.0)) * (1.0 - 0.5 * clamp(prm - 0.6, 0.0, 1.0));
    transformed = mix(p + vec3(0.0, 0.03, 0.0), folded, fold);
    objectNormal = normalize(mix(n, vec3(side, 0.3, 0.0), fold));
  }
  vBCol = mix(uPalA[part], uPalB[part], aPose.w);
`;

export function createBirds(ctx, shared) {
  const { THREE, sim, env, riverGeo } = ctx;
  const geo = birdGeometry(THREE);
  const aPose = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const aPose2 = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aPose', aPose); geo.setAttribute('aPose2', aPose2);
  const V = (r, g, b) => new THREE.Vector3(r, g, b);
  const palA = [V(0.78, 0.78, 0.76), V(0.02, 0.02, 0.02), V(0.03, 0.03, 0.03), V(0.6, 0.02, 0.01), V(0.3, 0.3, 0.2), V(0.03, 0.03, 0.03), V(0.8, 0.8, 0.78), V(0.02, 0.02, 0.02), V(0.78, 0.78, 0.76), V(0.03, 0.03, 0.03)];
  const palB = [V(0.26, 0.28, 0.3), V(0.55, 0.55, 0.53), V(0.7, 0.7, 0.68), V(0.02, 0.02, 0.02), V(0.55, 0.38, 0.08), V(0.25, 0.2, 0.1), V(0.28, 0.3, 0.32), V(0.05, 0.05, 0.06), V(0.04, 0.04, 0.05), V(0.25, 0.27, 0.29)];
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPalA = { value: palA }; shader.uniforms.uPalB = { value: palB };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <beginnormal_vertex>', VERT_BEGIN)
      .replace('#include <begin_vertex>', '');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBCol;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vBCol;');
  };
  mat.customProgramCacheKey = () => 'fauna-birds';
  const mesh = new THREE.InstancedMesh(geo, mat, MAX);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = false;
  mesh.name = 'fauna.birds';
  ctx.coords.setLayer(mesh, ctx.LAYERS.DEFAULT);
  ctx.scene.add(mesh);

  const P = aPose.array, P2 = aPose2.array;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eul = new THREE.Euler(0, 0, 0, 'YXZ');
  const p3 = new THREE.Vector3(), s3 = new THREE.Vector3();

  /* ---------------- flock ---------------- */
  const flock = { active: false, t: 0, life: 44, ox: 0, oy: 0, oz: 0, dx: 0, dz: 0, seed: 0, count: 0 };
  let lastAge = -1;
  function startFlock() {
    const pol = sim.polish;
    const b = ctx.boat.position, f = ctx.boat.forward;
    const seed = pol.birdSeed, side = seed < 0.5 ? -1 : 1;
    const px = -f.z * side, pz = f.x * side; // perpendicular
    const demo = !!ctx.params.birddemo;
    const D = demo ? 45 : 110 + 70 * hash1(seed * 7.3), speed = 14;
    flock.active = true; flock.t = 0; flock.seed = seed; flock.count = Math.min(MAX_FLOCK, pol.birdCount || 7);
    flock.life = demo ? 8 : 44;
    // start well off to one side so they fly into view, cross ahead, and leave
    flock.ox = b.x + f.x * D - px * speed * flock.life * 0.5;
    flock.oz = b.z + f.z * D - pz * speed * flock.life * 0.5;
    flock.oy = demo ? 9 : 38 + 22 * hash1(seed * 3.1);
    flock.dx = px * speed; flock.dz = pz * speed;
  }

  /* ---------------- herons ---------------- */
  const herons = [];
  for (let i = 0; i < MAX_HERON; i++) herons.push({ k: -1, x: 0, y: 0, z: 0, side: 1, state: 0, t: 0, vx: 0, vz: 0, vy: 0, yaw: 0, seed: 0, gone: false });
  const flown = new Int32Array(16).fill(-99999);
  let flownHead = 0;
  const isFlown = (k) => { for (let i = 0; i < flown.length; i++) if (flown[i] === k) return true; return false; };

  function heronSpot(h, k) {
    const ver = ctx.river.riverParams?.version ?? 0;
    const r = hash1(k * 12.9898 + ver * 3.7);
    if (r > 0.6 && !ctx.params.herondemo) return false;
    const z = -(k * HERON_SPACING + 40 + hash1(k * 4.1 + 1) * (HERON_SPACING - 80));
    const side = hash1(k * 9.3 + 2) < 0.5 ? -1 : 1;
    let x = riverGeo.riverCenter(z) + side * (riverGeo.riverHalfWidth(z) - 0.5);
    for (let i = 0; i < 3; i++) x += side * (-0.5 - riverGeo.shoreDistance(x, z));
    h.k = k; h.x = x; h.z = z; h.side = side; h.state = 0; h.t = 0; h.gone = false;
    h.seed = hash1(k * 1.7 + 0.3);
    h.y = riverGeo.terrainHeight(x, z);
    h.yaw = Math.atan2(-side, 0.4 * (hash1(k * 2.2) - 0.5)) ;
    return true;
  }

  function update(frame) {
    const wdt = frame.wdt;
    const pol = sim.polish;
    if (((pol.birdAge >= 0 && lastAge < 0 && env.night < 0.5) || ((ctx.params.flock || ctx.params.birddemo) && frame.index % 600 === 30)) && !flock.active) startFlock();
    lastAge = pol.birdAge;
    let n = 0;
    const ft = shared.uFT.value;
    if (flock.active) {
      flock.t += wdt;
      if (flock.t > flock.life) flock.active = false;
      const len = Math.hypot(flock.dx, flock.dz), ux = flock.dx / len, uz = flock.dz / len;
      const yaw = Math.atan2(ux, uz);
      for (let i = 0; i < flock.count; i++) {
        const rank = Math.ceil(i / 2), sd = i % 2 ? -1 : 1;
        const j = hash1(flock.seed * 31 + i * 7.7);
        const back = rank * (3.0 + j * 0.8), lat = sd * rank * (2.4 + j * 0.6);
        const wob = Math.sin(ft * 0.6 + i * 1.3) * 0.4;
        const x = flock.ox + flock.dx * flock.t - ux * back + -uz * lat + wob * -uz;
        const z = flock.oz + flock.dz * flock.t - uz * back + ux * lat + wob * ux;
        const y = flock.oy + rank * 0.5 * (j - 0.3) + Math.sin(ft * 0.8 + i) * 0.4;
        const ph = ft * 2 * Math.PI * (1.25 + 0.1 * j) + i * 0.8;
        const glide = Math.sin(ft * 0.23 + i * 0.9 + flock.seed * 10) > 0.7 ? 1 : 0;
        eul.set(-0.02, yaw, 0.03 * Math.sin(ft + i), 'YXZ'); q.setFromEuler(eul);
        m4.compose(p3.set(x, y, z), q, s3.setScalar(1.0));
        m4.toArray(mesh.instanceMatrix.array, n * 16);
        P[n * 4] = glide ? 0.4 : ph; P[n * 4 + 1] = 0; P[n * 4 + 2] = 0; P[n * 4 + 3] = 0;
        P2[n * 4] = glide ? 0.06 : 0.62; P2[n * 4 + 1] = 0; P2[n * 4 + 2] = 0; P2[n * 4 + 3] = 0;
        n++;
      }
    }
    // herons: spots along the river near the boat
    const bz = ctx.boat.position.z, bx = ctx.boat.position.x;
    const k0 = Math.floor(-bz / HERON_SPACING);
    for (let i = 0; i < MAX_HERON; i++) {
      const want = k0 + i - 0;
      const h = herons[(want % MAX_HERON + MAX_HERON) % MAX_HERON];
      if (h.k !== want && h.state === 0) {
        h.k = -1;
        if (want >= 0 && !isFlown(want)) heronSpot(h, want);
        else h.k = want, h.gone = true;
      }
    }
    if (ctx.params.herondemo === 'close') {
      // debug: one heron in front of the camera, standing 3 s then taking off, repeating
      const h = herons[0], cam = frame.camera;
      cam.getWorldDirection(p3); p3.y = 0; p3.normalize();
      const cyc = ft % 9;
      if (cyc < 3 || h.state === 0) {
        h.k = 1; h.gone = false; h.state = 0; h.side = 1;
        h.x = cam.position.x + p3.x * 7 - p3.z * 1.5; h.z = cam.position.z + p3.z * 7 + p3.x * 1.5; h.y = -0.25;
        h.yaw = Math.atan2(-p3.z, p3.x) + 0.9;
        if (cyc >= 3) { h.state = 1; h.t = 0; h.vx = -p3.z; h.vz = p3.x; }
      }
      for (let i = 1; i < herons.length; i++) herons[i].gone = true;
    }
    for (const h of herons) {
      if (h.k < 0 || h.gone) continue;
      const dx = h.x - bx, dz = h.z - bz;
      if (h.state === 0) {
        if (dx * dx + dz * dz < 15 * 15 && ctx.params.herondemo !== 'close') {
          h.state = 1; h.t = 0;
          flown[flownHead] = h.k; flownHead = (flownHead + 1) % flown.length;
          // away from the river, a little downstream
          const ax = h.side * 1.0, az = -0.6;
          const l = Math.hypot(ax, az);
          h.vx = ax / l; h.vz = az / l;
        } else if (dz > 40) { h.gone = true; continue; }
      }
      let stand = 1, fold = 1, tuck = 0, amp = 0, ph = 0, pitch = 0.32, bob = 0.02 * Math.sin(ft * 0.5 + h.seed * 9);
      let x = h.x, y = h.y + 0.84, z = h.z, yaw = h.yaw;
      if (h.state === 1) {
        h.t += wdt;
        const t = h.t;
        const sp = Math.min(9, 1.5 + t * 2.2);
        h.x += h.vx * sp * wdt; h.z += h.vz * sp * wdt;
        h.vy = Math.min(3, 0.6 + t * 1.4);
        h.y += h.vy * wdt * (t < 6 ? 1 : 0.4);
        x = h.x; z = h.z; y = h.y + 0.84;
        const targetYaw = Math.atan2(h.vx, h.vz);
        const k = Math.min(1, t * 1.5);
        yaw = h.yaw + Math.atan2(Math.sin(targetYaw - h.yaw), Math.cos(targetYaw - h.yaw)) * k;
        stand = Math.max(0, 1 - t * 1.1);
        fold = Math.max(0, 1 - t * 2.5);
        tuck = Math.min(1, t * 0.6);
        amp = 0.85 * (1 - fold);
        ph = ft * 2 * Math.PI * (t < 1.5 ? 1.6 : 1.15) + h.seed * 6;
        pitch = 0.32 * stand + 0.08 * (1 - stand) - 0.1 * Math.sin(ph) * (1 - stand);
        bob = 0;
        if (t > 30) { h.gone = true; h.state = 0; continue; }
      }
      eul.set(-pitch, yaw, 0, 'YXZ'); q.setFromEuler(eul);
      m4.compose(p3.set(x, y, z), q, s3.setScalar(0.92));
      m4.toArray(mesh.instanceMatrix.array, n * 16);
      P[n * 4] = ph; P[n * 4 + 1] = stand; P[n * 4 + 2] = tuck; P[n * 4 + 3] = 1;
      P2[n * 4] = amp; P2[n * 4 + 1] = fold; P2[n * 4 + 2] = bob; P2[n * 4 + 3] = pitch;
      n++;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    aPose.needsUpdate = true; aPose2.needsUpdate = true;
  }

  return {
    update,
    reset() { flock.active = false; lastAge = -1; for (const h of herons) { h.k = -1; h.state = 0; h.gone = false; } flown.fill(-99999); },
    dispose() { geo.dispose(); mat.dispose(); mesh.removeFromParent(); },
  };
}
