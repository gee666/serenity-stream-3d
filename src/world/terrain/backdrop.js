// Far backdrop: five mountain ridges around the horizon that follow the boat.
// Near ridges are forested (crowns, deciduous patches, gullies) with thin
// waterfalls; far ridges turn to rock and carry snow. Mist banks lie in the
// valleys between ridges, haze grows with distance (aerial perspective), and a
// pagoda and a temple roof stand on the ridges. DEFAULT layer (reflected).
import * as THREE from 'three';
import { ridged, fbm, hash11 } from '../../engine/noise.js';

/** R: radius (m), base/amp: height (m), freq: noise frequency round the ring, haze 0..1, seg: segments. */
const LAYERS_DEF = [
  { R: 540, base: 38, amp: 118, freq: 2.9, seed: 3.1, haze: 0.16, seg: 512 },
  { R: 760, base: 62, amp: 180, freq: 2.3, seed: 7.7, haze: 0.32, seg: 512 },
  { R: 1060, base: 100, amp: 270, freq: 1.75, seed: 13.3, haze: 0.47, seg: 448 },
  { R: 1420, base: 150, amp: 380, freq: 1.4, seed: 19.1, haze: 0.6, seg: 384 },
  { R: 1900, base: 210, amp: 520, freq: 1.1, seed: 23.9, haze: 0.72, seg: 320 },
];
const NL = LAYERS_DEF.length;
/** Cross-section rows: first two absolute (below ground, ground), rest fractions of the ridge height. */
const ROWS_Y = [-80, 0, 0.4, 0.75, 1];

