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
  vec3 col = texture2D(tColor, uv).rgb;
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
  col = mix(vec3(l), col, uSaturation);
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
    uTime: { value: 0 }, uStillness: env.uniforms.uStillness, uVignette: { value: 0.42 }, uGrain: { value: 0.018 },
    uSaturation: { value: 1.08 }, uTint: { value: new THREE.Color(1, 1, 1) }, uTexel: { value: new THREE.Vector2() },
    uRays: { value: 0 }, uSunScreen: { value: new THREE.Vector3() }, uSunColor: { value: new THREE.Color() },
    uWetLens: { value: 0 }, uNight: env.uniforms.uNight,
  };
  const gradeQuad = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: gradeUniforms, vertexShader: FS_VERT, fragmentShader: GRADE_FRAG,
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
    grade: gradeUniforms,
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
        bloom.strength = 0.34 + 0.3 * env.night + 0.1 * env.dusk;
        bloom.render(renderer, null, rtFinal, dt, false);
      }
      // light shafts only when the sun is in front of the camera and not smothered
      sunNdc.copy(env.sunDir).multiplyScalar(1000).add(camera.position).project(camera);
      const inFront = sunNdc.z < 1 && Math.abs(sunNdc.x) < 1.6 && Math.abs(sunNdc.y) < 1.6;
      gradeUniforms.uSunScreen.value.set(sunNdc.x * 0.5 + 0.5, sunNdc.y * 0.5 + 0.5, inFront ? 1 : 0);
      gradeUniforms.uSunColor.value.copy(env.sunColor);
      gradeUniforms.uRays.value = quality.level >= 1 ? 0.075 * (1 - env.overcast) * (1 + 1.5 * env.weather.fog) : 0;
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
