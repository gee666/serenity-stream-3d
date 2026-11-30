// Dragonfly shield: a jewel dragonfly perched on the stem head with softly
// glowing wings, a faint aura on the hull (FX), flying in when gained and
// bursting away when the shield is spent.
import * as THREE from 'three';
import { GeomBuilder, circleProfile } from './builder.js';
import { patch } from './materials.js';

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function bodyGeometry() {
  const b = new GeomBuilder();
  // body axis along +z (head forward). abdomen at -z.
  const pts = [], N = 44;
  for (let i = 0; i <= N; i++) pts.push(new THREE.Vector3(0, 0, -0.105 + 0.145 * (i / N)));
  const rad = (t) => {
    const z = -0.105 + 0.145 * t;
    if (z < -0.004) { const k = (z + 0.105) / 0.101; const seg = 0.12 * Math.pow(Math.abs(Math.sin(k * Math.PI * 5)), 3); return (0.0032 + 0.0022 * k) * (1 + seg) * (k < 0.04 ? 0.6 + 10 * k : 1); }
    if (z < 0.026) { const k = (z + 0.004) / 0.03; return 0.0055 + 0.0048 * Math.sin(Math.PI * k); }
    const k = (z - 0.026) / 0.014; return 0.007 * Math.sqrt(Math.max(0.02, 1 - k * k));
  };
  const fr = pts.map(() => ({ B: new THREE.Vector3(1, 0, 0), N: new THREE.Vector3(0, 1, 0) }));
  b.sweep(pts, fr, circleProfile(1, 10), { smooth: true, scale: (i) => { const r = rad(i / N); return [r, r * 1.05]; }, uv: (l, f) => [l, f], caps: [true, true] });
  // compound eyes
  for (const sx of [1, -1]) {
    const c = new THREE.Vector3(sx * 0.0058, 0.0028, 0.033), r = 0.0062;
    b.grid(10, 8, (i, j, o) => {
      const th = (i / 10) * Math.PI * 2, ph = (j / 8) * Math.PI;
      o.n.set(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th));
      o.p.copy(c).addScaledVector(o.n, r); o.u = 0.9; o.v = 0.9;
    });
  }
  // legs gripping the perch
  for (const sx of [1, -1]) for (const z of [0.004, 0.012, 0.02]) {
    const a = new THREE.Vector3(sx * 0.004, -0.004, z), k = new THREE.Vector3(sx * 0.013, 0.001, z + 0.004), f = new THREE.Vector3(sx * 0.014, -0.011, z + 0.002);
    for (const [p0, p1] of [[a, k], [k, f]]) {
      const lp = [p0, p1];
      const d = p1.clone().sub(p0).normalize();
      const B = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 0, 1)).normalize();
      if (B.lengthSq() < 0.1) B.set(1, 0, 0);
      const Nn = new THREE.Vector3().crossVectors(B, d);
      b.sweep(lp, [{ B, N: Nn }, { B, N: Nn }], circleProfile(0.0009, 4), { smooth: true });
    }
  }
  return b.build();
}

function wingGeometry() {
  // 4 wings, each a leaf-shaped fan along +-x; attribute aW: (side, front/back, along)
  const pos = [], uv = [], aw = [], idx = [];
  const wing = (side, fb) => {
    const len = fb > 0 ? 0.072 : 0.068, wid = fb > 0 ? 0.0095 : 0.013;
    const rootZ = fb > 0 ? 0.017 : 0.006;
    const sweep = fb > 0 ? 0.06 : -0.12;
    const NS = 12, base = pos.length / 3;
    for (let i = 0; i <= NS; i++) {
      const t = i / NS;
      const w = wid * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.06)), 0.7) * (fb < 0 ? 1 + 0.5 * (1 - t) : 1);
      const x = side * (0.004 + t * len), z = rootZ + sweep * t * len;
      pos.push(x, 0, z + w * 0.35, x, 0, z - w * 0.65);
      uv.push(t, 0, t, 1);
      aw.push(side, fb, t, side, fb, t);
    }
    for (let i = 0; i < NS; i++) { const a = base + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  };
  for (const s of [1, -1]) for (const f of [1, -1]) wing(s, f);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aW', new THREE.Float32BufferAttribute(aw, 3));
  g.setIndex(idx);
  return g;
}

