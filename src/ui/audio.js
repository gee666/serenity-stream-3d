// Game audio: Web Audio graph, loops from public/audio, procedural water and night,
// event one-shots. Port of audio_service.dart plus mixing, weather and stillness.
//
//   music ─ musicLP ─ musicBus ─┐
//   nature, night, rain, wind,  │
//   water ─ ambLP ─ ambBus ─────┼─ duck (pause) ─ master ─ makeup ─ limiter ─ out
//   one-shots, scrape ─ sfxBus ─┘
import { settings } from './settings.js';
import { prefetch, decodeAll, makeNoise, nightBuffer } from './audio/buffers.js';
import { createWaterSynth } from './audio/water.js';
import { chime, knock } from './audio/synth.js';
import { createExtrasAudio, EXTRA_GAIN } from './audio/extrasAudio.js';

// Relative levels (audio_service.dart: nature = 0.9 x music, scrape 0.7, swing 0.8).
const LEVEL = { music: 0.8, nature: 0.78, night: 0.5, rain: 0.95, wind: 0.9, scrape: 0.6, water: 0.85 };
const SHOT_GAIN = { swing: 0.8, catch: 0.9, zen: 0.95, lotus: 0.9, shield: 0.85, stillness: 0.95, death: 0.9, ...EXTRA_GAIN };
// Major pentatonic steps for combo catches (semitones above the file's pitch).
const COMBO_STEPS = [0, 2, 4, 7, 9, 12, 12, 12];
const MAX_VOICES = 20;

/** Perceptual slider curve. */
const curve = (v) => Math.pow(Math.max(0, Math.min(1, v)), 1.5);
const logLerp = (a, b, t) => Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * t);

