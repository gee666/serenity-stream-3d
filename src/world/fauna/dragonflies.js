// Dragonflies: jewel bodies (instanced, iridescent physical material) and four
// veined glass wings drawn as ghosted copies on the FX layer so the beat reads
// as a shimmering blur.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SlotPool, hash1, wrapAngle } from './common.js';

const MAX = 12;
const GHOSTS = 3;

/* ------------------------------------------------------------------ */
/* wing texture                                                        */
/* ------------------------------------------------------------------ */
function wingTexture(THREE) {
  const W = 512, H = 128;
  const c = document.createElement('canvas');
  c.width = W; c.height = H * 2;
  const g = c.getContext('2d');
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 2; k++) {
    const hind = k === 1;
    const oy = k * H;
    // outline: u along the span (0 root .. 1 tip), v across (0 leading edge .. 1 trailing)
    const chord = (u) => {
      const root = hind ? 1.0 : 0.6;
      const body = hind ? 0.82 : 0.78;
      const base = u < 0.25 ? root + (body - root) * (u / 0.25) : body;
      const tip = u > 0.82 ? Math.sqrt(Math.max(0, 1 - Math.pow((u - 0.82) / 0.18, 2))) : 1;
      return base * (0.55 + 0.45 * tip) * (u > 0.98 ? 0.3 : 1);
    };
    const lead = (u) => 0.08 + 0.03 * Math.sin(u * 3.0) * (1 - u);
    const path = () => {
      g.beginPath();
      g.moveTo(0, oy + lead(0) * H);
      for (let i = 0; i <= 64; i++) { const u = i / 64; g.lineTo(u * W * 0.99, oy + (lead(u) - (u > 0.9 ? (u - 0.9) * 0.6 : 0)) * H); }
      for (let i = 64; i >= 0; i--) { const u = i / 64; g.lineTo(u * W * 0.99, oy + (lead(u) + chord(u) * 0.88 * (u > 0.94 ? Math.max(0.0, 1 - (u - 0.94) * 12) : 1)) * H); }
      g.closePath();
    };
    g.save();
    path(); g.clip();
    // membrane: clear glass, faint amber at the base, smoky tip
    const gr = g.createLinearGradient(0, 0, W, 0);
    gr.addColorStop(0, 'rgba(215,180,105,0.6)');
    gr.addColorStop(0.16, 'rgba(232,238,232,0.34)');
    gr.addColorStop(0.85, 'rgba(228,236,240,0.3)');
    gr.addColorStop(1, 'rgba(190,195,200,0.45)');
    g.fillStyle = gr; g.fillRect(0, oy, W, H);
    // longitudinal veins
    const lines = hind ? 7 : 6;
    const veinY = [];
    for (let i = 0; i < lines; i++) {
      const f = i / (lines - 1);
      veinY.push((u) => lead(u) + chord(u) * 0.88 * (f * (0.9 + 0.1 * f)) * (1 - 0.15 * Math.sin(u * 3 + i)));
    }
    g.strokeStyle = 'rgba(30,34,36,0.85)';
    for (let i = 0; i < lines; i++) {
      g.lineWidth = i === 0 ? 4 : i < 3 ? 1.8 : 1.3;
      g.beginPath();
      for (let s = 0; s <= 60; s++) { const u = s / 60; g.lineTo(u * W, oy + veinY[i](u) * H); }
      g.stroke();
    }
    // cross veins: the fine cell network
    g.lineWidth = 0.9;
    g.strokeStyle = 'rgba(30,36,38,0.55)';
    for (let i = 0; i < lines - 1; i++) {
      let u = 0.02 + rnd() * 0.01;
      while (u < 0.99) {
        g.beginPath();
        const du = 0.006 + rnd() * 0.008;
        g.moveTo(u * W, oy + veinY[i](u) * H);
        g.lineTo((u + (rnd() - 0.5) * 0.006) * W, oy + veinY[i + 1](u) * H);
        g.stroke();
        u += du + (u > 0.6 ? 0.004 : 0);
      }
    }
    // trailing-edge net of small polygonal cells
    g.strokeStyle = 'rgba(30,36,38,0.4)';
    for (let i = 0; i < 180; i++) {
      const u = rnd(), v = veinY[lines - 1](u) + rnd() * 0.18;
      g.beginPath(); g.arc(u * W, oy + v * H, 2 + rnd() * 3, 0, Math.PI * 2); g.stroke();
    }
    // nodus and pterostigma
    g.fillStyle = 'rgba(25,20,18,0.95)';
    g.fillRect(0.46 * W, oy + (lead(0.46) - 0.02) * H, 5, 0.12 * H);
    g.fillStyle = 'rgba(40,26,18,0.97)';
    g.beginPath();
    g.moveTo(0.84 * W, oy + (lead(0.84) - 0.01) * H); g.lineTo(0.905 * W, oy + (lead(0.9) - 0.02) * H);
    g.lineTo(0.9 * W, oy + (lead(0.9) + 0.1) * H); g.lineTo(0.845 * W, oy + (lead(0.84) + 0.1) * H);
    g.closePath(); g.fill();
    g.restore();
    // edge vein
    g.strokeStyle = 'rgba(30,34,36,0.7)'; g.lineWidth = 1.4; path(); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/* ------------------------------------------------------------------ */
/* geometry                                                            */
/* ------------------------------------------------------------------ */
function bodyGeometry(THREE) {
  const parts = [];
  const add = (g, col) => {
    g = g.index ? g.toNonIndexed() : g;
    const n = g.attributes.position.count;
    const cc = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const v = typeof col === 'function' ? col(g.attributes.position, i) : col; cc[i * 3] = v[0]; cc[i * 3 + 1] = v[1]; cc[i * 3 + 2] = v[2]; }
    g.setAttribute('color', new THREE.BufferAttribute(cc, 3));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
    parts.push(g);
  };
  // abdomen: 10 segments, slender, dark joints and pale saddle marks
  const prof = [];
  const N = 40;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    let r = 0.0058 * (1 - 0.35 * t) + 0.002 * Math.exp(-t * 18);
    r *= 1 - 0.12 * Math.pow(Math.abs(Math.sin(t * 10 * Math.PI)), 6);
    if (t > 0.92) r *= 1 + (t - 0.92) * 3;
    if (i === N) r = 0.0005;
    prof.push(new THREE.Vector2(r, t * 0.2));
  }
  const abd = new THREE.LatheGeometry(prof, 10);
  abd.rotateX(-Math.PI / 2); abd.translate(0, 0, 0.072);
  add(abd, (p, i) => {
    const t = (0.072 - p.getZ(i)) / 0.2;
    const joint = Math.pow(Math.abs(Math.cos(t * 10 * Math.PI)), 12);
    const top = p.getY(i) > 0.002 ? 1 : 0;
    const k = 1 - 0.75 * joint;
    return t > 0.9 ? [0.18, 0.18, 0.2] : [k * (1 + 0.25 * top), k * (1 + 0.25 * top), k * (1 + 0.2 * top)];
  });
  // thorax: chunky, tilted
  const th = new THREE.SphereGeometry(1, 12, 9);
  th.scale(0.0115, 0.0135, 0.021); th.rotateX(-0.35); th.translate(0, 0.002, 0.093);
  add(th, (p, i) => (Math.abs(Math.sin(p.getZ(i) * 900 + p.getX(i) * 300)) > 0.85 ? [0.25, 0.25, 0.25] : [1.05, 1.05, 1.05]));
  // head and the great compound eyes
  const hd = new THREE.SphereGeometry(0.008, 8, 6); hd.scale(1.3, 1, 0.8); hd.translate(0, 0.0, 0.118); add(hd, [0.6, 0.6, 0.6]);
  for (const s of [-1, 1]) {
    const e = new THREE.SphereGeometry(0.0098, 12, 9); e.translate(s * 0.0072, 0.0035, 0.122);
    add(e, [1.6, 1.9, 1.6]);
  }
  // legs folded under the thorax
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
    const z = 0.106 - k * 0.01;
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(s * 0.004, -0.008, z), new THREE.Vector3(s * 0.012, -0.016, z + 0.006), new THREE.Vector3(s * 0.008, -0.024, z + 0.014)]);
    add(new THREE.TubeGeometry(curve, 3, 0.0011, 3, false), [0.08, 0.08, 0.08]);
  }
  const g = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return g;
}

