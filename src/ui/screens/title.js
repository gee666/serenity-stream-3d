// Title: the demo run drifts behind. The name sits on a soft veil so it reads over any
// sky; two clear choices (the endless river, journeys) and quieter links below.
import { h, button, arrowNav, JOURNEY_LINES, journeyName } from './dom.js';
import { t } from '../i18n/index.js';
import { lotus } from '../hud/icons.js';

function choice(titleKey, onClick, extraCls = '') {
  const sub = h('span.tc-sub');
  const label = h('span.tc-label', { i18n: titleKey });
  const el = h(`button.ss-btn.title-choice${extraCls}`, { type: 'button', on: { click: onClick } }, label, sub);
  return { el, sub };
}

export function createTitle(ui) {
  const line = h('p.title-line');
  let lineKey = JOURNEY_LINES[0];

  const name = h('span.title-word', { i18n: 'Serenity Stream' });
  const heading = h('h1.title-h', { id: 'ss-title-h' }, name);

  const endless = choice('the endless river', () => ui.begin(() => ui.ctx.app.startEndless()), '.tc-endless');
  const journeys = choice('journeys', () => ui.open('journeys'), '.tc-journeys');

  const dot = () => h('span.dot', { text: '\u00b7', 'aria-hidden': 'true' });
  const links = h('nav.title-links', null,
    button('how to play', () => ui.open('help'), 'link'), dot(),
    button('statistics', () => ui.open('stats'), 'link'), dot(),
    button('whispers', () => ui.open('whispers'), 'link'), dot(),
    button('settings', () => ui.open('settings'), 'link'));

  const el = h('section.ss-screen.ss-title.scr-title', { 'aria-labelledby': 'ss-title-h', inert: true },
    h('div.title-veil', { 'aria-hidden': 'true' }),
    h('div.title-top', null,
      h('div.title-mark', { html: lotus('title-lotus') }),
      heading,
      h('div.title-rule', { 'aria-hidden': 'true' }),
      line),
    h('div.title-choices', null, endless.el, journeys.el),
    links);
  arrowNav(el);

  function render() {
    // font size fits the longest word (two lines) or the whole name (one line), see extras.css
    const words = t('Serenity Stream').split(/\s+/);
    heading.style.setProperty('--n1', String(words.join(' ').length));
    heading.style.setProperty('--nw', String(Math.max(...words.map((w) => w.length))));
    line.textContent = t(lineKey);
    const li = Math.floor(ui.storage.bestDistance / 100);
    endless.sub.textContent = li > 0 ? t('best: {distance} li', { distance: li }) : t('drift as far as the river goes');
    const next = ui.storage.nextJourney;
    journeys.sub.textContent = next > 1 ? t('{journey} is next', { journey: journeyName(next) }) : t('short rivers that end at a landing');
  }

  return {
    el,
    onOpen() {
      lineKey = JOURNEY_LINES[Math.floor(Math.random() * JOURNEY_LINES.length)];
      render();
    },
    focusFirst: () => endless.el,
    relabel: render,
  };
}