const WING_VERT = /* glsl */`
attribute vec3 aW; uniform float uFlap, uSpread, uTime;
varying vec2 vUv; varying float vT;
#include <fog_pars_vertex>
void main(){
  vUv = uv; vT = aW.z;
  vec3 p = position;
  float ang = uSpread + uFlap * sin(uTime * 46.0 + aW.y * 1.4) + 0.03 * sin(uTime * 3.1 + aW.y + aW.x);
  float c = cos(ang), s = sin(ang);
  p = vec3(p.x * c, abs(p.x) * s, p.z);
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const WING_FRAG = /* glsl */`
uniform sampler2D map; uniform float uOpacity; uniform vec3 uColor;
varying vec2 vUv; varying float vT;
#include <fog_pars_fragment>
void main(){
  vec3 t = texture2D(map, vUv).rgb;
  float edge = smoothstep(0.0, 0.15, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
  vec3 col = uColor * (t * 1.4 + 0.08) * (0.7 + 0.6 * edge) * (0.8 + 0.4 * vT);
  gl_FragColor = vec4(col * uOpacity, 1.0);
  #include <fog_fragment>
}`;

const AURA_VERT = /* glsl */`
varying vec3 vN; varying vec3 vV; varying vec3 vP;
#include <fog_pars_vertex>
void main(){
  vP = position;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal); vV = -mvPosition.xyz;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const AURA_FRAG = /* glsl */`
uniform float uShield, uTime; uniform sampler2D uNoise; uniform vec3 uColor;
varying vec3 vN; varying vec3 vV; varying vec3 vP;
#include <fog_pars_fragment>
void main(){
  float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
  f = pow(f, 2.2);
  float n = texture2D(uNoise, vP.zy * vec2(0.35, 0.9) + vec2(uTime * 0.05, -uTime * 0.03)).r;
  float band = smoothstep(0.55, 0.8, n) * 0.6 + 0.4;
  float a = uShield * (f * 0.22 + 0.012) * band * smoothstep(-0.25, 0.1, vP.y);
  gl_FragColor = vec4(uColor * a, 1.0);
  #include <fog_fragment>
}`;

export function createDragonfly(ctx, BU, tex, auraGeo, perch) {
  const group = new THREE.Group(); group.name = 'dragonflyShield';
  const fly = new THREE.Group(); group.add(fly);
  const jewel = patch(new THREE.MeshPhysicalMaterial({
    name: 'dragonflyJewel', color: new THREE.Color(0.03, 0.22, 0.32), metalness: 0.55, roughness: 0.16,
    iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessMinimum: 220, iridescenceThicknessMaximum: 620, clearcoat: 1, clearcoatRoughness: 0.08,
    emissive: new THREE.Color(0.06, 0.4, 0.5), emissiveIntensity: 0.5,
  }), BU, 'generic');
  const body = new THREE.Mesh(bodyGeometry(), jewel);
  body.castShadow = true;
  body.scale.setScalar(1.8);
  fly.add(body);

  const wingU = {
    map: { value: tex.wing }, uOpacity: { value: 1 }, uColor: { value: new THREE.Color(0.45, 0.85, 1.0) },
    uFlap: { value: 0 }, uSpread: { value: 0.05 }, uTime: ctx.env.uniforms.uTime,
  };
  const wingMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    vertexShader: WING_VERT, fragmentShader: WING_FRAG, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: true,
  });
  Object.assign(wingMat.uniforms, wingU);
  const wings = new THREE.Mesh(wingGeometry(), wingMat);
  wings.scale.setScalar(1.8); wings.position.y = 0.0075 * 1.8;
  wings.layers.set(ctx.LAYERS.FX); wings.frustumCulled = false;
  fly.add(wings);

  const glowMat = new THREE.SpriteMaterial({ map: tex.glow, color: new THREE.Color(0.35, 0.85, 1.0), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 });
  const glow = new THREE.Sprite(glowMat); glow.scale.setScalar(0.45); glow.layers.set(ctx.LAYERS.FX);
  fly.add(glow);

  const auraMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    vertexShader: AURA_VERT, fragmentShader: AURA_FRAG, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.FrontSide, fog: true,
  });
  Object.assign(auraMat.uniforms, { uShield: { value: 0 }, uTime: ctx.env.uniforms.uTime, uNoise: ctx.env.uniforms.uNoise, uColor: { value: new THREE.Color(0.3, 0.85, 1.0) } });
  const aura = new THREE.Mesh(auraGeo, auraMat);
  aura.layers.set(ctx.LAYERS.FX); aura.visible = false;
  group.add(aura);

  // burst sparkles
  const NB = 56;
  const bpos = new Float32Array(NB * 3), bvel = new Float32Array(NB * 3);
  const bgeo = new THREE.BufferGeometry();
  const bposA = new THREE.BufferAttribute(bpos, 3).setUsage(THREE.DynamicDrawUsage);
  bgeo.setAttribute('position', bposA);
  bgeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, -2), 6);
  const burstMat = new THREE.PointsMaterial({ map: tex.glow, color: new THREE.Color(0.5, 0.95, 1.2), size: 0.09, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  const burst = new THREE.Points(bgeo, burstMat);
  burst.layers.set(ctx.LAYERS.FX); burst.visible = false; burst.frustumCulled = false;
  group.add(burst);

  const st = { mode: 'none', t: 0, shield: 0, burstT: -1 };
  const perchPos = perch.clone();
  const tmp = new THREE.Vector3();
  fly.visible = false;

  function startBurst() {
    st.burstT = 0; burst.visible = true;
    for (let i = 0; i < NB; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, r = Math.sqrt(1 - u * u), sp = 0.6 + Math.random() * 1.8;
      bpos[i * 3] = fly.position.x; bpos[i * 3 + 1] = fly.position.y; bpos[i * 3 + 2] = fly.position.z;
      bvel[i * 3] = Math.cos(a) * r * sp; bvel[i * 3 + 1] = u * sp + 0.6; bvel[i * 3 + 2] = Math.sin(a) * r * sp;
    }
  }

  function update(frame, sim, boat) {
    const dt = frame.dtRaw > 0 ? Math.min(frame.dtRaw, 0.05) : 0;
    const t = frame.time;
    if (sim.shield && (st.mode === 'none' || st.mode === 'leaving')) { st.mode = 'arriving'; st.t = 0; }
    if (!sim.shield && (st.mode === 'arriving' || st.mode === 'perched')) { st.mode = 'leaving'; st.t = 0; startBurst(); }
    st.t += dt;
    let flap = 0.0, spread = 0.06;
    if (st.mode === 'arriving') {
      const k = Math.min(1, st.t / 1.3), e = 1 - Math.pow(1 - k, 3);
      const a = (1 - e) * 4.0;
      tmp.set(Math.sin(a) * 1.4 * (1 - e), 1.4 * (1 - e) + Math.sin(t * 9) * 0.02 * (1 - e), -1.2 * (1 - e) + Math.cos(a) * 0.6 * (1 - e));
      fly.position.copy(perchPos).add(tmp);
      fly.rotation.set(-0.3 * (1 - e), a * 0.6 + Math.PI * 0.65 * e, 0);
      flap = 0.9 * (1 - sm(0.8, 1, k)); spread = 0.06 + 0.3 * (1 - k);
      if (k >= 1) { st.mode = 'perched'; st.t = 0; }
    } else if (st.mode === 'perched') {
      fly.position.copy(perchPos);
      fly.position.y += Math.sin(t * 1.3) * 0.0015;
      fly.rotation.set(0.05 * Math.sin(t * 0.7), Math.PI * 0.65 + 0.15 * Math.sin(t * 0.21), 0);
      // occasional wing shiver
      const sh = Math.max(0, Math.sin(t * 0.9) - 0.92) * 12;
      flap = 0.15 * sh; spread = 0.05 + 0.03 * Math.sin(t * 2.3);
    } else if (st.mode === 'leaving') {
      const k = Math.min(1, st.t / 1.1);
      fly.position.copy(perchPos).add(tmp.set(Math.sin(k * 5) * 0.4 * k, k * k * 3.2 + k * 0.6, -k * 2.5));
      fly.rotation.set(-0.5, Math.PI + k * 2, 0);
      flap = 0.9; spread = 0.25;
      if (k >= 1) st.mode = 'none';
    }
    const visible = st.mode !== 'none';
    fly.visible = visible;
    const spirit = boat.spirit ?? 0;
    const fade = st.mode === 'leaving' ? 1 - sm(0.5, 1.0, st.t / 1.1) : 1;
    wingU.uFlap.value = flap; wingU.uSpread.value = spread;
    wingU.uOpacity.value = fade * (1 - spirit) * (0.75 + 0.25 * ctx.env.night);
    glowMat.opacity = fade * (0.32 + 0.25 * ctx.env.night) * (1 - spirit) * (0.85 + 0.15 * Math.sin(t * 2.4));
    jewel.emissiveIntensity = 0.4 + 0.6 * ctx.env.night;
    const shieldT = sim.shield ? 1 : 0;
    st.shield += (shieldT - st.shield) * Math.min(1, dt * 2.5);
    auraMat.uniforms.uShield.value = st.shield * (1 - spirit) * (0.6 + 0.4 * ctx.env.night) * (0.85 + 0.15 * Math.sin(t * 1.7));
    aura.visible = st.shield > 0.01;
    // burst
    if (st.burstT >= 0) {
      st.burstT += dt;
      const k = st.burstT / 1.3;
      for (let i = 0; i < NB; i++) {
        bvel[i * 3 + 1] -= 0.6 * dt; bvel[i * 3 + 2] += 1.5 * dt; // left behind by the moving boat
        bpos[i * 3] += bvel[i * 3] * dt; bpos[i * 3 + 1] += bvel[i * 3 + 1] * dt; bpos[i * 3 + 2] += bvel[i * 3 + 2] * dt;
      }
      bposA.needsUpdate = true;
      burstMat.opacity = Math.max(0, 1 - k) * (1 - spirit);
      burstMat.size = 0.09 * (1 - 0.5 * k);
      if (k >= 1) { st.burstT = -1; burst.visible = false; }
    }
  }
  return {
    group, fly, update,
    reset() { st.mode = 'none'; st.shield = 0; st.burstT = -1; burst.visible = false; fly.visible = false; aura.visible = false; },
  };
}
