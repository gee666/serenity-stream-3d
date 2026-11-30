// The journeys: a river of numbered stops (journeys_screen.dart). Three unknown stops
// fade in above the frontier; landed journeys flow below it, newest first.
import { h, journeyName, journeyConditions } from './dom.js';
import { t } from '../i18n/index.js';
import { sheet } from './shell.js';
import { lotus } from '../hud/icons.js';

const FUTURE_H = 64, ROW_H = 116;
const FADE = [0.14, 0.26, 0.42];
const SCALE = [0.6, 0.72, 0.85];

export function createJourneys(ui) {
  const { ctx } = ui;
  const s = sheet(ui, 'journeys', 'the journeys');
  const river = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  river.setAttribute('class', 'jr-river');
  river.setAttribute('aria-hidden', 'true');
  const list = h('div.jr-list', { role: 'list' });
  const wrap = h('div.jr-wrap', null, river, list);
  s.body.append(wrap);
  s.body.classList.add('jr-body');

  let rows = [];
  let next = 1;
  let selecting = false;

  function build() {
    next = ui.storage.nextJourney;
    const total = ui.storage.journeyTotals;
    s.sub.textContent = t(total.blossoms === 1 ? '{count} blossom gathered' : '{count} blossoms gathered', { count: total.blossoms });
    rows = [];
    list.replaceChildren();
    for (let index = 0, n = next + 3; n >= 1; n--, index++) {
      const spec = ctx.journeySpec(n);
      const future = n > next;
      const rec = ui.storage.journey(n);
      const left = n % 2 === 1;
      const circle = h('span.jr-node', { text: future ? '·' : String(n), style: future ? { transform: `scale(${SCALE[index]})` } : null });
      let row;
      if (future) {
        row = h('div.jr-row.future', { role: 'listitem', 'aria-label': t('the unknown'), style: { height: `${FUTURE_H}px`, opacity: FADE[index] } }, circle);
      } else {
        const earned = rec.completed ? t(rec.blossoms === 1 ? '{count} blossom gathered' : '{count} blossoms gathered', { count: rec.blossoms }) : '';
        const info = h(`div.jr-info${left ? '.left' : '.right'}`, null,
          h('div.jr-name', { text: journeyName(n) }),
          h('div.jr-cond', { text: `${journeyConditions(spec)} · ${t('{distance} li', { distance: Math.round(spec.length / 100) })}` }),
          rec.completed ? h('div.jr-blooms', null, Array.from({ length: rec.blossoms }, () => h('span', { html: lotus() }))) : null,
          rec.bestGrace > 0 ? h('div.jr-best', { text: t('grace {grace}', { grace: rec.bestGrace }) }) : null);
        row = h(`button.jr-row${n === next ? '.current' : ''}`, {
          type: 'button', role: 'listitem',
          'aria-label': `${journeyName(n)}. ${t(spec.challenge)}. ${t('forecast: {weather}', { weather: ui.weatherName(spec.forecast) })}${earned ? '. ' + earned : ''}`,
          style: { height: `${ROW_H}px` },
          on: { click: () => begin(n, row) },
        }, circle, info);
      }
      row.dataset.n = String(n);
      row.dataset.side = left ? 'l' : 'r';
      rows.push({ row, n, future, index });
      list.append(row);
    }
    layout();
  }

  function nodeX(w, n) { return w / 2 + (n % 2 === 1 ? -1 : 1) * Math.min(76, w * 0.18); }

  function layout() {
    const w = list.clientWidth || 360;
    let y = 0;
    const pts = [];
    for (const r of rows) {
      const hgt = r.future ? FUTURE_H : ROW_H;
      const x = nodeX(w, r.n);
      r.row.style.setProperty('--x', `${x}px`);
      pts.push([x, y + hgt / 2, r.future ? FADE[r.index] : 1]);
      y += hgt;
    }
    const H = y + 120;
    river.setAttribute('viewBox', `0 0 ${w} ${H}`);
    river.style.height = `${H}px`;
    // one cubic path from above the first stop to below the last
    const all = [[pts[0][0], -40], ...pts, [pts[pts.length - 1][0], H]];
    let d = `M${all[0][0]} ${all[0][1]}`;
    for (let i = 1; i < all.length; i++) {
      const [x0, y0] = all[i - 1], [x1, y1] = all[i];
      const my = (y0 + y1) / 2;
      d += ` C${x0} ${my} ${x1} ${my} ${x1} ${y1}`;
    }
    const fadeStop = (pts[2]?.[1] ?? 0) / H;
    river.innerHTML =
      `<defs><linearGradient id="jr-g" x1="0" y1="0" x2="0" y2="1">` +
      `<stop offset="0" stop-color="#9fc4c9" stop-opacity="0"/><stop offset="${fadeStop}" stop-color="#9fc4c9" stop-opacity=".16"/>` +
      `<stop offset="${(pts[3]?.[1] ?? 0) / H}" stop-color="#9fc4c9" stop-opacity=".28"/><stop offset=".92" stop-color="#9fc4c9" stop-opacity=".22"/><stop offset="1" stop-color="#9fc4c9" stop-opacity="0"/></linearGradient></defs>` +
      `<path d="${d}" fill="none" stroke="url(#jr-g)" stroke-width="30" stroke-linecap="round"/>` +
      `<path d="${d}" fill="none" stroke="#cfd9d2" stroke-opacity=".22" stroke-width="1.2" stroke-linecap="round"/>`;
  }

  function scrollToCurrent() {
    const cur = rows.find((r) => r.n === next);
    if (!cur) return;
    const sc = s.scroll;
    const top = cur.row.offsetTop + list.offsetTop + ROW_H / 2;
    sc.scrollTop = Math.max(0, top - sc.clientHeight * 0.4);
  }

  function begin(n, row) {
    if (selecting) return;
    selecting = true;
    row.classList.add('selecting');
    setTimeout(() => { selecting = false; ui.begin(() => ctx.app.startJourney(n)); }, ui.reduceMotion() ? 0 : 180);
  }

  return {
    el: s.el,
    onOpen() { selecting = false; build(); requestAnimationFrame(() => { layout(); scrollToCurrent(); }); },
    resize() { if (rows.length) layout(); },
    focusFirst: () => rows.find((r) => r.n === next)?.row ?? s.back,
    relabel() { build(); },
  };
}
