// Zen quote banner, toasts, the journey intro card and the first-run control guide.
// Lifetimes follow display_lifetime.dart: reading time only runs while the banner can be seen.
import { h } from '../screens/dom.js';
import { t } from '../i18n/index.js';
import { omenIcons, icons } from './icons.js';
import { helpRows } from '../screens/controlHelp.js';
import { journeyName, journeyConditions, journeyLine } from '../screens/dom.js';
import { GIFTS, giftRow } from '../screens/gifts.js';

const GIFT_SECONDS = 6.5;

const OMEN_CAPTIONS = {
  pure: '',
  left: '‹ the river bends left',
  right: 'the river bends right ›',
  rocks: 'stones ahead',
  narrow: 'the narrows approach',
  whirl: 'a whirlpool waits',
};

export const whisperSeconds = (text) => Math.max(9, 4 + 0.075 * text.length);

/** weather_toasts.dart: one shared 60 s cooldown; calm changes stay silent unless an event ended. */
export class WeatherToasts {
  constructor() { this.eventful = false; this.last = -Infinity; }
  resetRun() { this.eventful = false; }
  begin(kind, activeSeconds) {
    const eventful = kind >= 3;
    const ended = this.eventful && !eventful;
    this.eventful = eventful;
    if ((!eventful && !ended) || activeSeconds - this.last < 60) return null;
    this.last = activeSeconds;
    return eventful ? ({ 3: 'rain begins to fall', 4: 'the wind rises', 5: 'fog settles on the river', 6: 'the water grows restless' })[kind] : 'the sky clears';
  }
}

