// One instanced billboard batch on the FX layer for every soft glow, shaft, mote and mist puff
// the river objects need. Premultiplied blending: glows write alpha 0 (pure additive), mist
// writes alpha (over). Fog fades sprites out instead of tinting them.
//
// Modes:
//   GLOW   camera-facing soft light (soft = extra hot core)
//   SHAFT  vertical camera-turning light column
//   MIST   soft noisy puff, alpha-over
//   MOTE   tiny bright dot with a faint halo
//   POOL   flat ellipse lying on the water (light pool); rot turns it about Y
//   REFL   flat light streak on the water running from the light towards the camera
//   BEAM   thin camera-facing thread of light from iPos to aux.xyz, pulses travelling along it
import * as THREE from 'three';

export const GLOW = 0, SHAFT = 1, MIST = 2, MOTE = 3, POOL = 4, REFL = 5, BEAM = 6;

const VERT = /* glsl */ `
attribute vec3 iPos;
attribute vec2 iSize;
attribute vec4 iColor;
attribute vec4 iMode;   // mode, rotation, seed, softness
attribute vec4 iAux;    // BEAM: end point xyz, pulse speed
varying vec2 vUv;
varying vec4 vColor;
varying vec4 vMode;
varying vec3 vW;
varying float vK;
#include <fog_pars_vertex>
void main(){
  vUv = position.xy;
  vColor = iColor;
  vMode = iMode;
  vK = 1.;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 wp;
  float m = iMode.x;
  if (m == 1.) {
    vec3 toCam = cameraPosition - iPos;
    vec3 ax = vec3(0., 1., 0.);
    vec3 r = normalize(cross(ax, toCam) + vec3(1e-5, 0., 0.));
    wp = iPos + r * position.x * iSize.x + ax * (position.y * .5 + .5) * iSize.y;
  } else if (m == 4.) {
    float c = cos(iMode.y), s = sin(iMode.y);
    vec2 q = vec2(c * position.x - s * position.y, s * position.x + c * position.y);
    wp = iPos + vec3(q.x * iSize.x, 0., q.y * iSize.y);
  } else if (m == 5.) {
    vec2 d = cameraPosition.xz - iPos.xz;
    d = d / max(length(d), 1e-3);
    vec2 pp = vec2(-d.y, d.x);
    float along = (position.y * .5 + .5) * 1.15 - .15;
    wp = iPos + vec3(d.x, 0., d.y) * along * iSize.y + vec3(pp.x, 0., pp.y) * position.x * iSize.x;
    vUv = vec2(position.x, along);
  } else if (m == 6.) {
    float t = position.y * .5 + .5;
    vec3 p = mix(iPos, iAux.xyz, t);
    vec3 ax = iAux.xyz - iPos;
    vec3 toCam = cameraPosition - p;
    vec3 sd = normalize(cross(ax, toCam) + vec3(0., 1e-5, 0.));
    float w = max(iSize.x, length(toCam) * .0016);
    vK = iSize.x / w;
    wp = p + sd * position.x * w;
    vUv = vec2(position.x, t);
  } else {
    float c = cos(iMode.y), s = sin(iMode.y);
    vec2 q = vec2(c * position.x - s * position.y, s * position.x + c * position.y);
    wp = iPos + right * q.x * iSize.x + up * q.y * iSize.y;
  }
  vW = wp;
  vec4 mvPosition = viewMatrix * vec4(wp, 1.);
  float dist = length(mvPosition.xyz);
  if (m == 4. || m == 5.) {
    // Flat on the water: nudge towards the eye so wave crests do not cut it.
    mvPosition.xyz *= max(.5, 1. - min(.12 + dist * .004, dist * .5) / dist);
  } else if (m != 1. && m != 6.) {
    // Pull camera-facing sprites towards the eye so they do not cut into the water or ground.
    mvPosition.xyz *= max(.05, 1. - min(max(iSize.x, iSize.y) * 1.05, dist * .7) / dist);
  }
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
uniform sampler2D uNoise;
uniform float uTime;
varying vec2 vUv;
varying vec4 vColor;
varying vec4 vMode;
varying vec3 vW;
varying float vK;
#include <fog_pars_fragment>
void main(){
  float r2 = dot(vUv, vUv);
  float a = 0.;
  float over = 0.;
  // Mode is an integer selector, even after varying interpolation.
  float m = floor(vMode.x + .5);
  if (m == 0.) {
    a = exp(-r2 * (3.2 + vMode.w * 6.)) * (1. - smoothstep(.75, 1., r2));
    a += .6 * exp(-r2 * 40.) * vMode.w;
  } else if (m == 1.) {
    float h = vUv.y * .5 + .5;
    float n = texture2D(uNoise, vec2(vUv.x * .18 + vMode.z, h * .25 - uTime * .03)).r;
    a = pow(max(0., 1. - abs(vUv.x)), 2.2) * smoothstep(0., .12, h) * pow(1. - h, 1.6) * (.55 + .9 * n);
  } else if (m == 2.) {
    vec2 p = vUv * .06 + vec2(vMode.z, vMode.z * 1.7) + vec2(uTime * .004, -uTime * .003);
    float n = texture2D(uNoise, p).r * .7 + texture2D(uNoise, p * 1.9 + .4).g * .3;
    a = pow(smoothstep(1., 0., sqrt(r2)), 1.6) * (.35 + .65 * smoothstep(.3, .7, n));
    over = 1.;
  } else if (m == 3.) {
    a = exp(-r2 * 14.) + .35 * exp(-r2 * 3.);
  } else if (m == 4.) {
    float n = texture2D(uNoise, vW.xz * .35 + vec2(uTime * .02, -uTime * .015)).r;
    a = exp(-r2 * 3.) * (1. - smoothstep(.7, 1., r2)) * (.45 + .9 * n);
  } else if (m == 5.) {
    float t = vUv.y;
    #ifdef STEADY_LIGHTS
      float dash = .38;
    #else
    // Ripples break the streak into shimmering dashes.
    float n = texture2D(uNoise, vec2(vW.x * .21 + vW.z * .07, vW.z * .21 - vW.x * .05) + vec2(0., uTime * .05)).r;
    float n2 = texture2D(uNoise, vW.xz * .9 + vec2(uTime * .11, -uTime * .07)).b;
    float dash = smoothstep(.35, .75, n * .7 + n2 * .5);
    #endif
    float wid = mix(.25, 1., smoothstep(-.15, .4, t));
    a = exp(-vUv.x * vUv.x / (wid * wid) * 3.) * smoothstep(-.15, 0., t) * pow(max(0., 1. - t), 1.4) * (.25 + 1.2 * dash);
  } else {
    float t = vUv.y;
    #ifdef STEADY_LIGHTS
      float pulse = .35;
    #else
    float pulse = pow(.5 + .5 * sin(t * vMode.w - uTime * 3. + vMode.z * 6.283), 3.);
    #endif
    a = exp(-vUv.x * vUv.x * 5.) * smoothstep(0., .1, t) * smoothstep(1., .9, t) * (.3 + .7 * pulse) * mix(1., vK, .6);
  }
  a *= vColor.a;
  // Soft fade where the quad dips towards / under the water (no hard cut at the surface).
  if (m != 1. && m != 4. && m != 5.) a *= smoothstep(-.02, .3, vW.y);
  if (a < .002) discard;
  vec3 col = vColor.rgb * a;
  gl_FragColor = vec4(col, a * over);
  #include <fog_fragment>
  #ifdef USE_FOG
    gl_FragColor = vec4(col, a * over) * (1. - fogFactor);
  #endif
}`;

