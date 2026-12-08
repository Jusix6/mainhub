/**
 * Houses and town buildings of the peoples (Update 4, phase D).
 *
 * Everything is seen slightly from above: a roof you look onto and the front
 * wall below it, lit from the top left (the atlas adds the cast shadow).
 * Every people builds its own way and in its own colours: blue slate and
 * white half-timbering on the coast, moss roofs and log walls in the forest,
 * grey slate and field stone in the mountains, yurts and then adobe with flat
 * roofs in the steppe, thatch and woven walls on stilts with the islanders.
 * Each house level comes in three variants (roof shape, door, windows,
 * chimney, shutters, flower boxes, dormers). The sprites are put together
 * from parts in code once and cached, so the atlas sees stable rows.
 *
 * Letters: l/r/R roof light/main/dark, c ridge in the people colour, w/W/v
 * wall main/dark/light, b timber beams, y/Y window and its glint, D door,
 * k/K chimney, s shutters, f/F flowers and flower box, p stilts, o forge glow,
 * g/G stone, Q/q clock face and hands, a gold, n sign, t/T marble.
 */
import { colorOf, type Style, styleOf } from './realms';
import { type People } from './agents';
import type { HouseLevel } from './villages';
import { lighter } from './palette';

export interface HouseArt {
  rows: string[];
  colors: Record<string, string>;
  /** Grid position of the chimney top (for the smoke), if there is one. */
  chimney?: [number, number];
  /** Grid positions of the windows (night lights). */
  windows: [number, number][];
}

type Grid = string[][];
type Roof = 'side' | 'hip' | 'gable' | 'thatch' | 'flat' | 'dome';
type Wall = 'plank' | 'timber' | 'log' | 'field' | 'stone' | 'adobe' | 'weave' | 'coral';

const grid = (w: number, h: number): Grid => Array.from({ length: h }, () => Array<string>(w).fill('.'));
const put = (g: Grid, x: number, y: number, c: string) => {
  if (y >= 0 && y < g.length && x >= 0 && x < g[0].length) g[y][x] = c;
};
const box = (g: Grid, x: number, y: number, w: number, h: number, c: string) => {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(g, x + i, y + j, c);
};
const rowsOf = (g: Grid) => g.map((r) => r.join(''));

/** Wall colours per material: main, dark (shade, base, mortar), light (log ends, lit edges). */
const WALLS: Record<Wall, { w: string; W: string; v: string }> = {
  plank: { w: '#cd683d', W: '#9e4539', v: '#e6904e' },
  timber: { w: '#ffffff', W: '#c7dcd0', v: '#ffffff' },
  log: { w: '#9e4539', W: '#6e2727', v: '#cd683d' },
  field: { w: '#ab947a', W: '#966c6c', v: '#c7dcd0' },
  stone: { w: '#c7dcd0', W: '#9babb2', v: '#ffffff' },
  adobe: { w: '#e6904e', W: '#cd683d', v: '#fbb954' },
  weave: { w: '#a2a947', W: '#676633', v: '#cddf6c' },
  coral: { w: '#fdcbb0', W: '#fca790', v: '#ffffff' },
};

/** Roof colours per style: the realm colour, except moss in the forest and thatch with the islanders (`roofOf`). */
const ROOFS: Record<Style, { r: string; R: string; l: string; c: string }> = {
  coast: { r: '#4d65b4', R: '#484a77', l: '#4d9be6', c: '#4d9be6' },
  forest: { r: '#547e64', R: '#374e4a', l: '#92a984', c: '#1ebc73' },
  mountain: { r: '#9babb2', R: '#7f708a', l: '#c7dcd0', c: '#c7dcd0' },
  steppe: { r: '#e83b3b', R: '#b33831', l: '#f68181', c: '#f9c22b' },
  islanders: { r: '#fbb954', R: '#e6904e', l: '#fdcbb0', c: '#f79617' },
};

const COMMON = {
  b: '#6e2727',
  y: '#323353',
  Y: '#4d9be6',
  D: '#4c3e24',
  k: '#625565',
  K: '#3e3546',
  F: '#9e4539',
  p: '#4c3e24',
  o: '#f79617',
  g: '#c7dcd0',
  G: '#9babb2',
  Q: '#ffffff',
  q: '#2e222f',
  a: '#f9c22b',
  n: '#4c3e24',
  t: '#ffffff',
  T: '#c7dcd0',
};
/** Update 5: a realm's roof, in its own colour unless its style has moss or thatch. */
function roofOf(people: People) {
  const style = styleOf(people);
  const base = ROOFS[style];
  if (style === 'forest' || style === 'islanders') return base;
  const c = colorOf(people);
  return { r: c.cloth, R: c.dark, l: lighter(c.cloth), c: base.c };
}

