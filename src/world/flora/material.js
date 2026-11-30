// Flora materials: MeshStandardMaterial + onBeforeCompile for wind, foliage
// translucency, crown normals on cards, mip-aware alpha, wetness and a mild
// time-of-day tint. A matching depth material keeps shadows in sync with wind.
import * as THREE from 'three';

const VERT_PARS = /* glsl */ `
attribute vec4 aWind;
attribute float aTint;
uniform float uTime;
uniform vec4 uWind;
uniform sampler2D uNoise;
uniform vec4 uWindK;   // bend, branch, flutter, gust spatial scale
uniform vec4 uWindF;   // bend freq, branch freq, flutter freq, gust speed
uniform vec2 uFade;
uniform vec4 uHull; // boat capsule segment in XZ: (ax, az, bx, bz)
varying float vLeaf;

// 0 inside the hull capsule (radius 1 m), 1 beyond 1.4 m.
float hullClear(vec2 p) {
  vec2 a = uHull.xy, ab = uHull.zw - uHull.xy;
  float h = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
  return smoothstep(1.0, 1.4, length(p - a - ab * h));
}
varying float vGust;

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
  // travelling gust field: bright waves running across meadows and crowns
  vec2 gp = ipos.xz * uWindK.w - uWind.xy * uTime * uWindF.w;
  float gn = textureLod(uNoise, gp, 0.0).r * 0.7 + textureLod(uNoise, gp * 2.7 + 0.37, 0.0).g * 0.3;
  float g = smoothstep(0.32, 0.78, gn);
  float amt = strength * (0.5 + g * (0.6 + 1.1 * gust));
  gustOut = g * strength * (0.5 + gust);
  float ph = aWind.w + dot(ipos.xz, vec2(0.37, 0.21));
  vec3 d = vec3(0.0);
  // trunk / stem: steady lean downwind plus a slow sway (never popping: all smooth in time)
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
  // keep length roughly constant for stems that bend
  float hy = max(pos.y, 0.25);
  float dl = length(d.xz), dmax = 0.7 * hy + 0.4 * aWind.y;
  if (dl > dmax) d.xz *= dmax / dl;
  d.y -= dot(d.xz, d.xz) * 0.5 / hy;
  vec3 outp = pos + d;
#ifdef FLORA_HULL_V
  // floating pads under the boat sink away below the hull, vertex by vertex
  vec3 wpv = (modelMatrix * im * vec4(outp, 1.0)).xyz;
  float hc = hullClear(wpv.xz);
  outp.y -= (1.0 - hc) * 0.9 / max(length(rm[1]), 1e-3);
  outp.xz *= mix(0.6, 1.0, hc);
#endif
#ifdef FLORA_HULL_I
  // reeds whose root is inside the hull capsule shrink away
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
uniform float uTransmit;
uniform float uGustSheen;
varying float vLeaf;
varying float vGust;
`;

/**
 * @param {object} opt
 *  wind: {k:[bend,branch,flutter,gustScale], f:[bendF,branchF,flutterF,gustSpeed]}
 *  fade: [near, far] metres for density falloff (grass, flowers), or null
 *  transmit: translucency strength, roughness, gustSheen, alphaTest
 */
export function createFloraMaterial(ctx, atlas, shared, opt = {}) {
  const { env, quality } = ctx;
  const u = env.uniforms;
  const windK = new THREE.Vector4(...(opt.wind?.k ?? [0.012, 0.12, 0.05, 0.012]));
  const windF = new THREE.Vector4(...(opt.wind?.f ?? [0.7, 1.6, 7.0, 0.06]));
  const fade = new THREE.Vector2(...(opt.fade ?? [1e5, 1e5]));
  const uniforms = {
    uTime: u.uTime, uWind: u.uWind, uNoise: u.uNoise, uWetness: u.uWetness,
    uWindK: { value: windK }, uWindF: { value: windF }, uFade: { value: fade },
    uFloraTint: shared.tint, uHull: shared.hull, uTransmit: { value: opt.transmit ?? 1 }, uGustSheen: { value: opt.gustSheen ?? 0 },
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
        diffuseColor.rgb *= 1.0 + vGust * uGustSheen;
        diffuseColor.rgb *= 1.0 - 0.28 * uWetness;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, roughnessFactor * 0.45, uWetness);')
      .replace('#include <normal_fragment_begin>',
        THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', 'normal *= mix(faceDirection, 1.0, vLeaf);'))
      .replace('#include <lights_fragment_begin>', /* glsl */ `
        #include <lights_fragment_begin>
        #if NUM_DIR_LIGHTS > 0
        {
          // Foliage translucency: light passing through leaves and petals. directLight is the
          // (shadowed) sun/moon from the loop above; interior leaves stay dark through the shadow.
          vec3 L = directLight.direction;
          vec3 V = geometryViewDir;
          float back = pow(saturate(dot(-V, L)), 4.0);
          float thru = saturate(dot(-geometryNormal, L));
          float t = (back * 0.9 + thru * 0.45) * vLeaf * uTransmit;
          reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3(1.0, 1.0, 0.8) * (t * RECIPROCAL_PI);
        }
        #endif`);
  };
  mat.customProgramCacheKey = () => 'flora' + (opt.fade ? 'F' : '') + (opt.bump ? 'B' : '') + (opt.hull ?? '');

  const depth = new THREE.MeshDepthMaterial({ map: atlas, alphaTest: 0.5, side: THREE.DoubleSide });
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', 'float fGust; vec3 transformed = floraWind(position, normal, fGust);');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLeaf; varying float vGust;');
  };
  Object.assign(depth.defines ??= {}, defines);
  depth.customProgramCacheKey = () => 'floraDepth' + (opt.fade ? 'F' : '') + (opt.hull ?? '');
  return { mat, depth, uniforms };
}
