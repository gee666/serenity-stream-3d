// Terrain module: streaming valley mesh, ground material, shore dressing,
// distant mountain backdrop. Owned by the terrain worker.
// API (ctx.mods.terrain): pathAt(x, z), paddyAt(x, z), isClear(x, z), see terrain/features.js.
// Debug URL params: tstats=1 logs the terrain triangle budget, tlook=dx,dy holds a free-look offset.
import { makeDetailTexture } from './terrain/detailTexture.js';
import { createGroundMaterial, updateGroundTint } from './terrain/groundMaterial.js';
import { createChunkSystem } from './terrain/chunks.js';
import { createDressing } from './terrain/dressing.js';
import { createBackdrop } from './terrain/backdrop.js';
import { createFeatureQueries } from './terrain/features.js';

export async function create(ctx) {
  const { boat, river } = ctx;
  const detailTex = makeDetailTexture(512);
  const ground = createGroundMaterial(ctx, detailTex);
  const chunks = createChunkSystem(ctx, ground.material);
  // Landmark footprints (river objects' plan): no dressing inside them. Optional.
  let clearance = null;
  try {
    const m = await import('./objects/landmarkPlan.js');
    if (typeof m.landmarkClearance === 'function') clearance = m.landmarkClearance;
  } catch (err) { console.warn('[terrain] landmarkPlan unavailable', err?.message ?? err); }
  /** True where a riverside landmark stands (world x, z). */
  const blocked = (x, z) => {
    if (!clearance) return false;
    try {
      return clearance(z, ctx.riverGeo.shoreDistance(x, z), ctx.riverGeo.bankSide(x, z), ctx.sim.level?.length ?? 0) >= 1;
    } catch { return false; }
  };
  const dressing = createDressing(ctx, detailTex, chunks, ground.uniforms.uTintLand, blocked);
  const backdrop = await createBackdrop(ctx);

  let version = -1;
  function rebuild() {
    version = river.riverParams.version;
    dressing.clear();
    chunks.reset(boat.position.z);
    dressing.update(boat.position.z, true);
  }

  // ?tstats=1: log the terrain's own triangle budget every 2.5 s (main view, before culling)
  const statsOn = ctx.params?.tstats != null;
  let statsT = 0;
  const lookOn = ctx.params?.tlook ? String(ctx.params.tlook).split(',').map(Number) : null;
  let lookDone = false;
  function logStats() {
    const groups = {};
    ctx.scene.traverse((o) => {
      if (!o.isMesh || !o.visible || !/^terrain/.test(o.name)) return;
      const g = o.geometry;
      const tris = (g.index ? g.index.count : g.attributes.position?.count ?? 0) / 3 * (o.isInstancedMesh ? o.count : 1);
      const key = o.name.replace(/Chunk\d+|_v\d/g, '');
      groups[key] = (groups[key] ?? 0) + tris;
    });
    const total = Object.values(groups).reduce((a, b) => a + b, 0);
    const msg = '[terrain stats] ' + Math.round(total / 1000) + 'k ' + JSON.stringify(Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, Math.round(v / 100) / 10])));
    console.log(msg);
  }

  const queries = createFeatureQueries(ctx.riverGeo, blocked);

  return {
    ...queries,
    reset() { rebuild(); },
    update(frame) {
      if (statsOn && (statsT += frame.dtRaw) > 2.5) { statsT = 0; logStats(); }
      // ?tlook=dx,dy: hold a free-look offset (CSS px of pointer travel) for sky screenshots
      if (lookOn) { if (!lookDone) { lookDone = true; ctx.cameraRig.look(lookOn[0], lookOn[1]); } else ctx.cameraRig.look(0, 0); }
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
