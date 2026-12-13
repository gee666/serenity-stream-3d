// Control help for keyboard and mouse, touch and gamepad (control_help.dart, extended for the web).
import { h } from './dom.js';
import { t } from '../i18n/index.js';
import { icons } from '../hud/icons.js';

// [key copy, action copy]. Action strings with two leading spaces are the original's keys.
const SETS = {
  keyboard: [
    ['A / D  ·  ← →', '  guide the boat'],
    ['W / S  ·  ↑ ↓', '  paddle / hold back'],
    ['Space  ·  click', '  swing the butterfly net'],
    ['F  ·  double-click', '  enter Stillness when the lotus is full'],
    ['drag  ·  wheel', 'look around · zoom'],
    ['C  ·  1–5', 'change view'],
    ['Esc  ·  P', 'pause'],
    ['M  ·  H', 'mute · hide the HUD'],
  ],
  touch: [
    ['slide anywhere', '  guide the boat'],
    ['slide up / down', '  paddle / hold back'],
    ['tap', '  swing the butterfly net'],
    ['double-tap', '  enter Stillness when the lotus is full'],
    ['two fingers', 'look around'],
    [{ html: icons.camera }, 'change view'],
    [{ html: icons.pause }, 'pause'],
  ],
  gamepad: [
    ['left stick', '  guide the boat'],
    ['right trigger  ·  left trigger', '  paddle / hold back'],
    ['A', '  swing the butterfly net'],
    ['X', '  enter Stillness when the lotus is full'],
    ['right stick', 'look around'],
    ['Y', 'change view'],
    ['Start', 'pause'],
    ['d-pad  ·  A  ·  B', 'menus · move, choose, back'],
  ],
};
export const HELP_MODES = ['keyboard', 'touch', 'gamepad'];
const MODE_LABELS = { keyboard: 'keyboard & mouse', touch: 'touch', gamepad: 'gamepad' };

const tr = (s) => t(s).replace(/^\s+/, '');

function helpRows(mode) {
  return h('dl.ss-help-rows', null, SETS[mode].map(([k, a]) => [
    h('dt', typeof k === 'string' ? { text: k.split('  ·  ').map((s) => t(s)).join('  ·  ') } : k),
    h('dd', { text: tr(a) }),
  ]));
}

/** Full help block with a mode switcher (settings, pause). */
export function controlHelp(initialMode, { explain = true } = {}) {
  let mode = initialMode;
  const rowsHost = h('div.ss-help-host');
  const tabs = h('div.ss-tabs', { role: 'tablist' });
  const render = () => {
    rowsHost.replaceChildren(helpRows(mode));
    tabs.replaceChildren(...HELP_MODES.map((m) => h('button.ss-tab', {
      type: 'button', role: 'tab', 'aria-selected': String(m === mode), text: t(MODE_LABELS[m]),
      on: { click: () => { mode = m; render(); tabs.querySelector(`[aria-selected=true]`)?.focus(); } },
    })));
  };
  render();
  const el = h('div.ss-help', null, tabs, rowsHost, explain && h('p.ss-help-text', {
    i18n: 'Catch butterflies for grace. Golden ones whisper. Stones end the journey. Banks drain the spirit. Lotus restores it. Double-tap for Stillness when the lotus is full. Reach the landing to finish a journey.',
  }), explain && h('p.ss-help-text.dim', {
    i18n: 'Gentle, flowing and lively describe route challenge. Later journeys alternate with breathers. Rain, wind, fog and waves change the river briefly, with calm stretches between.',
  }));
  return { el, relabel: render };
}
