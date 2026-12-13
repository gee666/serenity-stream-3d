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
  { name: 'dawn', el: 11, az: -20, zenith: C(0.16, 0.27, 0.52), horizon: C(1.0, 0.84, 0.63), sun: C(1.0, 0.73, 0.43), sunI: 3.5,
    hemiSky: C(0.55, 0.60, 0.85), hemiGround: C(0.42, 0.30, 0.24), hemiI: 0.55, fog: C(0.63, 0.72, 0.78), fogD: 0.0061, exposure: 1.05, envI: 0.54 },
  { name: 'morning', el: 46, az: -58, zenith: C(0.075, 0.25, 0.68), horizon: C(0.50, 0.72, 0.92), sun: C(1.0, 0.95, 0.86), sunI: 3.3,
    hemiSky: C(0.55, 0.72, 1.0), hemiGround: C(0.30, 0.34, 0.20), hemiI: 0.75, fog: C(0.60, 0.76, 0.90), fogD: 0.0022, exposure: 0.92, envI: 0.85 },
  { name: 'golden', el: 13, az: 32, zenith: C(0.10, 0.21, 0.50), horizon: C(0.86, 0.50, 0.20), sun: C(1.0, 0.62, 0.28), sunI: 3.0,
    hemiSky: C(0.60, 0.60, 0.80), hemiGround: C(0.46, 0.33, 0.18), hemiI: 0.6, fog: C(0.80, 0.52, 0.28), fogD: 0.0026, exposure: 1.0, envI: 0.8 },
  { name: 'dusk', el: -3.5, az: 44, zenith: C(0.035, 0.055, 0.19), horizon: C(0.78, 0.38, 0.28), sun: C(1.0, 0.36, 0.26), sunI: 1.5,
    hemiSky: C(0.36, 0.30, 0.62), hemiGround: C(0.26, 0.16, 0.22), hemiI: 0.5, fog: C(0.27, 0.24, 0.37), fogD: 0.0040, exposure: 1.15, envI: 0.8 },
  { name: 'night', el: -38, az: 100, zenith: C(0.004, 0.009, 0.030), horizon: C(0.022, 0.050, 0.105), sun: C(1.0, 0.4, 0.3), sunI: 0,
    hemiSky: C(0.16, 0.25, 0.50), hemiGround: C(0.03, 0.05, 0.08), hemiI: 0.42, fog: C(0.022, 0.045, 0.090), fogD: 0.0046, exposure: 1.5, envI: 1.0 },
];
const MOON_COLOR = C(0.50, 0.66, 1.0);
const MOON_AZ = -26 * DEG, MOON_EL = 36 * DEG;
/** Height of the cumulus plane: one cloud-noise unit = CLOUD_H metres (ground shadows use the same mapping). */
export const CLOUD_H = 420;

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
uniform vec3 uSunDir, uMoonDir, uZenith, uHorizon, uSunColor, uMoonColor, uFogColor, uCloudLit, uCloudDark, uCloudGlow;
uniform float uTime, uNight, uCoverage, uCloudDensity, uSunDisk, uHaze, uStars, uSunGlow, uCirrus, uRain, uVeil;
uniform vec2 uCloudWind, uCamXZ;
${NOISE_GLSL}
vec3 hash33(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }

// Cumulus field on the cloud plane (1 unit = CLOUD_H metres): big masses, billows, fine erosion.
float cumulus(vec2 p){
  float a = texture2D(uNoise, p * .085 + uCloudWind * .009).r;
  float b = texture2D(uNoise, p * .29 - uCloudWind * .005 + .31).g;
  float c = texture2D(uNoise, p * 1.05 + uCloudWind * .016 + .7).b;
  return a * .6 + b * .3 + c * .1;
}
float cloudCov(float n, float soft){ float e = .98 - uCoverage * 1.1; return smoothstep(e - .03, e + soft, n); }