const FLOWERS = ['#f04f78', '#f9c22b', '#e83b3b', '#a884f3'];

/** Which wall each people builds at each level (level 0 are tents and huts, see `hut`). */
const MATERIAL: Record<Style, [Wall, Wall, Wall]> = {
  coast: ['timber', 'stone', 'stone'],
  forest: ['log', 'field', 'stone'],
  mountain: ['field', 'stone', 'stone'],
  steppe: ['adobe', 'adobe', 'adobe'],
  islanders: ['weave', 'coral', 'coral'],
};

/** The roofs each people likes, one per variant. */
const ROOF_SHAPES: Record<Style, [Roof, Roof, Roof]> = {
  coast: ['side', 'gable', 'hip'],
  forest: ['gable', 'side', 'gable'],
  mountain: ['side', 'hip', 'side'],
  steppe: ['flat', 'dome', 'flat'],
  islanders: ['thatch', 'thatch', 'hip'],
};

interface Spec {
  w: number;
  roofH: number;
  wallH: number;
  roof: Roof;
  wall: Wall;
  door: number;
  windows: number[];
  floors: 1 | 2;
  chimney: number;
  shutters: boolean;
  flowers: boolean;
  dormer: boolean;
  stilts: boolean;
  awning: boolean;
}

/** One pixel of a wall: its material pattern (stone courses, logs, half-timbering, weave). */
function wallPixel(wall: Wall, x: number, row: number, x0: number, x1: number, wallH: number) {
  if (wall === 'stone' || wall === 'coral' || wall === 'field') return row % 2 === 1 && (x + (row % 4 === 1 ? 0 : 2)) % 4 === 0 ? 'W' : 'w';
  if (wall === 'log') return x === x0 && row % 2 === 0 ? 'v' : row % 2 === 0 ? 'w' : 'W';
  if (wall === 'timber') return x === x0 || x === x1 || (wallH >= 6 && row === Math.floor(wallH / 2)) ? 'b' : 'w';
  if (wall === 'weave') return (x + row) % 3 === 0 ? 'W' : 'w';
  return 'w';
}

