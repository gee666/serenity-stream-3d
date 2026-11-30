// Translation lookup. English copy is the key everywhere (as in the Flutter
// game's translate()); sim strings such as quotes and toasts are looked up the same way.
import { uiTranslations } from './ui.js';
import { gameTranslations } from './game.js';
import { extraTranslations } from './extra.js';
import { riverTranslations } from './river.js';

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

/** Plural form index: ru one|few|many, the others one|other. */
function pluralIndex(n, forms) {
  n = Math.abs(Math.trunc(Number(n)));
  if (lang === 'ru' && forms === 3) {
    if (n % 10 === 1 && n % 100 !== 11) return 0;
    if (n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14)) return 1;
    return 2;
  }
  return n === 1 ? 0 : Math.min(1, forms - 1);
}

/**
 * Translate an English string. Unknown strings fall back to English.
 * `{name}` is replaced by vars.name; `{name:form1|form2|form3}` picks a plural form for
 * vars.name, with `#` standing for the number (river.js has the examples).
 */
export function t(english, vars) {
  let s = english;
  if (english) {
    s = riverTranslations[english]?.[lang] ??
      (lang === 'en' ? english : extraTranslations[english]?.[lang] ?? uiTranslations[english]?.[lang] ??
        gameTranslations[english]?.[lang] ?? english);
  }
  if (vars) {
    if (s.includes(':')) {
      s = s.replace(/\{(\w+):([^{}]*)\}/g, (m, k, body) => {
        if (!(k in vars)) return m;
        const forms = body.split('|');
        return forms[pluralIndex(vars[k], forms.length)].split('#').join(String(vars[k]));
      });
    }
    for (const k in vars) s = s.split(`{${k}}`).join(String(vars[k]));
  }
  return s;
}

/** Exposed for the key check in development. */
export function hasKey(english) {
  return english in riverTranslations || english in extraTranslations || english in uiTranslations || english in gameTranslations;
}
