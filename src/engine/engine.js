// Engine assembly, game flow and the frame loop. OWNED BY THE LEAD.
import * as THREE from 'three';
import { SerenityGame, journeySpec, GamePhase, WeatherKind } from '../sim/index.js';
import { autopilot } from '../sim/autopilot.js';
import { createEndlessStarts } from '../sim/endless.js';
import * as river from '../sim/river.js';
import * as coords from './coords.js';
import * as riverGeo from './riverGeo.js';
import * as noise from './noise.js';
import { resolveQuality } from './quality.js';
import { createEnvironment } from './environment.js';
import { createPipeline } from './pipeline.js';
import { createWater } from './water.js';
import { createBoatDynamics, HULL } from './boatDynamics.js';
import { createCameraRig } from './cameraRig.js';
import { settings } from '../ui/settings.js';
import { installFog } from './fog.js';

const { S, wx, wz, LAYERS } = coords;

/** Module manifest: name -> loader. Order = creation and update order. */
const MODULES = [
  ['terrain', () => import('../world/terrain.js')],
  ['flora', () => import('../world/flora.js')],
  ['boat', () => import('../world/boat.js')],
  ['riverObjects', () => import('../world/riverObjects.js')],
  ['fauna', () => import('../world/fauna.js')],
  ['vfx', () => import('../world/vfx.js')],
  ['audio', () => import('../ui/audio.js')],
  ['input', () => import('../ui/input.js')],
  ['ui', () => import('../ui/ui.js')],
];

class Emitter {
  constructor() { this.map = new Map(); }
  on(name, fn) { let s = this.map.get(name); if (!s) this.map.set(name, (s = new Set())); s.add(fn); return () => s.delete(fn); }
  off(name, fn) { this.map.get(name)?.delete(fn); }
  emit(name, ...args) {
    const s = this.map.get(name);
    if (s) for (const fn of [...s]) { try { fn(...args); } catch (err) { console.error(`[event ${name}]`, err); } }
  }
}