function compose(s: Spec): Omit<HouseArt, 'colors'> {
  const top = s.chimney >= 0 || s.roof === 'dome' ? 2 : 0;
  const stiltH = s.stilts ? 2 : 0;
  const h = top + s.roofH + s.wallH + stiltH;
  const g = grid(s.w, h);
  const x0 = 1;
  const x1 = s.w - 2;
  const wy = top + s.roofH;
  const windows: [number, number][] = [];
  // The front wall
  for (let row = 0; row < s.wallH; row++) for (let x = x0; x <= x1; x++) put(g, x, wy + row, wallPixel(s.wall, x, row, x0, x1, s.wallH));
  for (let row = 0; row < s.wallH; row++) put(g, x1, wy + row, s.wall === 'timber' ? 'b' : 'W');
  box(g, x0, wy, x1 - x0 + 1, 1, 'W');
  box(g, x0, wy + s.wallH - 1, x1 - x0 + 1, 1, s.wall === 'timber' ? 'b' : 'W');
  // Windows (two floors in town houses), shutters and flower boxes
  const floorRows = s.floors === 2 ? [wy + 1, wy + s.wallH - 3] : [wy + 1];
  if (s.floors === 2) box(g, x0, wy + 4, x1 - x0 + 1, 1, s.wall === 'timber' ? 'b' : 'W');
  floorRows.forEach((y, floor) => {
    const xs = floor === 0 && s.floors === 2 ? [...s.windows, s.door] : s.windows;
    for (const x of xs) {
      box(g, x, y, 2, 2, 'y');
      put(g, x, y, 'Y');
      windows.push([x, y + 1]);
      if (s.shutters) {
        put(g, x - 1, y, 's');
        put(g, x - 1, y + 1, 's');
        put(g, x + 2, y, 's');
        put(g, x + 2, y + 1, 's');
      }
      if (s.flowers && y + 2 < wy + s.wallH - 1) {
        put(g, x - (s.shutters ? 0 : 1), y + 2, 'f');
        put(g, x, y + 2, 'F');
        put(g, x + 1, y + 2, 'f');
        put(g, x + 2, y + 2, s.shutters ? 'F' : 'f');
      }
    }
  });
  // The door, with a step of light wall in front
  const doorH = Math.min(3, s.wallH - 1);
  box(g, s.door, wy + s.wallH - doorH, 2, doorH, 'D');
  // An awning of cloth over the door (steppe)
  if (s.awning) for (let x = s.door - 1; x <= s.door + 2; x++) put(g, x, wy + s.wallH - doorH - 1, x % 2 ? 'r' : 'R');
  // The roof
  const R0 = top;
  const last = s.roofH - 1;
  const texture = (x: number, r: number) => (r % 2 === 1 && (x + r) % 4 === 0 ? 'R' : 'r');
  if (s.roof === 'side' || s.roof === 'hip' || s.roof === 'thatch') {
    for (let r = 0; r < s.roofH; r++) {
      const inset = s.roof === 'side' ? (r === 0 ? 1 : 0) : Math.max(0, (s.roof === 'thatch' ? 2 : 3) - r);
      const a = inset;
      const b = s.w - 1 - inset;
      for (let x = a; x <= b; x++) {
        let c = r === last ? 'R' : r === 0 ? 'l' : texture(x, r);
        if (r > 0 && r < last && x === a) c = 'l';
        if (r > 0 && r < last && x === b) c = 'R';
        if (s.roof === 'thatch' && r > 0 && r < last) c = x === a ? 'l' : x === b ? 'R' : (x * 3 + r) % 5 === 0 ? 'l' : 'r';
        if (s.roof === 'thatch' && r === 0) c = 'c';
        put(g, x, R0 + r, c);
      }
    }
    // Thatch hangs over the wall in tufts
    if (s.roof === 'thatch') for (let x = 0; x < s.w; x += 2) put(g, x, R0 + s.roofH, 'R');
  } else if (s.roof === 'gable') {
    const cx = Math.floor(s.w / 2);
    for (let r = 0; r < s.roofH; r++) {
      const half = 1 + Math.round((r * (cx - 1)) / last);
      for (let x = cx - half; x <= cx + half; x++) {
        if (x < 0 || x >= s.w) continue;
        put(g, x, R0 + r, r === last ? 'R' : x === cx ? 'l' : x < cx ? texture(x, r) : 'R');
      }
    }
  } else {
    // Flat roofs with a parapet (steppe), with a dome on top for one variant
    for (let r = 0; r < s.roofH; r++) for (let x = x0; x <= x1; x++) put(g, x, R0 + r, r === 0 || r === last || x === x0 || x === x1 ? 'v' : 'W');
    if (s.roof === 'dome') {
      const cx = Math.floor(s.w / 2);
      const dome = ['.lr.', 'lrrR', 'lrRR'];
      dome.forEach((line, j) => [...line].forEach((c, i) => c !== '.' && put(g, cx - 2 + i, R0 - 2 + j, c)));
      put(g, cx, R0 - 3 < 0 ? 0 : R0 - 3, 'a');
    }
  }
  // A dormer window in the roof (town houses)
  if (s.dormer && s.roofH >= 4) {
    const dx = s.chimney >= 0 && s.chimney < s.w / 2 ? s.w - 5 : 3;
    put(g, dx, R0 + 1, 'l');
    put(g, dx + 1, R0 + 1, 'l');
    put(g, dx + 2, R0 + 1, 'R');
    put(g, dx, R0 + 2, 'v');
    put(g, dx + 1, R0 + 2, 'y');
    put(g, dx + 2, R0 + 2, 'W');
    windows.push([dx + 1, R0 + 2]);
  }
  // Chimney: two pixels wide, rising out of the roof
  let chimney: [number, number] | undefined;
  if (s.chimney >= 0) {
    box(g, s.chimney, 0, 2, top + 3, 'k');
    put(g, s.chimney, 0, 'K');
    put(g, s.chimney + 1, 0, 'K');
    chimney = [s.chimney + 1, 0];
  }
  // Stilts over the water or the sand
  if (s.stilts) for (const x of [x0, Math.floor(s.w / 2), x1]) box(g, x, wy + s.wallH, 1, stiltH, 'p');
  return { rows: rowsOf(g), chimney, windows };
}

/* ---- tents and huts (level 0) ------------------------------------------------ */

