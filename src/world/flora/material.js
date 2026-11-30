// Flora materials: MeshStandardMaterial + onBeforeCompile for wind, foliage
// translucency, crown normals on cards, mip-aware alpha, wetness, night response
// and a mild palette tint. A matching depth material keeps shadows in sync with wind.
//
// Wind: every flora material samples the SAME travelling gust field (world XZ,
// GUST_SCALE / GUST_SPEED below), so a gust that bends the meadow also tosses the
// crowns, bamboo and reeds it passes. Per-material constants only set amplitudes
// and natural frequencies.
import * as THREE from 'three';

const GUST_SCALE = 0.014; // noise texture repeats per metre
const GUST_SPEED = 0.085; // texture units per second (about 6 m/s downwind)

export const WIND_GLSL = /* glsl */ `
uniform float uTime;
uniform vec4 uWind;
uniform sampler2D uNoise;
// 0..1 gust intensity at a world position (travels downwind)
float floraGust(vec2 xz) {
  vec2 gp = xz * ${GUST_SCALE} - uWind.xy * uTime * ${GUST_SPEED};
  float gn = textureLod(uNoise, gp, 0.0).r * 0.7 + textureLod(uNoise, gp * 2.7 + 0.37, 0.0).g * 0.3;
  return smoothstep(0.34, 0.76, gn);
}
`;

const VERT_PARS = /* glsl */ `
attribute vec4 aWind;
attribute float aTint;
${WIND_GLSL}
uniform vec4 uWindK;   // bend, branch, flutter, (unused)
uniform vec4 uWindF;   // bend freq, branch freq, flutter freq, (unused)
uniform vec2 uFade;
uniform vec4 uHull; // boat capsule segment in XZ: (ax, az, bx, bz)
varying float vLeaf;
varying float vGust;

float hullClear(vec2 p) {
  vec2 a = uHull.xy, ab = uHull.zw - uHull.xy;
  float h = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
  return smoothstep(1.0, 1.4, length(p - a - ab * h));
}

vec3 floraWind(vec3 pos, vec3 nrm, out float gustOut) {
#ifdef USE_INSTANCING
  mat4 im = instanceMatrix;
#else
  mat4 im = mat4(1.0);
#endif
  vec3 ipos = (modelMatrix * vec4(im[3].xyz, 1.0)).xyz;
  mat3 rm = mat3(im);
  vec3 wl = transpose(rm) * vec3(uWind.x, 0.0, uWind.y);
  wl = normalize(wl + vec3(1e-5));
  float strength = uWind.z, gust = uWind.w;
  float g = floraGust(ipos.xz);
  // calm air still breathes a little; gusts and stormy weather push hard
  float amt = strength * (0.45 + g * (0.7 + 1.3 * gust));
  gustOut = g * strength * (0.5 + gust);
  float ph = aWind.w + dot(ipos.xz, vec2(0.37, 0.21));
  vec3 d = vec3(0.0);
  // trunk / culm / stem: lean downwind plus a slow sway
  float sway = sin(uTime * uWindF.x + ph * 0.3) * 0.6 + sin(uTime * uWindF.x * 2.13 + ph) * 0.25;
  d += wl * aWind.x * uWindK.x * (amt + (0.1 + amt * 0.6) * sway);
  // boughs and hanging strands: lagging pendulum motion
  float bs = sin(uTime * uWindF.y + ph * 1.7) + 0.4 * sin(uTime * uWindF.y * 2.31 + ph * 3.1);
  vec3 side = vec3(-wl.z, 0.0, wl.x);
  d += (wl * (amt * 0.8 + bs * (0.15 + 0.55 * amt)) + side * bs * 0.25 * (0.2 + amt) + vec3(0.0, 0.3 * bs * (0.1 + amt), 0.0))
       * aWind.y * uWindK.y;
  // leaf flutter
  float fl = sin(uTime * uWindF.z * (0.8 + 0.4 * fract(aWind.w * 7.13)) + ph * 5.0 + dot(pos, vec3(2.1, 1.7, 2.9)));
  d += (nrm * 0.8 + wl * 0.4) * fl * aWind.z * uWindK.z * (0.25 + amt * 1.4);
  float hy = max(pos.y, 0.25);
  float dl = length(d.xz), dmax = 0.7 * hy + 0.4 * aWind.y;
  if (dl > dmax) d.xz *= dmax / dl;
  d.y -= dot(d.xz, d.xz) * 0.5 / hy;
  vec3 outp = pos + d;
#ifdef FLORA_HULL_V
  vec3 wpv = (modelMatrix * im * vec4(outp, 1.0)).xyz;
  float hc = hullClear(wpv.xz);
  outp.y -= (1.0 - hc) * 0.9 / max(length(rm[1]), 1e-3);
  outp.xz *= mix(0.6, 1.0, hc);
#endif
#ifdef FLORA_HULL_I
  outp *= hullClear(ipos.xz);
#endif
#ifdef FLORA_FADE
  float dist = distance(ipos.xz, cameraPosition.xz);
  float rank = fract(sin(dot(ipos.xz, vec2(12.9898, 78.233))) * 43758.5453);
  float lim = mix(uFade.x, uFade.y, rank * rank * 0.25 + rank * 0.75);
  outp *= 1.0 - smoothstep(lim * 0.82, lim, dist);
#endif
  return outp;
}
`;

const FRAG_PARS = /* glsl */ `
uniform vec3 uFloraTint;
uniform float uWetness;
uniform float uNight;
uniform float uTransmit;
uniform float uGustSheen;
uniform vec3 uNightK; // at full night: indirect diffuse, indirect specular, translucency multipliers
varying float vLeaf;
varying float vGust;
`;

