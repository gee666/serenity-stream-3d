// Shared GPU sprite system: one instanced quad mesh per blend mode, CPU-simulated
// pool in a flat Float32Array (no per-frame allocations). Every effect emits into
// one of these pools through a reusable template object.
//
// Render modes: 0 camera-facing billboard, 1 velocity streak (motion blurred
// against the camera), 2 flat on the horizontal plane, 3 cylindrical billboard
// anchored at its base (splash columns and crowns).

export const MODE = Object.freeze({ BILL: 0, STREAK: 1, FLAT: 2, COLUMN: 3 });
export const FLAG = Object.freeze({
  HIT_WATER: 1,   // dies when it falls below the water surface
  SURFACE: 2,     // rides the water surface, carried by the current
  RIPPLE: 4,      // on hitting the water, sometimes leaves a ripple
  SPLASH: 8,      // on hitting the water, leaves a tiny crown
  WATER_FADE: 16, // fades out as it nears the surface
});

const STR = 28;
// field offsets
const PX = 0, VX = 3, AGE = 6, LIFE = 7, S0 = 8, S1 = 9, CR = 10, CA = 13, CELL_ = 14, MODE_ = 15,
  ROT = 16, ROTV = 17, DRAG = 18, GRAV = 19, FLAGS = 20, LIT = 21, STRETCH = 22, SEED = 23, SWIRL = 24,
  FIN = 25, SPARK = 26, FOUT = 27;

const VERT = /* glsl */ `
attribute vec4 iPos;
attribute vec4 iVel;
attribute vec4 iCol;
attribute vec4 iMisc;
uniform vec3 uCamVel;
uniform float uPxScale;
uniform vec3 uLightColor;
uniform vec3 uLightDir;
uniform vec3 uAmbient;
varying vec2 vUv;
varying vec4 vCol;
varying float vViewZ;
varying float vSoft;
#include <fog_pars_vertex>
void main() {
  vec2 c = position.xy;
  float size = iPos.w;
  int mode = int(iMisc.z + 0.5);
  float rot = iMisc.y;
  vec3 wp = iPos.xyz;
  float alpha = iCol.a;
  vec2 cr = vec2(cos(rot) * c.x - sin(rot) * c.y, sin(rot) * c.x + cos(rot) * c.y);
  vec4 mv0 = viewMatrix * vec4(wp, 1.0);
  float dist = max(-mv0.z, 0.02);
  float px = size * uPxScale / dist;
  float grow = max(1.0, 1.6 / max(px, 1e-4));
  alpha *= min(1.0, px / 1.6);
  vec4 mvPosition = mv0;
  if (mode == 1) {
    vec3 vrel = iVel.xyz - uCamVel;
    vec4 mv1 = viewMatrix * vec4(wp - vrel * iVel.w, 1.0);
    vec2 sA = mv0.xy / max(-mv0.z, 0.02), sB = mv1.xy / max(-mv1.z, 0.02);
    vec2 d = sB - sA;
    float dl = length(d);
    vec2 dir = dl > 1e-5 ? d / dl : vec2(0.0, -1.0);
    vec2 perp = vec2(-dir.y, dir.x);
    float t = 0.5 - c.y;
    mvPosition = mix(mv0, mv1, t);
    mvPosition.xy += perp * c.x * size * grow + dir * (t - 0.5) * size * 0.6;
    float len = length(vrel) * iVel.w;
    alpha *= clamp(2.5 * size / (len + size), 0.2, 1.0);
  } else if (mode == 2) {
    mvPosition = viewMatrix * vec4(wp + vec3(cr.x, 0.0, cr.y) * size * grow, 1.0);
  } else if (mode == 3) {
    vec3 toCam = cameraPosition - wp; toCam.y = 0.0;
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam + vec3(1e-4, 0.0, 0.0)));
    mvPosition = viewMatrix * vec4(wp + right * c.x * size * grow + vec3(0.0, (c.y + 0.5) * size, 0.0), 1.0);
  } else {
    mvPosition.xy += cr * size * grow;
  }
  alpha *= smoothstep(0.12, 0.5, dist);
  gl_Position = projectionMatrix * mvPosition;
  float cell = iMisc.x;
  vec2 cxy = vec2(mod(cell, 4.0), floor(cell / 4.0));
  vUv = vec2((cxy.x + c.x + 0.5) / 4.0, 1.0 - (cxy.y + 1.0) / 4.0 + (c.y + 0.5) / 4.0);
  // light: ambient sky + sun as an isotropic scatterer, strong forward lobe (rim light)
  vec3 V = normalize(wp - cameraPosition);
  float fwd = max(dot(V, uLightDir), 0.0);
  vec3 light = uAmbient * 1.1 + uLightColor * (0.55 + 2.2 * pow(fwd, 10.0) + 0.4 * pow(fwd, 3.0)) * 0.3183;
  vec3 col = iCol.rgb * mix(vec3(1.0), light, iMisc.w);
  vCol = vec4(col, alpha);
  vViewZ = -mvPosition.z;
  vSoft = max(size * 0.6, 0.04);
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
#include <packing>
uniform sampler2D uAtlas;
uniform sampler2D uDepth;
uniform vec2 uInvRes;
uniform float uNear;
uniform float uFar;
varying vec2 vUv;
varying vec4 vCol;
varying float vViewZ;
varying float vSoft;
#include <fog_pars_fragment>
void main() {
  float a = texture2D(uAtlas, vUv).a * vCol.a;
  float d = texture2D(uDepth, gl_FragCoord.xy * uInvRes).r;
  float sceneZ = -perspectiveDepthToViewZ(d, uNear, uFar);
  a *= clamp((sceneZ - vViewZ) / vSoft, 0.0, 1.0);
  if (a < 0.002) discard;
#ifdef ADDITIVE
  float ff = 0.0;
  #ifdef USE_FOG
    float fogDist = length(vFogRay);
    float fogDy = vFogRay.y * 0.022;
    float fogH = abs(fogDy) > 1e-4 ? (1.0 - exp(-fogDy)) / fogDy : 1.0;
    float fogTau = fogDensity * fogDist * fogH * exp(-max(cameraPosition.y, 0.0) * 0.022);
    ff = clamp(1.0 - exp(-fogTau * fogTau), 0.0, 1.0);
  #endif
  gl_FragColor = vec4(vCol.rgb, a * (1.0 - ff));
#else
  gl_FragColor = vec4(vCol.rgb, a);
  #include <fog_fragment>
#endif
}`;

