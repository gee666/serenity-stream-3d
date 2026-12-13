// Intentions (endless mode): three small goals under the grace counter.
// Each row is a progress mark plus its text. At the start of a run and when a new set is
// dealt all three rows are open; during play they fold to three marks, and a row opens
// again for a few seconds when its progress changes. Fulfilling all three plays a short
// ceremony in the middle of the screen before the new set slides in.
import { h } from '../screens/dom.js';
import { t } from '../i18n/index.js';
import { icons } from './icons.js';

const R = 7, CIRC = 2 * Math.PI * R;
const OPEN_START = 9, OPEN_PROGRESS = 3.6, OPEN_DONE = 4.5, HOLD = 3.6;

/** English intention text with its target filled in, translated. */
export const intentionText = (it) => t(it.text, { n: it.target });

function markSvg() {
  const s = R * 2 + 4;
  return `<svg class="int-ring" viewBox="0 0 ${s} ${s}" aria-hidden="true">` +
    `<circle class="r-bg" cx="${s / 2}" cy="${s / 2}" r="${R}"/>` +
    `<circle class="r-fg" cx="${s / 2}" cy="${s / 2}" r="${R}" stroke-dasharray="${CIRC}" stroke-dashoffset="${CIRC}" transform="rotate(-90 ${s / 2} ${s / 2})"/>` +
    `<path class="r-tick" d="M${s / 2 - 3.4} ${s / 2 + .2}l2.3 2.3 4.6-4.9" pathLength="1"/></svg>`;
}

function makeRow() {
  const mark = h('span.int-mark', { html: markSvg() });
  const fg = mark.querySelector('.r-fg');
  const txt = h('span.int-txt');
  const cnt = h('span.int-cnt');
  const el = h('div.int-row', null, mark, h('span.int-body', null, txt, cnt));
  return { el, fg, txt, cnt, open: 0, key: '' };
}

/** Static list for the pause screen. */
export function intentionsList(list) {
  const items = list.map((it) => {
    const li = h(`li${it.done ? '.done' : ''}`, null,
      h('span.int-mark', { html: markSvg() }),
      h('span.int-txt', { text: intentionText(it) }),
      h('span.int-cnt', { text: it.done ? '' : `${it.progress} / ${it.target}` }));
    li.querySelector('.r-fg').setAttribute('stroke-dashoffset', String(CIRC * (1 - Math.min(1, it.progress / Math.max(1, it.target)))));
    return li;
  });
  return h('ul.int-list', null, items);
}

