// Persistent user settings shared by ui, input and audio. OWNED BY THE LEAD.
// Add a key by adding a default here (ask the lead), never by writing ad-hoc
// localStorage entries for settings.
const KEY = 'ss3d.settings.v1';

export const DEFAULTS = Object.freeze({
  masterVolume: 0.8, // 0..1
  musicVolume: 0.6,
  ambienceVolume: 0.75,
  sfxVolume: 0.85,
  muted: false,
  lookSensitivity: 1, // 0.3..2.5
  steerSensitivity: 1, // 0.4..2
  invertY: false,
  autoCenter: true, // first-person view eases back to the bow
  language: 'en', // 'en' | 'ru' | 'bg' | 'es'
  showHud: true,
  mobileStartingView: 'chase',
  reduceMotion: false, // no camera shake / fov kick
  haptics: true,
});

const listeners = new Set();
let data = { ...DEFAULTS };
try {
  const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
  for (const k in DEFAULTS) if (typeof raw[k] === typeof DEFAULTS[k]) data[k] = raw[k];
} catch { /* first run or storage blocked */ }

export const settings = {
  startingView(mobile) {
    if (mobile) return data.mobileStartingView;
    try { return localStorage.getItem('ss3d.camera') ?? 'chase'; } catch { return 'chase'; }
  },
  setStartingView(mobile, mode) {
    if (mobile) this.set('mobileStartingView', mode);
    else {
      try { localStorage.setItem('ss3d.camera', mode); } catch { /* session only */ }
    }
  },
  get(key) { return data[key]; },
  all() { return { ...data }; },
  set(key, value) {
    if (!(key in DEFAULTS) || data[key] === value) return;
    data[key] = value;
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* ignore */ }
    for (const fn of [...listeners]) fn(key, value);
  },
  reset() { for (const k in DEFAULTS) settings.set(k, DEFAULTS[k]); },
  /** fn(key, value) on every change. Returns an unsubscribe function. */
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};