const VERT = /* glsl */ `
attribute float aV;
attribute float aLayer;
attribute float aU;
attribute float aKind;
varying float vV;
varying float vLayer;
varying float vKind;
varying vec2 vUV;
varying vec3 vN;
varying vec3 vT;
varying vec3 vWorld;
uniform float uFogDensity;
uniform float uRain;
#include <fog_pars_vertex>
void main(){
  // in thick weather the ridges sink out of view instead of showing as flat fog-coloured cut-outs against the clouds
  float fogSink = clamp(max((uFogDensity - .0065) * 250., uRain * 1.25), 0., 1.);
  vV = aV; vLayer = aLayer; vKind = aKind; vUV = vec2(aU, position.y);
  vN = normal;
  vT = normalize(vec3(-position.z, 0., position.x));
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
uniform float uTime;
uniform float uWetness;
uniform float uHaze[${NL}];
uniform float uSnowLine[${NL}];
uniform vec4 uFalls[2];
varying float vV;
varying float vLayer;
varying float vKind;
varying vec2 vUV;
varying vec3 vN;
varying vec3 vT;
varying vec3 vWorld;
#include <fog_pars_fragment>

float fall(float u, float c, float w){ float x = (u - c) / w; return exp(-x * x); }

void main(){
  int li = int(vLayer + .5);
  float haze = uHaze[0];
  float snowLine = uSnowLine[0];
  for (int i = 1; i < ${NL}; i++) if (i == li) { haze = uHaze[i]; snowLine = uSnowLine[i]; }
  float far = vLayer / ${NL - 1}.;
  float u = vUV.x, y = vUV.y;
  vec4 nM = texture2D(uNoise, vec2(u / 420., y / 210.));          // macro patches
  vec4 nG = texture2D(uNoise, vec2(u / 70., y / 300.) + .3);      // vertical gullies and spurs
  vec4 nF = texture2D(uNoise, vec2(u / 26., y / 15.) + .6);       // forest clumps
  vec4 nC = texture2D(uNoise, vec2(u / 6.5, y / 4.2) + .1);       // tree crowns (near ridges)
  vec3 N = normalize(vN + vT * (nG.r - .5) * 1.1 + vec3(0., (nF.g - .5) * .3, 0.));
  vec3 alb;
  if (vKind > .5) {
    // buildings: lacquered posts and plaster, dark tiled roofs, lit windows at night
    alb = vKind < 1.5 ? vec3(.20, .07, .045) : vKind < 2.5 ? vec3(.05, .055, .06) : vec3(.3, .25, .2);
    N = normalize(vN);
  } else {
    // forest: conifer blue-greens with lighter broadleaf patches and a touch of autumn
    vec3 conifer = mix(vec3(.016, .032, .022), vec3(.03, .05, .03), nF.r);
    vec3 broad = mix(vec3(.04, .06, .024), vec3(.075, .085, .035), nF.b);
    float decid = smoothstep(.5, .7, nM.g * .7 + nF.a * .3);
    vec3 forest = mix(conifer, broad, decid);
    forest = mix(forest, forest * vec3(1.9, 1.2, .6), smoothstep(.72, .86, nM.b) * decid * .6);
    forest *= mix(.55 + .9 * nC.b, .8 + .4 * nF.g, far);                  // crowns, lost with distance
    forest *= .7 + .6 * nG.r;                                              // gullies shade the slopes
    // rock where the slopes steepen near the crest, more on the far ridges
    vec3 rock = mix(vec3(.09, .088, .085), vec3(.19, .185, .175), nF.b) * (.75 + .5 * nG.g);
    float rockW = smoothstep(.62 - far * .3, .95 - far * .3, vV + (nM.r - .5) * .35 + (nG.g - .5) * .25);
    alb = mix(forest, rock, rockW);
    // snow caps on the far peaks, settled in the gullies, blown off the spurs
    float snow = smoothstep(snowLine - 18., snowLine + 18., y + (nF.g - .5) * 50. + (nG.r - .5) * 70.);
    snow *= smoothstep(-.1, .35, N.y + .2);
    alb = mix(alb, vec3(.72, .75, .8), snow);
  }
  float ndl = max(dot(N, uLightDir), 0.);
  vec3 col = alb * (uAmbient * (.72 + .28 * N.y) + uLightColor * ndl / 3.14159);

  // thin waterfalls on the near cliffs: a bright streak with falling texture and a mist puff at the foot
  if (li < 2 && vKind < .5) {
    vec4 F = li == 0 ? uFalls[0] : uFalls[1];
    float w = li == 0 ? 1.1 : 1.6;
    float wf = fall(u, F.x, w) + fall(u, F.y, w) + fall(u, F.z, w * .8) + fall(u, F.w, w * .8);
    float span = smoothstep(.12, .22, vV) * (1. - smoothstep(.62, .7, vV));
    float flow = texture2D(uNoise, vec2(u / 3., y / 9. + uTime * .35)).b;
    float steps = smoothstep(.25, .45, texture2D(uNoise, vec2(u / 40., y / 35.)).g);
    float water = wf * span * (.5 + .7 * flow) * (.35 + .65 * steps);
    float foot = (fall(u, F.x, w * 6.) + fall(u, F.y, w * 6.) + fall(u, F.z, w * 5.) + fall(u, F.w, w * 5.))
      * exp(-pow((vV - .14) / .05, 2.)) * .5;
    vec3 wc = uAmbient * 2. + uLightColor * .08;
    col = mix(col, wc, clamp(water * (1. - .6 * uNight) + foot * (.6 + .4 * flow), 0., .85));
  }

  // aerial perspective: haze grows with distance and weather fog, the sun warms it
  vec3 V = normalize(vWorld - cameraPosition);
  float sunF = pow(max(dot(V, uSunDir), 0.), 6.) * (1. - uNight);
  float fogAmt = clamp((uFogDensity - .003) * 190., 0., 1.);
  vec3 hazeC = mix(mix(uFogColor, uSkyHorizon, .4), uFogColor, fogAmt) + uSunColor * sunF * .05;
  float h = haze + (1. - haze) * fogAmt;
  // Fold light across spurs, fading into low cloud at the base.
  h += (.34 + .22 * nG.b) * (1. - smoothstep(.3, 1.1, vV)) * (1. - h);
  col *= .6 + .8 * nG.r + .36 * (nF.b - .5);
  // valley mist: banks lying low between the ridges with a soft, uneven top
  float mistTop = .3 + .22 * texture2D(uNoise, vec2(u / 380. + uTime * .0006, .37)).r + .12 * far;
  float mist = (1. - smoothstep(mistTop * .35, mistTop, vV)) * (.55 + .35 * nM.a);
  vec3 mistC = hazeC * (1.0 + .05 * (1. - uNight)) + uLightColor * .01 * (1. - uNight);
  h *= 1. - .45 * uNight;
  hazeC *= 1. - .35 * uNight;
  col = mix(col, hazeC, clamp(h, 0., 1.));
  col = mix(col, mistC * (1. - .3 * uNight), clamp(mist * (1. - .4 * uNight) * (1. - fogAmt * .5), 0., .75));
  if (vKind > 2.5) col += vec3(1., .55, .22) * .9 * uNight * step(.6, fract(y * .3));   // lamp-lit windows
  gl_FragColor = vec4(col, 1.);
  // scene fog, thinned: the ridges carry their own aerial perspective
  #if defined(USE_FOG) && defined(FOG_EXP2)
    float bTau = ssFogTau(vFogRay, fogDensity * .6);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, 1. - exp(-bTau * bTau));
  #endif
}`;

