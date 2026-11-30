// Statistics (stats_screen.dart): journeys, the endless river, lifetime, recent trips.
import { h, formatDuration, journeyName } from './dom.js';
import { t } from '../i18n/index.js';
import { sheet } from './shell.js';
import { icons } from '../hud/icons.js';
import { RUN_STATS } from './gifts.js';

export function createStats(ui) {
  const s = sheet(ui, 'stats', 'statistics');

  const card = (label, value, sub, icon) => h('div.st-card', null,
    icon ? h(`span.st-ico.gi-${icon}`, { html: icons[icon] }) : null,
    h('div.st-val', { text: String(value) }), h('div.st-lab', { text: t(label) }),
    sub ? h('div.st-sub', { text: sub }) : null);
  const section = (key) => h('h3.ss-section', { text: t(key) });
  const grid = (cards) => h('div.st-grid', null, cards);

  function date(ts) {
    const d = new Date(ts), two = (v) => String(v).padStart(2, '0');
    return `${d.getFullYear()}.${two(d.getMonth() + 1)}.${two(d.getDate())}  ${two(d.getHours())}:${two(d.getMinutes())}`;
  }

  function runTile(r) {
    const stone = /rock|stone/i.test(r.cause ?? '');
    let mode = t('the endless river');
    if (r.mode === 'journey' && r.level) {
      const len = ui.ctx.journeySpec(r.level).length;
      mode = `${journeyName(r.level)} · ${r.completed ? t('landed') : Math.max(0, Math.min(99, Math.round((r.distanceLi * 100 / len) * 100))) + '%'}`;
    }
    return h('li.st-run', null,
      h('span.st-run-ico', { html: r.completed ? icons.blossom : stone ? icons.stone : icons.gust }),
      h('div.st-run-main', null,
        h('div.st-run-when', { text: `${ui.storage.name}  ·  ${date(r.ts)}` }),
        h('div.st-run-mode', { text: mode }),
        h('div.st-run-nums', null,
          h('b', { text: String(r.distanceLi) }), h('span', { text: t(' li   ') }),
          h('b', { text: String(r.butterflies) }), h('span', { text: t(' butterflies   grace ') }),
          h('b', { text: String(r.gracePeak) }))));
  }

  function render() {
    const st = ui.storage;
    s.title.textContent = t('the journey of {username}', { username: st.name === 'wanderer' ? t('wanderer') : st.name });
    const j = st.journeyTotals, T = st.totals;
    const runs = st.runs.slice(0, 30);
    s.body.replaceChildren(h('div.st-wrap', null,
      section('journeys'),
      grid([card('blossoms gathered', j.blossoms), card('journeys passed', j.completed), card('journeys attempted', j.attempts)]),
      section('the endless river'),
      grid([
        card('trips', T.endlessRuns),
        card('best distance', t('{distance} li', { distance: Math.floor(st.bestDistance / 100) })),
        card('highest grace', Math.max(T.endlessBestGrace, st.bestScore)),
        card('butterflies caught', T.endlessButterflies),
        card('time on the river', formatDuration(T.endlessSec)),
      ]),
      section('a lifetime on the river'),
      grid([
        card('butterflies caught', T.butterflies),
        card('golden ones', T.golden),
        card('lotuses', T.lotuses),
        card('stillness', T.stillness),
        card('time on the river', formatDuration(T.playSec)),
      ]),
      section("the river's gifts"),
      grid([
        ...RUN_STATS.map(([key, icon, caption]) => card(caption, T[key] | 0,
          (st.bests[key] | 0) > 0 ? t('best in one run · {n}', { n: st.bests[key] }) : '', icon)),
        card('best combo', `× ${Math.max(1, st.bests.maxCombo | 0)}`, '', 'combo'),
      ]),
      section('recent journeys'),
      runs.length ? h('ul.st-runs', null, runs.map(runTile)) : h('p.st-empty', { text: t('the river remembers no one yet') })));
  }

  return { el: s.el, onOpen() { render(); s.scroll.scrollTop = 0; }, focusFirst: () => s.back, relabel: render };
}
