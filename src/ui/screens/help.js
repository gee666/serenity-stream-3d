// How to play: the controls for the current device and the river's gifts (the extras).
// Opened from the title links and the pause screen.
import { h } from './dom.js';
import { t } from '../i18n/index.js';
import { sheet } from './shell.js';
import { controlHelp } from './controlHelp.js';
import { giftList } from './gifts.js';

export function createHelp(ui) {
  const s = sheet(ui, 'help', 'how to play');
  let help = null;

  function render() {
    help = controlHelp(ui.helpMode());
    s.body.replaceChildren(h('div.help-wrap', null,
      h('h3.ss-section', { text: t("the river's gifts") }),
      giftList(),
      h('h3.ss-section', { text: t('controls') }),
      help.el));
  }

  return {
    el: s.el,
    onOpen() { render(); s.scroll.scrollTop = 0; },
    focusFirst: () => s.back,
    relabel: render,
  };
}
