// Boat materials. Every material is patched to know the boat-local position,
// so waterline darkening, rain wetness, damage cracks and the spirit dissolve
// are computed in boat space regardless of the boat's pose.
import * as THREE from 'three';

/** Shared uniforms for all boat materials (same objects everywhere). */
export function createBoatUniforms(ctx) {
  const U = ctx.env.uniforms;
  return {
    uNoise: U.uNoise, uTime: U.uTime, uWetness: U.uWetness,
    uBoatInv: { value: new THREE.Matrix4() },
    uSpirit: { value: 0 },
    uDamage: { value: 0 },
    uDamageSide: { value: 1 },
    uShield: { value: 0 },
    uHoleA: { value: new THREE.Vector4(9, 9, 9, 9) }, uHoleB: { value: new THREE.Vector4(9, 9, 9, 9) },
  };
}

const VERT_HEAD = /* glsl */`
uniform mat4 uBoatInv;
attribute vec3 aWood;
varying vec3 vWood; varying vec3 vBL; varying vec3 vBN;
`;
const VERT_BODY = /* glsl */`
{
  #ifdef USE_INSTANCING
    mat4 bm = uBoatInv * modelMatrix * instanceMatrix;
  #else
    mat4 bm = uBoatInv * modelMatrix;
  #endif
  vBL = (bm * vec4(transformed, 1.0)).xyz;
  vBN = normalize(mat3(bm) * objectNormal);
  vWood = aWood;
}
`;

const FRAG_HEAD = /* glsl */`
uniform sampler2D uNoise; uniform float uTime, uWetness, uSpirit, uDamage, uDamageSide, uShield; uniform vec4 uHoleA, uHoleB;
varying vec3 vWood; varying vec3 vBL; varying vec3 vBN;
float bWet, bSub, bGhost, bVg;
`;

// Spirit dissolve: dithered discard in boat space; the edge glows pale.
const SPIRIT = /* glsl */`
  bGhost = 0.0;
  if (uSpirit > 0.001) {
    float gn = texture2D(uNoise, vBL.xz * 0.45 + vBL.y * 0.3).r * 0.75 + texture2D(uNoise, gl_FragCoord.xy / 256.0).b * 0.25;
    float thr = uSpirit * 1.3 - 0.2 + (vBL.y - 0.2) * 0.25;
    if (gn < thr) discard;
    bGhost = smoothstep(thr + 0.07, thr, gn);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.56, 0.64) * (0.5 + 0.8 * dot(diffuseColor.rgb, vec3(0.6))), smoothstep(0.0, 0.55, uSpirit) * 0.85);
  }
`;

const WOOD_COLOR = /* glsl */`
  {
    vec3 lp = vBL; vec3 ln = normalize(vBN);
    float ext = vWood.x;
    diffuseColor.rgb *= vWood.y * vWood.z;
    vec4 nz = texture2D(uNoise, lp.xz * 0.33 + vec2(lp.y * 0.21, 0.0));
    vec4 nz2 = texture2D(uNoise, vec2(lp.z * 1.3 + lp.x * 0.7, lp.y * 4.0));
    float up = clamp(ln.y, 0.0, 1.0);
    // sun-bleached, silvering upward faces (rail cap, thwart tops, stem head)
    float bleach = smoothstep(0.55, 0.97, up) * (0.55 + 0.45 * nz.r) * 0.2 * (1.0 - ext * 0.5);
    float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lum) * vec3(1.18, 1.12, 1.02) + vec3(0.03, 0.026, 0.02), bleach);
    // Sun-silvered fibres on exposed boards; the recessed floor and the
    // undersides of the thwarts get very little skylight.
    vec2 fibreUV = vec2(lp.x + lp.z, lp.y * 9. + lp.x * up * 6.);
    float fibre = texture2D(uNoise, fibreUV * .51).g;
    float wear = smoothstep(.32,.76, fibre * .52 + nz2.b * .48);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lum) * vec3(1.21,1.16,1.07), .26 + .56 * wear);
    diffuseColor.rgb *= (.68 + .55 * wear) * mix(.65,1.06,smoothstep(-.02,.49,lp.y));
    diffuseColor.rgb *= 1. - .21 * (1. - ext) * (1. - up);
    // darker oiled / handled patches
    diffuseColor.rgb *= 1.0 - 0.16 * smoothstep(0.5, 0.78, nz.g);
    // waterline: wet dark below, green trace, tide mark
    float wl = lp.y + (nz2.r - 0.5) * 0.035;
    bSub = ext * (1.0 - smoothstep(-0.015, 0.06, wl));
    float algae = ext * smoothstep(-0.14, -0.03, wl) * (1.0 - smoothstep(-0.01, 0.05, wl));
    float tide = ext * smoothstep(0.014, 0.0, abs(wl - 0.085)) * (0.45 + 0.55 * nz2.g);
    diffuseColor.rgb *= 1.0 - 0.5 * bSub;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.075, 0.025), algae * 0.5 * (0.4 + nz.b));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.28, 0.23), tide * 0.32);
    // rain
    bWet = uWetness * (0.6 + 0.4 * up);
    diffuseColor.rgb *= 1.0 - 0.4 * bWet;
    // impact damage: cracks on the struck side amidships
    if (uDamage > 0.001) {
      float side = step(0.0, lp.x * uDamageSide);
      float region = side * smoothstep(0.9, 0.4, abs(lp.z - 0.1)) * smoothstep(0.38, 0.2, abs(lp.y - 0.1));
      float cr = texture2D(uNoise, vec2(lp.z * 0.16 + lp.y * 0.05, lp.y * 5.5 + texture2D(uNoise, lp.zy * 2.0).r * 0.25)).a;
      float crack = smoothstep(0.9, 0.97, cr) * region * uDamage * step(0.5, ext);
      diffuseColor.rgb *= 1.0 - 0.85 * crack;
      // dark gaps where planks sprang off
      float jag = (texture2D(uNoise, lp.zy * 3.0).r - 0.5) * 0.02;
      vec2 hz = vec2(lp.z + jag, lp.y);
      float hA = step(uHoleA.x, hz.x) * step(hz.x, uHoleA.y) * step(uHoleA.z, hz.y) * step(hz.y, uHoleA.w);
      float hB = step(uHoleB.x, hz.x) * step(hz.x, uHoleB.y) * step(uHoleB.z, hz.y) * step(hz.y, uHoleB.w);
      float hole = max(hA, hB) * side * step(0.9, ext) * step(0.5, uDamage);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.015, 0.012, 0.01), hole);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.78, 0.72, 0.66), region * uDamage * 0.35);
    }
  }
`;

