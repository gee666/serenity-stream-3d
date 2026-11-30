// Rain: GPU streaks wrapped in two nested volumes that follow the camera (no CPU
// work per drop), plus CPU splash crowns on the water and on the boat, and a
// low spray haze in heavy rain. Streaks are motion-blurred against the camera's
// own velocity, so they slant with wind and with the boat's speed.
import { CELL } from './atlas.js';
import { MODE, FLAG } from './sprites.js';

const VERT = /* glsl */ `
attribute vec4 aSeed;
uniform vec3 uCenter;
uniform vec3 uCenterFar;
uniform vec3 uBox;
uniform vec3 uOffset;
uniform vec3 uVel;
uniform vec3 uCamVel;
uniform float uLen;
uniform float uWidth;
uniform float uPxScale;
uniform float uFarFrac;
uniform vec3 uLightColor;
uniform vec3 uLightDir;
uniform vec3 uAmbient;
uniform vec3 uSkyHorizon;
uniform float uRainI;
varying vec2 vUv;
varying float vAlpha;
varying vec3 vCol;
#include <fog_pars_vertex>
void main() {
  bool far = aSeed.w < uFarFrac;
  float scale = far ? 2.9 : 1.0;
  vec3 B = uBox * scale;
  vec3 C = far ? uCenterFar : uCenter;
  vec3 local = mod(aSeed.xyz * B + uOffset * (0.92 + 0.16 * fract(aSeed.w * 7.31)) - C + 0.5 * B, B) - 0.5 * B;
  vec3 wp = C + local;
  float edge = max(abs(local.x) / (0.5 * B.x), abs(local.z) / (0.5 * B.z));
  float a = (1.0 - smoothstep(0.7, 1.0, edge)) * (1.0 - smoothstep(0.3 * B.y, 0.5 * B.y, local.y));
  vec3 vrel = uVel - uCamVel;
  vec3 tail = wp - vrel * uLen * (0.8 + 0.4 * fract(aSeed.w * 13.7));
  // clip at the water surface
  if (wp.y < 0.0) { a = 0.0; }
  tail.y = max(tail.y, 0.0);
  vec4 mv0 = viewMatrix * vec4(wp, 1.0);
  vec4 mv1 = viewMatrix * vec4(tail, 1.0);
  float dist = max(-mv0.z, 0.05);
  float w = uWidth * (far ? 2.2 : 1.0);
  float px = w * uPxScale / dist;
  float grow = max(1.0, 1.0 / max(px, 1e-4));
  a *= mix(1.0, min(1.0, px), 0.6);
  a *= smoothstep(0.35, 1.4, dist);
  vec2 sA = mv0.xy / max(-mv0.z, 0.05), sB = mv1.xy / max(-mv1.z, 0.05);
  vec2 d = sB - sA; float dl = length(d);
  vec2 dir = dl > 1e-6 ? d / dl : vec2(0.0, 1.0);
  vec2 perp = vec2(-dir.y, dir.x);
  float t = 0.5 - position.y;
  vec4 mvPosition = mix(mv0, mv1, t);
  mvPosition.xy += perp * position.x * w * grow;
  if (mv0.z > -0.05 || mv1.z > -0.05) a = 0.0;
  gl_Position = projectionMatrix * mvPosition;
  vUv = position.xy * 2.0;
  vec3 V = normalize(wp - cameraPosition);
  float fwd = max(dot(V, uLightDir), 0.0);
  vCol = uSkyHorizon * 0.7 + uAmbient * 1.2 + uLightColor * (0.12 + 1.4 * pow(fwd, 12.0)) * 0.3183;
  vAlpha = a * (0.22 + 0.3 * uRainI) * (0.55 + 0.45 * fract(aSeed.w * 3.17)) * (far ? 0.8 : 1.0);
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
varying vec2 vUv;
varying float vAlpha;
varying vec3 vCol;
#include <fog_pars_fragment>
void main() {
  float across = exp(-vUv.x * vUv.x * 3.5);
  float along = (1.0 - smoothstep(0.35, 1.0, abs(vUv.y))) * (0.7 + 0.3 * vUv.y);
  float a = across * along * vAlpha;
  if (a < 0.002) discard;
  gl_FragColor = vec4(vCol, a);
  #include <fog_fragment>
}`;