const TENT = ['....l....', '...lrR...', '..lrrRR..', '.lrrrRRR.', 'lrrrDRRRR', 'rrrDDDRRR', 'rrRDDDRRR'];
const TIPI = ['...p.p...', '....l....', '...lrR...', '...lrR...', '..lrrRR..', '.lrrDRRR.', 'lrrrDRRRR'];
const HUT = ['...lll...', '.llrrrRR.', 'lrrrrrrRR', 'RRRRRRRRR', '.wwwDDwW.', '.WWWDDWW.'];
const YURT_SMALL = ['...lrR...', '..lrrrR..', '.lrRrRrR.', 'RRRRRRRRR', 'vwwwDwwwW', 'vwwwDwwwW'];
const YURT_BIG = ['....lrR....', '..lrrrrrR..', '.lrRrRrRrR.', 'RRRRRRRRRRR', 'vwwRwwwRwwW', 'vwwwwDwwwwW', 'vwwwwDwwwwW'];
const YURT_BAND = ['...lrR...', '..lrrrR..', '.lrrrrrR.', 'RRRRRRRRR', 'vcccDcccW', 'vwwwDwwwW'];

/** Felt of the yurts. */
const FELT = { w: '#fdcbb0', W: '#fca790', v: '#ffffff' };

/* ---- the cache ---------------------------------------------------------------- */

const cache = new Map<string, HouseArt>();

/**
 * A house of a people at a level, in one of three variants; `stilts` puts it on
 * posts (by the water on the coast, always with the islanders).
 */
export function houseArt(people: People, level: HouseLevel, variant: number, stilts: boolean): HouseArt {
  const v = variant % 3;
  const key = `${people}|${level}|${v}|${stilts ? 1 : 0}`;
  let art = cache.get(key);
  if (art) return art;
  const roof = roofOf(people);
  const style = styleOf(people);
  const cloth = colorOf(people);
  const flower = FLOWERS[(v + level) % FLOWERS.length];
  const base = { ...COMMON, ...roof, s: cloth.cloth, f: flower };
  if (level === 0 || (style === 'steppe' && level === 1)) {
    let rows: string[];
    let walls: Record<string, string> = WALLS[MATERIAL[style][0]];
    if (style === 'steppe') {
      rows = level === 1 ? YURT_BIG : v === 2 ? YURT_BAND : YURT_SMALL;
      walls = FELT;
    } else rows = [TENT, TIPI, HUT][style === 'islanders' ? 2 - (v % 2) * 2 : style === 'mountain' && v === 1 ? 2 : v];
    art = { rows, colors: { ...base, ...walls }, windows: [] };
  } else {
    const wall = MATERIAL[style][level - 1];
    const w = level === 1 ? 11 : 13;
    const big = w === 13;
    const doors = big ? [5, 2, 9] : [4, 2, 7];
    const windows = big
      ? [
          [2, 9],
          [6, 9],
          [2, 5],
        ][v]
      : [[2, 7], [5, 8], [2]][v];
    const shape = ROOF_SHAPES[style][v];
    const steppe = style === 'steppe';
    const spec: Spec = {
      w,
      roofH: steppe ? 3 : level === 1 ? 5 : 6,
      wallH: level === 3 ? 9 : level === 2 ? 5 : 4,
      roof: steppe && level === 3 && v !== 1 ? 'flat' : shape,
      wall,
      door: doors[v],
      windows,
      floors: level === 3 ? 2 : 1,
      chimney: steppe || style === 'islanders' ? -1 : v === 1 ? 2 : w - 4,
      shutters: level >= 2 && v !== 2 && !steppe,
      flowers: level >= 2 || v === 2,
      dormer: level === 3 && shape === 'side',
      stilts,
      awning: steppe,
    };
    art = { ...compose(spec), colors: { ...base, ...WALLS[wall] } };
  }
  cache.set(key, art);
  return art;
}

/** The ruins of a house, with moss growing over the broken walls (three kinds). */
const RUINS = [
  ['..........', '..........', '.v......v.', '.wm....ww.', '.wwm..mww.', '.wwWm.wwW.', 'mwwWWmwwWm'],
  ['..........', '.b........', '.vb.......', '.wwb...v..', '.wwmb..wm.', '.wwWWm.wW.', 'mmwWWWmwWm'],
  ['..........', '..........', '..........', '.v.....v..', '.wwmm.mww.', 'mwwWWmwwWm', 'mmmmmmmmmm'],
];
const RUIN_COLORS = { w: '#9babb2', W: '#7f708a', v: '#c7dcd0', m: '#547e64', b: '#4c3e24' };
export const ruinArt = (variant: number): HouseArt => ({ rows: RUINS[variant % 3], colors: RUIN_COLORS, windows: [] });

