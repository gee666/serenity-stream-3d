// Far backdrop: three layered mountain ridges around the horizon that follow
// the boat. Lit by the env light, hazed towards the fog / horizon colour with
// distance so they sit in the atmosphere at every time of day. DEFAULT layer
// (reflected in the water).
import * as THREE from 'three';
import { ridged, fbm } from '../../engine/noise.js';

const LAYERS_DEF = [
  { R: 620, base: 55, amp: 140, freq: 2.6, seed: 3.1, haze: 0.28, albedo: [0.032, 0.055, 0.028] },
  { R: 980, base: 90, amp: 220, freq: 1.9, seed: 7.7, haze: 0.5, albedo: [0.035, 0.05, 0.04] },
  { R: 1500, base: 150, amp: 330, freq: 1.4, seed: 13.3, haze: 0.68, albedo: [0.04, 0.05, 0.055] },
];
const SEG = 640;

const VERT = /* glsl */ `
attribute float aV;
attribute float aLayer;
attribute float aU;
varying float vV;
varying float vLayer;
varying vec2 vUV;
varying vec3 vN;
varying vec3 vWorld;
uniform float uFogDensity;
uniform float uRain;
#include <fog_pars_vertex>
void main(){
  // in thick weather the ridges sink out of view instead of showing as flat fog-coloured cut-outs against the clouds
  float fogSink = clamp(max((uFogDensity - .0065) * 250., uRain * 1.25), 0., 1.);
  vV = aV; vLayer = aLayer; vUV = vec2(aU, position.y);
  vN = normal;
  vec4 wp = modelMatrix * vec4(position.x, position.y > 0. ? position.y * (1. - .93 * fogSink) : position.y, position.z, 1.);
  vWorld = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
uniform sampler2D uNoise;
uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform vec3 uFogColor;
uniform vec3 uSkyHorizon;
uniform float uFogDensity;
uniform float uNight;
uniform vec3 uAlbedo[3];
uniform float uHaze[3];
varying float vV;
varying float vLayer;
varying vec2 vUV;
varying vec3 vN;
varying vec3 vWorld;
#include <fog_pars_fragment>
void main(){
  int li = int(vLayer + .5);
  vec3 alb = li == 0 ? uAlbedo[0] : li == 1 ? uAlbedo[1] : uAlbedo[2];
  float haze = li == 0 ? uHaze[0] : li == 1 ? uHaze[1] : uHaze[2];
  vec4 n1 = texture2D(uNoise, vUV * vec2(1. / 90., 1. / 45.));
  vec4 n2 = texture2D(uNoise, vUV * vec2(1. / 23., 1. / 12.) + .3);
  // forest texture: clumps, lighter deciduous patches, rocky upper slopes
  alb *= .7 + .6 * n2.r;
  alb = mix(alb, alb * vec3(1.5, 1.35, .9), smoothstep(.55, .75, n1.g) * .6);
  alb = mix(alb, vec3(.11, .105, .1), smoothstep(.75, .95, vV + (n1.b - .5) * .3) * .6);
  vec3 N = normalize(vN + vec3(n2.g - .5, 0., n2.b - .5) * .5);
  float ndl = max(dot(N, uLightDir), 0.);
  vec3 col = alb * (uAmbient * (.75 + .25 * N.y) + uLightColor * ndl / 3.14159);
  // aerial perspective: haze grows with layer distance, weather fog and at the base (mist)
  vec3 V = normalize(vWorld - cameraPosition);
  float sunF = pow(max(dot(V, uSunDir), 0.), 6.) * (1. - uNight);
  float fogAmt = clamp((uFogDensity - .003) * 190., 0., 1.);
  vec3 hazeC = mix(mix(uFogColor, uSkyHorizon, .35), uFogColor, fogAmt) + uSunColor * sunF * .04;
  float h = haze + (1. - haze) * fogAmt;
  h = mix(h, 1., (1. - smoothstep(.0, .45, vV)) * .55);
  // night: darker silhouettes, thinner glow
  h *= 1. - .45 * uNight;
  hazeC *= 1. - .35 * uNight;
  col = mix(col, hazeC, clamp(h, 0., 1.));
  gl_FragColor = vec4(col, 1.);
  #include <fog_fragment>
}`;