export async function create(ctx) {
  const { app, env, events, sim, boat, water: waterField, camera, coords } = ctx;
  const vnoise = ctx.noise.vnoise;
  const raw = prefetch();

  /** @type {AudioContext|null} */
  let ac = null;
  let g = null; // graph nodes once built
  const buffers = new Map();
  const loops = {}; // name -> { src, gain }
  let voices = 0, paused = app.state === 'paused', scrapeOn = false, lastCombo = 1;
  let lastPan = 0, lastPanTime = -1, waterSynth = null, unlocked = false;
  const flowTmp = new ctx.THREE.Vector2(), camRight = new ctx.THREE.Vector3();
  const extras = createExtrasAudio({ ctx, addBuffer: (name, buf) => buffers.set(name, buf), play: (n, o) => play(n, o), panFor: (x, d) => panFor(x, d) });

  /* ---------------- unlock on the first gesture ---------------- */
  const GESTURES = ['pointerdown', 'pointerup', 'keydown', 'touchend', 'click'];
  function onGesture() { unlock(); }
  for (const e of GESTURES) window.addEventListener(e, onGesture, { capture: true, passive: true });

  function unlock() {
    if (!ac) {
      // Creating a context outside activation only yields a suspended context and a console warning.
      if (navigator.userActivation && !navigator.userActivation.isActive) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { ac = new AC({ latencyHint: 'interactive' }); } catch { return; }
      build();
    }
    if (ac.state !== 'running' && !document.hidden) ac.resume().catch(() => {});
    if (!unlocked) {
      unlocked = true;
      decodeAll(ac, raw, onBuffer);
    }
    // Gesture listeners stay cheap; they keep resuming a context that iOS/Safari interrupted.
  }

  function gainNode(v, dest) { const n = ac.createGain(); n.gain.value = v; if (dest) n.connect(dest); return n; }
  function filterNode(type, f, q, dest) {
    const n = ac.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q;
    if (dest) n.connect(dest); return n;
  }
  function set(param, v, tc = 0.08) { if (ac) param.setTargetAtTime(v, ac.currentTime, tc); }

  function build() {
    const limiter = ac.createDynamicsCompressor();
    limiter.threshold.value = -12; limiter.knee.value = 10; limiter.ratio.value = 3.5;
    limiter.attack.value = 0.008; limiter.release.value = 0.3;
    limiter.connect(ac.destination);
    const makeup = gainNode(1.5, limiter);
    const master = gainNode(0, makeup);
    const duck = gainNode(paused ? 0.2 : 1, master);
    const musicBus = gainNode(0, duck), ambBus = gainNode(0, duck), sfxBus = gainNode(0, duck);
    const musicLP = filterNode('lowpass', 20000, 0.5, musicBus);
    const ambLP = filterNode('lowpass', 20000, 0.5, ambBus);
    const windBP = filterNode('bandpass', 600, 0.9);
    const windLP = filterNode('lowpass', 900, 0.5);
    const windPan = ac.createStereoPanner(); windPan.connect(ambLP);
    const windGust = gainNode(0, windPan), windBody = gainNode(0.7, windPan);
    windBP.connect(windGust); windLP.connect(windBody);
    const rainLP = filterNode('lowpass', 6000, 0.4, ambLP);
    g = { limiter, master, duck, musicBus, ambBus, sfxBus, musicLP, ambLP, windBP, windLP, windPan, windGust, rainLP };
    applyVolumes(0.01);

    // Procedural layers need no files.
    const noise = { pink: makeNoise(ac, 'pink', 6, 11), brown: makeNoise(ac, 'brown', 7, 23) };
    g.noise = noise;
    const waterG = gainNode(LEVEL.water, ambLP);
    waterSynth = createWaterSynth(ac, waterG, noise, vnoise);
    const night = ac.createBufferSource();
    night.buffer = nightBuffer(ac); night.loop = true;
    const nightHP = filterNode('highpass', 400, 0.5, ambLP);
    loops.night = { src: night, gain: gainNode(0, nightHP) };
    night.connect(loops.night.gain);
    night.start();
    extras.build(ac, g);
  }

  function startLoop(name, buf, dest, initial = 0, rate = 1) {
    const src = ac.createBufferSource();
    src.buffer = buf; src.loop = true; src.playbackRate.value = rate;
    const gain = gainNode(initial, dest);
    src.connect(gain);
    src.start(ac.currentTime + 0.02);
    loops[name] = { src, gain };
  }

  function onBuffer(name, buf) {
    buffers.set(name, buf);
    if (name === 'music') startLoop('music', buf, g.musicLP);
    else if (name === 'nature') startLoop('nature', buf, g.ambLP);
    else if (name === 'rain') startLoop('rain', buf, g.rainLP);
    else if (name === 'wind') { startLoop('wind', buf, g.windLP); loops.wind.gain.connect(g.windBP); }
    else if (name === 'scrape') startLoop('scrape', buf, g.sfxBus);
  }

  /* ---------------- settings ---------------- */
  function applyVolumes(tc = 0.06) {
    if (!g) return;
    const muted = settings.get('muted');
    set(g.master.gain, muted ? 0 : curve(settings.get('masterVolume')), tc);
    set(g.musicBus.gain, curve(settings.get('musicVolume')), tc);
    set(g.ambBus.gain, curve(settings.get('ambienceVolume')), tc);
    set(g.sfxBus.gain, curve(settings.get('sfxVolume')), tc);
  }
  const unsub = settings.subscribe((key) => {
    if (key === 'muted' || key.endsWith('Volume')) applyVolumes();
  });

  /* ---------------- one-shots ---------------- */
  /**
   * @param {string} name asset name
   * @param {{gain?: number, rate?: number, detune?: number, pan?: number, delay?: number, force?: boolean}} [o]
   */
  function play(name, o = {}) {
    if (!ac || !g || ac.state !== 'running') return null;
    if (app.attract && !o.force) return null;
    const buf = buffers.get(name);
    if (!buf || voices >= MAX_VOICES) return null;
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = o.rate ?? 1;
    if (o.detune) src.detune.value = o.detune;
    const gn = gainNode((o.gain ?? 1) * (SHOT_GAIN[name] ?? 1));
    const pan = ac.createStereoPanner();
    pan.pan.value = Math.max(-1, Math.min(1, o.pan ?? 0));
    src.connect(gn).connect(pan).connect(g.sfxBus);
    voices++;
    src.onended = () => { voices--; try { pan.disconnect(); } catch { /* gone */ } };
    src.start(o.delay ? ac.currentTime + o.delay : 0);
    return src;
  }

  /** Pan for a sim-space point, relative to the camera's right vector. */
  function panFor(x, d) {
    const dx = coords.wx(x) - boat.position.x, dz = coords.wz(d) - boat.position.z;
    camRight.setFromMatrixColumn(camera.matrixWorld, 0);
    const side = dx * camRight.x + dz * camRight.z;
    return Math.max(-0.75, Math.min(0.75, side / (Math.abs(side) + 4)));
  }

  const offs = [
    events.on('swing', () => play('swing')),
    events.on('catchAt', (c) => { lastPan = panFor(c.x, c.d); lastPanTime = performance.now(); lastCombo = c.combo; }),
    events.on('catch', (isZen) => {
      const pan = performance.now() - lastPanTime < 100 ? lastPan : 0;
      if (isZen) { play('zen', { pan }); return; }
      const combo = Math.max(1, Math.min(8, performance.now() - lastPanTime < 100 ? lastCombo : sim.combo));
      play('catch', { pan, detune: COMBO_STEPS[combo - 1] * 100, gain: 1 - 0.015 * COMBO_STEPS[combo - 1] });
    }),
    events.on('lotus', () => play('lotus', { pan: performance.now() - lastPanTime < 100 ? lastPan : 0 })),
    events.on('shieldGain', () => play('shield')),
    events.on('shieldUse', () => play('shield', { rate: 0.84, gain: 1.05 })),
    events.on('stillness', () => play('stillness')),
    events.on('crash', () => { if (!app.attract && ac && g?.noise && ac.state === 'running') knock(ac, g.sfxBus, g.noise.pink, 0.42); }),
    events.on('death', () => { setScrape(false); play('death'); }),
    events.on('passBest', () => { if (!app.attract && ac?.state === 'running') chime(ac, g.sfxBus, [880, 1174.7], { gap: 0.16, gain: 0.1 }); }),
    events.on('arrive', () => { if (!app.attract && ac?.state === 'running') chime(ac, g.sfxBus, [587.3, 740, 880, 1174.7, 1480], { gap: 0.22, gain: 0.09, decay: 3 }); }),
    events.on('scrape', (on) => setScrape(on && !app.attract)),
    events.on('state', (next) => {
      setPaused(next === 'paused');
      if (next !== 'playing' && next !== 'paused') setScrape(false);
    }),
    events.on('reset', () => setScrape(false)),
  ];

  function setScrape(on) {
    scrapeOn = !!on;
    const l = loops.scrape;
    if (l) set(l.gain.gain, scrapeOn ? LEVEL.scrape : 0, scrapeOn ? 0.03 : 0.09);
  }

  function setPaused(p) {
    paused = !!p;
    if (!g) return;
    set(g.duck.gain, paused ? 0.2 : 1, paused ? 0.15 : 0.35);
  }

  /* ---------------- tab visibility ---------------- */
  function onVisibility() {
    if (!ac) return;
    if (document.hidden) ac.suspend().catch(() => {});
    else if (unlocked) ac.resume().catch(() => {});
  }
  document.addEventListener('visibilitychange', onVisibility);

  /* ---------------- per frame ---------------- */
  let stillS = 0, attractS = app.attract ? 1 : 0, fade = 0;
  function update(frame) {
    if (!ac || !g || ac.state !== 'running') return;
    const dt = frame.dtRaw;
    attractS += ((app.attract ? 1 : 0) - attractS) * Math.min(1, dt * 0.8);
    stillS = env.stillness;
    fade = Math.min(1, fade + dt / 4); // first fade in after unlock
    const w = env.weather, night = env.night;
    const tc = 0.25;

    // music: softer on the title, slowed and muffled in stillness, murmur when paused
    const mus = loops.music;
    if (mus) {
      set(mus.gain.gain, LEVEL.music * fade * (1 - 0.45 * attractS), tc);
      set(mus.src.playbackRate, 1 - 0.06 * stillS, 0.3);
    }
    set(g.musicLP.frequency, logLerp(20000, 1700, Math.max(stillS * 0.9, paused ? 0.85 : 0)), 0.2);

    // ambience: fog muffles, stillness more so
    const muffle = Math.max(stillS * 0.92, w.fog * 0.45, paused ? 0.7 : 0);
    set(g.ambLP.frequency, logLerp(20000, 700, muffle), 0.25);
    const nat = loops.nature;
    const nightMask = 1 - 0.55 * night;
    if (nat) set(nat.gain.gain, LEVEL.nature * fade * nightMask * (1 - 0.35 * w.rain) * (1 - 0.3 * attractS), 0.6);
    set(loops.night.gain.gain, LEVEL.night * fade * Math.max(0, (night - 0.25) / 0.75) * (1 - 0.8 * w.rain) * (1 - 0.4 * w.wind), 1.2);

    // weather loops: smoothed amounts (audio_service.dart: gain = amount)
    if (loops.rain) {
      set(loops.rain.gain.gain, LEVEL.rain * fade * Math.pow(w.rain, 0.8), 0.8);
      set(g.rainLP.frequency, 2500 + 4500 * w.rain, 0.8); // tops out at 7 kHz: soft, never hissy
    }
    if (loops.wind) {
      const gust = env.wind.gust ?? 0, t = frame.time;
      set(loops.wind.gain.gain, LEVEL.wind * fade * Math.pow(w.wind, 0.85) * (0.75 + 0.35 * gust), 0.35);
      set(g.windGust.gain, 0.25 + 1.1 * gust, 0.25);
      set(g.windBP.frequency, 380 + 900 * gust + 500 * vnoise(t * 0.23, 5.5), 0.3);
      set(g.windBP.Q, 0.9 + 1.4 * gust, 0.3);
      camRight.setFromMatrixColumn(camera.matrixWorld, 0);
      set(g.windPan.pan, -0.45 * (env.wind.x * camRight.x + env.wind.z * camRight.z), 0.6);
    }

    // procedural water
    if (waterSynth) {
      const f = waterField.flowAt(boat.position.x, boat.position.z, flowTmp);
      const along = f ? f.x * boat.forward.x + f.y * boat.forward.z : 0;
      waterSynth.update(frame.dt > 0 ? dt : 0, {
        relSpeed: boat.speed - along,
        heave: boat.heave, pitch: boat.pitch,
        waves: w.waves,
        level: fade * (1 - 0.3 * attractS) * (boat.sink > 0.6 ? 0.4 : 1),
        active: app.state === 'playing' || app.attract,
      });
    }
    extras.update(frame.dt > 0 ? dt : 0, fade, attractS);
    if (loops.scrape && scrapeOn) set(loops.scrape.gain.gain, LEVEL.scrape * (0.6 + 0.4 * Math.min(1, boat.speed / 10)), 0.1);
  }

  return {
    update,
    unlock,
    play,
    setPaused,
    get context() { return ac; },
    get ready() { return !!ac && ac.state === 'running'; },
    /** Debug: which buffers have decoded. */
    get loaded() { return [...buffers.keys()]; },
    dispose() {
      for (const off of offs) off();
      extras.dispose();
      unsub();
      document.removeEventListener('visibilitychange', onVisibility);
      for (const e of GESTURES) window.removeEventListener(e, onGesture, { capture: true });
      ac?.close().catch(() => {});
    },
  };
}
