// Pause: "Still Waters", the conditions, the intentions, the last whisper, options and help.
import { h, button, journeyName } from './dom.js';
import { t } from '../i18n/index.js';
import { overlay } from './shell.js';
import { omenIcons, weatherIcons } from '../hud/icons.js';
import { omenOf, OMEN_CAPTIONS } from './whispersData.js';
import { intentionsList } from '../hud/intentions.js';

export function createPause(ui) {
  const { ctx } = ui;
  const { el, panel } = overlay('pause', 'ss-pause-h');

  const where = h('div.pause-where');
  const cond = h('div.pause-cond');
  const intentions = h('div.pause-int');
  const whisper = h('blockquote.pause-whisper');
  const omen = h('div.pause-omen');
  const resume = button('continue', () => ctx.app.resume(), 'primary');
  const journeysBtn = button('the journeys', () => ui.goJourneys(), 'option');

  panel.append(
    h('h2.ss-gold.ov-title', { id: 'ss-pause-h', i18n: 'Still Waters' }),
    where, cond, intentions, whisper, omen,
    h('div.ss-hair'),
    h('div.ov-actions', null,
      resume,
      button('start again', () => ui.begin(() => ctx.app.restart()), 'option'),
      journeysBtn,
      button('settings', () => ui.open('settings'), 'option'),
      button('home', () => ui.goHome(), 'option')),
    h('div.ov-links', null, button('how to play', () => ui.open('help'), 'link')));

  function render() {
    const sim = ctx.sim;
    const journey = ctx.app.run.mode === 'journey';
    journeysBtn.hidden = !journey;
    where.textContent = journey && sim.level
      ? `${journeyName(sim.level.number)} · ${Math.floor(sim.journeyProgress * 100)}%`
      : t('{distance} li', { distance: Math.floor(sim.distance / 100) });
    const kind = sim.weather.displayKind;
    cond.innerHTML = `<span class="ico">${weatherIcons[kind] ?? ''}</span>`;
    cond.append(h('span', { text: `${t(ctx.env.phaseName)} · ${t('weather: {weather}', { weather: ui.weatherName(kind) })}` }));
    const list = !journey ? sim.extras?.intentions ?? [] : [];
    intentions.hidden = !list.length;
    if (list.length) {
      const round = sim.extras.round;
      intentions.replaceChildren(
        h('div.pause-int-head', { text: round > 0 ? t('intentions · set {n}', { n: round + 1 }) : t('intentions') }),
        intentionsList(list));
    }
    const last = sim.journeyWhispers[sim.journeyWhispers.length - 1];
    whisper.hidden = omen.hidden = !last;
    if (last) {
      whisper.textContent = t(last);
      const o = omenOf(last);
      omen.innerHTML = o && o !== 'pure' ? `<span class="ico">${omenIcons[o]}</span>` : '';
      if (o && o !== 'pure') omen.append(h('span', { text: t(OMEN_CAPTIONS[o]) }));
    }
  }

  return {
    el,
    onOpen: render,
    focusFirst: () => resume,
    relabel: render,
  };
}
