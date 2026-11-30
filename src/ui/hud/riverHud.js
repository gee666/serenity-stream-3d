// HUD for the river's extras: spirit-light chain pips, the swift water notice and the
// "swing now" hint for bridge bells and leaping koi. DOM writes only on change.
import { h } from '../screens/dom.js';
import { t } from '../i18n/index.js';
import { icons } from './icons.js';

const IDLE_FADE = 7; // s without a light before the pips fade

export function createRiverHud(ui) {
  const { ctx } = ui;
  const sim = ctx.sim;

  /* ---------------- spirit-light pips ---------------- */
  const pipRow = h('div.wisp-pips');
  const wisps = h('div.hud-wisps', { 'aria-hidden': 'true' }, h('span.wisp-ico', { html: icons.wisp }), pipRow);
  let pips = [], chainId = -1, chain = null, got = 0, state = '', idle = 0, fade = 0;

  function build(total) {
    pips = [];
    for (let i = 0; i < total; i++) pips.push(h('span.pip'));
    pipRow.replaceChildren(...pips);
  }
  function setState(s) {
    if (s === state) return;
    wisps.classList.remove('done', 'broken');
    if (s) wisps.classList.add(s);
    state = s;
  }
  function onWisp(w, g, total) {
    if (ctx.app.attract) return;
    if (w.chain !== chainId || pips.length !== total) {
      chainId = w.chain;
      chain = sim.extras.chains.get(w.chain) ?? null;
      build(total);
    }
    got = g;
    for (let i = 0; i < pips.length; i++) pips[i].classList.toggle('on', i < got);
    const p = pips[got - 1];
    if (p) { p.classList.remove('new'); void p.offsetWidth; p.classList.add('new'); }
    setState('');
    idle = 0; fade = 0;
    wisps.classList.add('on');
  }
  function onChain() {
    if (ctx.app.attract) return;
    setState('done');
    fade = 2.2;
  }
  function hidePips() {
    wisps.classList.remove('on');
    chainId = -1; chain = null; fade = 0;
  }

  /* ---------------- swift water ---------------- */
  const swiftTxt = h('span.swift-txt', { i18n: 'swift water' });
  const swift = h('div.hud-swift', { 'aria-hidden': 'true' }, h('span.swift-ico', { html: icons.swift }), swiftTxt);
  let swiftQ = -1;

  /* ---------------- reach hint ---------------- */
  const reachTxt = h('span.reach-txt');
  const reachKey = h('span.reach-key');
  const reach = h('div.hud-reach', { 'aria-hidden': 'true' }, h('span.reach-ico'), reachTxt, reachKey);
  const reachIco = reach.firstChild;
  let reachKind = '', reachMode = '';

  const KEYS = { keyboard: 'Space', touch: 'tap', gamepad: 'A' };

  const offs = [
    ctx.events.on('wisp', onWisp),
    ctx.events.on('wispChain', onChain),
  ];

  function reset() {
    hidePips();
    setState('');
    swiftQ = -1;
    swift.classList.remove('on');
    swift.style.opacity = '';
    reachKind = '';
    reach.classList.remove('on');
  }

  function update(dt) {
    const ex = sim.extras;
    if (!ex) return;

    // pips: a missed light breaks the trail; idle trails fade
    if (wisps.classList.contains('on')) {
      idle += dt;
      if (!state && chain && chain.lost > 0) { setState('broken'); fade = 1.6; }
      if (!fade && idle > IDLE_FADE) fade = 0.01;
      if (fade > 0 && (fade -= dt) <= 0) hidePips();
    }

    // swift water strength
    const q = Math.round(ex.rapid * 20);
    if (q !== swiftQ) {
      swiftQ = q;
      swift.classList.toggle('on', q > 0);
      swift.style.opacity = q > 0 ? String(0.55 + 0.45 * (q / 20)) : '';
    }

    // reach: koi first (it is brief), then the bell
    let kind = '';
    for (let i = 0; i < ex.leapers.length; i++) if (ex.leapers[i].reach) { kind = 'koi'; break; }
    if (!kind && sim.phase === 'play' && ex.bellInReach(sim)) kind = 'bell';
    const mode = ui.helpMode();
    if (kind !== reachKind || (kind && mode !== reachMode)) {
      reachKind = kind; reachMode = mode;
      reach.classList.toggle('on', !!kind);
      reach.classList.toggle('koi', kind === 'koi');
      if (kind) {
        reachIco.innerHTML = icons[kind];
        reachTxt.textContent = t(kind === 'koi' ? 'net the koi' : 'ring the bell');
        reachKey.textContent = t(KEYS[mode] ?? 'Space');
      }
    }
  }

  function relabel() {
    swiftTxt.textContent = t('swift water');
    reachKind = '';
  }

  return {
    wisps, swift, reach, reset, update, relabel,
    dispose() { for (const off of offs) off(); },
  };
}