/** Reusable emission template. Set fields, then pool.emit(t). */
export function template() {
  return {
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size0: 0.1, size1: 0.1,
    r: 1, g: 1, b: 1, a: 1, cell: 0, mode: 0, rot: 0, rotV: 0, drag: 0, grav: 0,
    flags: 0, lit: 1, stretch: 0.03, swirl: 0, fadeIn: 0.1, sparkle: 0, fadeOut: 0.6,
  };
}

/** Reset a template to neutral defaults with the given cell and mode. */
export function prep(t, cell, mode, lit = 1) {
  t.vx = t.vy = t.vz = 0; t.life = 1; t.size0 = t.size1 = 0.1;
  t.r = t.g = t.b = 1; t.a = 1; t.cell = cell; t.mode = mode; t.rot = 0; t.rotV = 0;
  t.drag = 0; t.grav = 0; t.flags = 0; t.lit = lit; t.stretch = 0.03; t.swirl = 0;
  t.fadeIn = 0.1; t.sparkle = 0; t.fadeOut = 0.6;
  return t;
}

export class SpritePool {
  /**
   * @param {object} o
   * @param {object} o.ctx engine context
   * @param {number} o.capacity
   * @param {boolean} o.additive
   * @param {THREE.Texture} o.atlas
   * @param {object} o.shared shared uniforms ({uCamVel, uPxScale, uDepth, uInvRes, uNear, uFar})
   */
  constructor({ ctx, capacity, additive, atlas, shared, renderOrder = 0 }) {
    const THREE = ctx.THREE;
    this.ctx = ctx;
    this.cap = capacity;
    this.n = 0;
    this.drawN = 0;
    this.d = new Float32Array(capacity * STR);
    this.onHit = null; // (x, y, z, flags) for SPLASH / RIPPLE on hitting the water

    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const mk = (name) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, a);
      return a;
    };
    this.aPos = mk('iPos'); this.aVel = mk('iVel'); this.aCol = mk('iCol'); this.aMisc = mk('iMisc');
    this.attrs = [this.aPos, this.aVel, this.aCol, this.aMisc];
    geo.instanceCount = 0;
    this.geo = geo;

    const u = ctx.env.uniforms;
    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog]);
    Object.assign(uniforms, {
      uAtlas: { value: atlas },
      uLightColor: u.uLightColor, uLightDir: u.uLightDir, uAmbient: u.uAmbient,
      uCamVel: shared.uCamVel, uPxScale: shared.uPxScale, uDepth: shared.uDepth,
      uInvRes: shared.uInvRes, uNear: shared.uNear, uFar: shared.uFar,
    });
    this.material = new THREE.ShaderMaterial({
      uniforms, vertexShader: VERT, fragmentShader: FRAG, fog: true,
      transparent: true, depthWrite: false, depthTest: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      defines: additive ? { ADDITIVE: 1 } : {},
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
    this.mesh.name = additive ? 'vfx.sprites.add' : 'vfx.sprites.alpha';
    ctx.coords.setLayer(this.mesh, ctx.LAYERS.FX);
    ctx.scene.add(this.mesh);
  }

  get free() { return this.cap - this.n; }

  /** @returns {number} index or -1 when full */
  emit(t) {
    if (this.n >= this.cap) return -1;
    const i = this.n++, d = this.d, o = i * STR;
    d[o + PX] = t.x; d[o + PX + 1] = t.y; d[o + PX + 2] = t.z;
    d[o + VX] = t.vx; d[o + VX + 1] = t.vy; d[o + VX + 2] = t.vz;
    d[o + AGE] = 0; d[o + LIFE] = Math.max(0.01, t.life);
    d[o + S0] = t.size0; d[o + S1] = t.size1;
    d[o + CR] = t.r; d[o + CR + 1] = t.g; d[o + CR + 2] = t.b; d[o + CA] = t.a;
    d[o + CELL_] = t.cell; d[o + MODE_] = t.mode; d[o + ROT] = t.rot; d[o + ROTV] = t.rotV;
    d[o + DRAG] = t.drag; d[o + GRAV] = t.grav; d[o + FLAGS] = t.flags; d[o + LIT] = t.lit;
    d[o + STRETCH] = t.stretch; d[o + SEED] = Math.random(); d[o + SWIRL] = t.swirl;
    d[o + FIN] = t.fadeIn; d[o + SPARK] = t.sparkle; d[o + FOUT] = t.fadeOut;
    return i;
  }

  clear() { this.n = 0; this.drawN = 0; this.geo.instanceCount = 0; }

  /**
   * Simulate and upload.
   * @param {number} dt world step
   * @param {number} time seconds (for sparkle)
   */
  update(dt, time, flowOut) {
    const d = this.d, water = this.ctx.water;
    const P = this.aPos.array, V = this.aVel.array, C = this.aCol.array, M = this.aMisc.array;
    let i = 0;
    while (i < this.n) {
      const o = i * STR;
      let age = d[o + AGE] + dt;
      const life = d[o + LIFE];
      if (age >= life) { this._kill(i); continue; }
      d[o + AGE] = age;
      const flags = d[o + FLAGS];
      let vx = d[o + VX], vy = d[o + VX + 1], vz = d[o + VX + 2];
      if (dt > 0) {
        vy -= d[o + GRAV] * dt;
        const dr = d[o + DRAG];
        if (dr > 0) { const k = Math.exp(-dr * dt); vx *= k; vy *= k; vz *= k; }
        const sw = d[o + SWIRL];
        if (sw !== 0) {
          const a = sw * dt, cs = Math.cos(a), sn = Math.sin(a);
          const nx = vx * cs - vz * sn; vz = vx * sn + vz * cs; vx = nx;
        }
        d[o + VX] = vx; d[o + VX + 1] = vy; d[o + VX + 2] = vz;
        d[o + PX] += vx * dt; d[o + PX + 1] += vy * dt; d[o + PX + 2] += vz * dt;
        d[o + ROT] += d[o + ROTV] * dt;
      }
      const x = d[o + PX], z = d[o + PX + 2];
      let y = d[o + PX + 1];
      let fadeW = 1;
      if (flags & FLAG.SURFACE) {
        if (dt > 0) {
          water.flowAt(x, z, flowOut);
          d[o + PX] += flowOut.x * dt; d[o + PX + 2] += flowOut.y * dt;
        }
        y = water.heightAt(x, z) + 0.012;
        d[o + PX + 1] = y;
      } else if ((flags & (FLAG.HIT_WATER | FLAG.WATER_FADE)) && y < 0.9) {
        const h = water.heightAt(x, z);
        if ((flags & FLAG.HIT_WATER) && y < h && vy <= 0) {
          if ((flags & (FLAG.SPLASH | FLAG.RIPPLE)) && this.onHit) this.onHit(x, h, z, flags);
          this._kill(i); continue;
        }
        if (flags & FLAG.WATER_FADE) fadeW = Math.min(1, Math.max(0, (y - h) / 0.2));
      }
      const k = age / life;
      const fi = d[o + FIN], fo = d[o + FOUT];
      let env = fi > 0 ? Math.min(1, k / fi) : 1;
      if (k > fo) { const t = (k - fo) / (1 - fo); env *= 1 - t * t * (3 - 2 * t); }
      let a = d[o + CA] * env * fadeW;
      const sp = d[o + SPARK];
      if (sp > 0) a *= 1 - sp + sp * (0.5 + 0.5 * Math.sin(time * 23 + d[o + SEED] * 60));
      const j = i * 4;
      P[j] = d[o + PX]; P[j + 1] = y; P[j + 2] = d[o + PX + 2];
      P[j + 3] = d[o + S0] + (d[o + S1] - d[o + S0]) * Math.sqrt(k);
      V[j] = vx; V[j + 1] = vy; V[j + 2] = vz; V[j + 3] = d[o + STRETCH];
      C[j] = d[o + CR]; C[j + 1] = d[o + CR + 1]; C[j + 2] = d[o + CR + 2]; C[j + 3] = a;
      M[j] = d[o + CELL_]; M[j + 1] = d[o + ROT]; M[j + 2] = d[o + MODE_]; M[j + 3] = d[o + LIT];
      i++;
    }
    this.drawN = this.n;
  }

  /**
   * Draw a sprite for this frame only (not simulated). Call after update(), before flush().
   * Uses t.x/y/z, size0, r/g/b/a, cell, mode, rot, lit, vx/vy/vz, stretch.
   */
  direct(t) {
    if (this.drawN >= this.cap) return;
    const j = this.drawN++ * 4;
    const P = this.aPos.array, V = this.aVel.array, C = this.aCol.array, M = this.aMisc.array;
    P[j] = t.x; P[j + 1] = t.y; P[j + 2] = t.z; P[j + 3] = t.size0;
    V[j] = t.vx; V[j + 1] = t.vy; V[j + 2] = t.vz; V[j + 3] = t.stretch;
    C[j] = t.r; C[j + 1] = t.g; C[j + 2] = t.b; C[j + 3] = t.a;
    M[j] = t.cell; M[j + 1] = t.rot; M[j + 2] = t.mode; M[j + 3] = t.lit;
  }

  /** Upload what update() and direct() wrote. */
  flush() {
    const n = this.drawN;
    this.geo.instanceCount = n;
    if (n > 0) {
      for (let q = 0; q < 4; q++) {
        const a = this.attrs[q];
        a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true;
      }
    }
  }

  _kill(i) {
    const last = --this.n;
    if (i !== last) this.d.copyWithin(i * STR, last * STR, last * STR + STR);
  }

  dispose() {
    this.mesh.removeFromParent();
    this.geo.dispose();
    this.material.dispose();
  }
}