// One star layer: one candidate star per lattice cell around the unit sphere.
vec3 starLayer(vec3 d, float k, float dens, float gain){
  vec3 sp = d * k;
  vec3 ip = floor(sp);
  vec3 h = hash33(ip);
  if (h.x > dens) return vec3(0.);
  vec3 c = ip + .25 + .5 * hash33(ip + 17.3);
  float r = length(sp - c);
  float mag = pow(fract(h.y * 7.31), 7.);                 // a few bright, many faint
  float core = exp(-r * r * mix(34., 16., mag));
  float tw = .55 + .45 * sin(uTime * (1.7 + 5. * h.z) + h.y * 40.);
  tw = mix(1., tw, .45 + .55 * smoothstep(.5, .05, d.y)); // twinkle more near the horizon
  float t = fract(h.z * 3.7);
  vec3 tint = t < .25 ? vec3(.62, .74, 1.) : t < .7 ? vec3(.92, .95, 1.) : t < .9 ? vec3(1., .86, .62) : vec3(1., .62, .45);
  return tint * core * tw * (.12 + 2.2 * mag) * gain;
}

void main(){
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.);
  float sunDot = dot(d, uSunDir);
  float sd = max(sunDot, 0.);
  float sunUp = smoothstep(-.16, .05, uSunDir.y);
  float low = 1. - smoothstep(.02, .5, uSunDir.y);       // low sun: dawn, golden hour, dusk
  vec2 sxz = normalize(uSunDir.xz + 1e-5);
  float az = dot(normalize(d.xz + 1e-5), sxz);            // 1 towards the sun's azimuth

  /* ---------- atmosphere ---------- */
  float g = pow(up, .45);
  vec3 col = mix(sqrt(uHorizon), sqrt(uZenith), g); col *= col;   // gamma-space blend: no muddy middle
  col += uHorizon * .14 * exp(-up * 22.) * (1. - uNight * .7);          // bright rim at the horizon
  // warm scattering hugging the horizon on the sun's side
  vec3 sunN = uSunColor / max(max(uSunColor.r, uSunColor.g), max(uSunColor.b, 1e-3));
  float warm = low * sunUp * pow(.5 + .5 * az, 2.5) * exp(-up * 4.5);
  col = mix(col, col * .45 + sunN * vec3(1., .62, .38) * .62, warm * .65 * uSunGlow);
  // twilight glow: an orange band low on the sun's side while the sun is just below or on the horizon
  float twi = smoothstep(-.17, -.01, uSunDir.y) * (1. - smoothstep(.02, .2, uSunDir.y)) * (1. - uHaze * .7);
  float twiW = twi * pow(.5 + .5 * az, 3.) * exp(-up * 7.) * (1. - uNight * .6);
  col = mix(col, vec3(.95, .42, .16) * (.55 + .45 * smoothstep(-.17, 0., uSunDir.y)), twiW * .6);
  // Mie halo around the sun
  float halo = pow(sd, 5.) * .10 + pow(sd, 36.) * .32 + pow(sd, 420.) * 1.1;
  col += uSunColor * halo * uSunGlow * sunUp * (.45 + .55 * low);
  // belt of Venus and the Earth's shadow opposite a low sun
  float anti = pow(max(-az, 0.), 1.6) * low * sunUp * (1. - uNight);
  float beltY = up - .02;
  col = mix(col, col * vec3(.72, .76, 1.02), anti * exp(-beltY * beltY * 900.) * .55);
  col += vec3(.22, .10, .16) * anti * exp(-pow(up - .09, 2.) * 160.) * .5 * uSunGlow;
  // night airglow
  col += vec3(.004, .010, .012) * uNight * exp(-up * 7.);

  /* ---------- stars, milky way, shooting stars ---------- */
  float starVis = uStars * smoothstep(-.01, .14, d.y);
  if (starVis > .002) {
    vec3 mwN = normalize(vec3(.42, .52, .74));
    float mwd = dot(d, mwN);
    float band = exp(-mwd * mwd * 22.);
    vec3 mwE1 = normalize(cross(mwN, vec3(0., 1., 0.)));
    vec2 mwp = vec2(atan(dot(d, cross(mwN, mwE1)), dot(d, mwE1)), mwd) * 2.6;
    float cloudsMW = texture2D(uNoise, mwp * .5 + .13).r * .55 + texture2D(uNoise, mwp * 1.3 + .5).g * .3 + texture2D(uNoise, mwp * 3.1 + .2).b * .15;
    float rift = 1. - .75 * exp(-pow(mwd - .025 + (cloudsMW - .5) * .06, 2.) * 1400.);
    vec3 mw = mix(vec3(.09, .11, .19), vec3(.19, .17, .15), band) * band * smoothstep(.35, .75, cloudsMW) * rift;
    vec3 stars = starLayer(d, 150., .14, 1.) + starLayer(d, 330., .14 + .45 * band, .3);
    col += (stars + mw * .22) * starVis;
    // shooting star: about one every ten seconds
    float slot = floor(uTime / 7.);
    vec3 hs = hash33(vec3(slot, 4.1, 9.7));
    float tt = (uTime - slot * 7. - hs.x * 5.) / .85;
    if (hs.y < .7 && tt > 0. && tt < 1.) {
      vec3 h2 = hash33(vec3(slot, 1.3, 2.9));
      float a0 = h2.x * 6.2832, e0 = .35 + .5 * h2.y;
      vec3 s0 = vec3(cos(a0) * cos(e0), sin(e0), sin(a0) * cos(e0));
      vec3 t1 = normalize(cross(s0, vec3(0., 1., 0.)));
      vec3 t2 = normalize(cross(s0, t1));
      float tilt = (h2.z - .5) * 1.6;
      vec3 dirM = normalize(t1 * cos(tilt) + t2 * sin(tilt));
      if (dirM.y > 0.) dirM = -dirM;
      vec3 perpM = normalize(cross(s0, dirM));
      float along = atan(dot(d, dirM), dot(d, s0));
      float perp = dot(d, perpM);
      float head = tt * .32;
      float tail = head - .09;
      float on = smoothstep(tail, head, along) * step(along, head) * step(0., dot(d, s0));
      float fade = sin(tt * 3.1416);
      col += vec3(.75, .85, 1.) * on * exp(-perp * perp * 2.2e6) * fade * 2.2 * starVis;
    }
  }

  /* ---------- sun disc with limb darkening ---------- */
  float sAng = length(cross(d, uSunDir));
  float R = .0105;
  float disc = (1. - smoothstep(R * .86, R, sAng)) * step(0., sunDot);
  float limb = sqrt(max(1. - (sAng * sAng) / (R * R), 0.));
  col += uSunColor * disc * (.45 + .55 * limb) * 34. * uSunDisk * sunUp;

  /* ---------- moon: shaded disc with maria and craters, plus a cold glow ---------- */
  float md = dot(d, uMoonDir);
  float moonUp = smoothstep(-.05, .1, uMoonDir.y) * uNight;
  if (md > .998 && moonUp > .001) {
    vec3 mx = normalize(cross(uMoonDir, vec3(0., 1., 0.)));
    vec3 my = cross(mx, uMoonDir);
    vec2 mp = vec2(dot(d, mx), dot(d, my)) / .036;
    float r2 = dot(mp, mp);
    if (r2 < 1.) {
      float nz = sqrt(1. - r2);
      vec3 mn = vec3(mp, nz);
      float shade = smoothstep(-.08, .25, dot(mn, normalize(vec3(-.55, .3, .78))));
      float maria = texture2D(uNoise, mp * .16 + .41).r * .6 + texture2D(uNoise, mp * .37 + .1).g * .4;
      float m = mix(.55, 1., smoothstep(.42, .6, maria));
      // craters: a few rims on a jittered grid
      vec2 cg = mp * 3.2;
      vec2 ci = floor(cg);
      vec2 cf = fract(cg) - .5 - (hash22(ci) - .5) * .5;
      float cr = .14 + .2 * hash12(ci + 3.);
      float cl = length(cf);
      float crater = hash12(ci + 7.) > .45 ? (smoothstep(cr, cr * .7, cl) * -.18 + exp(-pow((cl - cr) / .03, 2.)) * .22) : 0.;
      float fine = texture2D(uNoise, mp * 1.3 + .7).b;
      float alb = m * (.88 + .24 * fine) + crater;
      vec3 moon = uMoonColor * vec3(1.05, 1.02, .95) * alb * (.04 + .96 * shade) * (.86 + .14 * nz) * .8;
      col = mix(col, moon, smoothstep(1., .94, r2) * moonUp * uSunDisk);
    }
  }
  float mGlow = pow(max(md, 0.), 2400.) * .3 + pow(max(md, 0.), 160.) * .1 + pow(max(md, 0.), 14.) * .035 * (1. + 2. * uHaze);
  col += uMoonColor * mGlow * moonUp;

  /* ---------- clouds ---------- */
  vec3 L = uNight > .5 ? uMoonDir : uSunDir;
  float lightUp = max(sunUp * (1. - uNight), moonUp);
  float fwd = pow(max(dot(d, L), 0.), 6.);
  float fwd2 = pow(max(dot(d, L), 0.), 40.);
  // high cirrus: streaks stretched along the wind, very thin
  if (d.y > 0. && uCirrus > .01) {
    vec2 cp = d.xz / (d.y + .035) * .55 + uCamXZ * .3;
    vec2 wd = normalize(uCloudWind + vec2(.3, -.9));
    vec2 q = vec2(dot(cp, wd), dot(cp, vec2(-wd.y, wd.x)));
    float patchN = texture2D(uNoise, cp * .018 + uCloudWind * .0015 + .2).r;   // where the cirrus lives
    float c1 = texture2D(uNoise, q * vec2(.05, .22) + uCloudWind * .002).g;
    float c2 = texture2D(uNoise, q * vec2(.12, 1.1) + .5).b;
    float ci = smoothstep(.5, .85, c1 * .7 + c2 * .4) * smoothstep(.56, .72, patchN);
    ci *= uCirrus * smoothstep(.04, .3, d.y);
    vec3 cc = uCloudLit * .9 + uCloudGlow * (.6 + 1.2 * fwd) + uSunColor * fwd2 * .5 * sunUp;
    col = mix(col, cc, ci * .42);
  }
  // cumulus: lit edges towards the light, soft shadowed bases, silver lining against the light
  if (d.y > 0. && uCoverage > .01) {
    vec2 cp = d.xz / (d.y + .1) + uCamXZ;
    float n = cumulus(cp);
    float a = cloudCov(n, .22);
    if (a > .002) {
      vec2 toL = normalize(L.xz + 1e-4) * .16;
      float nL = cumulus(cp + toL);
      float nU = cumulus(cp * .93);                     // towards the zenith: is there cloud above this point?
      float thick = cloudCov(n, .55);
      float lit = clamp(.62 + (n - nL) * 3.2, 0., 1.) * (1. - .45 * thick);
      float base = clamp(cloudCov(nU, .4) * .6 + thick * .55, 0., 1.);
      vec3 cc = mix(uCloudLit, uCloudDark, base * .75);
      cc = mix(cc, uCloudLit * 1.12, lit * (1. - base * .5) * .55);
      // sunset tint on the undersides and edges
      cc += uCloudGlow * (1. - thick * .6) * (.35 + .65 * lit) * (.5 + .9 * fwd);
      // silver lining: thin edges glow when the light is behind the cloud
      cc += mix(uSunColor, uMoonColor * .6, uNight) * (fwd2 * 1.6 + fwd * .35) * (1. - thick) * lightUp;
      cc = mix(cc, uCloudDark * .8, uRain * thick * .6);
      float fade = smoothstep(.0, .12, d.y);
      col = mix(col, cc, a * uCloudDensity * fade);
    }
  }

  /* ---------- horizon haze and the world below the horizon ---------- */
  // weather fog veils the whole sky, thinning towards the zenith
  col = mix(col, uFogColor * 1.04, uVeil * (1. - .45 * up));
  float hz = exp(-up * mix(14., 2.2, uHaze));
  col = mix(col, uFogColor, hz * mix(.35, 1., uHaze));
  if (d.y < 0.) col = mix(col, uFogColor * .8, smoothstep(0., -.25, d.y));
  gl_FragColor = vec4(max(col, 0.), 1.);
}`;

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
    /** Cloud layer state shared with the ground (drifting cloud shadows): wind offset of the
     *  cloud noise, camera XZ in cloud units, and x = coverage 0..1, y = shadow strength 0..1. */
    uCloudWind: { value: new THREE.Vector2() },
    uCloudCam: { value: new THREE.Vector2() },
    uCloudShadow: { value: new THREE.Vector2(0.3, 0) },
  };

  const skyUniforms = {
    uNoise: uniforms.uNoise, uTime: uniforms.uTime, uSunDir: uniforms.uSunDir, uMoonDir: uniforms.uMoonDir,
    uNight: uniforms.uNight, uFogColor: uniforms.uFogColor,
    uZenith: uniforms.uSkyZenith, uHorizon: uniforms.uSkyHorizon,
    uSunColor: { value: new THREE.Color() }, uMoonColor: { value: MOON_COLOR.clone() },
    uCloudLit: { value: new THREE.Color() }, uCloudDark: { value: new THREE.Color() },
    uCoverage: { value: 0.3 }, uCloudDensity: { value: 0.9 }, uSunDisk: { value: 1 }, uHaze: { value: 0 },
    uStars: { value: 0 }, uSunGlow: { value: 1 }, uCloudWind: uniforms.uCloudWind,
    uCloudGlow: { value: new THREE.Color() }, uCirrus: { value: 0.5 }, uVeil: { value: 0 }, uRain: uniforms.uRain, uCamXZ: uniforms.uCloudCam,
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
    skyUniforms.uVeil.value = saturate(w.fog * 0.95 + w.rain * 0.25);
    skyUniforms.uStars.value = env.night * (1 - 0.92 * overcast) * (1 - 0.8 * w.fog);
    // Clouds drift with the wind; the camera moves through a cloud plane CLOUD_H metres up.
    const cw = uniforms.uCloudWind.value;
    cw.x += env.wind.x * dt * (0.25 + strength * 1.4);
    cw.y += env.wind.z * dt * (0.25 + strength * 1.4);
    if (frame.camera) uniforms.uCloudCam.value.set(frame.camera.position.x / CLOUD_H, frame.camera.position.z / CLOUD_H);
    skyUniforms.uCirrus.value = saturate(0.55 + 0.35 * w.sun - overcast * 0.9) * (1 - 0.6 * env.night);
    // Cloud colours: lit side takes the light colour, shadow side the zenith.
    tmpA.copy(sunLin).multiplyScalar(sunVis * L('sunI') * 0.3).add(tmpB.copy(env.skyHorizon).multiplyScalar(0.42))
      .add(tmpB.copy(env.skyZenith).multiplyScalar(0.25));
    tmpA.lerp(tmpB.copy(MOON_COLOR).multiplyScalar(0.075).add(env.skyHorizon), env.night);
    desaturate(tmpA, overcast * 0.85, 1 - 0.42 * overcast);
    skyUniforms.uCloudLit.value.copy(tmpA).multiplyScalar(1 - 0.4 * w.rain - 0.12 * w.clouds);
    tmpA.copy(env.skyZenith).multiplyScalar(0.5).add(tmpB.copy(env.skyHorizon).multiplyScalar(0.3));
    desaturate(tmpA, 0.3 + overcast * 0.6, 1 - 0.35 * w.rain);
    skyUniforms.uCloudDark.value.copy(tmpA).multiplyScalar(1 - 0.45 * w.rain - 0.15 * w.clouds);
    // Afterglow: low sun (also just below the horizon) paints the cloud undersides.
    const glow = smoothstep(-9 * DEG, -1 * DEG, el) * (1 - smoothstep(6 * DEG, 22 * DEG, el)) * (1 - 0.75 * overcast);
    skyUniforms.uCloudGlow.value.copy(sunLin).multiplyScalar(0.55 * glow);
    uniforms.uCloudShadow.value.set(env.cloudCover, sunVis * (1 - env.night) * (1 - overcast) * 0.6);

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