const THWARTS = [-0.9, 0.2, 1.05];

export function createRain(ctx, { alpha, shared }) {
  const { THREE, env, water, camera, quality, riverGeo } = ctx;
  const MAX = Math.round(4200 * quality.density);

  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const seeds = new Float32Array(MAX * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  geo.instanceCount = 0;

  const u = env.uniforms;
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog]);
  Object.assign(uniforms, {
    uCenter: { value: new THREE.Vector3() }, uCenterFar: { value: new THREE.Vector3() },
    uBox: { value: new THREE.Vector3(17, 11, 17) },
    uOffset: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3(0, -8, 0) },
    uCamVel: shared.uCamVel, uPxScale: shared.uPxScale,
    uLen: { value: 0.045 }, uWidth: { value: 0.013 }, uFarFrac: { value: 0.3 }, uRainI: { value: 0 },
    uLightColor: u.uLightColor, uLightDir: u.uLightDir, uAmbient: u.uAmbient, uSkyHorizon: u.uSkyHorizon,
  });
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG, fog: true,
    transparent: true, depthWrite: false, depthTest: true,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.name = 'vfx.rain';
  ctx.coords.setLayer(mesh, ctx.LAYERS.FX);
  ctx.scene.add(mesh);

  const off = new Float64Array(3);
  const viewH = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const T = alpha.t;
  let splashAcc = 0, boatAcc = 0, hazeAcc = 0;
  const HULL = ctx.HULL;

  function splash(x, y, z, s) {
    T.x = x; T.y = y; T.z = z; T.vx = T.vy = T.vz = 0;
    T.life = 0.16 + Math.random() * 0.12; T.size0 = s * 0.35; T.size1 = s;
    T.r = T.g = T.b = 0.95; T.a = 0.32; T.cell = CELL.CROWN; T.mode = MODE.COLUMN;
    T.rot = 0; T.rotV = 0; T.drag = 0; T.grav = 0; T.flags = 0; T.lit = 1; T.stretch = 0;
    T.swirl = 0; T.fadeIn = 0.05; T.sparkle = 0; T.fadeOut = 0.35;
    alpha.pool.emit(T);
  }

  return {
    update(frame) {
      const rain = env.weather.rain;
      const dt = frame.wdt;
      const n = rain < 0.02 ? 0 : Math.min(MAX, Math.round(MAX * Math.min(1, rain * 1.15)));
      geo.instanceCount = n;
      mesh.visible = n > 0;
      if (!n) return;
      const wind = env.wind, ws = (1.5 + 6 * wind.strength + 3.5 * wind.gust);
      const vel = uniforms.uVel.value.set(wind.x * ws, -(7.5 + 1.5 * rain), wind.z * ws);
      off[0] = (off[0] + vel.x * dt) % 4000; off[1] = (off[1] + vel.y * dt) % 4000; off[2] = (off[2] + vel.z * dt) % 4000;
      uniforms.uOffset.value.set(off[0], off[1], off[2]);
      camera.getWorldDirection(viewH); viewH.y = 0;
      if (viewH.lengthSq() < 1e-4) viewH.set(0, 0, -1); viewH.normalize();
      const cp = camera.position;
      uniforms.uCenter.value.set(cp.x + viewH.x * 7, cp.y + 4, cp.z + viewH.z * 7);
      uniforms.uCenterFar.value.set(cp.x + viewH.x * 30, cp.y + 12, cp.z + viewH.z * 30);
      uniforms.uRainI.value = rain;
      uniforms.uLen.value = 0.045;
      if (dt <= 0) return;

      // splash crowns on the water near the camera
      splashAcc += dt * rain * 260 * quality.density;
      while (splashAcc >= 1) {
        splashAcc -= 1;
        const r = 1.5 + Math.sqrt(Math.random()) * 13, a = (Math.random() - 0.5) * 2.4 + Math.atan2(viewH.x, viewH.z);
        const x = cp.x + Math.sin(a) * r, z = cp.z + Math.cos(a) * r;
        if (riverGeo.shoreDistance(x, z) > -0.2) continue;
        const hy = water.heightAt(x, z);
        splash(x, hy, z, 0.07 + Math.random() * 0.09);
        // the ring it leaves on the surface
        if (Math.random() < 0.7) {
          T.x = x; T.y = hy + 0.01; T.z = z; T.vx = T.vy = T.vz = 0;
          T.life = 0.55 + Math.random() * 0.35; T.size0 = 0.04; T.size1 = 0.32 + Math.random() * 0.22;
          T.r = T.g = T.b = 0.85; T.a = 0.3; T.cell = CELL.RING; T.mode = MODE.FLAT;
          T.rot = 0; T.rotV = 0; T.drag = 0; T.grav = 0; T.flags = FLAG.SURFACE; T.lit = 1; T.stretch = 0;
          T.swirl = 0; T.fadeIn = 0.03; T.sparkle = 0; T.fadeOut = 0.2;
          alpha.pool.emit(T);
        }
      }
      // on the boat: gunwales and thwarts (approximated by boxes in hull space)
      const root = ctx.boat.root;
      if (ctx.boat.sink < 0.3 && cp.distanceTo(root.position) < 30) {
        boatAcc += dt * rain * 38;
        while (boatAcc >= 1) {
          boatAcc -= 1;
          const q = Math.random();
          let lx, ly, lz;
          if (q < 0.6) {
            // gunwale rails, narrowing towards bow and stern
            lz = HULL.bowZ * 0.85 + Math.random() * (HULL.sternZ * 0.9 - HULL.bowZ * 0.85);
            const taper = 1 - Math.pow(Math.abs(lz - 0.1) / 2.2, 2) * 0.7;
            lx = (Math.random() < 0.5 ? -1 : 1) * HULL.beam * 0.47 * taper; ly = HULL.freeboard + 0.02;
          } else {
            // thwarts
            const tz = THWARTS[(Math.random() * 3) | 0];
            lz = tz + (Math.random() - 0.5) * 0.2; lx = (Math.random() - 0.5) * HULL.beam * 0.8; ly = HULL.freeboard * 0.55;
          }
          tmp.set(lx, ly, lz).applyMatrix4(root.matrixWorld);
          splash(tmp.x, tmp.y, tmp.z, 0.05 + Math.random() * 0.05);
        }
      }
      // spray haze low over the water in heavy rain
      const heavy = Math.max(0, rain - 0.45) / 0.55;
      hazeAcc += dt * heavy * 7;
      while (hazeAcc >= 1) {
        hazeAcc -= 1;
        const r = 4 + Math.random() * 30, a = (Math.random() - 0.5) * 2.6 + Math.atan2(viewH.x, viewH.z);
        const x = cp.x + Math.sin(a) * r, z = cp.z + Math.cos(a) * r;
        if (riverGeo.shoreDistance(x, z) > 1) continue;
        T.x = x; T.y = 0.25 + Math.random() * 0.3; T.z = z;
        T.vx = wind.x * 1.5; T.vy = 0; T.vz = wind.z * 1.5;
        T.life = 3 + Math.random() * 2; T.size0 = 2.5; T.size1 = 4.5 + Math.random() * 2;
        T.r = T.g = T.b = 0.9; T.a = 0.08 * heavy + 0.04; T.cell = CELL.PUFF; T.mode = MODE.BILL;
        T.rot = Math.random() * 6.28; T.rotV = (Math.random() - 0.5) * 0.1; T.drag = 0; T.grav = 0;
        T.flags = 0; T.lit = 1; T.stretch = 0; T.swirl = 0; T.fadeIn = 0.35; T.sparkle = 0; T.fadeOut = 0.55;
        alpha.pool.emit(T);
      }
    },
    dispose() { mesh.removeFromParent(); geo.dispose(); material.dispose(); },
  };
}
