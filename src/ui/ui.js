// UI shell: title, HUD, banners, overlays and menu screens over the WebGL canvas.
// Plain DOM + CSS, mounted in ctx.uiRoot. See storage.js for the saved progress schema.
import './ui.css';
import './screens.css';
import './extras.css';
import { settings } from './settings.js';
import { storage } from './storage.js';
import { t, setLanguage } from './i18n/index.js';
import { h, relabel as relabelDom, isTouch, weatherName } from './screens/dom.js';
import { createHud } from './hud/hud.js';
import { createBanners, WeatherToasts } from './hud/banners.js';
import { createTitle } from './screens/title.js';
import { createPause } from './screens/pause.js';
import { createDeath } from './screens/death.js';
import { createArrival } from './screens/arrival.js';
import { createJourneys } from './screens/journeys.js';
import { createWhispers } from './screens/whispers.js';
import { createStats } from './screens/stats.js';
import { createSettings } from './screens/settingsScreen.js';
import { createHelp } from './screens/help.js';

// Sim toasts built with numbers inside: [pattern, English key with {n} and {m}].
const NUMBER_TOASTS = [[/^(\d+) in one sweep \u00b7 \+(\d+)$/, '{n} in one sweep \u00b7 +{m}']];

export async function create(ctx) {
  const { app, events, sim } = ctx;
  // ?lang=ru shows a language for testing without saving it
  setLanguage(ctx.params.lang ?? settings.get('language'));

  const root = h('div.ss-root');
  const prm = matchMedia('(prefers-reduced-motion: reduce)');
  let lastPointer = isTouch() ? 'touch' : 'mouse';
  let padSeen = false;
  let keyboardNav = false;

  /** Shared context for the pieces. */
  const ui = {
    ctx, settings, storage, root,
    get touch() { return lastPointer === 'touch'; },
    helpMode: () => (padSeen ? 'gamepad' : lastPointer === 'touch' ? 'touch' : 'keyboard'),
    reduceMotion: () => settings.get('reduceMotion') || prm.matches,
    weatherName,
    toastText(english) {
      if (english === 'the lotus is full — double-tap the water' && !ui.touch) {
        return t(padSeen ? 'the lotus is full — press X' : 'the lotus is full — press F');
      }
      for (const [re, key] of NUMBER_TOASTS) {
        const m = re.exec(english);
        if (m) return t(key, { n: m[1], m: m[2] });
      }
      return t(english);
    },
    open, back, begin, goHome, goJourneys, applyBests,
    focusCanvas() { if (document.activeElement && root.contains(document.activeElement)) document.activeElement.blur(); ctx.canvas?.focus?.({ preventScroll: true }); },
    sound(name) { try { ctx.mods.audio?.play?.(name); } catch { /* audio is optional */ } },
  };

  const hud = createHud(ui);
  const banners = createBanners(ui);
  const screens = {
    title: createTitle(ui),
    pause: createPause(ui),
    death: createDeath(ui),
    arrival: createArrival(ui),
    journeys: createJourneys(ui),
    whispers: createWhispers(ui),
    stats: createStats(ui),
    settings: createSettings(ui),
    help: createHelp(ui),
  };
  const live = h('div.ss-sr', { 'aria-live': 'polite', role: 'status' });
  root.append(hud.el, banners.el, ...Object.values(screens).map((s) => s.el), live);
  ctx.uiRoot.append(root);

  /* ---------------- routing ---------------- */
  const stack = []; // sub-screens opened over the base screen
  let current = null;
  let overlayReady = { dead: false, arrived: false };
  let overlayTimer = 0;

  function baseScreen() {
    switch (app.state) {
      case 'title': return 'title';
      case 'paused': return 'pause';
      case 'dead': return overlayReady.dead ? 'death' : null;
      case 'arrived': return overlayReady.arrived ? 'arrival' : null;
      default: return null;
    }
  }

  function refresh() {
    const want = stack.length ? stack[stack.length - 1] : baseScreen();
    const playing = app.state === 'playing' && !app.attract;
    root.classList.toggle('st-playing', playing);
    root.classList.toggle('st-paused', app.state === 'paused');
    root.classList.toggle('st-title', app.state === 'title');
    root.classList.toggle('has-sheet', !!stack.length);
    if (want === current) return;
    const prev = current ? screens[current] : null;
    if (prev) {
      prev.el.classList.remove('is-open', 'is-leaving');
      prev.el.inert = true;
      prev.onClose?.();
    }
    current = want;
    const next = want ? screens[want] : null;
    if (next) {
      next.onOpen?.();
      next.el.inert = false;
      next.el.classList.remove('is-leaving');
      // next frame so the transition runs from the closed state
      requestAnimationFrame(() => { if (current === want) next.el.classList.add('is-open'); });
      // Keyboard and gamepad users land on the first action; pointer users get no ring.
      const f = keyboardNav ? next.focusFirst?.() : next.el;
      if (f === next.el) next.el.tabIndex = -1;
      if (f) setTimeout(() => { if (current === want) f.focus({ preventScroll: true }); }, 60);
    } else if (playing) {
      ui.focusCanvas();
    }
  }

  function open(name) {
    if (!screens[name]) return;
    if (stack[stack.length - 1] !== name) stack.push(name);
    refresh();
  }
  function back() { stack.pop(); refresh(); }

  /** Start something from a menu: fade the current screen out quickly, then run. */
  function begin(fn) {
    if (app.busy) return;
    const s = current && screens[current];
    if (s) s.el.classList.add('is-leaving');
    stack.length = 0;
    overlayReady = { dead: false, arrived: false };
    clearTimeout(overlayTimer);
    Promise.resolve(fn()).finally(refresh);
  }
  function goHome() { begin(() => app.toTitle()); }
  function goJourneys() {
    if (app.state === 'title') { open('journeys'); return; }
    begin(async () => { await app.toTitle(); open('journeys'); });
  }

  /* ---------------- bests and run records ---------------- */
  function applyBests() {
    sim.bestScore = storage.bestScore;
    sim.bestDistance = storage.bestDistance;
  }
  applyBests();

  let weatherToasts = new WeatherToasts();
  let activeSeconds = 0;

  events.on('reset', () => { applyBests(); });
  events.on('start', (run, attract) => {
    // The title demo restarts itself after each demo death: keep any open menu.
    if (!attract) stack.length = 0;
    overlayReady = { dead: false, arrived: false };
    banners.clear();
    hud.reset();
    if (!attract) {
      weatherToasts.resetRun();
      if (run.mode === 'journey' && sim.level) banners.startIntro(sim.level);
      const guide = settings.get('hints') && !app.autopilot;
      if (guide) banners.startGuide();
      if ((storage.giftsSeen < 3 && !app.autopilot) || ctx.params.gifts) {
        banners.startGifts(guide ? 1.5 : 4, run.mode === 'journey');
      }
      const mode = localStorage.getItem('ss3d.camera');
      if (mode && ctx.cameraRig.mode !== mode && !ctx.params.cam) ctx.cameraRig.setMode(mode, true);
    }
    refresh();
  });
  events.on('state', () => refresh());

  events.on('death', () => {
    if (app.attract) return;
    const prevDist = storage.bestDistance, prevScore = storage.bestScore;
    const extraBests = storage.recordExtras(sim.extras?.stats);
    screens.death.capture(prevDist, prevScore, extraBests);
    finishRun(false);
    applyBests();
    banners.clear();
    clearTimeout(overlayTimer);
    overlayTimer = setTimeout(() => { overlayReady.dead = true; refresh(); }, 400);
  });
  events.on('arrive', () => {
    if (app.attract) return;
    const extraBests = storage.recordExtras(sim.extras?.stats);
    const bests = finishRun(true);
    screens.arrival.capture(bests ?? {}, extraBests);
    banners.clear();
    clearTimeout(overlayTimer);
    overlayTimer = setTimeout(() => { overlayReady.arrived = true; refresh(); }, 600);
  });

  function finishRun(completed) {
    if (app.run.mode === 'journey' && sim.level) {
      const { bests } = storage.recordJourney({
        level: sim.level.number, completed, blossoms: sim.blossoms, grace: Math.round(sim.score),
        butterflies: sim.journey.butterflies, durationSec: sim.elapsed, distanceLi: Math.floor(sim.distance / 100),
        gracePeak: sim.scorePeak, cause: completed ? 'landed' : sim.deathCause,
      });
      return bests;
    }
    storage.recordEndless({
      score: sim.score, distance: sim.distance, butterflies: sim.caught, gracePeak: sim.scorePeak,
      durationSec: sim.elapsed, cause: sim.deathCause,
    });
    return null;
  }

  /* ---------------- sim events ---------------- */
  const playingRun = () => !app.attract;
  events.on('quote', (text, omen) => {
    if (!playingRun()) return;
    storage.recordWhisper(text, omen);
    banners.showQuote(text, omen);
  });
  events.on('toast', (text) => { if (playingRun()) banners.showToast(text); });
  events.on('passBest', () => {
    if (!playingRun()) return;
    hud.onPassBest();
    banners.showToast('new distance record');
  });
  events.on('weather', (kind) => {
    if (!playingRun()) return;
    const text = weatherToasts.begin(kind, activeSeconds);
    if (text) banners.showToast(text);
  });
  events.on('catchAt', (c) => { if (playingRun() && c.kind === 'zen') storage.bump('golden'); });
  events.on('lotus', () => { if (playingRun()) storage.bump('lotuses'); });
  events.on('stillness', () => { if (playingRun()) storage.bump('stillness'); });
  events.on('shieldGain', () => { if (playingRun()) storage.bump('dragonflies'); });
  events.on('swing', () => { if (playingRun()) banners.onSwing(); });
  events.on('camera', (mode) => { if (playingRun() && app.state === 'playing') hud.showCamera(mode); });
  events.on('resize', () => { screens.journeys.resize?.(); });

  /* ---------------- settings ---------------- */
  function applyLook() {
    root.classList.toggle('reduce-motion', ui.reduceMotion());
    root.classList.toggle('hud-hidden', !settings.get('showHud'));
  }
  applyLook();
  prm.addEventListener?.('change', applyLook);
  settings.subscribe((key, value) => {
    if (key === 'language') {
      setLanguage(value);
      relabelDom(root);
      hud.relabel(); banners.relabel();
      for (const s of Object.values(screens)) s.relabel?.();
    } else if (key === 'reduceMotion' || key === 'showHud') applyLook();
  });

  /* ---------------- input mode and keyboard ---------------- */
  window.addEventListener('pointerdown', (e) => {
    const p = e.pointerType === 'touch' ? 'touch' : 'mouse';
    keyboardNav = false;
    if (p !== lastPointer || padSeen) { lastPointer = p; padSeen = false; root.dataset.input = p; }
  }, { passive: true, capture: true });
  window.addEventListener('keydown', (e) => {
    if (lastPointer === 'touch' || padSeen) { lastPointer = 'mouse'; padSeen = false; root.dataset.input = 'mouse'; }
    if (/^(Tab|Arrow|Enter|Escape| )/.test(e.key)) keyboardNav = true;
    if (e.key !== 'Escape') return;
    // Capture phase on window runs before input.js (window bubble); stop it so Esc acts once.
    const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (stack.length) { back(); stop(); }
    else if (app.state === 'paused') { app.resume(); stop(); }
    else if (app.state === 'playing' && (!ctx.mods.input || root.contains(e.target))) { app.pause(); stop(); }
  }, { capture: true });
  window.addEventListener('gamepadconnected', () => { padSeen = true; root.dataset.input = 'gamepad'; });
  // The input module knows the active device best (keyboard | touch | gamepad).
  const input = ctx.mods.input;
  const fromInput = (d) => {
    if (!d) return;
    padSeen = d === 'gamepad';
    if (padSeen) keyboardNav = true;
    if (d === 'touch') lastPointer = 'touch'; else if (d === 'keyboard') lastPointer = 'mouse';
    root.dataset.input = d === 'keyboard' ? 'mouse' : d;
    banners.relabel();
  };
  if (input?.device) fromInput(input.device);
  events.on('inputDevice', fromInput);
  root.dataset.input = lastPointer;

  if (!ctx.mods.input) {
    // Without the input module keep the H shortcut alive so the HUD can still be hidden.
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyH' && !e.target.closest?.('input,select,textarea')) settings.set('showHud', !settings.get('showHud'));
    });
  }

  refresh();

  // Debug: ?ui=stats|help|settings|whispers|journeys opens a screen on the title;
  // ?ui=pause pauses a few seconds into a run.
  const debugScreen = ctx.params.ui;
  if (debugScreen === 'pause') {
    events.on('start', (run, attract) => { if (!attract) setTimeout(() => { if (app.state === 'playing') app.pause(); }, 6000); });
  } else if (debugScreen && screens[debugScreen]) {
    const tryOpen = () => { if (app.state === 'title') open(debugScreen); else setTimeout(tryOpen, 500); };
    setTimeout(tryOpen, 1500);
  }

  return {
    preUpdate() {},
    update(frame) {
      const dt = frame.dtRaw;
      if (app.state === 'playing' && !app.attract) {
        activeSeconds += frame.dt;
        if (settings.get('showHud')) hud.update(dt);
        banners.update(dt);
      }
    },
    resize() { screens.journeys.resize?.(); },
    /** Show a short toast (English key, translated). */
    toast: (text) => banners.showToast(text),
    /** Open a menu screen by name: journeys | whispers | stats | settings | help. */
    open,
    /** Gamepad B: close the top sheet, or leave the pause screen. */
    navBack() {
      if (stack.length) back();
      else if (app.state === 'paused') app.resume();
    },
    /** Translate an English UI or sim string into the current language. */
    t,
    storage,
    dispose() { root.remove(); },
  };
}
