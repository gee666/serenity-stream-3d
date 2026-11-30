// In-run HUD: grace, combo, distance / journey track, lotus meter, stillness,
// dragonfly ward, time of day and weather, gust warning, pause and camera buttons.
// DOM writes happen only when a displayed value changes.
import { h } from '../screens/dom.js';
import { t } from '../i18n/index.js';
import { icons, lotus, weatherIcons } from './icons.js';

const STILLNESS_SECONDS = 6.5;
const COMBO_SECONDS = 5;
const RING = 2 * Math.PI * 27; // meter ring circumference (r = 27)
const CRING = 2 * Math.PI * 9;  // combo ring

export function createHud(ui) {
  const { ctx } = ui;
  const sim = ctx.sim;

  const scoreNum = h('div.hud-score-num', { text: '0' });
  const scoreCap = h('div.hud-cap', { i18n: 'grace' });
  const comboTxt = h('span.hud-combo-x');
  const comboRing = svgRing(CRING, 9, 'hud-combo-ring');
  const combo = h('div.hud-combo', { 'aria-hidden': 'true' }, comboRing.el, comboTxt);
  const scoreBox = h('div.hud-score', { role: 'status', 'aria-live': 'off' }, scoreNum, scoreCap, combo);

  // endless distance
  const distNum = h('div.hud-dist-num');
  const distBest = h('div.hud-dist-best');
  const endless = h('div.hud-endless', null, distNum, distBest);

  // journey track
  const jName = h('div.hud-jname');
  const jFill = h('div.jt-fill');
  const jDot = h('div.jt-dotwrap', null, h('div.jt-dot'));
  const jTrack = h('div.jt-track', null, h('div.jt-line'), jFill, jDot, h('div.jt-end', { html: lotus() }));
  const gFill = h('div.gt-fill');
  const gTick2 = h('div.gt-tick');
  const gTick3 = h('div.gt-tick');
  const gBloom = [0, 1, 2].map(() => h('span.gt-bloom', { html: lotus() }));
  const gTrack = h('div.gt-track', null, h('div.gt-line'), gFill, gTick2, gTick3);
  const gRow = h('div.gt-row', null, gTrack, h('div.gt-blooms', null, gBloom));
  const journey = h('div.hud-journey', null, jName, jTrack, gRow);
  const centre = h('div.hud-tc', null, endless, journey);

  // lotus meter
  const ring = svgRing(RING, 27, 'meter-ring');
  const meterLotus = h('div.meter-lotus', { html: lotus('meter-glyph') });
  const stillNum = h('div.meter-num');
  const meterCapA = h('div.meter-cap');
  const meterCapB = h('div.meter-cap.dim');
  const meter = h('div.hud-meter', { role: 'img' }, h('div.meter-disc', null, ring.el, meterLotus, stillNum), meterCapA, meterCapB);
  const shield = h('div.hud-shield', null, h('span.shield-ico', { html: icons.dragonfly }), h('span', { i18n: 'dragonfly ward' }));

  const camBtn = h('button.hud-btn', { type: 'button', i18nAria: 'change view', html: icons.camera,
    on: { click: (e) => { ctx.cameraRig.next(); e.currentTarget.blur(); } } });
  const pauseBtn = h('button.hud-btn', { type: 'button', i18nAria: 'pause', html: icons.pause,
    on: { click: (e) => { ctx.app.pause(); e.currentTarget.blur(); } } });
  const btns = h('div.hud-btns', null, camBtn, pauseBtn);
  const right = h('div.hud-tr', null, btns, meter, shield);

  // conditions
  const condIco = h('span.cond-ico');
  const condTxt = h('span.cond-txt');
  const cond = h('div.hud-cond', null, condIco, condTxt);

  // gust warning, one per side
  const gustL = h('div.hud-gust.left', { 'aria-hidden': 'true' }, h('span.gust-ico', { html: icons.gust }), h('span.gust-chev'));
  const gustR = h('div.hud-gust.right', { 'aria-hidden': 'true' }, h('span.gust-ico', { html: icons.gust }), h('span.gust-chev'));

  const camLabel = h('div.hud-camlabel', { 'aria-live': 'polite' });

  const el = h('div.ss-hud', null, h('div.hud-tl', null, scoreBox), centre, right, cond, gustL, gustR, camLabel);

  // ---------------- state cache ----------------
  const c = {};
  let camTimer = 0;
  let passedBest = false;
  const touch = () => ui.touch;

  function set(key, v) { if (c[key] === v) return false; c[key] = v; return true; }
  const cls = (node, name, on, key) => { if (set(key, on)) node.classList.toggle(name, on); };

  function reset() {
    for (const k in c) delete c[k];
    passedBest = false;
    const isJourney = ctx.app.run.mode === 'journey' && !ctx.app.attract;
    endless.hidden = isJourney;
    journey.hidden = !isJourney;
    if (isJourney && sim.level) {
      jName.textContent = t('journey № {number}', { number: sim.level.number });
      const p3 = Math.max(1, sim.par3 * 1.12);
      gTick2.style.transform = `translateX(${(sim.par2 / p3) * 100}%)`;
      gTick3.style.transform = `translateX(${(sim.par3 / p3) * 100}%)`;
    }
  }

  function relabel() {
    for (const k of ['dist', 'best', 'cond', 'capA', 'combo', 'meterAria']) delete c[k];
    if (sim.level) jName.textContent = t('journey № {number}', { number: sim.level.number });
  }

  function onPassBest() { passedBest = true; }

  function showCamera(mode) {
    camLabel.textContent = t(CAMERA_NAMES[mode] ?? mode);
    camLabel.classList.add('on');
    camTimer = 1.8;
  }

  function update(dtRaw) {
    if (camTimer > 0) { camTimer -= dtRaw; if (camTimer <= 0) camLabel.classList.remove('on'); }

    // grace
    const score = Math.max(0, Math.floor(sim.score));
    if (set('score', score)) scoreNum.textContent = String(score);
    cls(scoreBox, 'is-scraping', !!sim.boat.scraping, 'scr');
    cls(scoreBox, 'is-low', score < 25, 'low');

    // combo with its 5 s timer
    const cb = sim.combo;
    cls(combo, 'on', cb > 1, 'comboOn');
    if (cb > 1) {
      if (set('combo', cb)) comboTxt.textContent = `× ${cb}`;
      const q = Math.round((sim.comboTimer / COMBO_SECONDS) * 60);
      if (set('comboT', q)) comboRing.arc(q / 60);
    }

    // endless: distance and best
    if (!endless.hidden) {
      const li = Math.floor(sim.distance / 100);
      if (set('dist', li)) distNum.textContent = t('{distance} li', { distance: li });
      const beyond = passedBest || (sim.bestDistance > 0 && sim.distance > sim.bestDistance);
      const bestLi = Math.floor(sim.bestDistance / 100);
      const key = beyond ? 'rec' : bestLi;
      if (set('best', key)) {
        distBest.textContent = beyond ? t('new record') : (bestLi > 0 ? t('best: {distance} li', { distance: bestLi }) : '');
        distBest.classList.toggle('gold', beyond);
      }
    } else {
      const p = Math.round(sim.journeyProgress * 1000) / 1000;
      if (set('jp', p)) {
        jFill.style.transform = `scaleX(${p})`;
        jDot.style.transform = `translateX(${p * 100}%)`;
      }
      const p3 = Math.max(1, sim.par3 * 1.12);
      const g = Math.round(Math.min(1, sim.score / p3) * 400) / 400;
      if (set('gp', g)) gFill.style.transform = `scaleX(${g})`;
      const blooms = sim.score >= sim.par3 ? 3 : sim.score >= sim.par2 ? 2 : 1;
      if (set('blooms', blooms)) gBloom.forEach((b, i) => b.classList.toggle('on', i < blooms));
    }

    // lotus meter: thirds, ready invitation, stillness countdown
    const ser = sim.serenity;
    const st = sim.stillness;
    const tiers = Math.min(3, Math.floor(ser * 3 + 0.02));
    if (set('tiers', tiers)) meter.dataset.tiers = String(tiers);
    const ready = sim.stillnessReady;
    const active = st > 0;
    cls(meter, 'ready', ready, 'ready');
    cls(meter, 'still', active, 'still');
    const arc = active ? st / STILLNESS_SECONDS : ser;
    const aq = Math.round(arc * 200);
    if (set('arc', aq)) ring.arc(aq / 200);
    if (active) {
      const n = Math.ceil(st);
      if (set('stillN', n)) stillNum.textContent = String(n);
    }
    const capKey = ready ? (touch() ? 'rt' : 'rk') : active ? 's' : '';
    if (set('capA', capKey)) {
      meterCapA.textContent = ready ? t('stillness ready') : active ? t('stillness') : '';
      meterCapB.textContent = ready ? (touch() ? t('double-tap') : t('press F')) : '';
      meter.setAttribute('aria-label', `${t('serenity')} ${Math.round(ser * 100)}%`);
    }
    cls(shield, 'on', !!sim.shield, 'shield');

    // conditions: time of day · weather
    const kind = sim.weather.kind ?? 0;
    const phase = ctx.env.phaseName;
    if (set('cond', `${phase}|${kind}`)) {
      condIco.innerHTML = weatherIcons[kind] ?? weatherIcons[0];
      condTxt.textContent = `${t(phase)} · ${ui.weatherName(kind)}`;
    }

    // gust warning on the side it comes from (gustDirection +1 pushes toward +x, so it comes from the left)
    const gw = Math.round((sim.weather.gustWarn ?? 0) * 20) / 20;
    const fromLeft = (sim.weather.gustDirection ?? 1) > 0;
    if (set('gust', gw * (fromLeft ? 1 : -1))) {
      gustL.style.opacity = fromLeft ? String(gw) : '0';
      gustR.style.opacity = fromLeft ? '0' : String(gw);
    }
  }

  return { el, reset, update, relabel, onPassBest, showCamera };
}

export const CAMERA_NAMES = {
  first: 'in the boat',
  chase: 'behind the boat',
  cinematic: 'cinematic',
  top: 'from above',
  bow: 'at the bow',
};

function svgRing(circ, r, cls) {
  const size = (r + 4) * 2;
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  el.setAttribute('viewBox', `0 0 ${size} ${size}`);
  el.setAttribute('class', cls);
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<circle class="r-bg" cx="${size / 2}" cy="${size / 2}" r="${r}"/>` +
    `<circle class="r-fg" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-dasharray="${circ}" stroke-dashoffset="${circ}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`;
  const fg = el.querySelector('.r-fg');
  return { el, arc(f) { fg.setAttribute('stroke-dashoffset', String(circ * (1 - Math.max(0, Math.min(1, f))))); } };
}
