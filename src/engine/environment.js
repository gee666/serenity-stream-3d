// Time of day, weather, sky, sun/moon light, fog and image based lighting.
// OWNED BY THE LEAD. Other modules read `env` fields and reference `env.uniforms`.
import * as THREE from 'three';
import { NOISE_GLSL, smoothstep, saturate, damp } from './noise.js';

const DEG = Math.PI / 180;
const C = (r, g, b) => new THREE.Color(r, g, b); // linear working space

/**
 * Art-directed keyframes, one per sim palette phase:
 * 0 dawn, 1 morning, 2 golden hour, 3 dusk, 4 night (5 wraps to dawn).
 * `az` is measured from "downstream" (-Z) towards +X, so the sun mostly sits
 * ahead of the boat and lays its glitter path on the water in front of you.
 */
const KEYS = [
  { name: 'dawn', el: 7, az: -34, zenith: C(0.16, 0.27, 0.52), horizon: C(1.0, 0.56, 0.36), sun: C(1.0, 0.55, 0.30), sunI: 2.3,
    hemiSky: C(0.55, 0.60, 0.85), hemiGround: C(0.42, 0.30, 0.24), hemiI: 0.55, fog: C(0.80, 0.60, 0.52), fogD: 0.0062, exposure: 1.0, envI: 0.75 },
  { name: 'morning', el: 46, az: -58, zenith: C(0.075, 0.25, 0.68), horizon: C(0.50, 0.72, 0.92), sun: C(1.0, 0.95, 0.86), sunI: 3.3,
    hemiSky: C(0.55, 0.72, 1.0), hemiGround: C(0.30, 0.34, 0.20), hemiI: 0.75, fog: C(0.60, 0.76, 0.90), fogD: 0.0022, exposure: 0.92, envI: 0.85 },
  { name: 'golden', el: 13, az: 32, zenith: C(0.10, 0.21, 0.50), horizon: C(0.86, 0.50, 0.20), sun: C(1.0, 0.62, 0.28), sunI: 3.0,
    hemiSky: C(0.60, 0.60, 0.80), hemiGround: C(0.46, 0.33, 0.18), hemiI: 0.6, fog: C(0.80, 0.52, 0.28), fogD: 0.0026, exposure: 1.0, envI: 0.8 },
  { name: 'dusk', el: -3.5, az: 44, zenith: C(0.055, 0.06, 0.22), horizon: C(0.82, 0.32, 0.36), sun: C(1.0, 0.36, 0.26), sunI: 1.5,
    hemiSky: C(0.36, 0.30, 0.62), hemiGround: C(0.26, 0.16, 0.22), hemiI: 0.5, fog: C(0.50, 0.30, 0.46), fogD: 0.0042, exposure: 1.15, envI: 0.8 },
  { name: 'night', el: -38, az: 100, zenith: C(0.004, 0.009, 0.030), horizon: C(0.022, 0.050, 0.105), sun: C(1.0, 0.4, 0.3), sunI: 0,
    hemiSky: C(0.16, 0.25, 0.50), hemiGround: C(0.03, 0.05, 0.08), hemiI: 0.42, fog: C(0.022, 0.045, 0.090), fogD: 0.0046, exposure: 1.5, envI: 1.0 },
];
const MOON_COLOR = C(0.50, 0.66, 1.0);
const MOON_AZ = -26 * DEG, MOON_EL = 36 * DEG;

const tmpA = new THREE.Color(), tmpB = new THREE.Color();
const lerpColor = (out, a, b, t) => out.copy(a).lerp(b, t);
const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
function desaturate(c, amount, target = 1) {
  const l = lum(c) * target;
  c.r += (l - c.r) * amount; c.g += (l - c.g) * amount; c.b += (l - c.b) * amount;
  return c;
}
function dirFrom(el, az, out) {
  const ce = Math.cos(el);
  return out.set(Math.sin(az) * ce, Math.sin(el), -Math.cos(az) * ce);
}

