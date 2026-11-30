// Tiny DOM helpers shared by the screens. No framework.
import { t } from '../i18n/index.js';

/**
 * h('div.cls1.cls2', { attr: v, on: { click }, text, html, i18n }, children...)
 * `i18n: 'english'` sets the text and re-translates it on language change (see relabel()).
 */
export function h(tag, props, ...children) {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (props) {
    for (const k in props) {
      const v = props[k];
      if (v == null || v === false) continue;
      if (k === 'on') for (const ev in v) el.addEventListener(ev, v[ev]);
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'i18n') { el.dataset.i18n = v; el.textContent = t(v); }
      else if (k === 'i18nAria') { el.dataset.i18nAria = v; el.setAttribute('aria-label', t(v)); }
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'class') el.className += (el.className ? ' ' : '') + v;
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const c of children.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

/** Re-translate every [data-i18n] text and [data-i18n-aria] label under root. */
export function relabel(root) {
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
}

/** A menu button. `kind`: 'primary' (upright caps), 'option' (italic), 'link' (small italic). */
export function button(english, onClick, kind = 'option', extra = {}) {
  return h(`button.ss-btn.ss-${kind}`, { type: 'button', i18n: english, on: { click: onClick }, ...extra });
}

export function hairline(cls = '') { return h(`div.ss-hair${cls ? '.' + cls : ''}`, { 'aria-hidden': 'true' }); }

/** Arrow-key focus movement between the focusable children of `el` (vertical or horizontal). */
export function arrowNav(el) {
  el.addEventListener('keydown', (e) => {
    const keys = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
    if (!(e.key in keys)) return;
    const tgt = e.target;
    if (tgt.matches('input[type=range], select, input[type=text]')) return;
    const items = [...el.querySelectorAll('button:not([disabled]), [role=switch], select, input, a[href]')]
      .filter((n) => n.offsetParent !== null);
    const i = items.indexOf(document.activeElement);
    const next = i < 0 ? items[0] : items[(i + keys[e.key] + items.length) % items.length];
    next?.focus();
    e.preventDefault();
    e.stopPropagation();
  });
}

export function formatDuration(seconds) {
  const s0 = Math.max(0, Math.round(seconds));
  const hh = Math.floor(s0 / 3600), m = Math.floor((s0 % 3600) / 60), s = s0 % 60;
  if (hh > 0) return t('{h}h {m}m {s}s', { h: hh, m, s });
  if (m > 0) return t('{m}m {s}s', { m, s });
  return t('{s}s', { s });
}

export function journeyTime(seconds) {
  const n = Math.round(seconds);
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
}

export const journeyName = (n) => t('journey № {number}', { number: n });

const WEATHER_NAMES = ['calm sky', 'sunny', 'clouds', 'rain', 'wind', 'fog', 'waves'];
export const weatherName = (kind) => t(WEATHER_NAMES[kind] ?? 'calm sky');
export const journeyConditions = (spec) => `${t(spec.challenge)} · ${weatherName(spec.forecast)}`;

/** Quiet, deterministic line per journey number (journey_lines.dart). */
export const JOURNEY_LINES = [
  'a reed bends where the morning first touches the water',
  'the river carries a little of the sky',
  'rain gathers softly in the folds of a leaf',
  'beyond the willow, another bend waits',
  'the last light rests on a stone',
  'a cloud leaves its shadow on the current',
  'no two ripples remember the same shore',
  'the wind turns a fallen leaf toward home',
  'mist keeps the far bank to itself',
  'a small lantern waits for the dusk',
  'the water takes its time beneath the bridge',
  'morning opens between the reeds',
  'one blossom drifts where the moon has been',
  'the rain has no need to hurry',
  'a butterfly crosses the silence of noon',
  'under the pine, the river deepens',
  'evening gathers along the sand',
  'the willow trails its fingers through the light',
  'a distant shore grows pale with dawn',
  'the clouds move on; the water stays',
  'a ripple loosens the reflection of a star',
  'golden leaves turn slowly in the shallows',
  'the night is wide enough for one small boat',
  'sunlight settles in the spaces between waves',
  'the reeds remember yesterday’s wind',
  'a bird leaves the river without a sound',
  'the bend ahead holds the first blue of evening',
  'beneath the fog, the current knows its way',
  'a little rain, and the stones shine again',
  'the far shore fades; the near water is clear',
];
export function journeyLine(n) {
  // Dart ints are 64-bit; BigInt keeps the original index.
  const v = (BigInt(n) * 1103515245n + 12345n) & 0x7fffffffn;
  return JOURNEY_LINES[Number(v % BigInt(JOURNEY_LINES.length))];
}

/** True when the device is primarily touch. */
export const isTouch = () => matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches);
