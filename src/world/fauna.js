// Fauna: butterflies, dragonflies, koi, birds, heron, fireflies, jumping fish.
// Positions and behaviour of butterflies, dragonflies and koi come from the sim;
// the rest is ambient life placed here, deterministic and streamed with the boat.
import { createSpritePool, createRingPool } from './fauna/glow.js';
import { createButterflies } from './fauna/butterflies.js';
import { createDragonflies } from './fauna/dragonflies.js';
import { createKoi } from './fauna/koi.js';
import { createFireflies } from './fauna/fireflies.js';
import { createBirds } from './fauna/birds.js';

export async function create(ctx) {
  const shared = {
    /** Fauna clock: sum of frame.wdt (slows during stillness). */
    uFT: { value: 0 },
    sprites: createSpritePool(ctx, 1400),
    rings: createRingPool(ctx, 24),
  };
  const parts = [];
  const add = async (name, make) => {
    try { parts.push({ name, api: await make() }); } catch (err) { console.error(`[fauna] ${name} failed`, err); }
  };
  await add('butterflies', () => createButterflies(ctx, shared));
  await add('dragonflies', () => createDragonflies(ctx, shared));
  await add('koi', () => createKoi(ctx, shared));
  await add('fireflies', () => createFireflies(ctx, shared));
  await add('birds', () => createBirds(ctx, shared));

  if (ctx.params?.atlas) {
    const { atlasPreview } = await import('./fauna/wingAtlas.js');
    const bf = parts.find((p) => p.name === 'butterflies');
    if (bf) { const c = atlasPreview(bf.api.atlas, 0.2); c.style.cssText = 'position:fixed;right:0;top:0;z-index:9999;background:#7a8'; document.body.appendChild(c); }
  }

  let dbg = null;
  if (ctx.params?.faunadebug) {
    dbg = document.createElement('pre');
    dbg.style.cssText = 'position:fixed;right:8px;bottom:8px;margin:0;padding:6px;font:11px monospace;color:#fe8;background:#0009;z-index:9999;pointer-events:none;white-space:pre';
    document.body.appendChild(dbg);
  }
  return {
    update(frame) {
      if (dbg && frame.index % 15 === 0) {
        const s = ctx.sim, b = s.boat;
        let t = `bf ${s.butterflies.length} df ${s.dragonflies.length} koi ${s.koi.length} bird ${s.polish.birdAge.toFixed(1)}\n`;
        for (const f of s.butterflies.slice(0, 6)) t += `  bf dd ${(f.d - b.d).toFixed(0)} dx ${(f.x - b.x).toFixed(0)} alt ${f.altitude.toFixed(2)} ${f.zen ? 'ZEN' : ''} ${f.reach ? 'R' : ''}\n`;
        dbg.textContent = t;
      }
      shared.uFT.value += frame.wdt;
      shared.sprites.begin();
      shared.rings.begin();
      for (const p of parts) {
        if (p.failed) continue;
        try { p.api.update?.(frame); } catch (err) { p.failed = true; console.error(`[fauna] ${p.name} update failed`, err); }
      }
      shared.sprites.end();
      shared.rings.end();
    },
    reset() { for (const p of parts) p.api.reset?.(); },
    dispose() {
      for (const p of parts) p.api.dispose?.();
      shared.sprites.dispose(); shared.rings.dispose();
    },
  };
}
