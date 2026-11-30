// Terrain module: streaming valley mesh, ground material, shore dressing,
// distant mountain backdrop. Owned by the terrain worker.
// Exports nothing for other modules (they use ctx.riverGeo directly).
import { makeDetailTexture } from './terrain/detailTexture.js';
import { createGroundMaterial, updateGroundTint } from './terrain/groundMaterial.js';
import { createChunkSystem } from './terrain/chunks.js';
import { createDressing } from './terrain/dressing.js';
import { createBackdrop } from './terrain/backdrop.js';

export async function create(ctx) {
  const { boat, river } = ctx;
  const detailTex = makeDetailTexture(512);
  const ground = createGroundMaterial(ctx, detailTex);
  const chunks = createChunkSystem(ctx, ground.material);
  const dressing = createDressing(ctx, detailTex, chunks, ground.uniforms.uTintLand);
  const backdrop = createBackdrop(ctx);

  let version = -1;
  function rebuild() {
    version = river.riverParams.version;
    dressing.clear();
    chunks.reset(boat.position.z);
    dressing.update(boat.position.z, true);
  }

  return {
    reset() { rebuild(); },
    update(frame) {
      if (version !== river.riverParams.version) rebuild();
      chunks.update(boat.position.z, false, 3);
      dressing.update(boat.position.z);
      backdrop.update(frame);
      updateGroundTint(ground.uniforms, ctx.env.pal);
    },
    dispose() {
      chunks.dispose();
      dressing.dispose();
      backdrop.dispose();
      ground.material.dispose();
      detailTex.dispose();
    },
  };
}
