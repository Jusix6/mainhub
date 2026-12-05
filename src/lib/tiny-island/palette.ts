/**
 * The one palette of Tiny Island (Update 4, phase A): Resurrect 64 by Kerrie
 * Lake (lospec.com/palette-list/resurrect-64). Every colour the world is drawn
 * in comes from here; `pal()` snaps any other colour (old saves, own
 * characters) to its nearest entry, `darker()` / `lighter()` step along it.
 */

export const PALETTE = [
  '#2e222f',
  '#3e3546',
  '#625565',
  '#966c6c',
  '#ab947a',
  '#694f62',
  '#7f708a',
  '#9babb2',
  '#c7dcd0',
  '#ffffff',
  '#6e2727',
  '#b33831',
  '#ea4f36',
  '#f57d4a',
  '#ae2334',
  '#e83b3b',
  '#fb6b1d',
  '#f79617',
  '#f9c22b',
  '#7a3045',
  '#9e4539',
  '#cd683d',
  '#e6904e',
  '#fbb954',
  '#4c3e24',
  '#676633',
  '#a2a947',
  '#d5e04b',
  '#fbff86',
  '#165a4c',
  '#239063',
  '#1ebc73',
  '#91db69',
  '#cddf6c',
  '#313638',
  '#374e4a',
  '#547e64',
  '#92a984',
  '#b2ba90',
  '#0b5e65',
  '#0b8a8f',
  '#0eaf9b',
  '#30e1b9',
  '#8ff8e2',
  '#323353',
  '#484a77',
  '#4d65b4',
  '#4d9be6',
  '#8fd3ff',
  '#45293f',
  '#6b3e75',
  '#905ea9',
  '#a884f3',
  '#eaaded',
  '#753c54',
  '#a24b6f',
  '#cf657f',
  '#ed8099',
  '#831c5d',
  '#c32454',
  '#f04f78',
  '#f68181',
  '#fca790',
  '#fdcbb0',
] as const;

/** Named entries the terrain painter and the effects use. */
export const P = {
  ink: '#2e222f',
  night: '#3e3546',
  plum: '#625565',
  slate: '#7f708a',
  mist: '#9babb2',
  frost: '#c7dcd0',
  white: '#ffffff',
  // water, from the shore out to the deep sea
  surf: '#8ff8e2',
  lagoon: '#30e1b9',
  sky: '#8fd3ff',
  sea: '#4d9be6',
  ocean: '#4d65b4',
  deep: '#484a77',
  abyss: '#323353',
  teal: '#0eaf9b',
  tealDark: '#0b8a8f',
  tealDeep: '#0b5e65',
  // land
  sand: '#fbb954',
  sandLight: '#fdcbb0',
  sandDark: '#e6904e',
  lime: '#cddf6c',
  yellowGreen: '#d5e04b',
  olive: '#a2a947',
  oliveDark: '#676633',
  grass: '#91db69',
  emerald: '#1ebc73',
  forest: '#239063',
  pine: '#165a4c',
  moss: '#547e64',
  mossLight: '#92a984',
  reed: '#b2ba90',
  bog: '#374e4a',
  coal: '#313638',
  mud: '#4c3e24',
  // earth, wood and rock
  clay: '#cd683d',
  rust: '#9e4539',
  bark: '#6e2727',
  wine: '#7a3045',
  tan: '#ab947a',
  dusk: '#966c6c',
  // warm lights
  red: '#e83b3b',
  orange: '#fb6b1d',
  amber: '#f79617',
  gold: '#f9c22b',
  lemon: '#fbff86',
  pink: '#f04f78',
  rose: '#ed8099',
  violet: '#a884f3',
} as const;

const toRgb = (hex: string): [number, number, number] => {
  const h = hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex;
  const n = parseInt(h.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** OKLab of an sRGB colour: lightness and two colour axes, close to how we see it. */
function oklab([r, g, b]: [number, number, number]): [number, number, number] {
  const R = lin(r);
  const G = lin(g);
  const B = lin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

const LAB = PALETTE.map((h) => oklab(toRgb(h)));
const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * 1.3, (a[2] - b[2]) * 1.3);

function nearest(lab: number[], skip = -1) {
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < LAB.length; i++) {
    if (i === skip) continue;
    const d = dist(lab, LAB[i]);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

const snapped = new Map<string, string>();

/** The palette colour nearest to any colour (#rgb, #rrggbb, rgb() or rgba(); alpha is kept). */
export function pal(color: string): string {
  let out = snapped.get(color);
  if (out) return out;
  const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+))?\s*\)$/.exec(color);
  if (m) {
    const hex = PALETTE[nearest(oklab([+m[1], +m[2], +m[3]]))];
    if (m[4] === undefined || +m[4] >= 1) out = hex;
    else {
      const [r, g, b] = toRgb(hex);
      out = `rgba(${r}, ${g}, ${b}, ${m[4]})`;
    }
  } else if (/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(color)) out = PALETTE[nearest(oklab(toRgb(color)))];
  else out = color;
  snapped.set(color, out);
  return out;
}

const steps = new Map<string, string>();

/** The palette colour one step darker (or lighter, with a negative step) and of a similar hue. */
export function darker(hex: string, step = 1): string {
  const key = `${hex}|${step}`;
  let out = steps.get(key);
  if (out) return out;
  const i = PALETTE.indexOf(pal(hex) as (typeof PALETTE)[number]);
  const [l, a, b] = LAB[i];
  const k = step > 0 ? 0.62 : 1.18;
  out = PALETTE[nearest([l - 0.13 * step, a * k, b * k], i)];
  steps.set(key, out);
  return out;
}

export const lighter = (hex: string, step = 1) => darker(hex, -step);

/** A palette colour as a 32-bit pixel for ImageData buffers (ABGR in memory on little-endian machines). */
export function pixel(hex: string) {
  const [r, g, b] = toRgb(hex);
  return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
}
