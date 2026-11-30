// Title: the demo run drifts behind; name, a quiet line, two choices and three links.
import { h, button, arrowNav, JOURNEY_LINES } from './dom.js';
import { t } from '../i18n/index.js';
import { lotus } from '../hud/icons.js';

export function createTitle(ui) {
  const line = h('p.title-line');
  let lineKey = JOURNEY_LINES[0];

  const journeys = button('JOURNEYS', () => ui.open('journeys'), 'primary');
  const endless = button('THE ENDLESS RIVER', () => ui.begin(() => ui.ctx.app.startEndless()), 'primary');
  const best = h('div.title-best');

  const links = h('nav.title-links', null,
    button('statistics', () => ui.open('stats'), 'link'), h('span.dot', { text: '·', 'aria-hidden': 'true' }),
    button('whispers', () => ui.open('whispers'), 'link'), h('span.dot', { text: '·', 'aria-hidden': 'true' }),
    button('settings', () => ui.open('settings'), 'link'));

  const el = h('section.ss-screen.ss-title.scr-title', { 'aria-labelledby': 'ss-title-h', inert: true },
    h('div.title-top', null,
      h('div.title-mark', { html: lotus('title-lotus') }),
      h('h1.ss-gold.title-h', { id: 'ss-title-h', i18n: 'Serenity Stream' }),
      line),
    h('div.title-choices', null, journeys, h('div.ss-hair.short'), endless, best),
    links);
  arrowNav(el);

  function render() {
    line.textContent = t(lineKey);
    const li = Math.floor(ui.storage.bestDistance / 100);
    best.textContent = li > 0 ? t('best: {distance} li', { distance: li }) : '';
  }

  return {
    el,
    onOpen() {
      lineKey = JOURNEY_LINES[Math.floor(Math.random() * JOURNEY_LINES.length)];
      render();
    },
    focusFirst: () => journeys,
    relabel: render,
  };
}