export async function createEngine({ canvas, uiRoot, params = {} }) {
  const quality = resolveQuality(params.q ?? localStorage.getItem('ss3d.quality'));
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.pixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.info.autoReset = true;

  installFog();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 2200);
  camera.position.set(0, 3, 8);
  scene.add(camera);

  const sim = new SerenityGame();
  const nextOpening = createEndlessStarts();
  const events = new Emitter();
  const env = createEnvironment({ scene, renderer, quality });
  const pipeline = createPipeline({ renderer, scene, camera, quality, env });
  const water = createWater({ renderer, scene, camera, quality, env, pipeline });
  water.bindSim?.(sim); // swift water: standing waves in heightAt
  const boat = createBoatDynamics({ scene, water });
  const cameraRig = createCameraRig({ camera, water, mobile: quality.mobile, onChange: (mode) => events.emit('camera', mode) });

  const frame = {
    /** Seconds, capped at 0.05. Zero while paused. */ dt: 0,
    /** Uncapped real frame time (keeps running while paused). */ dtRaw: 0,
    /** World time step: dt slowed during stillness; zero while paused or not playing. */ wdt: 0,
    /** Real seconds since boot. */ time: 0,
    /** Frame counter. */ index: 0,
    paused: false,
    stats: { fps: 60, calls: 0, triangles: 0, ms: 16 },
    camera,
  };

  /* ------------------------------------------------------------------ */
  /* app: game flow API used by UI / input                               */
  /* ------------------------------------------------------------------ */
  const app = {
    /** 'loading' | 'title' | 'playing' | 'paused' | 'dead' | 'arrived' */
    state: 'loading',
    /** True while the title-screen demo run is on screen. Ignore score/SFX/stats then. */
    attract: true,
    /** Autopilot steers and swings (always on in attract mode). */
    autopilot: !!params.autopilot,
    /** Last started run: { mode: 'endless' | 'journey', journey: number | null }. */
    run: { mode: 'endless', journey: null },
    busy: false,
    async startEndless(opts) { return begin({ mode: 'endless', journey: null }, opts); },
    async startJourney(n, opts) { return begin({ mode: 'journey', journey: n }, opts); },
    async restart() { return begin(app.run); },
    async toTitle() { return begin(null); },
    pause() { if (app.state === 'playing') setState('paused'); },
    resume() { if (app.state === 'paused') setState('playing'); },
    togglePause() { app.state === 'paused' ? app.resume() : app.pause(); },
    /** Persist the tier and reload (render targets and instance counts depend on it). */
    setQuality(tier) { localStorage.setItem('ss3d.quality', tier); location.reload(); },
    /** Debug: jump the boat downstream (sim units). */
    warp(d) { sim.boat.d = d; sim.boat.x = river.centerX(d); sim.lane = 0; boat.reset(); cameraRig.snap(); water.reset(); },
  };

  function setState(next) {
    if (next === app.state) return;
    const prev = app.state;
    app.state = next;
    frame.paused = next === 'paused';
    events.emit('state', next, prev);
  }

  async function begin(run, { instant = false } = {}) {
    if (app.busy) return;
    app.busy = true;
    try {
      if (!instant && app.state !== 'loading') await pipeline.fadeTo(1, 0.55);
      if (run) {
        app.run = { ...run };
        app.attract = false;
        if (run.mode === 'journey') sim.startJourney(journeySpec(run.journey));
        else sim.start(nextOpening());
      } else {
        app.attract = true;
        sim.start();
      }
      riverGeo.syncRiverUniforms();
      boat.reset(); water.reset(); cameraRig.snap();
      for (const m of modules) { try { m.api.reset?.(); } catch (err) { console.error(`[${m.name}] reset`, err); } }
      events.emit('reset', app.run, app.attract);
      setState(run ? 'playing' : 'title');
      if (!run) cameraRig.setMode('cinematic', true);
      else cameraRig.setMode(params.cam ?? settings.startingView(quality.mobile), true);
      events.emit('start', app.run, app.attract);
      pipeline.fadeTo(0, instant ? 0.01 : 1.1);
    } finally {
      app.busy = false;
    }
  }
  // Phone camera taps are temporary; only Settings changes the next run.
  events.on('camera', (mode) => {
    if (!quality.mobile && !app.attract) settings.setStartingView(false, mode);
  });

  /* ---------- sim events -> emitter ---------- */
  const E = sim.events;
  E.onCatch = () => events.emit('catch', false);
  E.onZenCatch = () => events.emit('catch', true);
  E.onCatchAt = (x, d, kind, base, combo) => events.emit('catchAt', { x, d, kind, base, combo });
  E.onLotus = () => events.emit('lotus');
  E.onShieldGain = () => events.emit('shieldGain');
  E.onShieldUse = () => events.emit('shieldUse');
  E.onSwing = () => events.emit('swing');
  E.onStillness = () => events.emit('stillness');
  E.onScrape = (on) => events.emit('scrape', on);
  E.onQuote = (text, omen) => events.emit('quote', text, omen);
  E.onToast = (text) => events.emit('toast', text);
  E.onCrash = () => events.emit('crash');
  E.onRockHit = (rock, shielded) => events.emit('rockHit', rock, shielded);
  E.onPassBest = () => events.emit('passBest');
  // gameplay extras (src/sim/extras.js)
  E.onWisp = (wisp, got, total) => events.emit('wisp', wisp, got, total);
  E.onWispChain = (total, wisp) => events.emit('wispChain', total, wisp);
  E.onNearMiss = (rock, gap) => events.emit('nearMiss', rock, gap);
  E.onMultiCatch = (hits, bonus) => events.emit('multiCatch', hits, bonus);
  E.onLeap = (leaper) => events.emit('leap', leaper);
  E.onLeapLand = (leaper) => events.emit('leapLand', leaper);
  E.onKoiCatch = (leaper) => events.emit('koiCatch', leaper);
  E.onBell = (slot, d) => events.emit('bell', slot, d);
  E.onRapids = (on) => events.emit('rapids', on);
  E.onIntention = (index, intention) => events.emit('intention', index, intention);
  E.onIntentionProgress = (index, intention) => events.emit('intentionProgress', index, intention);
  E.onIntentionsComplete = (round) => events.emit('intentionsComplete', round);
  E.onIntentionsDealt = (list, round) => events.emit('intentionsDealt', list, round);
  E.onWeather = (kind) => events.emit('weather', kind);
  E.onDeath = () => {
    events.emit('death');
    if (app.attract) setTimeout(() => { if (app.attract) begin(null); }, 1200);
    else setState('dead');
  };
  E.onArrive = () => { events.emit('arrive'); if (!app.attract) setState('arrived'); };

  /* ------------------------------------------------------------------ */
  /* modules                                                             */
  /* ------------------------------------------------------------------ */
  const ctx = {
    THREE, scene, camera, renderer, canvas, uiRoot,
    sim, app, events, env, water, boat, cameraRig, pipeline, quality, frame, params,
    coords, river, riverGeo, noise, HULL, LAYERS, S,
    GamePhase, WeatherKind, journeySpec,
    /** APIs returned by modules created so far, by module name. */
    mods: {},
  };
  const modules = [];
  const only = params.only ? String(params.only).split(',') : null;
  const skip = params.skip ? String(params.skip).split(',') : [];
  const failures = [];
  for (const [name, load] of MODULES) {
    if ((only && !only.includes(name)) || skip.includes(name)) continue;
    try {
      const mod = await load();
      const api = (await mod.create?.(ctx)) ?? {};
      modules.push({ name, api });
      ctx.mods[name] = api; // modules created later may talk to earlier ones
    } catch (err) {
      console.error(`[module ${name}] failed to start`, err);
      failures.push(`${name}: ${err?.message ?? err}`);
    }
  }
  if (failures.length) showErrors(failures);

  /* ------------------------------------------------------------------ */
  /* frame loop                                                          */
  /* ------------------------------------------------------------------ */
  const knownRipples = new WeakSet();
  const whirlPool = [0, 1, 2].map(() => ({ x: 0, z: 0, r: 0, a: 0 }));
  const focus = new THREE.Vector3();
  const speedMul = Number(params.speed) || 1;
  let last = performance.now(), fpsAcc = 0, fpsN = 0, debugEl = null;
  if (params.debug) {
    debugEl = document.createElement('pre');
    debugEl.style.cssText = 'position:fixed;left:8px;bottom:8px;margin:0;padding:6px 8px;font:11px/1.35 ui-monospace,monospace;color:#cfe;background:#0008;border-radius:6px;z-index:9999;pointer-events:none';
    document.body.appendChild(debugEl);
  }

  function applyOverrides() {
    if (params.phase != null) env.override.phase = Number(params.phase);
    if (params.weather) {
      const [kind, amt] = String(params.weather).split(':');
      const wv = { sun: 0, clouds: 0, rain: 0, wind: 0, fog: 0, waves: 0, windX: 0, gustWarn: 0 };
      const key = kind === 'sunny' ? 'sun' : kind;
      if (key in wv) wv[key] = amt != null ? Number(amt) : 0.7;
      if (key === 'wind') wv.windX = 0.6 * Math.sin(frame.time * 0.4);
      env.override.weather = wv;
    }
  }

  let sizeW = window.innerWidth, sizeH = window.innerHeight;
  function tick(now) {
    requestAnimationFrame(tick);
    if (window.innerWidth !== sizeW || window.innerHeight !== sizeH) resize();
    if (sizeW < 2 || sizeH < 2) { last = now; return; }
    const dtRaw = Math.min(0.25, (now - last) / 1000);
    last = now;
    frame.index++;
    frame.dtRaw = dtRaw;
    frame.time += dtRaw;
    const running = app.state === 'playing' || app.state === 'title' || app.state === 'dead' || app.state === 'arrived';
    const dt = running && !params.freeze ? Math.min(0.05, dtRaw) : 0;
    frame.dt = dt;

    if (dt > 0) {
      for (const m of modules) m.api.preUpdate?.(frame);
      for (let i = 0; i < speedMul; i++) {
        if ((app.attract || app.autopilot) && sim.phase === GamePhase.play) autopilot(sim, dt);
        sim.update(dt, dtRaw);
      }
    }
    frame.wdt = dt * (sim.phase === GamePhase.play ? sim.timeScale : 1);
    applyOverrides();

    // sim -> water: whirlpools, ripple rings, rock wakes
    water.whirls.length = 0;
    for (const w of sim.whirls) {
      if (Math.abs(w.d - sim.boat.d) < 1500 && water.whirls.length < 3) {
        const o = whirlPool[water.whirls.length];
        o.x = wx(w.x); o.z = wz(w.d); o.r = w.r * S; o.a = w.a;
        water.whirls.push(o);
      }
    }
    for (const r of sim.ripples) {
      if (knownRipples.has(r)) continue;
      knownRipples.add(r);
      const big = r.max > 60;
      water.addRipple(wx(r.x), wz(r.d), big ? 0.55 : 0.32, big ? -0.05 : -0.028, big ? 0.5 : 0.15);
    }
    if (frame.wdt > 0) {
      const half = water.ripples.extent * 0.5 / S;
      for (const r of sim.rocks) {
        if (Math.abs(r.d - sim.boat.d - 150) > half) continue;
        const rr = r.r * S;
        water.addWake(wx(r.x), wz(r.d) + rr * 0.9, rr * 0.55, 0.16, 0.5);
        water.addWake(wx(r.x), wz(r.d) - rr * 1.05, rr * 0.5, -0.12, 0.35);
      }
    }

    boat.update(frame, sim);
    focus.copy(boat.position);
    env.update(frame, sim, focus, boat.forward);
    water.update(frame, focus, boat.forward, boat.relSpeed);
    for (const m of modules) {
      try { m.api.update?.(frame); } catch (err) {
        if (!m.failed) { m.failed = true; console.error(`[module ${m.name}] update failed`, err); showErrors([`${m.name} (update): ${err?.message ?? err}`]); }
      }
    }
    cameraRig.update(frame, boat, sim);
    env.sky.position.copy(camera.position);
    env.sky.updateMatrix();
    env.sky.updateMatrixWorld(true);
    pipeline.render(frame);

    fpsAcc += dtRaw; fpsN++;
    if (fpsAcc >= 0.5) {
      frame.stats.fps = fpsN / fpsAcc; frame.stats.ms = (fpsAcc / fpsN) * 1000; fpsAcc = 0; fpsN = 0;
      if (debugEl) {
        const w = env.weather;
        debugEl.textContent = `${frame.stats.fps.toFixed(0)} fps  ${frame.stats.calls} calls  ${(frame.stats.triangles / 1000).toFixed(0)}k tris  [${quality.tier}]\n`
          + `state ${app.state}${app.attract ? ' (attract)' : ''}  cam ${cameraRig.mode}  d ${sim.boat.d.toFixed(0)}  speed ${boat.speed.toFixed(1)} m/s\n`
          + `phase ${env.phase.toFixed(2)} ${env.phaseName}  rain ${w.rain.toFixed(2)} wind ${w.wind.toFixed(2)} fog ${w.fog.toFixed(2)} waves ${w.waves.toFixed(2)} clouds ${w.clouds.toFixed(2)}\n`
          + `geo ${renderer.info.memory.geometries}  tex ${renderer.info.memory.textures}  programs ${renderer.info.programs?.length ?? 0}`;
      }
    }
  }

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    sizeW = w; sizeH = h;
    if (w < 2 || h < 2) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.pixelRatio));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    pipeline.resize();
    for (const m of modules) m.api.resize?.(w, h);
    events.emit('resize', w, h);
  }
  // Resize only at the start of tick: changing canvas size between frames
  // clears its contents while mobile browser chrome slides in and out.
  document.addEventListener('visibilitychange', () => { if (document.hidden && !app.attract && !params.nopause) app.pause(); last = performance.now(); });

  function showErrors(list) {
    let el = document.getElementById('ss3d-errors');
    if (!el) {
      el = document.createElement('pre');
      el.id = 'ss3d-errors';
      el.style.cssText = 'position:fixed;left:8px;top:8px;max-width:70vw;margin:0;padding:8px 10px;font:12px/1.4 ui-monospace,monospace;color:#fdd;background:#400c;border-radius:6px;z-index:10000;white-space:pre-wrap';
      document.body.appendChild(el);
    }
    el.textContent += list.join('\n') + '\n';
  }

  /* ---------- boot ---------- */
  ctx.modules = modules;
  const auto = params.autostart;
  if (auto) {
    const [mode, n] = String(auto).split(':');
    await begin(mode === 'journey' ? { mode: 'journey', journey: Number(n) || 1 } : { mode: 'endless', journey: null }, { instant: true });
  } else {
    await begin(null, { instant: true });
  }
  if (params.d) app.warp(Number(params.d));
  requestAnimationFrame((t0) => { last = t0; tick(t0); });
  return ctx;
}
