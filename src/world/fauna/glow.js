// Additive light sprites (FX layer): halos, sparkles, fireflies, and the
// "catchable now" ring of light on the water. One draw call each.
import { fogUniforms, ADDITIVE_FOG } from './common.js';

const SPRITE_VERT = /* glsl */ `
attribute vec4 iPos;   // xyz world, w size (m)
attribute vec4 iCol;   // rgb linear HDR, a shape
varying vec2 vUv;
varying vec4 vCol;
#include <fog_pars_vertex>
void main() {
  vUv = position.xy * 2.0;
  vCol = iCol;
  vec4 mvPosition = viewMatrix * vec4(iPos.xyz, 1.0);
  // keep sprites from swelling into the lens
  float s = iPos.w * clamp(-mvPosition.z / 0.6, 0.0, 1.0);
  mvPosition.xy += position.xy * s;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const SPRITE_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec4 vCol;
#include <fog_pars_fragment>
void main() {
  float r2 = dot(vUv, vUv);
  float shape = vCol.a;
  float a;
  if (shape < 0.5) {
    a = exp(-r2 * 4.5);
  } else if (shape < 1.5) {
    float ax = abs(vUv.x), ay = abs(vUv.y);
    float rays = exp(-ax * 22.0) * exp(-ay * 3.2) + exp(-ay * 22.0) * exp(-ax * 3.2);
    a = exp(-r2 * 26.0) * 1.4 + rays * 0.55 + exp(-r2 * 6.0) * 0.12;
  } else {
    a = exp(-r2 * 38.0) * 1.6 + exp(-r2 * 5.0) * 0.2;
  }
  a *= 1.0 - smoothstep(0.75, 1.0, sqrt(r2));
  vec3 _addCol = vCol.rgb * a;
  gl_FragColor = vec4(_addCol, 1.0);
  #include <fog_fragment>
  ${ADDITIVE_FOG}
}`;

export const SHAPE = { GLOW: 0, SPARKLE: 1, FIREFLY: 2 };

export function createSpritePool(ctx, capacity) {
  const { THREE } = ctx;
  const geo = new THREE.PlaneGeometry(1, 1);
  const pos = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const col = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iPos', pos);
  geo.setAttribute('iCol', col);
  const mat = new THREE.ShaderMaterial({
    uniforms: fogUniforms(THREE),
    vertexShader: SPRITE_VERT, fragmentShader: SPRITE_FRAG,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, fog: true,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, capacity);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  mesh.name = 'fauna.sprites';
  ctx.coords.setLayer(mesh, ctx.LAYERS.FX);
  ctx.scene.add(mesh);
  const P = pos.array, C = col.array;
  let n = 0;
  return {
    mesh,
    begin() { n = 0; },
    push(x, y, z, size, r, g, b, shape) {
      if (n >= capacity) return;
      const i = n * 4;
      P[i] = x; P[i + 1] = y; P[i + 2] = z; P[i + 3] = size;
      C[i] = r; C[i + 1] = g; C[i + 2] = b; C[i + 3] = shape;
      n++;
    },
    end() {
      mesh.count = n;
      pos.clearUpdateRanges(); col.clearUpdateRanges();
      pos.addUpdateRange(0, n * 4); col.addUpdateRange(0, n * 4);
      pos.needsUpdate = true; col.needsUpdate = true;
    },
    dispose() { geo.dispose(); mat.dispose(); mesh.removeFromParent(); },
  };
}

const RING_VERT = /* glsl */ `
attribute vec4 iRing;  // xyz centre, w radius
attribute vec4 iRCol;  // rgb, a phase
varying vec2 vUv;
varying vec4 vCol;
#include <fog_pars_vertex>
void main() {
  vUv = position.xy * 2.0;
  vCol = iRCol;
  vec3 p = iRing.xyz + vec3(position.x, 0.0, position.y) * iRing.w * 2.0;
  vec4 mvPosition = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const RING_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec4 vCol;
#include <fog_pars_fragment>
void main() {
  float r = length(vUv);
  float ph = vCol.a;
  float r0 = 0.62 + 0.05 * sin(ph * 2.4);
  float ring = exp(-pow((r - r0) / 0.06, 2.0));
  float e = fract(ph * 0.35);
  float wave = exp(-pow((r - (0.3 + e * 0.65)) / 0.05, 2.0)) * (1.0 - e) * 0.55;
  float inner = exp(-r * r * 5.0) * 0.16;
  float a = (ring * (0.75 + 0.25 * sin(ph * 2.4)) + wave + inner) * (1.0 - smoothstep(0.9, 1.0, r));
  vec3 _addCol = vCol.rgb * a;
  gl_FragColor = vec4(_addCol, 1.0);
  #include <fog_fragment>
  ${ADDITIVE_FOG}
}`;

export function createRingPool(ctx, capacity) {
  const { THREE } = ctx;
  const geo = new THREE.PlaneGeometry(1, 1);
  const ring = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const col = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iRing', ring);
  geo.setAttribute('iRCol', col);
  const mat = new THREE.ShaderMaterial({
    uniforms: fogUniforms(THREE),
    vertexShader: RING_VERT, fragmentShader: RING_FRAG,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, fog: true,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, capacity);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = 9;
  mesh.name = 'fauna.reachRings';
  ctx.coords.setLayer(mesh, ctx.LAYERS.FX);
  ctx.scene.add(mesh);
  const R = ring.array, C = col.array;
  let n = 0;
  return {
    mesh,
    begin() { n = 0; },
    push(x, y, z, radius, r, g, b, phase) {
      if (n >= capacity) return;
      const i = n * 4;
      R[i] = x; R[i + 1] = y; R[i + 2] = z; R[i + 3] = radius;
      C[i] = r; C[i + 1] = g; C[i + 2] = b; C[i + 3] = phase;
      n++;
    },
    end() {
      mesh.count = n;
      ring.clearUpdateRanges(); col.clearUpdateRanges();
      ring.addUpdateRange(0, n * 4); col.addUpdateRange(0, n * 4);
      ring.needsUpdate = true; col.needsUpdate = true;
    },
    dispose() { geo.dispose(); mat.dispose(); mesh.removeFromParent(); },
  };
}