const GENERIC_COLOR = /* glsl */`
  {
    float up = clamp(normalize(vBN).y, 0.0, 1.0);
    bWet = uWetness * (0.5 + 0.5 * up);
    bSub = 1.0 - smoothstep(-0.02, 0.04, vBL.y);
    diffuseColor.rgb *= 1.0 - 0.35 * max(bWet, bSub * 0.8);
  }
`;

const COPPER_COLOR = /* glsl */`
  {
    vec3 lp = vBL;
    float n = texture2D(uNoise, lp.xz * 2.7 + vec2(lp.y * 3.1)).r;
    float n2 = texture2D(uNoise, lp.zy * 9.0).b;
    bVg = smoothstep(0.58, 0.85, n * 0.8 + n2 * 0.35 + (1.0 - abs(normalize(vBN).y)) * 0.1);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.09, 0.2, 0.15), bVg * 0.55);
    diffuseColor.rgb *= 0.85 + 0.3 * n2;
    bWet = uWetness; bSub = 0.0;
  }
`;

/**
 * Patch a material. kind: 'wood' | 'copper' | 'generic'.
 */
export function patch(mat, BU, kind) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = BU.uNoise; sh.uniforms.uTime = BU.uTime; sh.uniforms.uWetness = BU.uWetness;
    sh.uniforms.uBoatInv = BU.uBoatInv; sh.uniforms.uSpirit = BU.uSpirit; sh.uniforms.uDamage = BU.uDamage;
    sh.uniforms.uDamageSide = BU.uDamageSide; sh.uniforms.uShield = BU.uShield; sh.uniforms.uHoleA = BU.uHoleA; sh.uniforms.uHoleB = BU.uHoleB;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_HEAD)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_BODY);
    const color = kind === 'wood' ? WOOD_COLOR : kind === 'copper' ? COPPER_COLOR : GENERIC_COLOR;
    let f = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_HEAD)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + color + SPIRIT)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.2, clamp(max(bSub * 0.85, bWet * 0.7), 0.0, 1.0));
        ${kind === 'copper' ? 'roughnessFactor = mix(roughnessFactor, 0.85, bVg);' : ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(0.55, 0.75, 1.0) * (bGhost * 0.7 + uSpirit * 0.05);`);
    if (kind === 'copper') {
      f = f.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor *= 1.0 - bVg * 0.9;');
    }
    sh.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => 'ssboat-' + kind;
  return mat;
}

export function createMaterials(ctx, BU, tex) {
  const wood = patch(new THREE.MeshPhysicalMaterial({
    name: 'boatWood',
    map: tex.wood.map, normalMap: tex.wood.normalMap, roughnessMap: tex.wood.roughnessMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 1, metalness: 0,
    clearcoat: 0.12, clearcoatRoughness: 0.5,
    sheen: 0.3, sheenRoughness: 0.65, sheenColor: new THREE.Color(0.32, 0.22, 0.14),
    specularIntensity: 0.6,
  }), BU, 'wood');

  const copper = patch(new THREE.MeshPhysicalMaterial({
    name: 'boatCopper', color: new THREE.Color(0.5, 0.28, 0.18), metalness: 0.85, roughness: 0.56,
  }), BU, 'copper');

  const rope = patch(new THREE.MeshStandardMaterial({
    name: 'boatRope', map: tex.rope.map, normalMap: tex.rope.normalMap, normalScale: new THREE.Vector2(1.4, 1.4),
    roughness: 0.92, metalness: 0,
  }), BU, 'generic');

  const fabric = patch(new THREE.MeshPhysicalMaterial({
    name: 'boatFabric', map: tex.fabric.map, normalMap: tex.fabric.normalMap, normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.85, metalness: 0, sheen: 0.6, sheenRoughness: 0.6, sheenColor: new THREE.Color(0.25, 0.25, 0.3),
    side: THREE.DoubleSide,
  }), BU, 'generic');

  const paper = patch(new THREE.MeshStandardMaterial({
    name: 'boatPaper', map: tex.paper.map, emissiveMap: tex.paper.emissiveMap,
    emissive: new THREE.Color(1.0, 0.52, 0.2), emissiveIntensity: 0, roughness: 0.8, metalness: 0,
  }), BU, 'generic');

  const netMat = patch(new THREE.MeshStandardMaterial({
    name: 'boatNet', map: tex.net, alphaHash: !ctx.quality.mobile,
    transparent: ctx.quality.mobile, depthWrite: !ctx.quality.mobile, side: THREE.DoubleSide, roughness: 0.9,
    emissive: new THREE.Color(1.0, 0.85, 0.5), emissiveIntensity: 0,
    alphaToCoverage: !ctx.quality.mobile && ctx.quality.level >= 2,
  }), BU, 'generic');

  return { wood, copper, rope, fabric, paper, net: netMat };
}
