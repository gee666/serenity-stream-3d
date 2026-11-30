// Boot. OWNED BY THE LEAD.
import { createEngine } from './engine/engine.js';

const params = Object.fromEntries(new URLSearchParams(location.search));
const boot = document.getElementById('boot');
try {
  const ctx = await createEngine({ canvas: document.getElementById('scene'), uiRoot: document.getElementById('ui'), params });
  window.__ss = ctx; // console access for debugging
  boot.style.opacity = '0';
  setTimeout(() => boot.remove(), 1400);
} catch (err) {
  console.error(err);
  boot.style.cssText += ';white-space:pre-wrap;font:13px ui-monospace,monospace;letter-spacing:0;padding:24px;color:#fbb';
  boot.textContent = 'Serenity Stream could not start.\n\n' + (err?.stack ?? err);
}