export function createBanners(ui) {
  const { ctx } = ui;

  // quote
  const qCap = h('div.q-cap', { i18n: '— zen butterfly —' });
  const qText = h('blockquote.q-text');
  const qOmenIco = h('span.q-omen-ico');
  const qOmenTxt = h('span.q-omen-txt');
  const qOmen = h('div.q-omen', null, qOmenIco, qOmenTxt);
  const quote = h('div.ss-quote', { role: 'status', 'aria-live': 'polite' }, qCap, qText, qOmen);
  let quoteLeft = 0, quoteEnglish = '', quoteOmen = 'pure';

  // toast
  const toast = h('div.ss-toast', { role: 'status', 'aria-live': 'polite' });
  let toastLeft = 0, toastEnglish = '';

  // journey intro
  const iName = h('div.intro-name');
  const iCond = h('div.intro-cond');
  const iLine = h('div.intro-line');
  const intro = h('div.ss-intro', { 'aria-hidden': 'true' }, iName, h('div.ss-hair.short'), iCond, iLine);
  let introT = -1;

  // first-run guide
  const gTitle = h('div.guide-title', { i18n: 'how to play' });
  const gRows = h('div.guide-rows');
  const gStep = h('div.guide-step');
  const gClose = h('button.guide-close', { type: 'button', i18nAria: 'close', html: icons.close, on: { click: () => endGuide(true) } });
  const guide = h('div.ss-guide', { role: 'note' }, gClose, gTitle, gStep, gRows);
  let guideOn = false, lastLane = 0, laneTravel = 0, swings = 0, guideMode = '';

  // the river's gifts: one mechanic at a time, on the first runs
  const giftTitle = h('span', { i18n: "the river's gifts" });
  const giftCount = h('span.gifts-count');
  const giftBody = h('ul.gift-list.one');
  const giftDots = h('div.gifts-dots');
  const giftClose = h('button.guide-close', { type: 'button', i18nAria: 'close', html: icons.close, on: { click: () => endGifts(true) } });
  const gifts = h('div.ss-guide.ss-gifts', { role: 'note' }, giftClose, h('div.guide-title', null, giftTitle, giftCount), giftBody, giftDots);
  let giftsOn = false, giftWait = -1, giftT = 0, giftIdx = 0, giftList = GIFTS;

  const el = h('div.ss-banners', null, quote, intro, toast, guide, gifts);

  const visible = () => ctx.app.state === 'playing' && !ctx.app.attract;

  function showQuote(text, omen) {
    quoteEnglish = text; quoteOmen = omen in OMEN_CAPTIONS ? omen : 'pure';
    renderQuote();
    quoteLeft = whisperSeconds(text);
    quote.classList.add('on');
  }
  function renderQuote() {
    if (!quoteEnglish) return;
    qText.textContent = t(quoteEnglish);
    qOmenIco.innerHTML = omenIcons[quoteOmen] ?? '';
    qOmenTxt.textContent = t(OMEN_CAPTIONS[quoteOmen]);
    qOmen.classList.toggle('pure', quoteOmen === 'pure');
  }

  function showToast(text) {
    toastEnglish = text;
    toast.textContent = ui.toastText(text);
    toastLeft = 2.4;
    toast.classList.remove('on');
    void toast.offsetWidth; // restart the fade for back-to-back toasts (rare event, not per frame)
    toast.classList.add('on');
  }

  function startIntro(spec) {
    iName.textContent = journeyName(spec.number);
    iCond.textContent = journeyConditions(spec);
    iLine.textContent = t(journeyLine(spec.number));
    introT = 0;
    intro.classList.add('on');
    intro.style.opacity = '0';
  }

  function startGuide() {
    guideOn = true; laneTravel = 0; swings = 0; lastLane = ctx.sim.lane;
    guideMode = '';
    renderGuide();
    guide.classList.add('on');
  }
  function renderGuide() {
    const mode = ui.helpMode();
    if (mode !== guideMode) { guideMode = mode; gRows.replaceChildren(helpRows(mode, 4)); }
    const steered = laneTravel >= 60;
    const step = !steered
      ? (mode === 'touch' ? 'slide to guide the boat' : mode === 'gamepad' ? 'tilt the left stick to guide the boat' : 'press A and D to guide the boat')
      : (mode === 'touch' ? 'tap to swing the net' : mode === 'gamepad' ? 'press A to swing the net' : 'press Space to swing the net');
    gStep.dataset.key = step;
    gStep.textContent = t(step);
  }
  function endGuide(dismissed) {
    if (!guideOn) return;
    guideOn = false;
    guide.classList.remove('on');
    ui.settings.set('hints', false);
    if (dismissed) ui.focusCanvas();
  }
  function onSwing() {
    if (!guideOn || laneTravel < 60) return;
    swings++;
    if (swings >= 2) endGuide(false);
  }

  /** Queue the gifts card `delay` s after the control guide (if any) is done. */
  function startGifts(delay, journey) {
    giftList = journey ? GIFTS.filter((g) => g[0] !== 'intention') : GIFTS;
    giftWait = delay;
  }
  function showGifts() {
    giftsOn = true; giftIdx = 0; giftT = GIFT_SECONDS;
    giftDots.replaceChildren(...giftList.map(() => h('span')));
    renderGift();
    gifts.classList.add('on');
    ui.storage.markGiftsSeen();
  }
  function renderGift() {
    giftBody.replaceChildren(giftRow(giftList[giftIdx]));
    giftCount.textContent = `${giftIdx + 1} / ${giftList.length}`;
    [...giftDots.children].forEach((d, i) => d.classList.toggle('on', i === giftIdx));
  }
  function endGifts(dismissed) {
    giftWait = -1;
    if (!giftsOn) return;
    giftsOn = false;
    gifts.classList.remove('on');
    if (dismissed) ui.focusCanvas();
  }

  function clear() {
    quoteLeft = 0; toastLeft = 0; introT = -1;
    quote.classList.remove('on'); toast.classList.remove('on'); intro.classList.remove('on');
    guideOn = false; guide.classList.remove('on');
    giftsOn = false; giftWait = -1; gifts.classList.remove('on');
  }

  function update(dtRaw) {
    if (!visible()) return;
    const dt = Math.min(dtRaw, 0.1);
    if (quoteLeft > 0 && (quoteLeft -= dt) <= 0) quote.classList.remove('on');
    if (toastLeft > 0 && (toastLeft -= dt) <= 0) toast.classList.remove('on');
    if (introT >= 0) {
      // 3 s: in 0.6 s, hold 1.4 s, out 1.0 s (journey_overlays.dart). The quote waits for it.
      introT += dt;
      const o = introT < 0.6 ? introT / 0.6 : introT < 2 ? 1 : Math.max(0, 1 - (introT - 2) / 1);
      intro.style.opacity = o.toFixed(3);
      if (introT >= 3) { introT = -1; intro.classList.remove('on'); }
    }
    quote.classList.toggle('held', introT >= 0);
    if (guideOn) {
      const lane = ctx.sim.lane;
      const before = laneTravel;
      laneTravel += Math.abs(lane - lastLane);
      lastLane = lane;
      if ((before < 60) !== (laneTravel < 60)) renderGuide();
    }
    if (giftWait >= 0 && !guideOn && (giftWait -= dt) < 0) showGifts();
    if (giftsOn && (giftT -= dt) <= 0) {
      if (++giftIdx >= giftList.length) endGifts(false);
      else { giftT = GIFT_SECONDS; renderGift(); }
    }
  }

  function relabel() {
    renderQuote();
    if (toastEnglish) toast.textContent = ui.toastText(toastEnglish);
    if (guideOn) { guideMode = ''; renderGuide(); }
    if (giftsOn) renderGift();
    const spec = ctx.sim.level;
    if (spec && introT >= 0) {
      iName.textContent = journeyName(spec.number);
      iCond.textContent = journeyConditions(spec);
      iLine.textContent = t(journeyLine(spec.number));
    }
  }

  return { el, showQuote, showToast, startIntro, startGuide, endGuide, startGifts, endGifts, onSwing, clear, update, relabel,
    get guideOn() { return guideOn; } };
}
