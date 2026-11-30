// Height-aware exponential fog for every material that uses three's fog chunks
// (all built-in materials, and ShaderMaterials with `fog: true` that include
// <fog_pars_vertex>/<fog_vertex>/<fog_pars_fragment>/<fog_fragment>).
//
// Two layers share `fogDensity`:
//  - haze with a scale height of ~45 m that fills the valley,
//  - a thin ground mist (scale height ~4 m) lying on the water. Its strength is
//    derived from the density itself: it appears when the air is moist (dawn,
//    dusk, night, light rain: density 0.003..0.012) and gives way to the haze in
//    thick weather fog. No extra uniforms are needed, so every material gets it.
import { ShaderChunk } from 'three';

/** GLSL: optical depth along the fog ray (view-space ray rotated to world). Needs fogDensity, cameraPosition. */
export const FOG_TAU_GLSL = /* glsl */ `
float ssFogLayer(float dy, float camY, float k){
  float a = dy * k;
  float h = abs(a) > 1e-4 ? (1.0 - exp(-a)) / a : 1.0;
  return h * exp(-max(camY, 0.0) * k);
}
float ssFogTau(vec3 ray, float density){
  float dist = length(ray);
  float mistAmt = smoothstep(0.0027, 0.0042, density) * (1.0 - smoothstep(0.012, 0.03, density));
  // patchy wisps: varies with the world position of the end point
  vec3 wp = cameraPosition + ray;
  float wisp = 0.62 + 0.38 * sin(wp.x * 0.031 + sin(wp.z * 0.017) * 2.0) * sin(wp.z * 0.043 + sin(wp.x * 0.021) * 1.7);
  float tau = ssFogLayer(ray.y, cameraPosition.y, 0.022);
  tau += mistAmt * wisp * 1.2 * ssFogLayer(ray.y, cameraPosition.y, 0.26);
  return density * dist * tau;
}`;

let installed = false;
export function installFog() {
  if (installed) return;
  installed = true;
  ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogRay;
#endif`;
  ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogRay = transpose(mat3(viewMatrix)) * mvPosition.xyz;
#endif`;
  ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogRay;
  #ifdef FOG_EXP2
    uniform float fogDensity;
    ${FOG_TAU_GLSL}
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif`;
  ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogTau = ssFogTau(vFogRay, fogDensity);
    float fogFactor = 1.0 - exp(-fogTau * fogTau);
  #else
    float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, clamp(fogFactor, 0.0, 1.0));
#endif`;
}
