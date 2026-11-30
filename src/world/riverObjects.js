// River objects: hazard rocks, lotus pickups, whirlpool debris, bridges with their bells, the
// journey landing, drifting leaves and lanterns, the endless best-distance marker, spirit lights
// and the riverside landmarks (torii, stone lanterns, shrines, jetties, mills...).
// Owned by the river-objects worker. Parts live in ./objects/.
import { createRocks } from './objects/rocks.js';
import { SpriteBatch } from './objects/glow.js';

export async function create(ctx) {
  const glow = new SpriteBatch(ctx, 1400);
  ctx.scene.add(glow.mesh);
  const parts = [];
  const rocks = createRocks(ctx);
  parts.push(rocks);

  const optional = [
    ['lotus', () => import('./objects/lotus.js'), 'createLotuses'],
    ['floaters', () => import('./objects/floaters.js'), 'createFloaters'],
    ['lanterns', () => import('./objects/lanterns.js'), 'createLanterns'],
    ['bridges', () => import('./objects/bridge.js'), 'createBridges'],
    ['landing', () => import('./objects/landing.js'), 'createLanding'],
    ['wisps', () => import('./objects/wisps.js'), 'createWisps'],
    ['bells', () => import('./objects/bell.js'), 'createBells'],
    ['landmarks', () => import('./objects/landmarks.js'), 'createLandmarks'],
  ];
  const api = { rocks };
  // Debug: ?roOff=landmarks,wisps leaves parts out (to measure their cost).
  const off = String(ctx.params.roOff ?? '').split(',');
  for (const [name, load, fn] of optional) {
    if (off.includes(name)) continue;
    try {
      const mod = await load();
      const p = await mod[fn](ctx, glow, api);
      api[name] = p;
      parts.push(p);
    } catch (err) {
      if (!String(err?.message).includes('Failed to fetch')) console.error(`[riverObjects] ${name}`, err);
    }
  }

  return {
    update(frame) {
      glow.begin();
      for (const p of parts) p.update?.(frame);
      glow.end();
    },
    reset() { for (const p of parts) p.reset?.(); },
    dispose() { for (const p of parts) p.dispose?.(); glow.dispose(); },
    rockMeshFor: (rock) => rocks.rockMeshFor(rock),
    parts: api,
  };
}
