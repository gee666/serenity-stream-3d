import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Intersect curved vertical sections at the trunk. Unlike camera-facing
// impostors these stay put in the shadow map and the reflected camera.
export async function createGrove(env, name) {
  const map = await new THREE.TextureLoader().loadAsync(import.meta.env.BASE_URL + `textures/${name}.webp`);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const mat = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.47 });
  const depth = new THREE.MeshDepthMaterial({ map, alphaTest: .47, side: THREE.DoubleSide, depthPacking: THREE.RGBADepthPacking });
  // Use the same anchor and wind phase for visible and shadow passes.
  mat.onBeforeCompile = depth.onBeforeCompile = shader => {
    shader.uniforms.uTime = env.uniforms.uTime;
    shader.uniforms.uWind = env.uniforms.uWind;
    shader.vertexShader = 'uniform vec4 uWind; uniform float uTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float seed = dot(instanceMatrix[3].xz, vec2(.38,.23));
      float taper = smoothstep(.15, 8., position.y);
      transformed.x += taper * (.85 * sin(seed) + .36 * sin(seed + position.y * .89));
      transformed.z += taper * .62 * sin(seed * 2. + position.x);
      float gust = sin(seed + uTime * 1.6) + .33 * sin(position.x * 3. + uTime * 3.);
      transformed.xz += uWind.xy * max(position.y,0.) * gust * (.003 + uWind.z * .021);
    `);
  };
  function tree(tile, height, width, anchor = .5, divisions = 12) {
    const sections = [0, 1, 2].map(i => {
      const geo = new THREE.PlaneGeometry(width, height, divisions, Math.round(divisions * 2 / 3));
      const { position, uv, normal } = geo.attributes;
      for (let j = 0; j < uv.count; j++) {
        const u = uv.getX(j), v = uv.getY(j);
        const x = u - anchor;
        const bend = Math.sin(v * 5 + i * 2) * v;
        position.setXYZ(j, width * (x + 0.06 * bend), height * (v * (1 - i * 0.055) - 0.035), width * x * x * (0.5 + bend));
        normal.setXYZ(j, x * 1.4, 0.5 + v * .45, .6 + .23 * Math.sin(x * 12 + v * 8));
        uv.setXY(j, ((tile % 2) + u) / 2, (1 - Math.floor(tile / 2) + v) / 2);
      }
      return geo.rotateY(i * (anchor !== .5 ? 2 : Math.PI / 3));
    });
    return mergeGeometries(sections);
  }
  return { mat, depth, tree, dispose() { depth.dispose(); mat.dispose(); map.dispose(); } };
}
