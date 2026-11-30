// One instanced billboard batch on the FX layer for every soft glow, shaft, mote and mist puff
// the river objects need. Premultiplied blending: glows write alpha 0 (pure additive), mist
// writes alpha (over). Fog fades sprites out instead of tinting them.
import * as THREE from 'three';

export const GLOW = 0, SHAFT = 1, MIST = 2, MOTE = 3;

const VERT = /* glsl */ `
attribute vec3 iPos;
attribute vec2 iSize;
attribute vec4 iColor;
attribute vec4 iMode;   // mode, rotation, seed, softness
varying vec2 vUv;
varying vec4 vColor;
varying vec4 vMode;
varying float vWY;
#include <fog_pars_vertex>
void main(){
  vUv = position.xy;
  vColor = iColor;
  vMode = iMode;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 wp;
  if (iMode.x == 1.) {
    vec3 toCam = cameraPosition - iPos;
    vec3 ax = vec3(0., 1., 0.);
    vec3 r = normalize(cross(ax, toCam) + vec3(1e-5, 0., 0.));
    wp = iPos + r * position.x * iSize.x + ax * (position.y * .5 + .5) * iSize.y;
  } else {
    float c = cos(iMode.y), s = sin(iMode.y);
    vec2 q = vec2(c * position.x - s * position.y, s * position.x + c * position.y);
    wp = iPos + right * q.x * iSize.x + up * q.y * iSize.y;
  }
  vWY = wp.y;
  vec4 mvPosition = viewMatrix * vec4(wp, 1.);
  // Pull camera-facing sprites towards the eye so they do not cut into the water or ground.
  if (iMode.x != 1.) {
    float dist = length(mvPosition.xyz);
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
varying float vWY;
#include <fog_pars_fragment>
void main(){
  float r2 = dot(vUv, vUv);
  float a = 0.;
  float over = 0.;
  if (vMode.x == 0.) {
    a = exp(-r2 * (3.2 + vMode.w * 6.)) * (1. - smoothstep(.75, 1., r2));
    a += .6 * exp(-r2 * 40.) * vMode.w;
  } else if (vMode.x == 1.) {
    float h = vUv.y * .5 + .5;
    float n = texture2D(uNoise, vec2(vUv.x * .18 + vMode.z, h * .25 - uTime * .03)).r;
    a = pow(max(0., 1. - abs(vUv.x)), 2.2) * smoothstep(0., .12, h) * pow(1. - h, 1.6) * (.55 + .9 * n);
  } else if (vMode.x == 2.) {
    vec2 p = vUv * .06 + vec2(vMode.z, vMode.z * 1.7) + vec2(uTime * .004, -uTime * .003);
    float n = texture2D(uNoise, p).r * .7 + texture2D(uNoise, p * 1.9 + .4).g * .3;
    a = pow(smoothstep(1., 0., sqrt(r2)), 1.6) * (.35 + .65 * smoothstep(.3, .7, n));
    over = 1.;
  } else {
    a = exp(-r2 * 14.) + .35 * exp(-r2 * 3.);
  }
  a *= vColor.a;
  // Soft fade where the quad dips towards / under the water (no hard cut at the surface).
  if (vMode.x != 1.) a *= smoothstep(-.02, .3, vWY);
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
    geo.setAttribute('iPos', this.pos);
    geo.setAttribute('iSize', this.size);
    geo.setAttribute('iColor', this.color);
    geo.setAttribute('iMode', this.mode);
    geo.instanceCount = 0;
    this.geo = geo;
    const u = ctx.env.uniforms;
    this.material = new T.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, fog: true,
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
  }

  begin() { this.n = 0; }

  /** Add one sprite. Colour is linear radiance (premultiplied by intensity). */
  add(x, y, z, w, h, r, g, b, a, mode = GLOW, rot = 0, seed = 0, soft = 0) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    const p = this.pos.array, s = this.size.array, c = this.color.array, m = this.mode.array;
    p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z;
    s[i * 2] = w; s[i * 2 + 1] = h;
    c[i * 4] = r; c[i * 4 + 1] = g; c[i * 4 + 2] = b; c[i * 4 + 3] = a;
    m[i * 4] = mode; m[i * 4 + 1] = rot; m[i * 4 + 2] = seed; m[i * 4 + 3] = soft;
  }

  end() {
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    for (const a of [this.pos, this.size, this.color, this.mode]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
  }

  dispose() { this.geo.dispose(); this.material.dispose(); }
}
