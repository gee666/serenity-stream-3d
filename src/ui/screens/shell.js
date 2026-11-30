// Screen shells: full-screen frosted sheets (journeys, stats, whispers, settings)
// and centred overlays (pause, death, arrival).
import { h, arrowNav } from './dom.js';
import { icons } from '../hud/icons.js';

/** A sheet with a back link, a centred italic title and a scrolling body. */
export function sheet(ui, name, titleKey) {
  const back = h('button.ss-btn.ss-back', { type: 'button', on: { click: () => ui.back() } },
    h('span.ss-back-ico', { html: icons.back }), h('span', { i18n: 'back' }));
  const title = h('h2.ss-sheet-title', { i18n: titleKey, id: `ss-t-${name}` });
  const sub = h('div.ss-sheet-sub');
  const body = h('div.ss-sheet-body');
  const scroll = h('div.ss-sheet-scroll', null, body);
  const el = h(`section.ss-screen.ss-sheet.scr-${name}`, { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': `ss-t-${name}`, inert: true },
    h('header.ss-sheet-head', null, back, title, h('span.ss-head-pad')), sub, h('div.ss-hair.wide'), scroll);
  arrowNav(el);
  return { el, body, sub, scroll, back, title };
}

/** A centred overlay with a frosted panel. */
export function overlay(name, labelId) {
  const panel = h('div.ss-panel');
  const el = h(`section.ss-screen.ss-overlay.scr-${name}`, { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': labelId, inert: true },
    h('div.ss-overlay-scroll', null, panel));
  arrowNav(el);
  return { el, panel };
}
