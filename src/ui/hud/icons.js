// Hand-drawn inline SVG icons. 24-unit grid, hairline strokes in currentColor.
const svg = (body, { cls = '', vb = '0 0 24 24', fill = false } = {}) =>
  `<svg class="ss-ico ${cls}" viewBox="${vb}" aria-hidden="true" focusable="false" fill="${fill ? 'currentColor' : 'none'}" ` +
  `stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

/** One lotus petal, base at the origin, pointing up (from LotusGlyph in journey_widgets.dart). */
export const PETAL = 'M0 0C-6.7-4.3-3.6-11.8 0-16.1C3.6-11.8 6.7-4.3 0 0Z';
const PETAL_ANGLES = [-54.4, 54.4, -28.6, 28.6, 0];

/** Five-petal lotus. Petals carry tier classes p1 (outer), p2, p3 (centre) for the meter. */
export function lotus(cls = '') {
  const tiers = ['p1', 'p1', 'p2', 'p2', 'p3'];
  const petals = PETAL_ANGLES.map((a, i) =>
    `<g class="pt ${tiers[i]}" style="--a:${a}deg"><path d="${PETAL}"/></g>`).join('');
  return `<svg class="ss-ico ss-lotus ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">` +
    `<g transform="translate(12 19.7)">${petals}</g></svg>`;
}

export const icons = {
  butterfly: svg('<path d="M12 7.5v10"/><path d="M12 10.5C9.5 4.5 3.2 3.8 3.4 8.2c.2 3 4.3 3.8 8.6 3.3Z"/><path d="M12 10.5c2.5-6 8.8-6.7 8.6-2.3-.2 3-4.3 3.8-8.6 3.3Z"/>' +
    '<path d="M12 12.4c-3.9.3-6.6 1.9-5.9 4.6.7 2.4 4.4.9 5.9-3.3Z"/><path d="M12 12.4c3.9.3 6.6 1.9 5.9 4.6-.7 2.4-4.4.9-5.9-3.3Z"/><path d="M12 7.5c-.4-1.6-1.4-2.6-2.6-3M12 7.5c.4-1.6 1.4-2.6 2.6-3"/>'),
  dragonfly: svg('<path d="M12 6.2V21"/><circle cx="12" cy="4.7" r="1.3"/><path d="M12 8.4C8 6.6 3.2 6.9 2.6 8.3c.5 1.5 5.4 1.3 9.4.4ZM12 8.4c4-1.8 8.8-1.5 9.4-.1-.5 1.5-5.4 1.3-9.4.4Z"/>' +
    '<path d="M12 10.4c-4 .3-8.3 1.9-8.4 3.1.9 1 4.9-.5 8.4-2.2ZM12 10.4c4 .3 8.3 1.9 8.4 3.1-.9 1-4.9-.5-8.4-2.2Z"/>'),
  pause: svg('<path d="M9 6.5v11M15 6.5v11" stroke-width="1.8"/>'),
  camera: svg('<path d="M3.5 8.5h3l1.6-2.3h7.8l1.6 2.3h3v10h-17Z"/><circle cx="12" cy="13" r="3.4"/>'),
  back: svg('<path d="M14.5 5.5 8 12l6.5 6.5"/>'),
  close: svg('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>'),
  chevron: svg('<path d="M9 5.5 15.5 12 9 18.5"/>'),
  stone: svg('<path d="M2.5 19.5h19"/><path d="M4 19.5c0-4 2.8-6.3 5.3-6.3 2.7 0 4.4 2.6 4.4 6.3"/><path d="M11.6 15.3c.8-3.7 3-5.6 5-5.6 2.8 0 4.4 3.6 4.4 9.8"/>'),
  clock: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  gust: svg('<path d="M3 9h10.5a2.8 2.8 0 1 0-2.8-2.8"/><path d="M3 13h15.5a2.8 2.8 0 1 1-2.8 2.8"/><path d="M3 17h7"/>'),
  blossom: lotus(),
  // gameplay extras
  wisp: svg('<circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="5.6" opacity=".55"/>' +
    '<path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4" opacity=".7"/>'),
  trail: svg('<path d="M3 18.5c3.5-1 4.5-6 8.5-6.5s5-5.5 9.5-6.5" opacity=".4" stroke-dasharray="1 2.6"/>' +
    '<circle cx="4.5" cy="18" r="1.7" fill="currentColor" stroke="none"/><circle cx="11.5" cy="12.3" r="1.7" fill="currentColor" stroke="none"/><circle cx="19" cy="6.6" r="1.7" fill="currentColor" stroke="none"/>'),
  pass: svg('<path d="M2.5 19.5h19"/><path d="M9 19.5c0-3.3 1.8-5.6 4.2-5.6s4.2 2.3 4.2 5.6"/><path d="M3.5 15.5c1.5-5 4-8.5 9.5-9.5" stroke-dasharray="1.2 2.2"/><path d="M10.8 4.3 13.4 6l-1.9 2.4"/>'),
  double: svg('<path d="M3.5 7.5a8.5 8.5 0 0 0 17 0"/><path d="M3.5 7.5h17" opacity=".5"/><circle cx="9" cy="11.6" r="2.1"/><circle cx="15" cy="11.6" r="2.1"/>'),
  koi: svg('<path d="M3.5 12.5c2.8-4.6 8.4-5.6 12.5-2.3l4.3-3.1v10.3L16 14.3c-4.1 3.3-9.7 2.4-12.5-1.8Z"/><path d="M9.5 8.6c.6 1.6.6 4.2 0 6.4" opacity=".55"/><circle cx="6.6" cy="11.6" r=".7" fill="currentColor" stroke="none"/>'),
  bell: svg('<path d="M12 2.8v2.2M8.2 5h7.6"/><path d="M8 5c-.2 4.8-.9 9.5-2.6 12.5h13.2C16.9 14.5 16.2 9.8 16 5"/><path d="M5.4 17.5h13.2"/><path d="M8.4 10.5h7.2" opacity=".5"/><circle cx="12" cy="20.2" r="1.1"/>'),
  swift: svg('<path d="M2.5 8c3-2.2 5.5 2.2 8.5 0s5.5-2.2 8.5 0"/><path d="M2.5 12.5c3-2.2 5.5 2.2 8.5 0s5.5-2.2 8.5 0"/><path d="M2.5 17c3-2.2 5.5 2.2 8.5 0s5.5-2.2 8.5 0"/><path d="m19 9.5 2.5 3-2.5 3" opacity=".7"/>'),
  intention: svg('<circle cx="12" cy="12" r="8.3"/><path d="m8.4 12.3 2.5 2.5 4.9-5.2"/>'),
  combo: svg('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>'),
};

export const omenIcons = {
  pure: svg('<path d="M17.6 6.3A7.6 7.6 0 1 0 19.4 13"/>'),
  left: svg('<path d="M16 20.5c0-7-2.2-10.5-8.5-11"/><path d="M10.5 6 7.3 9.4l3.4 3.2"/>'),
  right: svg('<path d="M8 20.5c0-7 2.2-10.5 8.5-11"/><path d="M13.5 6l3.2 3.4-3.4 3.2"/>'),
  rocks: svg('<path d="M2 18.5h20"/><path d="M3.5 18.5c0-3.6 2.3-5.8 4.4-5.8 2.3 0 3.9 2.3 3.9 5.8"/><path d="M10.6 14.4c.8-3.6 2.9-5.4 5-5.4 2.8 0 4.6 3.4 4.6 9.5"/>'),
  narrow: svg('<path d="M4.5 3c5 6 5 12 0 18M19.5 3c-5 6-5 12 0 18"/><path d="M12 9v6" stroke-dasharray="1 2.4"/>'),
  whirl: svg('<path d="M12 12c0-1.4 2-1.4 2 0 0 2.4-4 2.4-4 0 0-3.4 6-3.4 6 0 0 4.6-8 4.6-8 0 0-5.6 11.5-5.6 11.5 0"/>'),
};

export const weatherIcons = [
  /* clear */ svg('<path d="M3 16.5h18"/><path d="M7 16.5a5 5 0 0 1 10 0"/><path d="M5.5 20h13" opacity=".5"/>'),
  /* sunny */ svg('<circle cx="12" cy="12" r="3.8"/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M5.6 18.4l1.6-1.6M16.8 7.2l1.6-1.6"/>'),
  /* clouds */ svg('<path d="M7 18.2h10a3.8 3.8 0 0 0-.4-7.6 5.3 5.3 0 0 0-10.1 1.5A3.1 3.1 0 0 0 7 18.2Z"/>'),
  /* rain */ svg('<path d="M7 14.2h10a3.6 3.6 0 0 0-.4-7.2 5.1 5.1 0 0 0-9.7 1.4A2.9 2.9 0 0 0 7 14.2Z"/><path d="M8.5 17l-1 2.6M12.5 17l-1 2.6M16.5 17l-1 2.6"/>'),
  /* wind */ svg('<path d="M3 9h10.5a2.8 2.8 0 1 0-2.8-2.8"/><path d="M3 13h15.5a2.8 2.8 0 1 1-2.8 2.8"/><path d="M3 17h7"/>'),
  /* fog */ svg('<path d="M4 7.5h16M3 11.5h13.5M6.5 15.5H21M5 19.5h10"/>'),
  /* waves */ svg('<path d="M2 10c3-3 5-3 7 0s4 3 6 0 4-3 7 0"/><path d="M2 15.5c3-3 5-3 7 0s4 3 6 0 4-3 7 0"/>'),
];
