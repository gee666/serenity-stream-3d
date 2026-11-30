// Far-tree impostors. At start-up every tree variant (its LOD1 mesh) is rendered
// from 8 directions around its axis into two atlases: albedo + coverage (sRGB) and
// tree-space normal + leafiness. A far tree is then one camera-facing quad (2 tris)
// that shows the baked view nearest to the camera direction, lit like real foliage
// (sun, sky, shadowless translucency, fog) from the baked normals.
import * as THREE from 'three';
import { WIND_GLSL, LIGHT_GLSL, NIGHT_GLSL } from './material.js';

export const VIEWS = 8;

const BAKE_VERT = /* glsl */ `
attribute vec4 aWind;
varying vec2 vUv; varying vec3 vCol; varying vec3 vN; varying float vLeaf;
void main() {
  vUv = uv; vN = normal; vLeaf = step(0.0001, aWind.z);
#ifdef USE_COLOR
  vCol = color;
#else
  vCol = vec3(1.0);
#endif
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const BAKE_FRAG = /* glsl */ `
uniform sampler2D map; uniform float uAtlasW; uniform float uNormalPass;
varying vec2 vUv; varying vec3 vCol; varying vec3 vN; varying float vLeaf;
void main() {
  vec4 t = texture2D(map, vUv);
  vec2 dd = fwidth(vUv) * uAtlasW;
  float a = clamp(t.a * (1.0 + log2(max(max(dd.x, dd.y), 1.0)) * 0.3), 0.0, 1.0);
  if (a < 0.5) discard;
  if (uNormalPass > 0.5) {
    gl_FragColor = vec4(normalize(vN) * 0.5 + 0.5, vLeaf);
  } else {
    gl_FragColor = vec4(t.rgb * vCol, 1.0);
    #include <colorspace_fragment>
  }
}`;

/**
 * @param {object} ctx
 * @param {THREE.Texture} atlas
 * @param {{geo: THREE.BufferGeometry}[]} variants
 * @returns {{ color, normal, cells: {S, y0, row}[], rows, dispose }}
 */
export function bakeImpostors(ctx, atlas, variants) {
  const { renderer, quality } = ctx;
  const C = quality.level >= 2 ? 160 : quality.level === 1 ? 128 : 96;
  const rows = variants.length;
  const W = C * VIEWS, H = C * rows;
  const mk = (srgb) => {
    const rt = new THREE.WebGLRenderTarget(W, H, {
      type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: true,
      generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    });
    rt.texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return rt;
  };
  const rtC = mk(true), rtN = mk(false);
  const uniforms = { map: { value: atlas }, uAtlasW: { value: atlas.image.width }, uNormalPass: { value: 0 } };
  const mat = new THREE.ShaderMaterial({ vertexShader: BAKE_VERT, fragmentShader: BAKE_FRAG, uniforms, side: THREE.DoubleSide, vertexColors: true });
  const scene = new THREE.Scene();
  const mesh = new THREE.Mesh(variants[0].geo, mat);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);

  // save renderer state
  const prevRT = renderer.getRenderTarget(), prevVp = new THREE.Vector4(), prevSc = new THREE.Vector4();
  renderer.getViewport(prevVp); renderer.getScissor(prevSc);
  const prevScT = renderer.getScissorTest(), prevCol = new THREE.Color(), prevA = renderer.getClearAlpha(), prevAuto = renderer.autoClear;
  renderer.getClearColor(prevCol);
  const prevShadow = renderer.shadowMap.autoUpdate, prevNeeds = renderer.shadowMap.needsUpdate;
  renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false;

  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = false;
  for (const rt of [rtC, rtN]) { renderer.setRenderTarget(rt); renderer.setScissorTest(false); renderer.clear(true, true, true); }

  const cells = [];
  const box = new THREE.Box3();
  variants.forEach((v, row) => {
    v.geo.computeBoundingBox();
    box.copy(v.geo.boundingBox);
    const pos = v.geo.attributes.position;
    let rxz = 0;
    for (let i = 0; i < pos.count; i++) rxz = Math.max(rxz, Math.hypot(pos.getX(i), pos.getZ(i)));
    const y0 = Math.max(box.min.y, -0.6), hgt = box.max.y - y0;
    const S = Math.max(hgt, rxz * 2) * 1.02;
    cells.push({ S, y0, row });
    const yc = y0 + S / 2;
    mesh.geometry = v.geo;
    cam.left = -S / 2; cam.right = S / 2; cam.top = S / 2; cam.bottom = -S / 2;
    cam.updateProjectionMatrix();
    for (let k = 0; k < VIEWS; k++) {
      const th = (k / VIEWS) * Math.PI * 2;
      cam.position.set(Math.sin(th) * 60, yc, Math.cos(th) * 60);
      cam.up.set(0, 1, 0);
      cam.lookAt(0, yc, 0);
      cam.updateMatrixWorld();
      for (const [rt, pass] of [[rtC, 0], [rtN, 1]]) {
        uniforms.uNormalPass.value = pass;
        renderer.setRenderTarget(rt);
        renderer.setViewport(k * C, row * C, C, C);
        renderer.setScissor(k * C, row * C, C, C);
        renderer.setScissorTest(true);
        renderer.clear(false, true, false);
        renderer.render(scene, cam);
      }
    }
  });

  renderer.setScissorTest(prevScT);
  renderer.setRenderTarget(prevRT);
  renderer.setViewport(prevVp); renderer.setScissor(prevSc);
  renderer.setClearColor(prevCol, prevA);
  renderer.autoClear = prevAuto;
  renderer.shadowMap.autoUpdate = prevShadow; renderer.shadowMap.needsUpdate = prevNeeds;
  mat.dispose();

  return {
    color: rtC.texture, normal: rtN.texture, cells, rows, C,
    dispose() { rtC.dispose(); rtN.dispose(); },
  };
}

/** Billboard quad: x in [-0.5, 0.5], y in [0, 1]. */
export function impostorGeometry() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  return g;
}

/**
 * Impostor material. Per instance: instanceMatrix (yaw + scale), instanceColor and
 * aImp = (row, S, y0, 0).
 */
export function createImpostorMaterial(ctx, bake, shared) {
  const u = ctx.env.uniforms;
  const uniforms = {
    uTime: u.uTime, uWind: u.uWind, uNoise: u.uNoise, uWetness: u.uWetness, uNight: u.uNight,
    uFloraTint: shared.tint, uImpNormal: { value: bake.normal }, uImpRows: { value: bake.rows },
    uTransmit: { value: 0.8 }, uNightK: { value: new THREE.Vector3(0.75, 0.5, 0.5) },
  };
  const mat = new THREE.MeshStandardMaterial({
    map: bake.color, alphaTest: 0.5, roughness: 0.85, metalness: 0, envMapIntensity: 0.45,
    alphaToCoverage: ctx.quality.msaa > 0,
  });
  mat.name = 'floraImpostor';
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aImp;
        uniform float uImpRows;
        ${WIND_GLSL}
        varying vec2 vRot;`)
      .replace('#include <begin_vertex>', /* glsl */ `
        mat4 impM = instanceMatrix;
        vec3 ipos = (modelMatrix * vec4(impM[3].xyz, 1.0)).xyz;
        vec3 dl = transpose(mat3(impM)) * (cameraPosition - ipos);
        float th = atan(dl.x, dl.z);
        float kf = floor(th / ${(Math.PI * 2 / VIEWS).toFixed(6)} + 0.5);
        float k = mod(kf + ${VIEWS}.0, ${VIEWS}.0);
        vec3 rl = vec3(cos(th), 0.0, -sin(th));
        // gentle whole-crown sway in the shared gust field
        float g = floraGust(ipos.xz) * uWind.z;
        vec3 transformed = rl * position.x * aImp.y + vec3(0.0, aImp.z + position.y * aImp.y, 0.0);
        vec3 wl = transpose(mat3(impM)) * vec3(uWind.x, 0.0, uWind.y);
        transformed.xz += normalize(wl.xz + 1e-5) * position.y * position.y * aImp.y * 0.012 * g;
        vMapUv = vec2((k + uv.x) / ${VIEWS}.0, (aImp.x + uv.y) / uImpRows);
        float sx = length(impM[0].xyz);
        vRot = vec2(impM[0].x, -impM[0].z) / max(sx, 1e-4);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uImpNormal;
        uniform vec3 uFloraTint;
        uniform float uWetness, uNight, uTransmit, uImpRows;
        uniform vec3 uNightK;
        varying vec2 vRot;
        float vLeaf; float impCov;`)
      .replace('#include <map_fragment>', /* glsl */ `
        vec4 tc = texture2D(map, vMapUv);
        {
          vec2 dd = fwidth(vMapUv) * vec2(${VIEWS}.0 * ${bake.C.toFixed(1)}, uImpRows * ${bake.C.toFixed(1)});
          float lod = log2(max(max(dd.x, dd.y), 1.0));
          impCov = tc.a;
          diffuseColor.rgb *= tc.rgb / max(tc.a, 1e-3);
          diffuseColor.a = clamp(tc.a * (1.0 + lod * 0.25), 0.0, 1.0);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= uFloraTint * (1.0 - 0.28 * uWetness);`)
      .replace('#include <normal_fragment_begin>', /* glsl */ `
        float faceDirection = 1.0;
        vec4 nt = texture2D(uImpNormal, vMapUv);
        vec3 nl = nt.rgb / max(impCov, 1e-3) * 2.0 - 1.0;
        vLeaf = clamp(nt.a / max(impCov, 1e-3), 0.0, 1.0);
        vec3 nw = vec3(vRot.x * nl.x + vRot.y * nl.z, nl.y, -vRot.y * nl.x + vRot.x * nl.z);
        vec3 normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz);
        vec3 nonPerturbedNormal = normal;`)
      .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n' + LIGHT_GLSL)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + NIGHT_GLSL);
  };
  mat.customProgramCacheKey = () => 'floraImpostor';
  return mat;
}
