// Frame graph. OWNED BY THE LEAD.
//
//   1. opaque pass      layers DEFAULT+DETAIL  -> rtScene (HDR colour + depth texture)
//   2. reflection pass  layer  DEFAULT, mirrored camera -> water.reflectionTarget
//   3. composite        copy rtScene colour+depth into rtFinal, then draw
//                       WATER (samples rtScene for refraction) and FX on top
//   4. post             bloom -> grade/tonemap -> FXAA -> canvas
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { LAYERS } from './coords.js';

const FS_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

const COPY_FRAG = /* glsl */ `
uniform sampler2D tColor; uniform sampler2D tDepth; varying vec2 vUv;
void main(){ gl_FragColor = texture2D(tColor, vUv); gl_FragDepth = texture2D(tDepth, vUv).r; }`;

const GRADE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tColor; uniform sampler2D tDepth;
uniform float uExposure, uFade, uTime, uStillness, uVignette, uGrain, uSaturation, uRays, uWetLens, uNight;
uniform vec3 uFadeColor, uTint, uSunScreen, uSunColor;
uniform vec2 uTexel;
varying vec2 vUv;
#ifdef HQ_POST
// Lens extras (high / ultra only): water drops on the glass, swift-water edge blur,
// cinematic depth of field. Each one is skipped by a uniform branch when off.
uniform float uDof, uDofFocus, uSpeedBlur, uAspect;
uniform vec2 uNearFar;
float linZ(float d){ return uNearFar.x * uNearFar.y / (uNearFar.y - d * (uNearFar.y - uNearFar.x)); }
vec3 hash3(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .103, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
/** One layer of drops. Returns the refraction offset in uv; cover = how much of a drop is here. */
vec2 dropLayer(vec2 uv, float scale, float wet, float t, float slide, inout float cover, inout float rim){
  vec2 p = uv * vec2(uAspect, 1.) * scale;
  vec2 cell = floor(p), f = fract(p);
  vec3 h0 = hash3(cell + scale);
  float cyc = t * (.05 + .06 * h0.y) + h0.x * 7.3;
  float life = fract(cyc);
  vec3 h = hash3(cell * 1.7 + floor(cyc) * 3.1 + scale);  // a new drop every cycle
  if (h.z > wet) return vec2(0.);
  float vis = smoothstep(0., .04, life) * smoothstep(1., .55, life);
  float r = .1 + .17 * fract(h.x * 13.1);
  vec2 c = vec2(.25 + .5 * h.x, .75 - .5 * h.y);
  c.y -= slide * life * life * .45;
  vec2 d = (f - c) / vec2(r, r * 1.15);
  float q = dot(d, d);
  if (q >= 1.) return vec2(0.);
  float k = vis * (1. - smoothstep(.75, 1., q));
  cover = max(cover, k);
  rim = max(rim, vis * smoothstep(.55, .95, q) * (1. - smoothstep(.95, 1., q)));
  return -d * (1. - sqrt(1. - q)) * r / (scale * vec2(uAspect, 1.)) * 1.3 * vis * (1. - smoothstep(.72, 1., q));
}
#endif
// AgX-like filmic curve (Narkowicz ACES fit with a softer shoulder and toe).
vec3 tonemap(vec3 x){
  x *= .82;
  vec3 a = x * (2.51 * x + .03);
  vec3 b = x * (2.43 * x + .59) + .14;
  return clamp(a / b, 0., 1.);
}
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main(){
  vec2 uv = vUv;
#ifdef HQ_POST
  float cover = 0., rim = 0.;
  if (uWetLens > .001) {
    vec2 off = dropLayer(uv, 7., uWetLens * .22, uTime, 1., cover, rim)
             + dropLayer(uv + .37, 15., uWetLens * .36, uTime * 1.3, .3, cover, rim)
             + dropLayer(uv + .71, 29., uWetLens * .45, uTime * 1.7, 0., cover, rim);
    uv = clamp(uv + off, vec2(.001), vec2(.999));
  }
#endif
  vec3 col = texture2D(tColor, uv).rgb;
#ifdef HQ_POST
  // Near-field contact occlusion. Opposed taps cancel the depth slope
  // of a flat surface; distant depth jumps are not local occluders.
  float center = linZ(texture2D(tDepth, uv).r);
  if (center < 36.) {
    float occlusion = 0.;
    for (int i=0; i<5; i++) {
      float a = float(i) * 2.4;
      vec2 tap = vec2(cos(a), sin(a)) * (float(i)+1.) * .015 / max(center, 2.) / vec2(uAspect, 1.);
      float p = center - linZ(texture2D(tDepth, uv+tap).r);
      float q = center - linZ(texture2D(tDepth, uv-tap).r);
      occlusion += smoothstep(.008,.09,p+q) * (1. - smoothstep(.18,.56,max(abs(p),abs(q))));
    }
    col *= 1. - occlusion * .095 * (1. - smoothstep(17.,36.,center));
  }
  if (uDof > .001) {
    // Gentle gather blur: circle of confusion from depth around the focus distance.
    float z = linZ(texture2D(tDepth, uv).r);
    float coc = clamp(abs(1. - uDofFocus / z) * 1.1 - .12, 0., 1.);
    float R = coc * uDof * 7.;
    if (R > .35) {
      vec3 acc = col; float wsum = 1.;
      for (int i = 0; i < 12; i++) {
        float fi = float(i) + .5;
        float a = fi * 2.39996, rr = sqrt(fi / 12.) * R;
        vec2 o = vec2(cos(a), sin(a)) * rr * uTexel;
        float zi = linZ(texture2D(tDepth, uv + o).r);
        float ci = clamp(abs(1. - uDofFocus / zi) * 1.1 - .12, 0., 1.);
        float w = clamp(ci * 1.6 + .05, 0., 1.);  // sharp foreground does not bleed outwards
        acc += texture2D(tColor, uv + o).rgb * w; wsum += w;
      }
      col = acc / wsum;
    }
  }
  if (uSpeedBlur > .001) {
    // Swift water: streak the edges of the frame away from the centre.
    vec2 dv = uv - .5;
    float m = smoothstep(.45, .85, length(dv * vec2(uAspect, 1.) / max(uAspect, 1.) * 1.6));
    if (m > .01) {
      vec2 st = dv * uSpeedBlur * m * .022;
      vec3 acc = col;
      for (int i = 1; i <= 6; i++) acc += texture2D(tColor, uv - st * float(i) / 6.).rgb;
      col = acc / 7.;
    }
  }
  if (cover > 0.) col = mix(col, col * 1.05 + .01, cover * .4) * (1. - .1 * rim);
#endif
  // Screen-space light shafts: march towards the sun through the depth mask.
  if (uRays > .001 && uSunScreen.z > 0.) {
    vec2 delta = (uSunScreen.xy - uv) / 24.;
    float jitter = hash(uv * 913. + uTime);
    vec2 p = uv + delta * jitter;
    float acc = 0.;
    for (int i = 0; i < 20; i++) {
      float sky = step(.99995, texture2D(tDepth, p).r);
      vec2 q = p - uSunScreen.xy; q.x *= uTexel.y / uTexel.x;
      acc += sky * exp(-dot(q, q) * 7.);
      p += delta;
    }
    vec2 q0 = uv - uSunScreen.xy; q0.x *= uTexel.y / uTexel.x;
    col += uSunColor * acc / 20. * uRays * exp(-dot(q0, q0) * 1.6);
  }
  col *= uExposure;
  // Stillness: the world breathes out. Lifted, cooler, a little dreamlike.
  float l0 = dot(col, vec3(.2126, .7152, .0722));
  col = mix(col, mix(vec3(l0), col, .55) * vec3(.94, 1.02, 1.1) + .015, uStillness);
  col = tonemap(col);
  float l = dot(col, vec3(.2126, .7152, .0722));
  col = mix(vec3(l), col, uSaturation * .82);
  col = pow(max(col, vec3(0.)), vec3(1.09));
  // Gentle split tone: warm highlights, cool shadows.
  col *= mix(vec3(.965, .99, 1.045), vec3(1.035, 1.0, .955), smoothstep(.05, .75, l));
  col *= uTint;
  vec2 v = uv - .5;
  float vig = smoothstep(.95, .25, length(v * vec2(1.05, 1.18)));
  col *= mix(1., vig, uVignette + .35 * uStillness);
  col = pow(col, vec3(1. / 2.2));
  col += (hash(uv * vec2(1920., 1080.) + fract(uTime) * 61.) - .5) * uGrain;
  col = mix(col, uFadeColor, uFade);
  gl_FragColor = vec4(clamp(col, 0., 1.), 1.);
}`;

export function createPipeline({ renderer, scene, camera, quality, env }) {
  const size = new THREE.Vector2();
  let rtScene, rtFinal, rtLdr;

  const copyQuad = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { tColor: { value: null }, tDepth: { value: null } },
    vertexShader: FS_VERT, fragmentShader: COPY_FRAG,
    depthTest: true, depthFunc: THREE.AlwaysDepth, depthWrite: true, toneMapped: false,
  }));

  const gradeUniforms = {
    tColor: { value: null }, tDepth: { value: null },
    uExposure: { value: 1 }, uFade: { value: 1 }, uFadeColor: { value: new THREE.Color(0x05080c) },
    uTime: { value: 0 }, uStillness: env.uniforms.uStillness, uVignette: { value: 0.42 }, uGrain: { value: quality.mobile ? 0 : 0.018 },
    uSaturation: { value: 1.08 }, uTint: { value: new THREE.Color(1, 1, 1) }, uTexel: { value: new THREE.Vector2() },
    uRays: { value: 0 }, uSunScreen: { value: new THREE.Vector3() }, uSunColor: { value: new THREE.Color() },
    uWetLens: { value: 0 }, uNight: env.uniforms.uNight,
    // high / ultra only (HQ_POST); driven by the vfx module, 0 = off
    uDof: { value: 0 }, uDofFocus: { value: 8 }, uSpeedBlur: { value: 0 },
    uAspect: { value: 1 }, uNearFar: { value: new THREE.Vector2(0.1, 1000) },
  };
  const hqPost = quality.level >= 2;
  const gradeQuad = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: gradeUniforms, vertexShader: FS_VERT, fragmentShader: GRADE_FRAG,
    defines: hqPost ? { HQ_POST: 1 } : {},
    depthTest: false, depthWrite: false, toneMapped: false,
  }));

  const fxaaMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(FXAAShader.uniforms),
    vertexShader: FXAAShader.vertexShader, fragmentShader: FXAAShader.fragmentShader,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  const fxaaQuad = new FullScreenQuad(fxaaMat);

  let bloom = null;
  const fade = { value: 1, target: 0, speed: 1.2 };
  const sunNdc = new THREE.Vector3();

  function allocate() {
    renderer.getDrawingBufferSize(size);
    const w = Math.max(2, Math.floor(size.x * quality.renderScale));
    const h = Math.max(2, Math.floor(size.y * quality.renderScale));
    rtScene?.dispose(); rtFinal?.dispose(); rtLdr?.dispose();
    rtScene = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType, samples: quality.msaa, depthBuffer: true,
      depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType),
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    });
    rtScene.texture.name = 'scene.color';
    rtFinal = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    });
    rtLdr = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    });
    gradeUniforms.uTexel.value.set(1 / w, 1 / h);
    gradeUniforms.uAspect.value = w / h;
    fxaaMat.uniforms.resolution.value.set(1 / size.x, 1 / size.y);
    if (quality.bloom) {
      if (!bloom) bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.42, 0.6, 0.92);
      bloom.setSize(w, h);
    }
    return { w, h };
  }
  let dims = allocate();

  const pipeline = {
    get sceneTarget() { return rtScene; },
    get width() { return dims.w; },
    get height() { return dims.h; },
    /**
     * Grade uniforms. Besides exposure and fade, other modules may drive (0 = off):
     * uWetLens 0..1 drops on the lens, uSpeedBlur 0..1 edge streaks, uDof 0..1 depth of field
     * with uDofFocus (m). The last three only render at high / ultra (`hqPost`).
     */
    grade: gradeUniforms,
    hqPost,
    /** Hooks installed by the water: render the planar reflection, bind refraction inputs. */
    water: null,
    resize() { dims = allocate(); pipeline.water?.setSize(dims.w, dims.h); },
    /** Fade the picture to `colour` (v=1) or back in (v=0). Resolves when reached. */
    fadeTo(v, seconds = 0.8, colour) {
      if (colour != null) gradeUniforms.uFadeColor.value.set(colour);
      fade.target = v; fade.speed = 1 / Math.max(0.01, seconds);
      return new Promise((resolve) => { fade.resolve?.(); fade.resolve = resolve; });
    },
    render(frame) {
      const dt = frame.dtRaw;
      if (fade.value !== fade.target) {
        const step = fade.speed * dt;
        fade.value = fade.value < fade.target ? Math.min(fade.target, fade.value + step) : Math.max(fade.target, fade.value - step);
        if (fade.value === fade.target) { const r = fade.resolve; fade.resolve = null; r?.(); }
      }
      gradeUniforms.uFade.value = fade.value * fade.value * (3 - 2 * fade.value);
      gradeUniforms.uTime.value = frame.time;
      gradeUniforms.uExposure.value = env.exposure;

      renderer.autoClear = true;
      renderer.shadowMap.needsUpdate = true;

      // 1. opaque world
      camera.layers.disableAll();
      camera.layers.enable(LAYERS.DEFAULT);
      camera.layers.enable(LAYERS.DETAIL);
      renderer.setRenderTarget(rtScene);
      renderer.render(scene, camera);
      const info = renderer.info.render;
      let calls = info.calls, tris = info.triangles;

      // 2. planar reflection
      pipeline.water?.renderReflection(renderer, scene, camera);
      calls += info.calls; tris += info.triangles;

      // 3. composite: scene copy, then water + FX
      renderer.setRenderTarget(rtFinal);
      renderer.clear();
      copyQuad.material.uniforms.tColor.value = rtScene.texture;
      copyQuad.material.uniforms.tDepth.value = rtScene.depthTexture;
      copyQuad.render(renderer);
      pipeline.water?.bind(rtScene, camera);
      camera.layers.disableAll();
      camera.layers.enable(LAYERS.WATER);
      camera.layers.enable(LAYERS.FX);
      renderer.autoClear = false;
      const bg = scene.background; scene.background = null;
      renderer.render(scene, camera);
      scene.background = bg;
      renderer.autoClear = true;
      calls += info.calls; tris += info.triangles;
      camera.layers.enableAll();

      // 4. post
      if (bloom) {
        bloom.strength = 0.13 + 0.38 * env.night + 0.06 * env.dusk;
        bloom.render(renderer, null, rtFinal, dt, false);
      }
      // light shafts only when the sun is in front of the camera and not smothered
      sunNdc.copy(env.sunDir).multiplyScalar(1000).add(camera.position).project(camera);
      const inFront = sunNdc.z < 1 && Math.abs(sunNdc.x) < 1.6 && Math.abs(sunNdc.y) < 1.6;
      gradeUniforms.uSunScreen.value.set(sunNdc.x * 0.5 + 0.5, sunNdc.y * 0.5 + 0.5, inFront ? 1 : 0);
      gradeUniforms.uSunColor.value.copy(env.sunColor);
      gradeUniforms.uRays.value = quality.level >= 1 ? 0.075 * (1 - env.overcast) * (1 + 1.5 * env.weather.fog) : 0;
      gradeUniforms.uNearFar.value.set(camera.near, camera.far);
      gradeUniforms.tColor.value = rtFinal.texture;
      gradeUniforms.tDepth.value = rtScene.depthTexture;
      if (quality.smaa) {
        renderer.setRenderTarget(rtLdr);
        gradeQuad.render(renderer);
        fxaaMat.uniforms.tDiffuse.value = rtLdr.texture;
        renderer.setRenderTarget(null);
        fxaaQuad.render(renderer);
      } else {
        renderer.setRenderTarget(null);
        gradeQuad.render(renderer);
      }
      frame.stats.calls = calls; frame.stats.triangles = tris;
    },
  };
  return pipeline;
}
