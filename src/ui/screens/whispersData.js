// Oracle quotes by omen and their sections (whispers.dart).
import { QUOTES_PURE, QUOTES_LEFT, QUOTES_RIGHT, QUOTES_ROCKS, QUOTES_NARROW, QUOTES_WHIRL } from '../../sim/quotes.js';

export const ORACLE = {
  pure: QUOTES_PURE, left: QUOTES_LEFT, right: QUOTES_RIGHT,
  rocks: QUOTES_ROCKS, narrow: QUOTES_NARROW, whirl: QUOTES_WHIRL,
};
export const SECTIONS = {
  pure: 'of stillness', left: 'of the left bank', right: 'of the right bank',
  rocks: 'of stones', narrow: 'of the narrows', whirl: 'of whirlpools',
};
export const OMEN_CAPTIONS = {
  pure: '', left: '‹ the river bends left', right: 'the river bends right ›',
  rocks: 'stones ahead', narrow: 'the narrows approach', whirl: 'a whirlpool waits',
};
export function omenOf(text) {
  for (const k in ORACLE) if (ORACLE[k].includes(text)) return k;
  return null;
}
export const ALL_WHISPERS = Object.values(ORACLE).flat();
