// Gathered whispers by omen; unheard ones stay folded (whispers_screen.dart).
import { h } from './dom.js';
import { t } from '../i18n/index.js';
import { sheet } from './shell.js';
import { omenIcons } from '../hud/icons.js';
import { ORACLE, SECTIONS, ALL_WHISPERS } from './whispersData.js';

export function createWhispers(ui) {
  const s = sheet(ui, 'whispers', 'whispers');

  function render() {
    const got = ui.storage.whispers;
    const count = ALL_WHISPERS.filter((q) => got[q]).length;
    s.sub.textContent = t('{count} of {total} gathered', { count, total: ALL_WHISPERS.length });
    const out = [];
    if (count === 0) out.push(h('p.wh-empty', { text: t('catch a golden butterfly to gather a whisper') }));
    for (const k in SECTIONS) {
      const heard = ORACLE[k].filter((q) => got[q]);
      if (!heard.length) continue;
      out.push(sectionTitle(k));
      for (const q of heard) {
        out.push(h('figure.wh-item', null,
          h('blockquote.wh-text', { text: t(q) }),
          h('figcaption.wh-times', { text: `× ${got[q].times}` })));
      }
    }
    out.push(h('div.ss-hair.short'));
    for (const k in SECTIONS) {
      const unheard = ORACLE[k].filter((q) => !got[q]).length;
      if (!unheard) continue;
      out.push(sectionTitle(k), h('p.wh-unheard', { text: t('· · ·   {count} unheard', { count: unheard }) }));
    }
    s.body.replaceChildren(h('div.wh-list', null, out));
  }

  function sectionTitle(k) {
    return h('h3.ss-section.wh-section', null, h('span.ico', { html: omenIcons[k] }), h('span', { text: t(SECTIONS[k]) }));
  }

  return { el: s.el, onOpen() { render(); s.scroll.scrollTop = 0; }, focusFirst: () => s.back, relabel: render };
}
