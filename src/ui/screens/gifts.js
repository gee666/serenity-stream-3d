// The river's gifts: a short how-to card for the gameplay extras (spirit lights, close
// passes, double catches, koi, bells, swift water, intentions), and the per-run statistics
// block shared by the death and arrival screens.
import { h } from './dom.js';
import { t } from '../i18n/index.js';
import { icons } from '../hud/icons.js';

/** [icon, title, one plain line]. */
export const GIFTS = [
  ['wisp', 'spirit lights', 'sail through the lights on the water. a whole trail gives +12.'],
  ['pass', 'close passes', 'pass a stone within a breath of the hull for +6.'],
  ['double', 'double catches', 'net two or more in one sweep. each extra one gives +8.'],
  ['koi', 'golden koi', 'a swirl ahead means a koi is about to leap. swing as it flies for +30.'],
  ['bell', 'bridge bells', 'swing the net under a bridge to ring its bell for +15.'],
  ['swift', 'swift water', 'the current runs fast here. ride it to the end for +10.'],
  ['intention', 'intentions', 'the endless river gives you three intentions. fulfil all three to fill the lotus.'],
];

export function giftRow([icon, title, line]) {
  return h('li.gift', null,
    h(`span.gift-ico.gi-${icon}`, { html: icons[icon] }),
    h('div.gift-txt', null, h('div.gift-title', { text: t(title) }), h('div.gift-line', { text: t(line) })));
}

/** The full list (pause screen, settings). */
export function giftList() {
  return h('ul.gift-list', null, GIFTS.map(giftRow));
}

/** Run statistics in display order: [stat key, icon, caption]. */
export const RUN_STATS = [
  ['wisps', 'wisp', 'lights gathered'],
  ['chains', 'trail', 'trails completed'],
  ['nearMisses', 'pass', 'close passes'],
  ['multi', 'double', 'double catches'],
  ['koi', 'koi', 'koi in the net'],
  ['bells', 'bell', 'bells rung'],
  ['rapids', 'swift', 'swift water ridden'],
  ['intentions', 'intention', 'intentions fulfilled'],
];

/**
 * A calm grid of the run's extras. Zero entries are left out; a value above the previous
 * best in one run gets a small gold mark.
 * @param {object} stats sim.extras.stats snapshot
 * @param {object} prevBests storage bests before this run
 * @param {{endless?: boolean}} o
 */
export function runStatsBlock(stats, prevBests = {}, { endless = true } = {}) {
  const cells = [];
  for (const [key, icon, caption] of RUN_STATS) {
    if (key === 'intentions' && !endless) continue;
    const v = stats?.[key] | 0;
    if (v <= 0) continue;
    const best = v > (prevBests[key] | 0) && (prevBests[key] | 0) > 0;
    cells.push(h(`div.rs-cell${best ? '.best' : ''}`, null,
      h(`span.rs-ico.gi-${icon}`, { html: icons[icon] }),
      h('span.rs-v', { text: String(v) }),
      h('span.rs-c', { text: t(caption) }),
      best ? h('span.rs-best', { text: t('best') }) : null));
  }
  if (!cells.length) return null;
  return h('div.run-stats', null, cells);
}
