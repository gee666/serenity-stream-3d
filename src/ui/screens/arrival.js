// Arrival at the landing: blossoms open one by one, grace against par, the journey's whispers.
import { h, button, journeyName, journeyTime } from './dom.js';
import { t } from '../i18n/index.js';
import { overlay } from './shell.js';
import { lotus, icons } from '../hud/icons.js';
import { runStatsBlock } from './gifts.js';

export function createArrival(ui) {
  const { ctx } = ui;
  const { el, panel } = overlay('arrival', 'ss-arr-h');
  const name = h('div.arr-name');
  const blooms = [0, 1, 2].map(() => h('div.arr-bloom', { html: lotus('big') }));
  const bloomRow = h('div.arr-blooms', { role: 'img' }, blooms);
  const grace = h('div.arr-grace');
  const par = h('div.arr-par');
  const parFill = h('div.gt-fill');
  const parT2 = h('div.gt-tick'), parT3 = h('div.gt-tick');
  const parBar = h('div.gt-track.arr-bar', null, h('div.gt-line'), parFill, parT2, parT3);
  const stats = h('div.arr-stats');
  const extra = h('div.arr-extra');
  const whispers = h('div.arr-whispers');
  const next = button('NEXT JOURNEY', () => ui.begin(() => ctx.app.startJourney(snap.level + 1)), 'primary');
  const later = h('div.arr-later', null,
    grace, parBar, par, stats, extra, whispers, h('div.ss-hair'),
    h('div.ov-actions', null, next, button('again', () => ui.begin(() => ctx.app.restart()), 'option')),
    h('div.ov-links', null, button('the journeys', () => ui.goJourneys(), 'link'), h('span.dot', { text: '·', 'aria-hidden': 'true' }),
      button('home', () => ui.goHome(), 'link')));
  panel.append(h('h2.ss-gold.ov-title', { id: 'ss-arr-h', i18n: 'The Landing' }), name, bloomRow, later);

  let snap = null;
  const timers = [];

  function stat(icon, value, caption, cls = '') {
    return h(`div.arr-stat${cls ? '.' + cls : ''}`, null, h('span.ico', { html: icon }), h('span.v', { text: String(value) }), h('span.c', { text: t(caption) }));
  }

  function render() {
    if (!snap) return;
    const s = snap;
    name.textContent = journeyName(s.level);
    bloomRow.setAttribute('aria-label', t(s.blossoms === 1 ? '{count} blossom gathered' : '{count} blossoms gathered', { count: s.blossoms }));
    grace.replaceChildren(h('span', { text: t('grace {grace}', { grace: s.grace }) }),
      ...(s.bests.grace ? [h('span.gold', { text: t(' new best') })] : []));
    par.textContent = t('two blossoms at {par2} · three at {par3}', { par2: s.par2, par3: s.par3 });
    const top = Math.max(1, s.par3 * 1.12);
    parFill.style.transform = `scaleX(${Math.min(1, s.grace / top)})`;
    parT2.style.transform = `translateX(${(s.par2 / top) * 100}%)`;
    parT3.style.transform = `translateX(${(s.par3 / top) * 100}%)`;
    stats.replaceChildren(
      stat(icons.butterfly, s.j.butterflies, 'butterflies'),
      stat(icons.butterfly, s.j.golden, 'golden ones', 'gold'),
      stat(icons.blossom, s.j.lotuses, 'lotuses'),
      stat('<span class="x">×</span>', s.j.maxCombo, 'best combo'),
      stat(icons.clock, journeyTime(s.time), s.bests.time ? 'new best time' : 'time'));
    const block = runStatsBlock(s.extras, s.extraBests, { endless: false });
    extra.hidden = !block;
    extra.replaceChildren(...(block ? [block] : []));
    whispers.replaceChildren(...s.whispers.map((w) => h('blockquote.arr-whisper', { text: t(w) })));
    whispers.hidden = !s.whispers.length;
  }

  function play() {
    for (const id of timers) clearTimeout(id);
    timers.length = 0;
    const reduce = ui.reduceMotion();
    el.classList.remove('shown');
    blooms.forEach((b) => b.classList.remove('open', 'earned'));
    const step = reduce ? 0 : 450;
    blooms.forEach((b, i) => {
      if (i >= snap.blossoms) return;
      b.classList.add('earned');
      timers.push(setTimeout(() => { b.classList.add('open'); ui.sound('lotus'); }, 250 + i * step));
    });
    timers.push(setTimeout(() => el.classList.add('shown'), reduce ? 0 : 250 + 1350));
  }

  return {
    el,
    capture(bests, extraBests = {}) {
      const sim = ctx.sim;
      snap = {
        level: sim.journeyNumber, blossoms: sim.blossoms, grace: Math.round(sim.score),
        par2: sim.par2, par3: sim.par3, time: sim.elapsed, bests,
        j: { ...sim.journey }, whispers: [...new Set(sim.journeyWhispers)],
        extras: { ...sim.extras?.stats }, extraBests,
      };
    },
    onOpen() { render(); play(); },
    onClose() { for (const id of timers) clearTimeout(id); },
    focusFirst: () => next,
    relabel: render,
  };
}
