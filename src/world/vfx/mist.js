// Low mist banks over the water: large soft cylindrical cards with scrolling
// noise. Faded at the water line, near the camera, against geometry (soft
// depth) and in the distance, so they never show an edge or pop.

const VERT = /* glsl */ `
attribute vec4 iPos;  // xyz (base centre), width
attribute vec4 iPar;  // height, seed, alpha, unused
uniform float uPxScale;
varying vec2 vUv;
varying vec2 vSeedA;
varying float vViewZ;
varying float vWorldY;
varying vec3 vWorld;
#include <fog_pars_vertex>
void main() {
  vec3 wp = iPos.xyz;
  vec3 toCam = cameraPosition - wp; toCam.y = 0.0;
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam + vec3(1e-4, 0.0, 0.0)));
  vec3 p = wp + right * position.x * iPos.w + vec3(0.0, (position.y + 0.5) * iPar.x, 0.0);
  vec4 mvPosition = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  vUv = position.xy + 0.5;
  vSeedA = iPar.yz;
  vViewZ = -mvPosition.z;
  vWorldY = p.y;
  vWorld = p;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
#include <packing>
uniform sampler2D uNoise;
uniform highp sampler2D uDepth;
uniform vec2 uInvRes;
uniform float uNear;
uniform float uFar;
uniform float uTime;
uniform float uAmount;
uniform vec4 uWind;
uniform vec3 uLightColor;
uniform vec3 uLightDir;
uniform vec3 uAmbient;
uniform vec3 uFogColor;
varying vec2 vUv;
varying vec2 vSeedA;
varying float vViewZ;
varying float vWorldY;
varying vec3 vWorld;
#include <fog_pars_fragment>
void main() {
  vec2 uv = vUv;
  float s = vSeedA.x;
  vec2 drift = vec2(uTime * 0.012 + s * 7.0, s * 3.0);
  float n1 = texture2D(uNoise, uv * vec2(0.9, 0.35) + drift).r;
  float n2 = texture2D(uNoise, uv * vec2(2.3, 0.9) - drift * 1.7 + 0.37).g;
  float n = n1 * 0.65 + n2 * 0.35;
  float edgeX = smoothstep(0.0, 0.35, uv.x) * (1.0 - smoothstep(0.65, 1.0, uv.x));
  float top = (1.0 - smoothstep(0.25 + 0.3 * n, 1.0, uv.y));
  float a = edgeX * top * smoothstep(0.25, 0.75, n + 0.25 - abs(uv.x - 0.5) * 0.4);
  // vanish at the water line, near the camera, far away and against geometry
  a *= smoothstep(0.0, 0.6, vWorldY);
  a *= smoothstep(4.0, 16.0, vViewZ) * (1.0 - smoothstep(120.0, 190.0, vViewZ));
  float d = texture2D(uDepth, gl_FragCoord.xy * uInvRes).r;
  float sceneZ = -perspectiveDepthToViewZ(d, uNear, uFar);
  a *= clamp((sceneZ - vViewZ) / 4.0, 0.0, 1.0);
  vec3 V = normalize(vWorld - cameraPosition);
  a *= 1.0 - 0.7 * abs(V.y);
  a *= vSeedA.y * uAmount;
  if (a < 0.002) discard;
  float fwd = max(dot(V, uLightDir), 0.0);
  vec3 col = uFogColor * 0.45 + uAmbient * 1.15 + uLightColor * (0.3 + 1.2 * pow(fwd, 6.0)) * 0.3183;
  col = min(col, vec3(1.35));
  gl_FragColor = vec4(col, a * 0.55);
  #include <fog_fragment>
}`;

export function createMist(ctx, shared) {
  const { THREE, env, boat, riverGeo, quality } = ctx;
  const N = Math.max(10, Math.round(26 * Math.min(1, quality.density + 0.2)));
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const aPos = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const aPar = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4);
  geo.setAttribute('iPos', aPos); geo.setAttribute('iPar', aPar);
  geo.instanceCount = N;

  const u = env.uniforms;
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog]);
  Object.assign(uniforms, {
    uNoise: u.uNoise, uTime: u.uTime, uWind: u.uWind, uLightColor: u.uLightColor, uLightDir: u.uLightDir,
    uAmbient: u.uAmbient, uFogColor: u.uFogColor, uAmount: { value: 0 },
    uDepth: shared.uDepth, uInvRes: shared.uInvRes, uNear: shared.uNear, uFar: shared.uFar, uPxScale: shared.uPxScale,
  });
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG, fog: true,
    transparent: true, depthWrite: false, depthTest: true,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  mesh.name = 'vfx.mist';
  ctx.coords.setLayer(mesh, ctx.LAYERS.FX);
  ctx.scene.add(mesh);

  const P = aPos.array, Q = aPar.array;
  function place(i, z) {
    const hw = riverGeo.riverHalfWidth(z), cx = riverGeo.riverCenter(z);
    P[i * 4] = cx + (Math.random() * 2 - 1) * hw * 0.9;
    P[i * 4 + 1] = -0.2;
    P[i * 4 + 2] = z;
    P[i * 4 + 3] = 12 + Math.random() * 22;
    Q[i * 4] = 2.2 + Math.random() * 3.2;
    Q[i * 4 + 1] = Math.random();
    Q[i * 4 + 2] = 0.5 + Math.random() * 0.5;
  }
  function scatter() {
    const bz = boat.position.z;
    for (let i = 0; i < N; i++) place(i, bz + 40 - (i + Math.random()) / N * 210);
    aPar.needsUpdate = true; aPos.needsUpdate = true;
  }
  scatter();
  let amount = 0;

  return {
    update(frame) {
      const p = env.phase;
      const dp = Math.min(p, 5 - p);
      const dawn = 1 - Math.min(1, Math.max(0, (dp - 0.15) / 0.85));
      const target = Math.min(1, Math.max(0.63 * dawn * dawn * (3 - 2 * dawn), env.weather.fog * 1.15, 0.12 * env.night + 0.08 * env.dusk, 0.3 * env.weather.rain));
      amount += (target - amount) * Math.min(1, frame.dtRaw * 0.5);
      uniforms.uAmount.value = amount;
      mesh.visible = amount > 0.01;
      const dt = frame.wdt, bz = boat.position.z, w = env.wind;
      let moved = false;
      for (let i = 0; i < N; i++) {
        const j = i * 4;
        P[j] += w.x * (0.3 + w.strength) * dt; P[j + 2] += w.z * (0.3 + w.strength) * dt;
        if (P[j + 2] > bz + 45) { place(i, bz - 170 - Math.random() * 30); moved = true; }
        else if (P[j + 2] < bz - 230) { place(i, bz + 40 - Math.random() * 30); moved = true; }
      }
      aPos.needsUpdate = true;
      if (moved) aPar.needsUpdate = true;
    },
    reset: scatter,
    dispose() { mesh.removeFromParent(); geo.dispose(); material.dispose(); },
  };
}
