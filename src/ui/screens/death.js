// Death: the river's verdict, distance against the best, grace and butterflies.
import { h, button } from './dom.js';
import { t } from '../i18n/index.js';
import { overlay } from './shell.js';
import { icons } from '../hud/icons.js';
import { runStatsBlock } from './gifts.js';

export function createDeath(ui) {
  const { ctx } = ui;
  const { el, panel } = overlay('death', 'ss-death-h');
  const mark = h('div.death-mark');
  const title = h('h2.death-title', { id: 'ss-death-h' });
  const quote = h('blockquote.death-quote');
  const stats = h('div.death-stats');
  const line = h('div.death-line');
  const extra = h('div.death-extra');
  const again = button('DRIFT AGAIN', () => ui.begin(() => ctx.app.restart()), 'primary');
  const journeysLink = button('the journeys', () => ui.goJourneys(), 'link');
  const dot = h('span.dot', { text: '·', 'aria-hidden': 'true' });
  panel.append(mark, title, quote, stats, line, extra, h('div.ss-hair'),
    h('div.ov-actions', null, again),
    h('div.ov-links', null, journeysLink, dot, button('home', () => ui.goHome(), 'link')));

  let snap = null;

  function col(number, caption, gold) {
    return h(`div.dcol${gold ? '.gold' : ''}`, null,
      h('div.dcol-num', { text: t('{distance} li', { distance: number }) }),
      h('div.dcol-cap', { text: t(caption) }));
  }

  function render() {
    if (!snap) return;
    const s = snap;
    mark.innerHTML = s.cause === 'rock' ? icons.stone : icons.gust;
    title.textContent = t(s.title);
    quote.textContent = t(s.quote);
    const journey = s.mode === 'journey';
    again.dataset.i18n = journey ? 'AGAIN' : 'DRIFT AGAIN';
    again.textContent = t(again.dataset.i18n);
    journeysLink.hidden = dot.hidden = !journey;
    if (journey) {
      stats.replaceChildren(h('div.death-journey', { text: t('you travelled {percent}% of the way', { percent: s.percent }) }));
    } else {
      stats.replaceChildren(col(s.li, 'current distance', false), h('div.dcol-rule'),
        col(s.record ? s.li : s.bestLi, 'best distance', s.record));
    }
    line.replaceChildren(
      h('span', { text: t('{count} butterflies · grace {grace}', { count: s.caught, grace: s.peak }) }),
      ...(s.bestGrace > 0 ? [h('span.death-best', { text: ` · ${t('highest grace')} ${Math.max(s.bestGrace, s.peak)}` })] : []));
    const block = runStatsBlock(s.extras, s.extraBests, { endless: !journey });
    extra.hidden = !block;
    extra.replaceChildren(...(block ? [block] : []));
  }

  return {
    el,
    /** Captured at the moment of death, before storage updates the bests. */
    capture(prevBestDistance, prevBestScore, extraBests = {}) {
      const sim = ctx.sim;
      const li = Math.floor(sim.distance / 100);
      snap = {
        mode: ctx.app.run.mode, cause: sim.deathCause, title: sim.deathTitle, quote: sim.deathQuote,
        li, bestLi: Math.floor(prevBestDistance / 100), record: prevBestDistance > 0 ? sim.distance > prevBestDistance : li > 0,
        percent: Math.floor(sim.journeyProgress * 100), caught: sim.caught, peak: Math.round(sim.scorePeak),
        bestGrace: prevBestScore,
        extras: { ...sim.extras?.stats }, extraBests,
      };
    },
    onOpen: render,
    focusFirst: () => again,
    relabel: render,
  };
}