/** Translucency + night response, shared with the impostor material. */
export const LIGHT_GLSL = /* glsl */ `
#if NUM_DIR_LIGHTS > 0
{
  // light passing through leaves and petals (directLight: the shadowed sun / moon)
  vec3 L = directLight.direction;
  vec3 V = geometryViewDir;
  float back = pow(saturate(dot(-V, L)), 4.0);
  float thru = saturate(dot(-geometryNormal, L));
  float t = (back * 0.9 + thru * 0.45) * vLeaf * uTransmit * mix(1.0, uNightK.z, uNight);
  reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3(1.0, 1.0, 0.8) * (t * RECIPROCAL_PI);
}
#endif
`;
export const NIGHT_GLSL = /* glsl */ `
reflectedLight.indirectDiffuse *= mix(1.0, uNightK.x, uNight);
reflectedLight.indirectSpecular *= mix(1.0, uNightK.y, uNight);
reflectedLight.directSpecular *= mix(1.0, uNightK.y, uNight);
`;

/**
 * @param {object} opt
 *  wind: {k:[bend,branch,flutter], f:[bendF,branchF,flutterF]}
 *  fade: [near, far] metres for density falloff (grass, flowers), or null
 *  transmit, roughness, gustSheen, alphaTest, bump, envMapIntensity,
 *  night: [indirectDiffuse, indirectSpecular, translucency] multipliers at full night
 *  hull: 'vertex' | 'instance'
 */
export function createFloraMaterial(ctx, atlas, shared, opt = {}) {
  const { env, quality } = ctx;
  const u = env.uniforms;
  const windK = new THREE.Vector4(...(opt.wind?.k ?? [0.012, 0.12, 0.05]), 0);
  const windF = new THREE.Vector4(...(opt.wind?.f ?? [0.7, 1.6, 7.0]), 0);
  const fade = new THREE.Vector2(...(opt.fade ?? [1e5, 1e5]));
  const uniforms = {
    uTime: u.uTime, uWind: u.uWind, uNoise: u.uNoise, uWetness: u.uWetness, uNight: u.uNight,
    uWindK: { value: windK }, uWindF: { value: windF }, uFade: { value: fade },
    uFloraTint: shared.tint, uHull: shared.hull, uTransmit: { value: opt.transmit ?? 1 }, uGustSheen: { value: opt.gustSheen ?? 0 },
    uNightK: { value: new THREE.Vector3(...(opt.night ?? [0.8, 0.6, 0.6])) },
  };
  const a2c = quality.msaa > 0;
  const mat = new THREE.MeshStandardMaterial({
    map: atlas, alphaTest: opt.alphaTest ?? 0.5, side: THREE.DoubleSide, vertexColors: true,
    roughness: opt.roughness ?? 0.72, metalness: 0, alphaToCoverage: a2c,
    bumpMap: opt.bump ? atlas : null, bumpScale: opt.bump ?? 0,
    envMapIntensity: opt.envMapIntensity ?? 0.8,
  });
  mat.name = opt.name ?? 'flora';
  const defines = opt.fade ? { FLORA_FADE: 1 } : {};
  if (opt.hull === 'vertex') defines.FLORA_HULL_V = 1;
  if (opt.hull === 'instance') defines.FLORA_HULL_I = 1;
  Object.assign(mat.defines ??= {}, defines);
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <color_vertex>', /* glsl */ `
        #include <color_vertex>
        #ifdef USE_INSTANCING_COLOR
          vColor.rgb = color.rgb * mix(vec3(1.0), instanceColor.rgb, aTint);
        #endif
        vLeaf = step(0.0001, aWind.z);`)
      .replace('#include <begin_vertex>', 'float fGust; vec3 transformed = floraWind(position, objectNormal, fGust); vGust = fGust;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('#include <map_fragment>', /* glsl */ `
        #include <map_fragment>
        {
          // keep cut-out coverage in the mips so far foliage does not thin away
          vec2 dd = fwidth(vMapUv) * ${atlas.image.width.toFixed(1)};
          float lod = log2(max(max(dd.x, dd.y), 1.0));
          diffuseColor.a = clamp(diffuseColor.a * (1.0 + lod * 0.32), 0.0, 1.0);
        }`)
      .replace('#include <color_fragment>', /* glsl */ `
        #include <color_fragment>
        diffuseColor.rgb *= uFloraTint;
        diffuseColor.rgb *= 1.0 + vGust * uGustSheen * (1.0 - uNight);
        diffuseColor.rgb *= 1.0 - 0.28 * uWetness;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, roughnessFactor * 0.45, uWetness);')
      .replace('#include <normal_fragment_begin>',
        THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', 'normal *= mix(faceDirection, 1.0, vLeaf);'))
      .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n' + LIGHT_GLSL)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + NIGHT_GLSL);
  };
  mat.customProgramCacheKey = () => 'flora2' + (opt.fade ? 'F' : '') + (opt.bump ? 'B' : '') + (opt.hull ?? '');

  const depth = new THREE.MeshDepthMaterial({ map: atlas, alphaTest: 0.5, side: THREE.DoubleSide });
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', 'float fGust; vec3 transformed = floraWind(position, normal, fGust);');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLeaf; varying float vGust;');
  };
  Object.assign(depth.defines ??= {}, defines);
  depth.customProgramCacheKey = () => 'floraDepth2' + (opt.fade ? 'F' : '') + (opt.hull ?? '');
  return { mat, depth, uniforms };
}