export function createBackdrop(ctx) {
  const { scene, env, boat } = ctx;
  const U = env.uniforms;
  const pos = [], nrm = [], aV = [], aL = [], aU = [], idx = [];
  LAYERS_DEF.forEach((L, li) => {
    const heights = new Float32Array(SEG + 1);
    for (let i = 0; i <= SEG; i++) {
      const th = (i / SEG) * Math.PI * 2;
      const cx = Math.cos(th) * L.freq + L.seed, cz = Math.sin(th) * L.freq - L.seed;
      const r = ridged(cx, cz, 5);
      const f = fbm(cx * 2.3 + 5, cz * 2.3, 3);
      const treeline = (fbm(cx * 40, cz * 40, 2) - 0.5) * (li === 0 ? 6 : 3);
      heights[i] = L.base + L.amp * (0.25 * f + 0.75 * Math.pow(r, 1.6)) + treeline;
    }
    const rowsY = [-80, 0, 0.45, 0.8, 1]; // first two absolute, rest fractions of h
    const base = pos.length / 3;
    for (let i = 0; i <= SEG; i++) {
      const th = (i / SEG) * Math.PI * 2;
      const c = Math.cos(th), s = Math.sin(th);
      const h = heights[i];
      const ip = i === 0 ? SEG - 1 : i - 1, inx = i === SEG ? 1 : i + 1;
      const dh = (heights[inx] - heights[ip]) / (2 * (Math.PI * 2 / SEG) * L.R);
      // inward-facing, tilted up; tangent slope from dh
      let nx = -c + (-s) * -dh * 1.5, ny = 0.9, nz = -s + c * -dh * 1.5;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv; ny *= inv; nz *= inv;
      for (let r = 0; r < rowsY.length; r++) {
        const y = r === 0 ? rowsY[0] : r === 1 ? 0 : h * rowsY[r];
        // slight inward lean of the upper slopes for a mountain profile
        const rad = L.R * (1 + (r >= 2 ? (1 - rowsY[r]) * 0.08 : 0.08));
        pos.push(c * rad, y, s * rad);
        nrm.push(nx, r < 2 ? 0.4 : ny, nz);
        aV.push(r < 2 ? 0 : rowsY[r]);
        aL.push(li);
        aU.push(th * L.R);
      }
    }
    const R = rowsY.length;
    for (let i = 0; i < SEG; i++) {
      for (let r = 0; r < R - 1; r++) {
        const a = base + i * R + r, b = a + R, c2 = a + 1, d = b + 1;
        idx.push(a, b, c2, b, d, c2);
      }
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('aV', new THREE.Float32BufferAttribute(aV, 1));
  geo.setAttribute('aLayer', new THREE.Float32BufferAttribute(aL, 1));
  geo.setAttribute('aU', new THREE.Float32BufferAttribute(aU, 1));
  geo.setIndex(idx);

  const mat = new THREE.ShaderMaterial({
    name: 'terrainBackdrop',
    vertexShader: VERT, fragmentShader: FRAG, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uAlbedo: { value: LAYERS_DEF.map((l) => new THREE.Color(...l.albedo)) },
      uHaze: { value: LAYERS_DEF.map((l) => l.haze) },
    }]),
    side: THREE.FrontSide,
  });
  Object.assign(mat.uniforms, {
    uNoise: U.uNoise, uLightDir: U.uLightDir, uLightColor: U.uLightColor, uSunDir: U.uSunDir, uSunColor: U.uSunColor,
    uAmbient: U.uAmbient, uFogColor: U.uFogColor, uSkyHorizon: U.uSkyHorizon, uFogDensity: U.uFogDensity, uNight: U.uNight, uRain: U.uRain,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'terrainBackdrop';
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.matrixAutoUpdate = false;
  scene.add(mesh);

  return {
    mesh,
    update() {
      mesh.position.set(boat.position.x, 0, boat.position.z);
      mesh.updateMatrix();
    },
    dispose() { scene.remove(mesh); geo.dispose(); mat.dispose(); },
  };
}