export class SpriteBatch {
  constructor(ctx, capacity = 256) {
    const { THREE: T } = ctx;
    this.cap = capacity;
    const geo = new T.InstancedBufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.pos = new T.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(T.DynamicDrawUsage);
    this.size = new T.InstancedBufferAttribute(new Float32Array(capacity * 2), 2).setUsage(T.DynamicDrawUsage);
    this.color = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(T.DynamicDrawUsage);
    this.mode = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(T.DynamicDrawUsage);
    this.aux = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(T.DynamicDrawUsage);
    geo.setAttribute('iPos', this.pos);
    geo.setAttribute('iSize', this.size);
    geo.setAttribute('iColor', this.color);
    geo.setAttribute('iMode', this.mode);
    geo.setAttribute('iAux', this.aux);
    geo.instanceCount = 0;
    this.geo = geo;
    const u = ctx.env.uniforms;
    this.material = new T.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, fog: true,
      defines: ctx.quality.mobile ? { STEADY_LIGHTS: 1 } : {},
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
      transparent: true, depthWrite: false, depthTest: true,
      blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
      blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
    });
    this.material.uniforms.uNoise = u.uNoise;
    this.material.uniforms.uTime = u.uTime;
    this.mesh = new T.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    this.mesh.name = 'riverObjects.glow';
    ctx.coords.setLayer(this.mesh, ctx.LAYERS.FX);
    this.n = 0;
    this.auxUsed = 0;
    this.attrs = [this.pos, this.size, this.color, this.mode];
  }

  begin() { this.n = 0; }

  /** Add one sprite. Colour is linear radiance (premultiplied by intensity). */
  add(x, y, z, w, h, r, g, b, a, mode = GLOW, rot = 0, seed = 0, soft = 0) {
    if (this.n >= this.cap) return -1;
    const i = this.n++;
    const p = this.pos.array, s = this.size.array, c = this.color.array, m = this.mode.array;
    p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z;
    s[i * 2] = w; s[i * 2 + 1] = h;
    c[i * 4] = r; c[i * 4 + 1] = g; c[i * 4 + 2] = b; c[i * 4 + 3] = a;
    m[i * 4] = mode; m[i * 4 + 1] = rot; m[i * 4 + 2] = seed; m[i * 4 + 3] = soft;
    return i;
  }

  /**
   * A thread of light from A to B. `width` metres (never thinner than about a pixel),
   * `waves` pulses along the thread.
   */
  addBeam(ax, ay, az, bx, by, bz, width, r, g, b, a, seed = 0, waves = 6) {
    const i = this.add(ax, ay, az, width, 0, r, g, b, a, BEAM, 0, seed, waves);
    if (i < 0) return;
    const x = this.aux.array;
    x[i * 4] = bx; x[i * 4 + 1] = by; x[i * 4 + 2] = bz; x[i * 4 + 3] = 0;
    if (i + 1 > this.auxUsed) this.auxUsed = i + 1;
  }

  end() {
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    for (const a of this.attrs) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
    const x = this.aux;
    x.clearUpdateRanges();
    x.addUpdateRange(0, Math.min(this.n, this.auxUsed) * 4);
    x.needsUpdate = true;
    this.auxUsed = 0;
  }

  dispose() { this.geo.dispose(); this.material.dispose(); }
}
