// Interactive ripple simulation (height field wave equation on the GPU).
// OWNED BY THE LEAD. Use it through `ctx.water.addRipple(...)`.
//
// The grid is co-moving with the river current: its world origin drifts
// downstream at the flow velocity and is re-centred on the focus point in whole
// texels, so waves are never resampled (no numerical blur). A rock that stands
// still in the world therefore draws a V wake by itself.
//
// Texture channels: R = height (m, small), G = vertical velocity, B = foam 0..1.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const MAX_SPLATS = 24;

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

const FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tPrev;
uniform vec2 uShift;      // previous-frame uv = vUv + uShift (window re-centre)
uniform vec2 uTexel;
uniform vec4 uSplats[${MAX_SPLATS}];   // xy = uv centre, z = radius in uv, w = height impulse (m)
uniform float uFoam[${MAX_SPLATS}];
uniform int uCount;
uniform float uRain, uStep, uExtent, uDamp, uFoamDecay;
uniform vec2 uSimOrigin;  // sim-space metres at uv (.5,.5)
float hash(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec4 prev(vec2 uv){
  vec2 e = step(vec2(0.), uv) * step(uv, vec2(1.));
  return texture2D(tPrev, uv) * e.x * e.y;
}
void main(){
  vec2 uv = vUv + uShift;
  vec4 s = prev(uv);
  float avg = (prev(uv + vec2(uTexel.x, 0.)).r + prev(uv - vec2(uTexel.x, 0.)).r
             + prev(uv + vec2(0., uTexel.y)).r + prev(uv - vec2(0., uTexel.y)).r) * .25;
  float h = s.r, v = s.g, foam = s.b;
  v += (avg - h) * .52;
  v *= uDamp;
  h += v;
  foam = foam * uFoamDecay + clamp(abs(v) * 14. - .05, 0., .05);
  for (int i = 0; i < ${MAX_SPLATS}; i++) {
    if (i >= uCount) break;
    vec2 d = (vUv - uSplats[i].xy) / uSplats[i].z;
    float g = exp(-dot(d, d));
    h += uSplats[i].w * g;
    foam = max(foam, uFoam[i] * g);
  }
  if (uRain > .001) {
    // One candidate drop per 0.5 m cell and step; sim-space keeps it stable.
    vec2 p = uSimOrigin + (vUv - .5) * uExtent;
    vec2 cell = floor(p / .5);
    float r = hash(vec3(cell, uStep));
    if (r < uRain * .02) {
      vec2 c = (cell + .2 + .6 * vec2(hash(vec3(cell, uStep + 7.)), hash(vec3(cell, uStep + 13.)))) * .5;
      vec2 d = (p - c) / .055;
      h -= .012 * exp(-dot(d, d));
    }
  }
  // Open boundary: bleed energy out near the rim.
  vec2 rim = smoothstep(vec2(0.), vec2(.05), vUv) * smoothstep(vec2(0.), vec2(.05), 1. - vUv);
  float k = rim.x * rim.y;
  gl_FragColor = vec4(h * mix(.9, 1., k), v * mix(.9, 1., k), clamp(foam, 0., 1.) * k, 1.);
}`;

export function createRipples(renderer, { size = 512, extent = 46 } = {}) {
  const opts = {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping,
  };
  let a = new THREE.WebGLRenderTarget(size, size, opts);
  let b = new THREE.WebGLRenderTarget(size, size, opts);
  const texel = extent / size;

  const uniforms = {
    tPrev: { value: null }, uShift: { value: new THREE.Vector2() }, uTexel: { value: new THREE.Vector2(1 / size, 1 / size) },
    uSplats: { value: Array.from({ length: MAX_SPLATS }, () => new THREE.Vector4()) },
    uFoam: { value: new Float32Array(MAX_SPLATS) }, uCount: { value: 0 },
    uRain: { value: 0 }, uStep: { value: 0 }, uExtent: { value: extent }, uDamp: { value: 0.988 }, uFoamDecay: { value: 0.992 },
    uSimOrigin: { value: new THREE.Vector2() },
  };
  const quad = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false, toneMapped: false,
  }));

  // sim-space = world - flowOffset
  const flowOffset = new THREE.Vector2();
  const simCentre = new THREE.Vector2();
  const prevSimCentre = new THREE.Vector2();
  let first = true, acc = 0, stepIndex = 0;
  const queue = []; // {x, z, r, h, foam} in world space

  const ripples = {
    extent, size, texel,
    /** World-space XZ of the window centre; valid after step(). */
    origin: new THREE.Vector2(),
    get texture() { return a.texture; },
    /**
     * Queue a disturbance at a world position. Applied on the next sim step
     * only: call every frame for a continuous source.
     * @param radius  metres (gaussian sigma-ish), keep >= 2 texels (~0.2 m)
     * @param height  metres added to the surface (+ up / - down), ~0.005..0.05
     * @param foam    0..1 foam painted at the same spot
     */
    add(x, z, radius, height, foam = 0) {
      if (queue.length >= MAX_SPLATS * 3) return;
      queue.push({ x, z, r: Math.max(radius, texel * 2), h: height, foam });
    },
    clear() { first = true; queue.length = 0; },
    /**
     * @param dt     water-time delta (already slowed during stillness)
     * @param focus  world XZ the window should be centred on (THREE.Vector2-like {x, y})
     * @param flow   world flow velocity {x, y} in m/s
     */
    step(dt, focus, flow, rain) {
      flowOffset.x += flow.x * dt; flowOffset.y += flow.y * dt;
      simCentre.set(
        Math.round((focus.x - flowOffset.x) / texel) * texel,
        Math.round((focus.y - flowOffset.y) / texel) * texel);
      if (first) {
        prevSimCentre.copy(simCentre);
        const old = renderer.getRenderTarget();
        for (const rt of [a, b]) { renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); }
        renderer.setRenderTarget(old);
        first = false;
      }
      ripples.origin.set(simCentre.x + flowOffset.x, simCentre.y + flowOffset.y);
      acc = Math.min(acc + dt, 2.5 / 60);
      let steps = 0;
      while (acc >= 1 / 60 && steps < 2) {
        acc -= 1 / 60; steps++;
        const n = Math.min(queue.length, MAX_SPLATS);
        for (let i = 0; i < n; i++) {
          const s = queue[i];
          uniforms.uSplats.value[i].set(
            (s.x - ripples.origin.x) / extent + 0.5, (s.z - ripples.origin.y) / extent + 0.5, s.r / extent, s.h);
          uniforms.uFoam.value[i] = s.foam;
        }
        queue.splice(0, n);
        uniforms.uCount.value = n;
        uniforms.uShift.value.set((simCentre.x - prevSimCentre.x) / extent, (simCentre.y - prevSimCentre.y) / extent);
        prevSimCentre.copy(simCentre);
        uniforms.uSimOrigin.value.copy(simCentre);
        uniforms.uRain.value = rain;
        uniforms.uStep.value = stepIndex++ % 4096;
        uniforms.tPrev.value = a.texture;
        const old = renderer.getRenderTarget();
        renderer.setRenderTarget(b);
        quad.render(renderer);
        renderer.setRenderTarget(old);
        const t = a; a = b; b = t;
      }
      // Sources queued on frames without a step would pile up: keep only fresh ones.
      if (steps === 0 && queue.length > MAX_SPLATS) queue.splice(0, queue.length - MAX_SPLATS);
    },
    dispose() { a.dispose(); b.dispose(); quad.dispose(); },
  };
  return ripples;
}
