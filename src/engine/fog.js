// Height-aware exponential fog for every material that uses three's fog chunks
// (all built-in materials, and ShaderMaterials with `fog: true` that include
// <fog_pars_vertex>/<fog_vertex>/<fog_pars_fragment>/<fog_fragment>).
// OWNED BY THE LEAD.
import { ShaderChunk } from 'three';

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
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif`;
  ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    // Mist pools over the water and thins with height (scale height ~45 m).
    float fogDist = length(vFogRay);
    float fogDy = vFogRay.y * 0.022;
    float fogH = abs(fogDy) > 1e-4 ? (1.0 - exp(-fogDy)) / fogDy : 1.0;
    float fogTau = fogDensity * fogDist * fogH * exp(-max(cameraPosition.y, 0.0) * 0.022);
    float fogFactor = 1.0 - exp(-fogTau * fogTau);
  #else
    float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, clamp(fogFactor, 0.0, 1.0));
#endif`;
}