/* ---- town buildings with their own silhouette ------------------------------------ */

/**
 * The town hall: a stone hall with a clock tower in the middle, its roof in the
 * people colour. The clock face is at (6, 6) of the grid.
 */
export const TOWNHALL = [
  '......a......',
  '......l......',
  '.....lrR.....',
  '....lrrRR....',
  '....ggggG....',
  '....gaQaG....',
  '....gQqQG....',
  '....gaQaG....',
  '..llgggggRR..',
  '.lrrrrrrrrRR.',
  'lrrRrrrrRrrRR',
  'RRRRRRRRRRRRR',
  '.GGGGGGGGGGG.',
  '.gyYgggggyYG.',
  '.gyygDDgyygG.',
  '.ggggDDggggG.',
  '.GGGGDDGGGGG.',
];
/** The town hall of a capital: its tower two floors higher, with a gold band, so it stands over the whole place. */
export const CAPITAL_HALL = [...TOWNHALL.slice(0, 4), '....ggggG....', '....gyygG....', '....gyygG....', '....ggggG....', '....aaaaa....', ...TOWNHALL.slice(4)];
/** The temple: a hall with a column front and a tall bell tower with a gold top at its left. */
export const TEMPLE = [
  '..a..........',
  '..l..........',
  '.lrR.........',
  '.lrR.........',
  'lrrRR........',
  'tTaTT...l....',
  'tTTTT..lrR...',
  'tTyTT.lrrRR..',
  'tTyTTlrrrRRR.',
  'tTTTlrrrrrRRR',
  'tTTTTTTTTTTTT',
  'tTtTt.t.t.tTT',
  'tTtTt.t.t.tTT',
  'tTtTt.tDt.tTT',
  'TTTTTTTDTTTTT',
];
/** The smithy: a stone workshop with a big forge chimney (Esse) whose mouth glows; sparks are drawn on top. */
export const SMITHY = [
  '.........KK..',
  '.........kk..',
  '.........kk..',
  '.lrrrrrRRkk..',
  'lrrRrrrrRkkk.',
  'lrrrrRrrRkkk.',
  'RRRRRRRRRkkkk',
  '.GGGGGGGGkook',
  '.gyYggDDGkook',
  '.gyyggDDGkkkk',
  '.GGGGGDDGGGG.',
];
/** The tavern: two floors of half-timbering, a hanging sign with a golden mug on a bracket. */
export const TAVERN = [
  '.........kk...',
  '.lllllllllkk..',
  'lrrRrrrrRrrR..',
  'lrrrrrRrrrrR..',
  'RRRRRRRRRRRR..',
  '.bwwbwwbwwbb..',
  '.byYbwybyYbbnn',
  '.byybwwbyybb.n',
  '.bbbbbbbbbbbaa',
  '.bwyYbwwyYbbaa',
  '.bwyybDDyybb..',
  '.bwwwbDDwwbb..',
  '.bbbbbDDbbbb..',
];

/** The palace of a city: a wide marble front, a dome in the middle and a tower with a gold top on each side. */
export const PALACE = [
  '.........a.........',
  '........lrR........',
  '.a.....lrrrR.....a.',
  'lrR...lrrrrrR...lrR',
  'lrR...ttTTTTT...lrR',
  'tTT...tyTyTyT...tTT',
  'tyT.lrrrrrrrrrR.tyT',
  'tTTlrrRrrrrrRrrRtTT',
  'tTTRRRRRRRRRRRRRtTT',
  'tTTtTTTTTTTTTTTTtTT',
  'tyTtyTyTtTtyTyTTtyT',
  'tTTtTTTTaaaTTTTTtTT',
  'tyTtyTyTDDDTyTyTtyT',
  'tTTtTTTTDDDTTTTTtTT',
  'TTTTTTTTDDDTTTTTTTT',
];

/** The walls a people builds: its wood (first level) and its stone (second level), as main, dark and light colour. */
export function materials(people: People) {
  const style = styleOf(people);
  return { wood: WALLS[MATERIAL[style][0]], stone: WALLS[MATERIAL[style][1]] };
}

/** Colours of the town buildings in a people's materials (walls of its wood and stone, roofs in its colour). */
export function buildingColors(people: People) {
  const roof = roofOf(people);
  const { wood, stone } = materials(people);
  return { ...COMMON, ...roof, w: wood.w, W: wood.W, v: wood.v, b: styleOf(people) === 'coast' ? COMMON.b : wood.W, g: stone.w, G: stone.W, s: colorOf(people).cloth };
}