/** Tileable RGBA noise texture: R,G = fbm at two scales, B = fine noise, A = cellular-ish. */
function makeNoiseTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);
  const lattice = (period, seed) => {
    const g = new Float32Array(period * period);
    let a = seed >>> 0;
    for (let i = 0; i < g.length; i++) {
      a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; g[i] = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    return (x, y) => {
      const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const x0 = ((ix % period) + period) % period, x1 = (x0 + 1) % period;
      const y0 = ((iy % period) + period) % period, y1 = (y0 + 1) % period;
      const p = g[y0 * period + x0], q = g[y0 * period + x1], r = g[y1 * period + x0], s = g[y1 * period + x1];
      return p + (q - p) * ux + (r - p) * uy + (p - q - r + s) * ux * uy;
    };
  };
  const mk = (base, seed) => {
    const ls = [0, 1, 2, 3, 4].map((o) => lattice(base << o, seed + o * 101));
    return (u, v) => {
      let s = 0, a = 0.5, n = 0;
      for (let o = 0; o < 5; o++) { s += a * ls[o](u * (base << o), v * (base << o)); n += a; a *= 0.5; }
      return s / n;
    };
  };
  const f0 = mk(4, 11), f1 = mk(8, 37), f2 = mk(32, 59), f3 = mk(6, 83);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size, i = (y * size + x) * 4;
      data[i] = saturate((f0(u, v) - 0.5) * 1.9 + 0.5) * 255;
      data[i + 1] = saturate((f1(u, v) - 0.5) * 1.9 + 0.5) * 255;
      data[i + 2] = saturate((f2(u, v) - 0.5) * 1.9 + 0.5) * 255;
      data[i + 3] = saturate(1 - Math.abs(f3(u, v) * 2 - 1) * 2.2) * 255; // ridges
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main(){
  vDir = position;
  vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.);
  gl_Position = p.xyww;
}`;

const SKY_FRAG = /* glsl */ `
precision highp float;
varying vec3 vDir;
uniform sampler2D uNoise;
uniform vec3 uSunDir, uMoonDir, uZenith, uHorizon, uSunColor, uMoonColor, uFogColor, uCloudLit, uCloudDark;
uniform float uTime, uNight, uCoverage, uCloudDensity, uSunDisk, uHaze, uStars, uSunGlow;
uniform vec2 uCloudWind;
${NOISE_GLSL}
float cloudField(vec2 p){
  vec4 a = texture2D(uNoise, p * .11 + uCloudWind * .010);
  vec4 b = texture2D(uNoise, p * .37 - uCloudWind * .006 + .31);
  vec4 c = texture2D(uNoise, p * 1.3 + uCloudWind * .02 + .7);
  return a.r * .62 + b.g * .28 + c.r * .10;
}
float cloudAlpha(float n){ float e = 1. - uCoverage; return smoothstep(e - .02, e + .26, n); }
void main(){
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.);
  float sunDot = max(dot(d, uSunDir), 0.);
  float sunUp = smoothstep(-.14, .06, uSunDir.y);
  // Base gradient: horizon band is wide near the sun, tight elsewhere.
  float g = pow(up, .5);
  g = mix(g, 1., .12);
  vec3 col = mix(uHorizon, uZenith, g);
  // Warm forward scattering around the sun, strongest when it is low.
  float low = 1. - smoothstep(0., .55, uSunDir.y);
  float halo = pow(sunDot, 8.) * .28 + pow(sunDot, 90.) * .7;
  col += uSunColor * halo * uSunGlow * sunUp * (.35 + .65 * low) * (1. - .5 * g);
  // Opposite-side cool tint (belt of Venus) at low sun.
  float anti = pow(max(dot(d, -normalize(vec3(uSunDir.x, 0., uSunDir.z))), 0.), 3.) * (1. - g) * low * sunUp;
  col = mix(col, col * vec3(.92, .84, 1.12), anti * .5);

  // Stars and a faint galactic band.
  if (uStars > .001 && d.y > -.02) {
    vec3 sp = d * 230.;
    vec3 ip = floor(sp);
    vec3 fp = fract(sp) - .5;
    float h = fract(sin(dot(ip, vec3(127.1, 311.7, 74.7))) * 43758.5453);
    float h2 = fract(h * 91.7);
    float star = smoothstep(.22, 0., length(fp + (vec3(h2, fract(h2 * 7.3), fract(h2 * 13.1)) - .5) * .5)) * step(.955, h);
    float tw = .65 + .35 * sin(uTime * (2. + h2 * 4.) + h * 60.);
    vec3 tint = mix(vec3(.75, .85, 1.), vec3(1., .88, .7), h2);
    float band = pow(max(1. - abs(dot(d, normalize(vec3(.55, .25, .8)))), 0.), 5.);
    float dust = texture2D(uNoise, d.xz * 1.6 + d.y).g;
    col += (tint * star * tw * (1.2 + 3. * h2) + vec3(.35, .42, .65) * band * dust * .12) * uStars * smoothstep(-.02, .12, d.y);
  }

  // Sun disc with soft limb.
  float disc = smoothstep(.99962, .99982, dot(d, uSunDir));
  col += uSunColor * disc * 40. * uSunDisk * sunUp;
  // Moon: lit disc with soft maria, plus a wide cold halo.
  float md = dot(d, uMoonDir);
  float moonUp = smoothstep(-.05, .1, uMoonDir.y) * uNight;
  if (md > .9990) {
    vec3 mx = normalize(cross(uMoonDir, vec3(0., 1., 0.)));
    vec3 my = cross(mx, uMoonDir);
    vec2 mp = vec2(dot(d, mx), dot(d, my)) / .0447;
    float r2 = dot(mp, mp);
    if (r2 < 1.) {
      float nz = sqrt(1. - r2);
      float shade = clamp(dot(vec3(mp, nz), normalize(vec3(-.45, .35, .82))), 0., 1.);
      float maria = texture2D(uNoise, mp * .22 + .4).r;
      vec3 moon = uMoonColor * (.55 + .45 * shade) * mix(.62, 1.05, smoothstep(.35, .62, maria)) * 5.5;
      col = mix(col, moon, smoothstep(1., .93, r2) * moonUp * uSunDisk + (1. - uSunDisk) * 0.);
    }
  }
  col += uMoonColor * (pow(max(md, 0.), 900.) * .9 + pow(max(md, 0.), 60.) * .12) * moonUp;

  // Clouds: one projected layer, lit by a second tap towards the light.
  if (d.y > .0 && uCoverage > .01) {
    vec2 cp = d.xz / (d.y + .11);
    float n = cloudField(cp);
    float a = cloudAlpha(n) * uCloudDensity;
    if (a > .001) {
      vec3 L = mix(uSunDir, uMoonDir, uNight);
      vec2 toL = normalize(L.xz + 1e-4) * .09;
      float n2 = cloudField(cp + toL);
      float occl = cloudAlpha(n2);
      float lit = exp(-occl * 2.2) * (.55 + .45 * smoothstep(.0, .3, n - (1. - uCoverage)));
      float fwd = pow(max(dot(d, L), 0.), 5.);
      vec3 cc = mix(uCloudDark, uCloudLit, lit);
      cc += mix(uSunColor, uMoonColor, uNight) * fwd * (1. - occl * .7) * mix(1.3, .25, uNight) * sunUpOrMoon(sunUp, moonUp);
      float fade = smoothstep(.0, .16, d.y);
      col = mix(col, cc, a * fade);
    }
  }
  // Horizon haze and the world below the horizon.
  float hz = exp(-up * mix(14., 2.2, uHaze));
  col = mix(col, uFogColor, hz * mix(.35, 1., uHaze));
  if (d.y < 0.) col = mix(col, uFogColor * .8, smoothstep(0., -.25, d.y));
  gl_FragColor = vec4(col, 1.);
}`.replace('precision highp float;', 'precision highp float;\nfloat sunUpOrMoon(float s, float m){ return max(s, m); }');

export function createEnvironment({ scene, renderer, quality }) {
  const noiseTex = makeNoiseTexture(256);

  const uniforms = {
    uTime: { value: 0 },
    /** xy = unit wind direction in world XZ, z = strength 0..1, w = gust 0..1 (already animated). */
    uWind: { value: new THREE.Vector4(0, -1, 0.15, 0) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
    /** Direction TOWARDS the dominant light (sun by day, moon by night). */
    uLightDir: { value: new THREE.Vector3(0, 1, 0) },
    /** Linear colour * intensity of the dominant light. */
    uLightColor: { value: new THREE.Color(1, 1, 1) },
    uSunColor: { value: new THREE.Color(1, 1, 1) },
    uSkyZenith: { value: new THREE.Color() },
    uSkyHorizon: { value: new THREE.Color() },
    /** Radiance of an upward-facing white diffuse surface lit by the sky only.
     *  For the sun/moon add `uLightColor * NdotL / PI` (three.js light units). */
    uAmbient: { value: new THREE.Color() },
    uFogColor: { value: new THREE.Color() },
    uFogDensity: { value: 0.003 },
    uNight: { value: 0 },
    uRain: { value: 0 },
    uWetness: { value: 0 },
    uStillness: { value: 0 },
    uNoise: { value: noiseTex },
  };

  const skyUniforms = {
    uNoise: uniforms.uNoise, uTime: uniforms.uTime, uSunDir: uniforms.uSunDir, uMoonDir: uniforms.uMoonDir,
    uNight: uniforms.uNight, uFogColor: uniforms.uFogColor,
    uZenith: uniforms.uSkyZenith, uHorizon: uniforms.uSkyHorizon,
    uSunColor: { value: new THREE.Color() }, uMoonColor: { value: MOON_COLOR.clone() },
    uCloudLit: { value: new THREE.Color() }, uCloudDark: { value: new THREE.Color() },
    uCoverage: { value: 0.3 }, uCloudDensity: { value: 0.9 }, uSunDisk: { value: 1 }, uHaze: { value: 0 },
    uStars: { value: 0 }, uSunGlow: { value: 1 }, uCloudWind: { value: new THREE.Vector2() },
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
    side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false, toneMapped: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), skyMat);
  sky.name = 'sky';
  sky.frustumCulled = false;
  sky.renderOrder = -1000;
  sky.matrixAutoUpdate = false;
  scene.add(sky);

  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.name = 'sunMoonLight';
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(quality.shadowSize);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.045;
  sun.shadow.radius = 2.5;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6);
  hemi.name = 'skyLight';
  scene.add(hemi);
  scene.fog = new THREE.FogExp2(0xffffff, 0.003);

  // Image based lighting from the sky alone, refreshed sparsely.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const cubeRT = new THREE.WebGLCubeRenderTarget(64, { type: THREE.HalfFloatType, generateMipmaps: false });
  const cubeCam = new THREE.CubeCamera(0.1, 10, cubeRT);
  const skyScene = new THREE.Scene();
  const skyClone = new THREE.Mesh(sky.geometry, skyMat);
  skyClone.frustumCulled = false;
  skyScene.add(skyClone);
  let envRT = null, envAge = 1e9, envPhase = -99, envCover = -99;

  const env = {
    uniforms, noiseTex, sky, sun, hemi,
    time: 0,
    /** 0 dawn, 1 morning, 2 golden, 3 dusk, 4 night (fractional, wraps at 5). */
    phase: 1, phaseName: 'morning',
    night: 0, dusk: 0, daylight: 1,
    sunDir: uniforms.uSunDir.value, moonDir: uniforms.uMoonDir.value,
    lightDir: uniforms.uLightDir.value, lightColor: uniforms.uLightColor.value,
    sunColor: uniforms.uSunColor.value,
    skyZenith: uniforms.uSkyZenith.value, skyHorizon: uniforms.uSkyHorizon.value,
    ambient: uniforms.uAmbient.value, fogColor: uniforms.uFogColor.value, fogDensity: 0.003,
    exposure: 1,
    /** Smoothed weather amounts 0..1 (mirror of sim.weather, or the override). */
    weather: { sun: 0, clouds: 0, rain: 0, wind: 0, fog: 0, waves: 0, windX: 0, gustWarn: 0 },
    /** World-space wind: unit direction (x,z), strength 0..1, gust 0..1. */
    wind: { x: 0, z: -1, strength: 0.15, gust: 0 },
    wetness: 0, cloudCover: 0.3, overcast: 0,
    stillness: 0,
    /** Blended sim palette as linear THREE.Colors (mild art tint only). */
    pal: { waterTop: C(0, 0, 0), waterBot: C(0, 0, 0), hi: C(1, 1, 1), bankNear: C(0, 0, 0), bankFar: C(0, 0, 0),
      folA: C(0, 0, 0), folB: C(0, 0, 0), sand: C(0, 0, 0), sparkle: C(1, 1, 1), glow: C(1, 1, 1) },
    /** Debug / photo-mode overrides. null = follow the sim. */
    override: { phase: null, weather: null },
    setSunDiskVisible(v) { skyUniforms.uSunDisk.value = v ? 1 : 0; },
    update, dispose,
  };

  const keyA = {}, keyB = {};
  const sunLin = new THREE.Color(), moonLin = new THREE.Color();
  const focus = new THREE.Vector3(), lightPos = new THREE.Vector3();
  const shadowM = new THREE.Matrix4(), shadowInv = new THREE.Matrix4();
  let gustT = 0;

  function update(frame, sim, focusPoint, viewDir) {
    const dt = frame.dt;
    env.time = frame.time;
    uniforms.uTime.value = frame.time;

    /* ---------- weather (smoothed so overrides fade nicely) ---------- */
    const src = env.override.weather ?? sim.weather;
    const k = damp(1.2, dt);
    const w = env.weather;
    for (const key of ['sun', 'clouds', 'rain', 'wind', 'fog', 'waves']) w[key] += ((src[key] ?? 0) - w[key]) * k;
    w.windX += ((src.windX ?? 0) - w.windX) * damp(4, dt);
    w.gustWarn = src.gustWarn ?? 0;

    /* ---------- time of day ---------- */
    const p = (((env.override.phase ?? sim.pal.phase) % 5) + 5) % 5;
    env.phase = p;
    const i = Math.floor(p), f0 = p - i, t = f0 * f0 * (3 - 2 * f0);
    const a = KEYS[i % 5], b = KEYS[(i + 1) % 5];
    env.phaseName = t < 0.5 ? a.name : b.name;
    env.night = (i % 5 === 4 ? 1 - t : 0) + ((i + 1) % 5 === 4 ? t : 0);
    env.dusk = (i % 5 === 3 ? 1 - t : 0) + ((i + 1) % 5 === 3 ? t : 0);
    const L = (key) => a[key] + (b[key] - a[key]) * t;
    // The sun goes under the world between night and dawn: unwrap azimuth.
    let azA = a.az, azB = b.az;
    if (i % 5 === 4) azB += 360;
    const el = L('el') * DEG, az = (azA + (azB - azA) * t) * DEG;
    dirFrom(el, az, env.sunDir);
    const moonRise = smoothstep(0.15, 0.85, env.night);
    dirFrom(MOON_EL * (moonRise * 1.25 - 0.25), MOON_AZ + (1 - moonRise) * 0.5, env.moonDir);

    const overcast = saturate(w.clouds * 0.55 + w.rain * 0.95 + w.fog * 0.6 + w.waves * 0.45 + w.wind * 0.15);
    env.overcast = overcast;
    env.cloudCover = saturate(0.34 + w.clouds * 0.42 + w.rain * 0.6 + w.fog * 0.3 + w.waves * 0.34 + w.wind * 0.12 - w.sun * 0.26);
    env.daylight = saturate(1 - env.night);

    lerpColor(env.skyZenith, a.zenith, b.zenith, t);
    lerpColor(env.skyHorizon, a.horizon, b.horizon, t);
    const grey = 0.75 * overcast;
    desaturate(env.skyZenith, grey, 1.0 + 0.9 * overcast * env.daylight);
    desaturate(env.skyHorizon, grey, 0.85);
    env.skyZenith.multiplyScalar(1 + 0.12 * w.sun);

    lerpColor(sunLin, a.sun, b.sun, t);
    const sunVis = smoothstep(-6 * DEG, 1.5 * DEG, el);
    const sunI = L('sunI') * sunVis * (1 - 0.82 * overcast) * (1 + 0.14 * w.sun);
    const moonI = smoothstep(-7 * DEG, -18 * DEG, el) * smoothstep(0.0, 0.25, env.moonDir.y) * 0.62 * (1 - 0.6 * overcast);
    env.sunColor.copy(sunLin).multiplyScalar(sunI);
    moonLin.copy(MOON_COLOR).multiplyScalar(moonI);
    const useSun = sunI >= moonI;
    env.lightDir.copy(useSun ? env.sunDir : env.moonDir);
    // Keep the light slightly above the horizon so shadows stay sane.
    if (env.lightDir.y < 0.07) { env.lightDir.y = 0.07; env.lightDir.normalize(); }
    env.lightColor.copy(useSun ? env.sunColor : moonLin);

    sun.color.copy(env.lightColor);
    const li = Math.max(env.lightColor.r, env.lightColor.g, env.lightColor.b, 1e-4);
    sun.color.multiplyScalar(1 / li);
    sun.intensity = li;

    lerpColor(hemi.color, a.hemiSky, b.hemiSky, t);
    lerpColor(hemi.groundColor, a.hemiGround, b.hemiGround, t);
    desaturate(hemi.color, overcast * 0.6, 1);
    hemi.intensity = L('hemiI') * (1 + 0.25 * overcast * env.daylight);
    scene.environmentIntensity = L('envI') * (1 - 0.25 * overcast);
    // uAmbient: radiance leaving an upward-facing white diffuse surface under sky light alone.
    env.ambient.copy(hemi.color).multiplyScalar(hemi.intensity)
      .add(tmpA.copy(env.skyHorizon).lerp(env.skyZenith, 0.5).multiplyScalar(scene.environmentIntensity))
      .multiplyScalar(1 / Math.PI);

    lerpColor(env.fogColor, a.fog, b.fog, t);
    desaturate(env.fogColor, overcast * 0.7, 1 - 0.12 * overcast);
    tmpA.copy(env.skyHorizon);
    env.fogColor.lerp(tmpA, 0.35);
    env.fogDensity = L('fogD') * (1 + 0.6 * overcast) + w.fog * 0.024 + w.rain * 0.0065 + w.waves * 0.002;
    uniforms.uFogDensity.value = env.fogDensity;
    scene.fog.color.copy(env.fogColor);
    scene.fog.density = env.fogDensity;

    env.exposure = L('exposure') * (1 + 0.12 * overcast * env.daylight);
    uniforms.uNight.value = env.night;
    uniforms.uRain.value = w.rain;
    env.wetness += ((w.rain > 0.08 ? 1 : 0) - env.wetness) * damp(w.rain > 0.08 ? 0.25 : 0.04, dt);
    uniforms.uWetness.value = env.wetness;
    env.stillness += ((sim.stillness > 0 ? 1 : 0) - env.stillness) * damp(3, dt);
    uniforms.uStillness.value = env.stillness;

    /* ---------- wind ---------- */
    const strength = saturate(0.14 + 0.55 * w.wind + 0.3 * Math.abs(w.windX) + 0.3 * w.waves + 0.2 * w.rain);
    gustT += dt * (0.35 + strength);
    const gust = saturate(0.5 + 0.5 * Math.sin(gustT * 1.3) * Math.sin(gustT * 0.37 + 1.3)) * strength
      + Math.abs(w.windX) * 0.6;
    let dx = -0.35 + w.windX * 2.2, dz = -0.9 + Math.abs(w.windX) * 0.6;
    const inv = 1 / Math.hypot(dx, dz); dx *= inv; dz *= inv;
    env.wind.x += (dx - env.wind.x) * damp(1.5, dt);
    env.wind.z += (dz - env.wind.z) * damp(1.5, dt);
    env.wind.strength = strength; env.wind.gust = saturate(gust);
    uniforms.uWind.value.set(env.wind.x, env.wind.z, strength, env.wind.gust);

    /* ---------- sky ---------- */
    skyUniforms.uSunColor.value.copy(sunLin).multiplyScalar(0.25 + 0.75 * (1 - overcast));
    skyUniforms.uSunGlow.value = (0.35 + 0.65 * sunVis) * (1 - 0.7 * overcast) * (1 - env.night);
    skyUniforms.uCoverage.value = env.cloudCover;
    skyUniforms.uCloudDensity.value = 0.86 + 0.14 * overcast;
    skyUniforms.uHaze.value = saturate(w.fog * 1.1 + w.rain * 0.45 + overcast * 0.2);
    skyUniforms.uStars.value = env.night * (1 - 0.9 * overcast);
    skyUniforms.uCloudWind.value.x += env.wind.x * dt * (0.25 + strength * 1.4);
    skyUniforms.uCloudWind.value.y += env.wind.z * dt * (0.25 + strength * 1.4);
    // Cloud colours: lit side takes the light colour, shadow side the zenith.
    tmpA.copy(sunLin).multiplyScalar(sunVis * L('sunI') * 0.4).add(tmpB.copy(env.skyHorizon).multiplyScalar(0.4));
    tmpA.lerp(tmpB.copy(MOON_COLOR).multiplyScalar(0.11), env.night);
    desaturate(tmpA, overcast * 0.85, 1 - 0.38 * overcast);
    skyUniforms.uCloudLit.value.copy(tmpA);
    tmpA.copy(env.skyZenith).multiplyScalar(0.55).add(tmpB.copy(env.skyHorizon).multiplyScalar(0.22));
    desaturate(tmpA, 0.35 + overcast * 0.6, 1 - 0.3 * w.rain);
    skyUniforms.uCloudDark.value.copy(tmpA);

    for (const key in env.pal) {
      const cArr = sim.pal[key];
      if (cArr) env.pal[key].setRGB(cArr[0] / 255, cArr[1] / 255, cArr[2] / 255, THREE.SRGBColorSpace);
    }

    /* ---------- shadow frustum follows the view, snapped to texels ---------- */
    if (focusPoint) {
      const size = quality.shadowRange;
      focus.copy(focusPoint);
      if (viewDir) { focus.x += viewDir.x * size * 0.32; focus.z += viewDir.z * size * 0.32; }
      const cam = sun.shadow.camera;
      if (cam.right !== size) {
        cam.left = -size; cam.right = size; cam.top = size; cam.bottom = -size;
        cam.near = 1; cam.far = 260; cam.updateProjectionMatrix();
      }
      lightPos.copy(env.lightDir).multiplyScalar(120).add(focus);
      shadowM.lookAt(lightPos, focus, THREE.Object3D.DEFAULT_UP);
      shadowInv.copy(shadowM).invert();
      const texel = (size * 2) / sun.shadow.mapSize.x;
      focus.applyMatrix4(shadowInv);
      focus.x = Math.round(focus.x / texel) * texel;
      focus.y = Math.round(focus.y / texel) * texel;
      focus.applyMatrix4(shadowM);
      sun.target.position.copy(focus);
      sun.position.copy(env.lightDir).multiplyScalar(120).add(focus);
      sun.target.updateMatrixWorld();
    }

    /* ---------- IBL refresh ---------- */
    envAge += dt;
    const changed = Math.abs(p - envPhase) > 0.012 || Math.abs(env.cloudCover - envCover) > 0.03;
    if (envAge > 30 || (changed && envAge > quality.envRefresh)) {
      envAge = 0; envPhase = p; envCover = env.cloudCover;
      const disk = skyUniforms.uSunDisk.value;
      skyUniforms.uSunDisk.value = 0;
      cubeCam.update(renderer, skyScene);
      skyUniforms.uSunDisk.value = disk;
      const next = pmrem.fromCubemap(cubeRT.texture);
      scene.environment = next.texture;
      envRT?.dispose();
      envRT = next;
    }
  }

  function dispose() {
    envRT?.dispose(); cubeRT.dispose(); pmrem.dispose(); noiseTex.dispose();
    sky.geometry.dispose(); skyMat.dispose();
  }

  return env;
}