export function createIntentions(ui) {
  const { ctx } = ui;
  const head = h('div.int-head');
  const rows = [makeRow(), makeRow(), makeRow()];
  const el = h('div.hud-int', { 'aria-hidden': 'true' }, head, rows.map((r) => r.el));
  el.hidden = true;

  const cerTitle = h('div.cer-title');
  const cerLine = h('div.cer-line');
  const ceremony = h('div.hud-ceremony', { role: 'status' },
    h('div.cer-marks', null, [0, 1, 2].map(() => h('span.cer-mark', { html: icons.intention }))), cerTitle, cerLine);

  /** What the rows show: copies, so the sim can replace its list while we hold. */
  let shown = [];
  let headT = 0, headKey = '', hold = 0, pendingDeal = false, round = 0;

  const active = () => !ctx.app.attract && ctx.app.run?.mode !== 'journey';
  const extras = () => ctx.sim.extras;

  function snapshot() {
    shown = (extras()?.intentions ?? []).map((it) => ({ text: it.text, target: it.target, progress: it.progress, done: it.done }));
  }

  function renderRow(i) {
    const r = rows[i], s = shown[i];
    r.el.hidden = !s;
    if (!s) return;
    const key = `${s.text}|${s.target}|${s.progress}|${s.done}`;
    if (key === r.key) return;
    r.key = key;
    r.txt.textContent = intentionText(s);
    r.cnt.textContent = s.done ? '' : `${s.progress} / ${s.target}`;
    r.fg.setAttribute('stroke-dashoffset', String(CIRC * (1 - Math.min(1, s.progress / Math.max(1, s.target)))));
    r.el.classList.toggle('done', s.done);
  }
  function render() { for (let i = 0; i < 3; i++) renderRow(i); }

  // On phones the HUD shows progress rings; Pause has the full goal list.
  function openRow(i, sec) {
    if (ctx.quality.mobile) return;
    const r = rows[i];
    r.open = Math.max(r.open, sec);
    r.el.classList.add('open');
  }
  function openAll(sec, headText) {
    if (ctx.quality.mobile) return;
    for (let i = 0; i < rows.length; i++) openRow(i, sec);
    headKey = headText;
    head.textContent = t(headText);
    headT = sec;
    el.classList.add('head-on');
  }
  function flash(r, cls) {
    r.el.classList.remove(cls);
    void r.el.offsetWidth; // restart the animation (event-driven, not per frame)
    r.el.classList.add(cls);
  }

  function reset() {
    hold = 0; pendingDeal = false; round = 0;
    ceremony.classList.remove('on');
    el.classList.remove('complete', 'dealt');
    for (const r of rows) { r.open = 0; r.key = ''; r.el.classList.remove('open', 'bump', 'ticked'); }
    el.hidden = !active();
    if (el.hidden) return;
    snapshot();
    render();
    openAll(OPEN_START, 'intentions');
  }

  const offs = [
    ctx.events.on('intentionProgress', (i, it) => {
      if (!active() || hold > 0 || !shown[i]) return;
      shown[i].progress = it.progress;
      renderRow(i);
      openRow(i, OPEN_PROGRESS);
      flash(rows[i], 'bump');
    }),
    ctx.events.on('intention', (i, it) => {
      if (!active() || !shown[i]) return;
      shown[i].progress = it.target;
      shown[i].done = true;
      renderRow(i);
      openRow(i, OPEN_DONE);
      flash(rows[i], 'ticked');
    }),
    ctx.events.on('intentionsComplete', (r) => {
      if (!active()) return;
      round = r;
      hold = HOLD;
      cerTitle.textContent = t('all three intentions fulfilled');
      cerLine.textContent = t('the lotus is full');
      ceremony.classList.remove('on');
      void ceremony.offsetWidth;
      if (!ctx.quality.mobile) ceremony.classList.add('on');
      el.classList.add('complete');
      for (let i = 0; i < rows.length; i++) openRow(i, HOLD);
    }),
    ctx.events.on('intentionsDealt', () => { if (active()) pendingDeal = true; }),
  ];

  function update(dt) {
    if (el.hidden) return;
    if (hold > 0) {
      hold -= dt;
      if (hold <= 0) {
        ceremony.classList.remove('on');
        el.classList.remove('complete');
        if (pendingDeal) {
          pendingDeal = false;
          snapshot();
          for (const r of rows) r.key = '';
          render();
          el.classList.remove('dealt');
          void el.offsetWidth;
          el.classList.add('dealt');
          openAll(7, 'new intentions');
        }
      }
    } else {
      // keep in step even if an event was missed (cheap: three numbers)
      const list = extras()?.intentions;
      if (list && list.length === shown.length) {
        for (let i = 0; i < list.length; i++) {
          if (list[i].progress !== shown[i].progress || list[i].done !== shown[i].done || list[i].text !== shown[i].text) {
            shown[i] = { text: list[i].text, target: list[i].target, progress: list[i].progress, done: list[i].done };
            renderRow(i);
          }
        }
      }
    }
    for (const r of rows) {
      if (r.open > 0 && (r.open -= dt) <= 0) r.el.classList.remove('open');
    }
    if (headT > 0 && (headT -= dt) <= 0) el.classList.remove('head-on');
  }

  function relabel() {
    for (const r of rows) r.key = '';
    render();
    if (headKey) head.textContent = t(headKey);
    if (ceremony.classList.contains('on')) {
      cerTitle.textContent = t('all three intentions fulfilled');
      cerLine.textContent = t('the lotus is full');
    }
  }

  return {
    el, ceremony, reset, update, relabel,
    get round() { return round; },
    dispose() { for (const off of offs) off(); },
  };
}
