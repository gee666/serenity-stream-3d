// Settings, bound to the shared settings store (src/ui/settings.js).
import { h, button } from './dom.js';
import { t, LANGUAGES } from '../i18n/index.js';
import { sheet } from './shell.js';
import { controlHelp } from './controlHelp.js';
import { CAMERA_NAMES } from '../hud/hud.js';

const TIERS = ['low', 'medium', 'high', 'ultra'];

export function createSettings(ui) {
  const { ctx, settings } = ui;
  const s = sheet(ui, 'settings', 'settings');
  const binds = []; // { key, sync(value) }
  let help = null;

  const section = (key) => h('h3.ss-section', { i18n: key });
  const row = (labelKey, control, hintKey) => h('div.set-row', null,
    h('div.set-label', null, h('span', { i18n: labelKey }), hintKey ? h('small', { i18n: hintKey }) : null), control);

  function toggle(key, labelKey, { invert = false, hint } = {}) {
    const sw = h('button.ss-switch', { type: 'button', role: 'switch', i18nAria: labelKey,
      on: { click: () => settings.set(key, invert ? sw.getAttribute('aria-checked') === 'true' : sw.getAttribute('aria-checked') !== 'true') } },
    h('span.knob'));
    const sync = (v) => sw.setAttribute('aria-checked', String(invert ? !v : !!v));
    binds.push({ key, sync });
    return row(labelKey, sw, hint);
  }

  function slider(key, labelKey, min, max, step = 0.01, { percent = false, disabledBy } = {}) {
    const out = h('output.set-val');
    const input = h('input.ss-range', { type: 'range', min: String(min), max: String(max), step: String(step), i18nAria: labelKey,
      on: { input: () => settings.set(key, Number(input.value)) } });
    const fmt = (v) => (percent ? `${Math.round(v * 100)}%` : `${v.toFixed(2)}×`);
    const sync = (v) => {
      input.value = String(v);
      out.textContent = fmt(v);
      input.style.setProperty('--f', String((v - min) / (max - min)));
    };
    binds.push({ key, sync });
    const r = h('div.set-row.slider', null, h('div.set-label', null, h('span', { i18n: labelKey })), h('div.set-slide', null, input, out));
    if (disabledBy) binds.push({ key: disabledBy, sync: (v) => { r.classList.toggle('disabled', !!v); input.disabled = !!v; } });
    return r;
  }

  function segmented(labelKey, options, current, onPick, hintKey) {
    const group = h('div.ss-seg', { role: 'radiogroup', i18nAria: labelKey });
    const btns = options.map(([value, label]) => h('button.ss-seg-btn', { type: 'button', role: 'radio', i18n: label,
      'aria-checked': String(value === current()), on: { click: () => onPick(value) } }));
    group.append(...btns);
    const sync = () => btns.forEach((b, i) => b.setAttribute('aria-checked', String(options[i][0] === current())));
    return { el: h('div.set-row.col', null, h('div.set-label', null, h('span', { i18n: labelKey }), hintKey ? h('small', { i18n: hintKey }) : null), group), sync };
  }

  // language
  const lang = h('select.ss-select', { i18nAria: 'language', on: { change: () => settings.set('language', lang.value) } },
    LANGUAGES.map(([code, name]) => h('option', { value: code, text: name })));
  binds.push({ key: 'language', sync: (v) => { lang.value = v; } });

  // name
  const name = h('input.ss-text', { type: 'text', maxlength: '32', autocomplete: 'nickname', spellcheck: 'false',
    on: { change: () => ui.storage.setName(name.value), blur: () => { ui.storage.setName(name.value); name.value = ui.storage.name === 'wanderer' ? '' : ui.storage.name; } } });

  // quality and camera
  const quality = segmented('quality', TIERS.map((k) => [k, k]), () => ctx.quality.tier, (tier) => {
    if (tier === ctx.quality.tier) return;
    ctx.app.setQuality(tier);
  }, 'changing quality reloads the river');
  const camera = segmented('starting view', ctx.cameraRig.modes.filter((m) => m !== 'cinematic').map((m) => [m, CAMERA_NAMES[m]]),
    () => localStorage.getItem('ss3d.camera') ?? 'chase', (mode) => {
      try { localStorage.setItem('ss3d.camera', mode); } catch { /* ignore */ }
      if (!ctx.app.attract) ctx.cameraRig.setMode(mode);
      camera.sync();
    });

  // reset
  let armed = false;
  const resetBtn = button('reset progress', () => {
    if (!armed) { armed = true; resetBtn.textContent = t('tap again to forget everything'); resetBtn.classList.add('armed'); return; }
    ui.storage.reset();
    ui.applyBests();
    armed = false;
    resetBtn.textContent = t('the river has forgotten');
    resetBtn.classList.remove('armed');
  }, 'option', { class: 'set-danger' });

  const helpHost = h('div');

  s.body.append(h('div.set-wrap', null,
    section('language'), row('language', lang),
    section('wanderer'), h('div.set-row', null, name),
    section('view'), quality.el, camera.el,
    slider('lookSensitivity', 'look sensitivity', 0.3, 2.5),
    toggle('invertY', 'invert vertical look'),
    toggle('autoCenter', 'ease the view back to the bow'),
    toggle('reduceMotion', 'reduce motion', { hint: 'no camera shake, softer transitions' }),
    toggle('showHud', 'show the HUD', { hint: 'H hides it during a journey' }),
    section('controls'),
    slider('steerSensitivity', 'steering sensitivity', 0.4, 2),
    toggle('haptics', 'haptics', { hint: 'vibration on phones and gamepads' }),
    toggle('hints', 'show guidance on next journey'),
    section('how to play'), helpHost,
    section('sound'),
    toggle('muted', 'sounds', { invert: true }),
    slider('masterVolume', 'sound volume', 0, 1, 0.01, { percent: true, disabledBy: 'muted' }),
    slider('musicVolume', 'music volume', 0, 1, 0.01, { percent: true, disabledBy: 'muted' }),
    slider('ambienceVolume', 'river & weather volume', 0, 1, 0.01, { percent: true, disabledBy: 'muted' }),
    slider('sfxVolume', 'effects volume', 0, 1, 0.01, { percent: true, disabledBy: 'muted' }),
    section('progress'), h('div.set-row.center', null, resetBtn)));

  function syncAll() {
    for (const b of binds) b.sync(settings.get(b.key));
    quality.sync(); camera.sync();
    name.value = ui.storage.name === 'wanderer' ? '' : ui.storage.name;
    name.placeholder = t('your name on the river');
  }
  settings.subscribe((key, v) => { for (const b of binds) if (b.key === key) b.sync(v); });

  return {
    el: s.el,
    onOpen() {
      armed = false; resetBtn.classList.remove('armed'); resetBtn.textContent = t('reset progress');
      help = controlHelp(ui.helpMode()); helpHost.replaceChildren(help.el);
      syncAll();
      s.scroll.scrollTop = 0;
    },
    focusFirst: () => s.back,
    relabel() { syncAll(); if (help) { help = controlHelp(ui.helpMode()); helpHost.replaceChildren(help.el); } },
  };
}
