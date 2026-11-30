// Small onBeforeCompile helper shared by the river-object materials.
//
// Hooks (GLSL strings, all optional):
//   vPars    vertex declarations
//   vMain    after <begin_vertex> (has `transformed`, `objectNormal`; `batchingMatrix` when batched)
//   vWorld   after <project_vertex>
//   fPars    fragment declarations
//   fColor   after <color_fragment>      (diffuseColor)
//   fRough   after <roughnessmap_fragment> (roughnessFactor)
//   fNormal  after <normal_fragment_maps> (normal, view space)
//   fEmis    after <emissivemap_fragment> (totalEmissiveRadiance)
//   fOut     after <opaque_fragment>      (gl_FragColor)
export function patchMaterial(material, hooks, uniforms = {}, key = '') {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    let v = shader.vertexShader, f = shader.fragmentShader;
    if (hooks.vPars) v = v.replace('#include <common>', `#include <common>\n${hooks.vPars}`);
    if (hooks.vMain) v = v.replace('#include <begin_vertex>', `#include <begin_vertex>\n${hooks.vMain}`);
    if (hooks.vWorld) v = v.replace('#include <project_vertex>', `#include <project_vertex>\n${hooks.vWorld}`);
    if (hooks.fPars) f = f.replace('#include <common>', `#include <common>\n${hooks.fPars}`);
    if (hooks.fColor) f = f.replace('#include <color_fragment>', `#include <color_fragment>\n${hooks.fColor}`);
    if (hooks.fRough) f = f.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${hooks.fRough}`);
    if (hooks.fNormal) f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${hooks.fNormal}`);
    if (hooks.fEmis) f = f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${hooks.fEmis}`);
    if (hooks.fOut) f = f.replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${hooks.fOut}`);
    shader.vertexShader = v;
    shader.fragmentShader = f;
  };
  material.customProgramCacheKey = () => 'ro-' + key;
  return material;
}

/** World position of `transformed` inside vMain/vWorld, batching and instancing aware. */
export const WORLD_POS_GLSL = /* glsl */ `
  vec4 roW = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
    roW = batchingMatrix * roW;
  #endif
  #ifdef USE_INSTANCING
    roW = instanceMatrix * roW;
  #endif
  roW = modelMatrix * roW;
`;

/** Bump from a scalar height via screen derivatives (three's perturbNormalArb). */
export const BUMP_GLSL = /* glsl */ `
vec3 roBump(vec3 surfPos, vec3 surfNorm, float h, float faceDir){
  vec2 dH = vec2(dFdx(h), dFdy(h));
  vec3 sx = dFdx(surfPos), sy = dFdy(surfPos);
  vec3 r1 = cross(sy, surfNorm), r2 = cross(surfNorm, sx);
  float det = dot(sx, r1) * faceDir;
  vec3 g = sign(det) * (dH.x * r1 + dH.y * r2);
  return normalize(abs(det) * surfNorm - g);
}
float roTri(sampler2D t, vec3 p, vec3 n, float s){
  vec3 w = pow(abs(n), vec3(4.)); w /= (w.x + w.y + w.z + 1e-4);
  return texture2D(t, p.zy * s).b * w.x + texture2D(t, p.xz * s).b * w.y + texture2D(t, p.xy * s).b * w.z;
}
`;