function wingGeometry(THREE) {
  // per vertex aW = (side, hind, ghost, u); uv into the 2-tile texture
  const pos = [], uv = [], aw = [], idx = [];
  for (let ghost = 0; ghost < GHOSTS; ghost++) for (const side of [1, -1]) for (const hind of [0, 1]) {
    const base = pos.length / 3;
    const NU = 5;
    for (let i = 0; i < NU; i++) {
      const u = i / (NU - 1);
      for (const v of [0, 1]) {
        pos.push(u, 0, v);
        uv.push(u, (hind ? 0.5 : 1.0) - v * 0.5);
        aw.push(side, hind, ghost, u);
      }
    }
    for (let i = 0; i < NU - 1; i++) {
      const a = base + i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aW', new THREE.Float32BufferAttribute(aw, 4));
  g.setIndex(idx);
  return g;
}

/* ------------------------------------------------------------------ */
/* wing shader (FX layer, blended glass)                               */
/* ------------------------------------------------------------------ */
const WING_VERT = /* glsl */ `
attribute vec4 aW;
attribute vec4 aDf;   // phase seed, beat rate scale, dash 0..1, reach 0..1
uniform float uFT;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vView;
varying float vGhost;
varying float vU;
#include <fog_pars_vertex>
void main() {
  float side = aW.x, hind = aW.y, ghost = aW.z, u = aW.w;
  // ~28 Hz beat (slows with the world); fore and hind wings out of phase
  float ph = uFT * 176.0 * aDf.y + aDf.x * 6.283 + hind * 2.3 + ghost * 2.094;
  float amp = mix(0.55, 0.8, aDf.z);
  float ang = 0.08 + amp * sin(ph);
  float span = mix(0.155, 0.148, hind);
  float chord = mix(0.03, 0.04, hind);
  vec3 root = vec3(side * 0.006, 0.012, mix(0.103, 0.083, hind));
  float r = position.x * span;
  float sweep = mix(0.04, -0.1, hind);
  float twist = 0.25 * cos(ph) * position.x;
  float cz = -(position.z - 0.08) * chord;
  vec3 p = root + vec3(side * r * cos(ang), r * sin(ang) + cz * sin(twist) * 0.0, -r * sweep + cz);
  p.y += -cz * twist * 0.4;
  vec3 n = normalize(vec3(-side * sin(ang), cos(ang), 0.0));
  vec4 wp = instanceMatrix * vec4(p, 1.0);
  vec4 mvPosition = viewMatrix * modelMatrix * wp;
  vN = normalize(normalMatrix * mat3(instanceMatrix) * n);
  vView = -mvPosition.xyz;
  vUv = uv;
  vGhost = ghost;
  vU = position.x;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const WING_FRAG = /* glsl */ `
uniform sampler2D uTex;
uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform vec3 uAmbient;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vView;
varying float vGhost;
varying float vU;
#include <fog_pars_fragment>
void main() {
  vec4 t = texture2D(uTex, vUv);
  vec3 V = normalize(vView);
  vec3 N = normalize(vN);
  if (dot(N, V) < 0.0) N = -N;
  vec3 L = normalize((viewMatrix * vec4(uLightDir, 0.0)).xyz);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  // thin-film sheen across the membrane
  vec3 film = 0.5 + 0.5 * cos(6.283 * (vec3(0.0, 0.33, 0.67) + ndv * 1.7 + vU * 0.6));
  float fres = pow(1.0 - ndv, 3.0);
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 60.0);
  float wrap = 0.5 + 0.5 * abs(dot(N, L));
  vec3 col = t.rgb * (uAmbient * 1.6 + uLightColor * wrap * 0.25);
  col += film * (uAmbient * 0.6 + uLightColor * 0.12) * (0.25 + fres) * 0.6;
  col += uLightColor * spec * 0.5;
  float a = t.a * (0.55 + 0.45 * fres);
  a += spec * 0.3 * step(0.02, t.a);
  a *= vGhost < 0.5 ? 0.62 : 0.34;
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
  #include <fog_fragment>
}`;

/* ------------------------------------------------------------------ */
/* module                                                              */
/* ------------------------------------------------------------------ */
export function createDragonflies(ctx, shared) {
  const { THREE, sim, coords, env } = ctx;
  const bodyGeo = bodyGeometry(THREE);
  const wingGeo = wingGeometry(THREE);
  const aDf = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  wingGeo.setAttribute('aDf', aDf);
  const tex = wingTexture(THREE);

  const bodyMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true, metalness: 0.75, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.12,
    iridescence: 0.7, iridescenceIOR: 1.5, iridescenceThicknessRange: [180, 420],
  });
  const wingMat = new THREE.ShaderMaterial({
    uniforms: Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), {
      uTex: { value: tex }, uFT: shared.uFT,
      uLightDir: env.uniforms.uLightDir, uLightColor: env.uniforms.uLightColor, uAmbient: env.uniforms.uAmbient,
    }),
    vertexShader: WING_VERT, fragmentShader: WING_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
  });

  const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, MAX);
  const wings = new THREE.InstancedMesh(wingGeo, wingMat, MAX);
  wings.instanceMatrix = bodies.instanceMatrix;
  bodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  bodies.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage);
  for (const m of [bodies, wings]) { m.count = 0; m.frustumCulled = false; ctx.scene.add(m); }
  coords.setLayer(bodies, ctx.LAYERS.DEFAULT);
  coords.setLayer(wings, ctx.LAYERS.FX);
  wings.renderOrder = 5;
  bodies.name = 'fauna.dragonflyBodies'; wings.name = 'fauna.dragonflyWings';

  // metallic jewel hues (linear): teal, cobalt, emerald, azure
  const HUES = [[0.015, 0.3, 0.32], [0.01, 0.12, 0.42], [0.03, 0.34, 0.07], [0.02, 0.24, 0.45], [0.06, 0.35, 0.2]];
  const pool = new SlotPool(MAX, () => ({ x: 0, y: 0, z: 0, yaw: 0, yawRate: 0, roll: 0, pitch: 0, seed: 0, hue: 0, reach: 0, dash: 0 }));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eul = new THREE.Euler(0, 0, 0, 'YXZ');
  const p3 = new THREE.Vector3(), s3 = new THREE.Vector3();
  const D = aDf.array, BC = bodies.instanceColor.array;
  const SCALE = 1.15;

  // debug showcase: `dfdemo=1` hovers a few dragonflies in front of the camera
  const demo = ctx.params?.dfdemo ? [0, 1, 2, 3].map((i) => ({ x: 0, d: 0, cx: 0, cd: 0, rotation: 0, dashAge: -1, t: i * 3.3, reach: i === 1, caught: false })) : null;
  const cdir = new THREE.Vector3();
  function updateDemo(frame) {
    const cam = frame.camera, dist = Number(ctx.params.bfdist) || 1.0;
    cam.getWorldDirection(cdir); cdir.y = 0; cdir.normalize();
    for (let i = 0; i < demo.length; i++) {
      const f = demo[i];
      f.t += frame.wdt;
      const lat = (i - 1.5) * 0.35 * dist, ahead = dist * (1 + (i % 2) * 0.3);
      const px = cam.position.x + cdir.x * ahead - cdir.z * lat, pz = cam.position.z + cdir.z * ahead + cdir.x * lat;
      f.cx = coords.simX(px) + Math.sin(f.t * 19) * 0.3; f.cd = coords.simD(pz) + Math.cos(f.t * 23) * 0.3;
      f.x = f.cx; f.d = f.cd;
      f.rotation = Math.atan2(cdir.x, -cdir.z) + (ctx.params.dfdemo === 'side' ? Math.PI / 2 : 0.5 * Math.sin(f.t * 0.3 + i)) + i * 0.4;
    }
  }

  function update(frame) {
    const wdt = frame.wdt;
    const ft = shared.uFT.value;
    const kPos = 1 - Math.exp(-16 * wdt), kYaw = 1 - Math.exp(-14 * wdt), kSlow = 1 - Math.exp(-5 * wdt);
    const kReach = 1 - Math.exp(-5 * frame.dt);
    const wind = env.wind, windAmt = wind.strength * 0.4 + wind.gust * 0.5;
    const rings = shared.rings;
    if (demo) updateDemo(frame);
    pool.beginFrame();
    let n = 0;
    for (const df of demo ?? sim.dragonflies) {
      if (df.caught) continue;
      const s = pool.get(df);
      if (!s) continue;
      const tx = coords.wx(df.cx), tz = coords.wz(df.cd);
      const dashing = df.dashAge >= 0;
      if (s.fresh) {
        s.seed = hash1(df.x * 0.37 + df.d * 0.011);
        s.hue = Math.floor(hash1(s.seed * 91.7) * HUES.length);
        s.x = tx; s.z = tz; s.yaw = Math.PI - df.rotation; s.yawRate = 0; s.dash = 0; s.reach = 0;
      }
      s.x += (tx - s.x) * kPos; s.z += (tz - s.z) * kPos;
      const ty = 0.72 + 0.13 * Math.sin(df.t * 0.8 + s.seed * 30) + 0.03 * Math.sin(df.t * 5.3 + s.seed * 9);
      s.dash += ((dashing ? 1 : 0) - s.dash) * (1 - Math.exp(-12 * wdt));
      const yawT = Math.PI - df.rotation;
      const dy = wrapAngle(yawT - s.yaw) * kYaw;
      s.yaw += dy;
      s.yawRate += ((wdt > 0 ? dy / wdt : 0) - s.yawRate) * kSlow;
      s.reach += ((df.reach ? 1 : 0) - s.reach) * kReach;
      const rx = -Math.cos(s.yaw), rz = Math.sin(s.yaw);
      const lateral = wind.x * rx + wind.z * rz;
      const roll = Math.max(-0.6, Math.min(0.6, -s.yawRate * 0.05)) + lateral * windAmt * 0.25 + 0.04 * Math.sin(df.t * 7 + s.seed * 50);
      const pitch = 0.06 - 0.16 * s.dash + 0.03 * Math.sin(df.t * 3.1 + s.seed * 20);
      const y = ty + 0.06 * s.dash * Math.sin(Math.max(0, df.dashAge) / 0.25 * Math.PI);
      eul.set(-pitch, s.yaw, roll, 'YXZ'); q.setFromEuler(eul);
      m4.compose(p3.set(s.x, y, s.z), q, s3.setScalar(SCALE));
      m4.toArray(bodies.instanceMatrix.array, n * 16);
      const hc = HUES[s.hue];
      BC[n * 3] = hc[0]; BC[n * 3 + 1] = hc[1]; BC[n * 3 + 2] = hc[2];
      D[n * 4] = s.seed; D[n * 4 + 1] = 0.92 + 0.16 * s.seed; D[n * 4 + 2] = s.dash; D[n * 4 + 3] = s.reach;
      n++;
      if (s.reach > 0.02) {
        const wy = ctx.water.heightAt(s.x, s.z) + 0.03;
        const a = s.reach * (0.38 + 0.6 * env.night + 0.2 * env.dusk);
        rings.push(s.x, wy, s.z, 0.45, 0.45 * a, 0.85 * a, 0.9 * a, ft * 2 + s.seed * 6);
      }
    }
    pool.endFrame();
    bodies.count = n; wings.count = n;
    bodies.instanceMatrix.needsUpdate = true;
    bodies.instanceColor.needsUpdate = true;
    aDf.needsUpdate = true;
  }

  return {
    update,
    reset() { pool.clear(); },
    dispose() { bodyGeo.dispose(); wingGeo.dispose(); bodyMat.dispose(); wingMat.dispose(); tex.dispose(); bodies.removeFromParent(); wings.removeFromParent(); },
  };
}