/* ---------------- buildings ---------------- */

/** Push a quad (a, b, c, d counter-clockwise seen from outside) with a flat normal. */
function quad(B, a, b, c, d, kind) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const inv = 1 / (Math.hypot(nx, ny, nz) || 1); nx *= inv; ny *= inv; nz *= inv;
  const base = B.pos.length / 3;
  for (const p of [a, b, c, d]) { B.pos.push(p[0], p[1], p[2]); B.nrm.push(nx, ny, nz); B.kind.push(kind); }
  B.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** Square box from y0 to y1, half width w (sides only). */
function box(B, w, y0, y1, kind) {
  const c = [[-w, -w], [-w, w], [w, w], [w, -w]];
  for (let i = 0; i < 4; i++) {
    const [x0, z0] = c[i], [x1, z1] = c[(i + 1) % 4];
    quad(B, [x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], kind);
  }
}

/** Hip roof with upturned eaves: from half width w0 at y0 (eave) up to w1 at y1. */
function roof(B, w0, w1, y0, y1, lift) {
  const c = [[-1, -1], [-1, 1], [1, 1], [1, -1]];
  for (let i = 0; i < 4; i++) {
    const [x0, z0] = c[i], [x1, z1] = c[(i + 1) % 4];
    // two bands: a flared lower eave, then the steeper upper slope
    const wm = w0 * 0.62 + w1 * 0.38, ym = y0 + (y1 - y0) * 0.35;
    quad(B, [x0 * w0, y0 + lift, z0 * w0], [x1 * w0, y0 + lift, z1 * w0], [x1 * wm, ym, z1 * wm], [x0 * wm, ym, z0 * wm], 2);
    quad(B, [x0 * wm, ym, z0 * wm], [x1 * wm, ym, z1 * wm], [x1 * w1, y1, z1 * w1], [x0 * w1, y1, z0 * w1], 2);
    // underside of the eave
    quad(B, [x1 * w0, y0 + lift, z1 * w0], [x0 * w0, y0 + lift, z0 * w0], [x0 * wm * 0.8, y0 - 0.3, z0 * wm * 0.8], [x1 * wm * 0.8, y0 - 0.3, z1 * wm * 0.8], 1);
  }
}

function makePagoda(B) {
  const tiers = 5;
  let y = 0, w = 3.6;
  box(B, w * 1.15, -3, 1.2, 1); // stone plinth
  y = 1.2;
  for (let t = 0; t < tiers; t++) {
    const h = t === 0 ? 4.2 : 3.1;
    box(B, w, y, y + h, t === 0 ? 3 : 1);
    roof(B, w * 1.75, w * 0.72, y + h, y + h + 1.5, 0.45);
    y += h + 1.1;
    w *= 0.84;
  }
  // spire
  box(B, 0.28, y, y + 6.5, 2);
  return y + 6.5;
}

function makeTemple(B) {
  box(B, 6.5, -3, 0.9, 1);
  box(B, 5.2, 0.9, 5.6, 3);
  roof(B, 8.6, 1.6, 5.6, 10.5, 0.8);
  return 10.5;
}

/* ---------------- build ---------------- */

