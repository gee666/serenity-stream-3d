// Translation lookup. English copy is the key everywhere (as in the Flutter
// game's translate()); sim strings such as quotes and toasts are looked up the same way.
import { uiTranslations } from './ui.js';
import { gameTranslations } from './game.js';
import { extraTranslations } from './extra.js';

export const LANGUAGES = [
  ['en', 'English'],
  ['ru', 'Русский'],
  ['bg', 'Български'],
  ['es', 'Español'],
];
const CODES = LANGUAGES.map((l) => l[0]);

let lang = 'en';

export function setLanguage(code) {
  lang = CODES.includes(code) ? code : 'en';
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  return lang;
}
export const language = () => lang;

/** Translate an English string. Unknown strings fall back to English. */
export function t(english, vars) {
  let s = english;
  if (lang !== 'en' && english) {
    s = extraTranslations[english]?.[lang] ?? uiTranslations[english]?.[lang] ??
      gameTranslations[english]?.[lang] ?? english;
  }
  if (vars) for (const k in vars) s = s.split(`{${k}}`).join(String(vars[k]));
  return s;
}

/** Exposed for the key check in development. */
export function hasKey(english) {
  return english in extraTranslations || english in uiTranslations || english in gameTranslations;
}
