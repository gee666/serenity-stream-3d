// VFX module: particles, weather and feedback effects.
//
// Draw calls (all FX layer unless noted): sprites alpha, sprites additive, rain,
// mist banks, catch labels, petals (DETAIL, cut-out), debris planks (DEFAULT).
// Everything else is emitted into the two shared sprite pools.
import { createAtlas } from './vfx/atlas.js';
import { SpritePool, template } from './vfx/sprites.js';
import { createRain } from './vfx/rain.js';
import { createPetals } from './vfx/petals.js';
import { createLabels } from './vfx/labels.js';
import { createMist } from './vfx/mist.js';
import { createDebris } from './vfx/debris.js';
import { createEmitters } from './vfx/emitters.js';
import { createBursts } from './vfx/bursts.js';
import { createFeedback } from './vfx/feedback.js';
import { createRapids } from './vfx/rapids.js';
import { createWhirls } from './vfx/whirls.js';
import { createPost } from './vfx/post.js';

export async function create(ctx) {
  const { THREE, camera, quality, pipeline } = ctx;
  const dens = quality.density;
  ctx.water.bindSim?.(ctx.sim);

  const shared = {
    uCamVel: { value: new THREE.Vector3() },
    uPxScale: { value: 500 },
    uDepth: { value: pipeline.sceneTarget.depthTexture },
    uInvRes: { value: new THREE.Vector2(1 / pipeline.width, 1 / pipeline.height) },
    uNear: { value: camera.near },
    uFar: { value: camera.far },
  };
  const atlas = createAtlas(THREE);
  const A = new SpritePool({ ctx, capacity: Math.round(2000 * dens), additive: false, atlas, shared, renderOrder: 2 });
  const X = new SpritePool({ ctx, capacity: Math.round(800 * dens), additive: true, atlas, shared, renderOrder: 4 });
  const T = template();

  const petals = createPetals(ctx);
  const labels = createLabels(ctx);
  const mist = createMist(ctx, shared);
  const debris = createDebris(ctx);
  const post = createPost(ctx);
  const fx = { ctx, A, X, T, petals, labels, debris, post, bursts: null };
  const rain = createRain(ctx, { alpha: { pool: A, t: T }, shared });
  const emitters = createEmitters(fx);
  const bursts = createBursts(fx);
  fx.bursts = bursts;
  const feedback = createFeedback(fx);
  const rapids = createRapids(fx);
  const whirls = createWhirls(fx);

  const lastCam = new THREE.Vector3().copy(camera.position);
  const camVel = new THREE.Vector3();
  const flow = new THREE.Vector2();

  let dbg = null;
  if (ctx.params.vfxdebug) {
    dbg = document.createElement('pre'); dbg.id = 'vfxdbg';
    dbg.style.cssText = 'position:fixed;right:8px;bottom:8px;margin:0;font:11px monospace;color:#fff;background:#0008;z-index:9999';
    document.body.appendChild(dbg);
  }

  function syncShared(frame) {
    const dt = frame.dtRaw;
    if (dt > 1e-4) {
      const k = Math.min(1, dt * 8);
      const vx = (camera.position.x - lastCam.x) / dt, vy = (camera.position.y - lastCam.y) / dt, vz = (camera.position.z - lastCam.z) / dt;
      // ignore camera cuts
      if (vx * vx + vy * vy + vz * vz < 40 * 40) {
        camVel.x += (vx - camVel.x) * k; camVel.y += (vy - camVel.y) * k; camVel.z += (vz - camVel.z) * k;
      }
      lastCam.copy(camera.position);
    }
    if (frame.dt === 0) camVel.multiplyScalar(0.8);
    shared.uCamVel.value.copy(camVel);
    shared.uPxScale.value = camera.projectionMatrix.elements[5] * pipeline.height * 0.5;
    shared.uDepth.value = pipeline.sceneTarget.depthTexture;
    shared.uInvRes.value.set(1 / pipeline.width, 1 / pipeline.height);
    shared.uNear.value = camera.near; shared.uFar.value = camera.far;
  }

  // ?vfxtest=all (or one kind): fire the event effects in turn, every 3 s, in front of the boat
  const TESTS = ['wisp', 'wispChain', 'nearMiss', 'multiCatch', 'butterfly', 'zen', 'leap', 'leapLand', 'koiCatch', 'bell', 'intention', 'intentionsComplete'];
  const testKind = ctx.params.vfxtest ? String(ctx.params.vfxtest) : null;
  let testT = 0.5, testI = 0, testName = '';

  return {
    petals, labels,
    /** Big splash at a world position (for other modules: e.g. a fish jump). */
    splash(x, z, radius = 0.5, power = 0.6) { bursts.splashColumn(x, z, radius, power); },
    update(frame) {
      syncShared(frame);
      if (testKind && frame.wdt > 0 && (testT -= frame.dt) <= 0) {
        testT = testKind === 'all' || testKind === '1' ? 3 : 1.2;
        testName = testKind === 'all' || testKind === '1' ? TESTS[testI++ % TESTS.length] : testKind;
        feedback.test(testName);
      }
      petals.update(frame);
      rain.update(frame);
      emitters.update(frame);
      bursts.update(frame);
      feedback.update(frame);
      rapids.update(frame);
      whirls.update(frame);
      A.update(frame.wdt, frame.time, flow);
      X.update(frame.wdt, frame.time, flow);
      bursts.drawSim(frame);
      whirls.draw(frame);
      feedback.draw(frame);
      post.update(frame);
      A.flush(); X.flush();
      labels.update(frame);
      mist.update(frame);
      debris.update(frame);
      if (dbg && (frame.index & 15) === 0) {
        const b = ctx.boat.position;
        const ex = ctx.sim.extras, bd = ctx.sim.boat.d;
        let nr = '-', nw = '-';
        for (const r of ex?.rapids ?? []) if (r.d1 > bd) { nr = `${r.d0.toFixed(0)}..${r.d1.toFixed(0)}`; break; }
        for (const w of ctx.sim.whirls) if (w.d > bd - 100) { nw = w.d.toFixed(0); break; }
        dbg.textContent = `${testName ? 'test ' + testName + '  ' : ''}rapid ${nr} (${(ex?.rapid ?? 0).toFixed(2)}) whirl ${nw}\nvfx A ${A.n}/${A.drawN} X ${X.n}/${X.drawN} petals ${petals.count} labels ${labels.active}/${labels.total} rel ${ctx.boat.relSpeed.toFixed(1)} thr ${ctx.boat.throttle} scr ${ctx.boat.scraping ? 1 : 0} sim ${ctx.sim.particles.length} boat ${b.x.toFixed(1)},${b.y.toFixed(2)},${b.z.toFixed(1)} cam ${camera.position.x.toFixed(1)},${camera.position.y.toFixed(2)},${camera.position.z.toFixed(1)}`;
      }
    },
    reset() {
      A.clear(); X.clear(); petals.reset(); labels.reset(); mist.reset(); debris.reset();
      emitters.reset(); bursts.reset(); feedback.reset(); rapids.reset(); whirls.reset(); post.reset();
    },
    dispose() {
      A.dispose(); X.dispose(); rain.dispose(); petals.dispose(); labels.dispose(); mist.dispose(); debris.dispose();
      bursts.dispose(); feedback.dispose(); post.dispose(); atlas.dispose();
    },
  };
}