export async function createBackdrop(ctx) {
  const { scene, env, boat } = ctx;
  const U = env.uniforms;
  const pos = [], nrm = [], aV = [], aL = [], aU = [], aK = [], idx = [];
  const falls = [[0, 0, 0, 0], [0, 0, 0, 0]];
  const snowLine = [];
  const ridgeTops = [];

  LAYERS_DEF.forEach((L, li) => {
    const SEG = L.seg * 2;
    const heights = new Float32Array(SEG + 1);
    let maxH = 0;
    for (let i = 0; i <= SEG; i++) {
      const th = (i / SEG) * Math.PI * 2;
      const cx = Math.cos(th) * L.freq + L.seed, cz = Math.sin(th) * L.freq - L.seed;
      const r = ridged(cx, cz, 5);
      const f = fbm(cx * 2.3 + 5, cz * 2.3, 3);
      const peaks = Math.pow(r, 1.6 + li * 0.18);
      const treeline = li < 2 ? (fbm(cx * 45, cz * 45, 2) - 0.5) * (li === 0 ? 5 : 3) : 0;
      heights[i] = (L.base + L.amp * (0.33 * f + 0.31 * peaks + 0.22 * fbm(cx * 9, cz * 9, 5)) + treeline) * (li < 2 ? .48 : .22);
      maxH = Math.max(maxH, heights[i]);
    }
    heights[SEG] = heights[0];
    snowLine.push(li < 2 ? 1e5 : L.base + (maxH - L.base) * (li === 2 ? 0.8 : 0.66));
    ridgeTops.push({ heights, maxH });

    // waterfalls on the two near ridges: steep, high places
    if (li < 2) {
      const cand = [];
      for (let i = 4; i < SEG - 4; i += 3) {
        const slope = Math.abs(heights[i + 3] - heights[i - 3]);
        cand.push({ i, score: heights[i] / maxH + slope / L.amp * 2 + hash11(i * 31 + li) * 0.5 });
      }
      cand.sort((a, b) => b.score - a.score);
      const picked = [];
      for (const c of cand) {
        if (picked.every((p) => Math.abs(p - c.i) > SEG / 9)) picked.push(c.i);
        if (picked.length === 4) break;
      }
      picked.forEach((i, k) => { falls[li][k] = (i / SEG) * Math.PI * 2 * L.R; });
    }

    const base = pos.length / 3;
    for (let i = 0; i <= SEG; i++) {
      const th = (i / SEG) * Math.PI * 2;
      const c = Math.cos(th), s = Math.sin(th);
      const h = heights[i];
      const ip = i === 0 ? SEG - 1 : i - 1, inx = i === SEG ? 1 : i + 1;
      const dh = (heights[inx] - heights[ip]) / (2 * (Math.PI * 2 / SEG) * L.R);
      // inward-facing, tilted up; tangent slope from dh
      let nx = -c + s * dh * 1.5, ny = 0.9, nz = -s - c * dh * 1.5;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv; ny *= inv; nz *= inv;
      for (let r = 0; r < ROWS_Y.length; r++) {
        const y = r === 0 ? ROWS_Y[0] : r === 1 ? 0 : h * ROWS_Y[r];
        // slight inward lean of the upper slopes for a mountain profile
        const rad = L.R * (1 + (r >= 2 ? (1 - ROWS_Y[r]) * 0.08 : 0.08));
        pos.push(c * rad, y, s * rad);
        nrm.push(nx, r < 2 ? 0.4 : ny, nz);
        aV.push(r < 2 ? 0 : ROWS_Y[r]);
        aL.push(li);
        aU.push(th * L.R);
        aK.push(0);
      }
    }
    const R = ROWS_Y.length;
    for (let i = 0; i < SEG; i++) {
      for (let r = 0; r < R - 1; r++) {
        const a = base + i * R + r, b = a + R, c2 = a + 1, d = b + 1;
        idx.push(a, b, c2, b, d, c2);
      }
    }
  });

  // landmarks: a pagoda ahead-left on the second ridge, a temple hall ahead-right on the first
  const placeBuilding = (maker, li, theta, scale) => {
    const L = LAYERS_DEF[li], top = ridgeTops[li];
    // snap to the highest point within ±4°
    let best = theta, bestH = -1;
    for (let k = -12; k <= 12; k++) {
      const th = theta + (k / 12) * 0.07;
      const i = Math.round((((th / (Math.PI * 2)) % 1 + 1) % 1) * (top.heights.length - 1));
      if (top.heights[i] > bestH) { bestH = top.heights[i]; best = th; }
    }
    const B = { pos: [], nrm: [], kind: [], idx: [] };
    maker(B);
    const rad = L.R * 1.0, cx = Math.cos(best) * rad, cz = Math.sin(best) * rad, y0 = bestH - 2.5;
    const yaw = -best + Math.PI / 4, cy = Math.cos(yaw), sy = Math.sin(yaw);
    const base = pos.length / 3;
    for (let i = 0; i < B.pos.length; i += 3) {
      const x = B.pos[i] * scale, y = B.pos[i + 1] * scale, z = B.pos[i + 2] * scale;
      pos.push(cx + x * cy - z * sy, y0 + y, cz + x * sy + z * cy);
      const nx = B.nrm[i], nz = B.nrm[i + 2];
      nrm.push(nx * cy - nz * sy, B.nrm[i + 1], nx * sy + nz * cy);
      aV.push(0.5); aL.push(li); aU.push(best * L.R); aK.push(B.kind[i / 3]);
    }
    for (const k of B.idx) idx.push(base + k);
  };
  placeBuilding(makePagoda, 1, -Math.PI / 2 - 0.55, 1.15);
  placeBuilding(makeTemple, 0, -Math.PI / 2 + 0.62, 1.0);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('aV', new THREE.Float32BufferAttribute(aV, 1));
  geo.setAttribute('aLayer', new THREE.Float32BufferAttribute(aL, 1));
  geo.setAttribute('aU', new THREE.Float32BufferAttribute(aU, 1));
  geo.setAttribute('aKind', new THREE.Float32BufferAttribute(aK, 1));
  geo.setIndex(idx);

  const mat = new THREE.ShaderMaterial({
    name: 'terrainBackdrop',
    vertexShader: VERT, fragmentShader: FRAG, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uHaze: { value: LAYERS_DEF.map((l) => l.haze) },
      uSnowLine: { value: snowLine },
      uFalls: { value: falls.map((f) => new THREE.Vector4(...f)) },
    }]),
    side: THREE.FrontSide,
  });
  Object.assign(mat.uniforms, {
    uNoise: U.uNoise, uLightDir: U.uLightDir, uLightColor: U.uLightColor, uSunDir: U.uSunDir, uSunColor: U.uSunColor,
    uAmbient: U.uAmbient, uFogColor: U.uFogColor, uSkyHorizon: U.uSkyHorizon, uFogDensity: U.uFogDensity, uNight: U.uNight,
    uRain: U.uRain, uTime: U.uTime, uWetness: U.uWetness,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'terrainBackdrop';
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.matrixAutoUpdate = false;
  scene.add(mesh);

  // A distant cylindrical relief layer behind the procedural foothills.
  const range = await new THREE.TextureLoader().loadAsync(import.meta.env.BASE_URL + 'textures/range.webp');
  range.colorSpace = THREE.SRGBColorSpace;
  range.wrapS = THREE.MirroredRepeatWrapping;
  const skyline = new THREE.Mesh(new THREE.CylinderGeometry(1980, 1980, 880, 128, 1, true), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { panorama: { value: range }, haze: U.uFogColor, density: U.uFogDensity, night: U.uNight, sun: U.uSunColor },
    vertexShader: `varying vec2 vUv;
      void main(){ vUv = vec2(uv.x * 4. + .55, uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: `varying vec2 vUv;
      uniform sampler2D panorama;
      uniform vec3 haze, sun;
      uniform float density, night;
      void main(){
        vec4 rock = texture2D(panorama,vUv);
        if(rock.a < .55) discard;
        vec3 light = mix(vec3(.76) + sun * .09,vec3(.04,.08,.16),night);
        float air = clamp(.13 + .78 * exp(-vUv.y * 4.) + (density - .003) * 105., .06, 1.);
        gl_FragColor = vec4(mix(rock.rgb * light, haze, air),1.);
      }`,
  }));
  scene.add(skyline);

  return {
    mesh,
    update() {
      mesh.position.set(boat.position.x, 0, boat.position.z);
      mesh.updateMatrix();
      skyline.position.set(boat.position.x, 352, boat.position.z);
    },
    dispose() { scene.remove(mesh, skyline); skyline.geometry.dispose(); skyline.material.dispose(); range.dispose(); geo.dispose(); mat.dispose(); },
  };
}
