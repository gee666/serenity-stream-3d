// Shared architecture materials (bridge, landing). One set per session.
import * as THREE from 'three';
import { woodTextures, stoneTextures, tileTextures, norenTexture } from './textures.js';
import { patchMaterial } from './patch.js';

let mats = null;

/** Uniform for every paper lantern / stone-lantern window: set from the time of day. */
export const archUniforms = { uLampGlow: { value: 0 } };

export function getMaterials(ctx) {
  if (mats) return mats;
  const lac = woodTextures('lacquer'), deck = woodTextures('deck'), dark = woodTextures('dark');
  const stone = stoneTextures(), tiles = tileTextures();
  const ns = new THREE.Vector2(0.6, 0.6);
  const lamp = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });
  patchMaterial(lamp, {
    vPars: 'attribute float aGlow; varying float vGlow;',
    vMain: 'vGlow = aGlow;',
    fPars: 'uniform float uLampGlow; varying float vGlow;',
    fEmis: 'totalEmissiveRadiance += vec3(1., .55, .22) * vGlow * uLampGlow;',
  }, archUniforms, 'lamp');
  const wet = (m) => patchMaterial(m, {
    fPars: 'uniform float uWetness;',
    fRough: 'roughnessFactor = mix(roughnessFactor, roughnessFactor * .45, uWetness);',
  }, { uWetness: ctx.env.uniforms.uWetness }, 'wet-' + m.name);
  mats = {
    lacquer: wet(Object.assign(new THREE.MeshStandardMaterial({ map: lac.map, normalMap: lac.normal, normalScale: new THREE.Vector2(0.3, 0.3), roughness: 0.42, color: 0xffffff }), { name: 'lacquer' })),
    deck: wet(Object.assign(new THREE.MeshStandardMaterial({ map: deck.map, normalMap: deck.normal, normalScale: ns, roughness: 0.86 }), { name: 'deck' })),
    dark: wet(Object.assign(new THREE.MeshStandardMaterial({ map: dark.map, normalMap: dark.normal, normalScale: ns, roughness: 0.8 }), { name: 'dark' })),
    stone: wet(Object.assign(new THREE.MeshStandardMaterial({ map: stone.map, normalMap: stone.normal, normalScale: new THREE.Vector2(1, 1), roughness: 0.9 }), { name: 'stone' })),
    bronze: Object.assign(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.42, 0.3, 0.13), metalness: 0.85, roughness: 0.38 }), { name: 'bronze' }),
    tiles: wet(Object.assign(new THREE.MeshStandardMaterial({ map: tiles.map, normalMap: tiles.normal, roughness: 0.6, metalness: 0.1 }), { name: 'tiles' })),
    plaster: Object.assign(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.78, 0.74, 0.66), roughness: 0.95 }), { name: 'plaster' }),
    noren: Object.assign(new THREE.MeshStandardMaterial({ map: norenTexture(), roughness: 0.95, side: THREE.DoubleSide, alphaTest: 0.5 }), { name: 'noren' }),
    lamp,
  };
  return mats;
}

/** Update shared lamp glow; call once per frame (cheap if called more). */
export function updateArchGlow(env) {
  const lit = Math.max(env.night, env.dusk * 0.8);
  archUniforms.uLampGlow.value = 0.05 + 2.6 * lit;
  return lit;
}
