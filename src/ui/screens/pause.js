// Pause: "Still Waters", the conditions, the last whisper, options and control help.
import { h, button, journeyName } from './dom.js';
import { t } from '../i18n/index.js';
import { overlay } from './shell.js';
import { omenIcons, weatherIcons } from '../hud/icons.js';
import { controlHelp } from './controlHelp.js';
import { omenOf, OMEN_CAPTIONS } from './whispersData.js';

export function createPause(ui) {
  const { ctx } = ui;
  const { el, panel } = overlay('pause', 'ss-pause-h');

  const where = h('div.pause-where');
  const cond = h('div.pause-cond');
  const whisper = h('blockquote.pause-whisper');
  const omen = h('div.pause-omen');
  const resume = button('continue', () => ctx.app.resume(), 'primary');
  const journeysBtn = button('the journeys', () => ui.goJourneys(), 'option');
  const helpBtn = button('how to play', () => toggleHelp(), 'link', { 'aria-expanded': 'false' });
  let help = null;
  const helpHost = h('div.pause-help');

  panel.append(
    h('h2.ss-gold.ov-title', { id: 'ss-pause-h', i18n: 'Still Waters' }),
    where, cond, whisper, omen,
    h('div.ss-hair'),
    h('div.ov-actions', null,
      resume,
      button('start again', () => ui.begin(() => ctx.app.restart()), 'option'),
      journeysBtn,
      button('settings', () => ui.open('settings'), 'option'),
      button('home', () => ui.goHome(), 'option')),
    h('div.ov-links', null, helpBtn),
    helpHost);

  function toggleHelp(force) {
    const on = force ?? !help;
    if (on && !help) { help = controlHelp(ui.helpMode(), { explain: false }); helpHost.replaceChildren(help.el); }
    if (!on && help) { help = null; helpHost.replaceChildren(); }
    helpBtn.setAttribute('aria-expanded', String(on));
  }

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
    onOpen() { render(); toggleHelp(false); },
    focusFirst: () => resume,
    relabel() { render(); if (help) { help = null; toggleHelp(true); } },
  };
}
