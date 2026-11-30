// Player input: keyboard, mouse, touch (control_input.dart gesture mode) and gamepad.
// Drives the sim only while playing without autopilot. Camera look works in any state.
import { settings } from './settings.js';
import { createPointer, DOUBLE_TAP_MS } from './input/pointer.js';
import { createGamepad } from './input/gamepad.js';

const STEER_RISE = 0.12, STEER_FALL = 0.08; // seconds to full / to zero
const KEY_STEER_MAX = 0.8; // u at full key press, before steerSensitivity
const PAD_LOOK_PX = 950; // px/s of look at full right stick

const GAME_KEYS = new Set(['KeyA', 'KeyD', 'KeyW', 'KeyS', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space',
  'KeyF', 'ShiftLeft', 'ShiftRight', 'KeyC', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Escape', 'KeyP', 'KeyM',
  'KeyH', 'KeyR', 'Enter', 'NumpadEnter']);

export async function create(ctx) {
  const { sim, app, cameraRig: rig, events, canvas } = ctx;
  const listeners = new Set();
  let device = matchMedia?.('(pointer: coarse)').matches ? 'touch' : 'keyboard';

  const keys = new Set();
  let keyU = 0, lastTap = -1e9, pollIndex = -1, wasDriving = false;

  const ctl = {
    sim, rig, settings,
    touch: { held: false, throttle: 0 },
    canDrive: () => app.state === 'playing' && !app.autopilot,
    setDevice,
    swing() { sim.requestSwing(); },
    stillness() { if (sim.stillnessReady) { sim.tryStillness(); haptic(35); } },
    /** A tap on the water: swing, or stillness on a quick second tap when the lotus is full. */
    tap() {
      const t = performance.now();
      if (t - lastTap <= DOUBLE_TAP_MS && sim.stillnessReady) {
        ctl.stillness();
        lastTap = -1e9;
      } else {
        sim.requestSwing();
        lastTap = t;
      }
    },
    touchRelease() {
      ctl.touch.held = false;
      ctl.touch.throttle = 0;
      if (ctl.canDrive()) { sim.laneHeld = false; sim.throttle = 0; }
    },
  };

  function setDevice(d) {
    if (d === device) return;
    device = d;
    for (const fn of [...listeners]) { try { fn(d); } catch (err) { console.error('[input] onDevice', err); } }
    events.emit('inputDevice', d);
  }

  function haptic(pattern) {
    if (app.attract || !settings.get('haptics') || device !== 'touch') return;
    if (!navigator.vibrate || (navigator.userActivation && !navigator.userActivation.hasBeenActive)) return;
    try { navigator.vibrate(pattern); } catch { /* unsupported */ }
  }

  /* ---------------- settings -> camera ---------------- */
  function bindSettings() {
    rig.sensitivity = settings.get('lookSensitivity');
    rig.autoCenter = settings.get('autoCenter');
  }
  bindSettings();
  const unsub = settings.subscribe((k) => { if (k === 'lookSensitivity' || k === 'autoCenter') bindSettings(); });

  /* ---------------- release ---------------- */
  function releaseAll() {
    keys.clear();
    keyU = 0;
    pointer.reset();
    ctl.touch.held = false; ctl.touch.throttle = 0;
    if (!app.autopilot) { sim.laneHeld = false; sim.throttle = 0; }
  }

  /* ---------------- keyboard ---------------- */
  function inUi(target) {
    if (!target || target === document.body || target === canvas) return false;
    return !!target.closest?.('input, select, textarea, button, [contenteditable], [role=switch], [role=slider]');
  }

  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (inUi(e.target)) return;
    const code = e.code;
    if (!GAME_KEYS.has(code)) return;
    e.preventDefault();
    setDevice('keyboard');
    const repeat = e.repeat;
    keys.add(code);
    if (repeat) return;
    const drive = ctl.canDrive();
    const ended = app.state === 'dead' || app.state === 'arrived';
    switch (code) {
      case 'Space': if (drive) sim.requestSwing(); break;
      case 'KeyF': case 'ShiftLeft': case 'ShiftRight': if (drive) ctl.stillness(); break;
      case 'KeyC': rig.next(); break;
      case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4': case 'Digit5': {
        const m = rig.modes[Number(code.slice(5)) - 1];
        if (m) rig.setMode(m);
        break;
      }
      case 'Escape': case 'KeyP':
        if (app.state === 'playing' || app.state === 'paused') app.togglePause();
        break;
      case 'KeyM': settings.set('muted', !settings.get('muted')); break;
      case 'KeyH': settings.set('showHud', !settings.get('showHud')); break;
      case 'KeyR': if (ended) app.restart(); break;
      case 'Enter': case 'NumpadEnter': if (ended) app.restart(); break;
      default: break;
    }
  }
  function onKeyUp(e) { keys.delete(e.code); }
  function onBlur() { releaseAll(); }
  function onVisibility() { if (document.hidden) releaseAll(); }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onVisibility);

  const pointer = createPointer({ canvas, ctl });
  const pad = createGamepad();

  const offs = [
    events.on('state', (next) => { if (next !== 'playing') releaseAll(); }),
    events.on('reset', () => releaseAll()),
    events.on('death', () => { if (!app.attract) releaseAll(); }),
    events.on('stillness', () => haptic(35)),
    events.on('crash', () => {
      if (app.attract) return;
      haptic([60, 30, 90]);
      if (settings.get('haptics') && device === 'gamepad') pad.rumble(0.9, 0.6, 320);
    }),
    events.on('catch', () => haptic(12)),
  ];

  /* ---------------- gamepad ---------------- */
  function pollPad(frame) {
    if (pollIndex === frame.index) return pad.state;
    pollIndex = frame.index;
    let s;
    try { s = pad.poll(); } catch { return pad.state; }
    if (!s.connected) return s;
    if (s.active) setDevice('gamepad');
    const p = s.pressed;
    if (p.START) {
      if (app.state === 'playing' || app.state === 'paused') app.togglePause();
      else if (app.state === 'dead' || app.state === 'arrived') app.restart();
    }
    if (p.Y) rig.next();
    if (ctl.canDrive()) {
      if (p.A) sim.requestSwing();
      if (p.X) ctl.stillness();
    } else if (p.A && (app.state === 'dead' || app.state === 'arrived')) {
      app.restart();
    }
    if (s.lookX || s.lookY) {
      const dt = frame.dtRaw;
      rig.look(s.lookX * PAD_LOOK_PX * dt, (settings.get('invertY') ? -1 : 1) * s.lookY * PAD_LOOK_PX * 0.7 * dt);
    }
    return s;
  }

  /* ---------------- per frame ---------------- */
  function preUpdate(frame) {
    const s = pollPad(frame);
    const dt = frame.dt;
    // keyboard: analog ramp
    const target = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    if (target !== 0 && Math.sign(target) === Math.sign(keyU || target)) {
      keyU += target * dt / STEER_RISE;
      keyU = Math.max(-1, Math.min(1, keyU));
    } else if (target !== 0) {
      keyU += target * dt / STEER_FALL; // reversing: fall through zero fast
    } else {
      const step = dt / STEER_FALL;
      keyU = Math.abs(keyU) <= step ? 0 : keyU - Math.sign(keyU) * step;
    }
    const drive = ctl.canDrive();
    if (!drive) { wasDriving = false; return; }
    if (!wasDriving) { wasDriving = true; sim.throttle = 0; sim.laneHeld = false; }

    const sens = settings.get('steerSensitivity');
    let u = keyU * KEY_STEER_MAX * sens;
    if (s.connected && s.steer) u += s.steer * sens;
    u = Math.max(-1, Math.min(1, u));
    if (u !== 0) sim.steerLaneVelocity(u, dt);

    const keyThr = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    sim.throttle = ctl.touch.throttle || keyThr || (s.connected ? s.throttle : 0);
    sim.laneHeld = ctl.touch.held || Math.abs(u) > 0.05;
  }

  function update(frame) {
    // keeps Start working while paused (preUpdate does not run then)
    if (frame.dt === 0) pollPad(frame);
  }

  return {
    preUpdate,
    update,
    reset: releaseAll,
    /** Last used: 'keyboard' | 'touch' | 'gamepad'. */
    get device() { return device; },
    /** fn(device) on change. Returns an unsubscribe function. */
    onDevice(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    releaseAll,
    dispose() {
      unsub();
      for (const off of offs) off();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      pointer.dispose();
    },
  };
}
