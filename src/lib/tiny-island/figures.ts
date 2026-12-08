/**
 * Figures (Update 4, phase C): people are put together from layers, body
 * (three builds), hair (six styles), clothing with the pattern of their
 * people, headwear by people and rank, and a tool by job, then framed by a
 * 1-px outline. Grown-ups are 6 × 8 px inside the outline (8 × 10 with it),
 * children half that, old people walk bent with grey hair and a stick.
 * Poses: standing (a small bob), a 4-frame walk, and work (hammering,
 * hoeing, chopping, fishing, a sword strike, dancing, preaching, music).
 * Every combination is composed once and kept as the same rows array, so the
 * sprite atlas paints it only once per colour set.
 */

export type HairStyle = 'short' | 'long' | 'bald' | 'bun' | 'spiky' | 'braid';
export type Hat = 'none' | 'hat' | 'crown' | 'circlet' | 'hood' | 'flower' | 'fur' | 'band' | 'straw' | 'helmet' | 'fool';
export type Pattern = 'plain' | 'stripes' | 'fur' | 'linen' | 'leather' | 'cloak' | 'robe' | 'mail';
export type Tool = 'axe' | 'hoe' | 'rod' | 'pick' | 'hammer' | 'brush' | 'sword' | 'club' | 'musket' | 'crook' | 'book' | 'lute' | 'cane';
export type Pose = 'stand' | 'walk' | 'work' | 'dance' | 'raise';

export interface FigureSpec {
  age: 'child' | 'adult' | 'old';
  female: boolean;
  /** 0 normal, 1 stout, 2 short. */
  build: number;
  hair: HairStyle;
  beard: boolean;
  hat: Hat;
  pattern: Pattern;
  /** Update 5: a sash in the realm's colour (letter j) across the chest; wanderers have none. */
  sash?: boolean;
  tool: Tool | null;
  pose: Pose;
  /** 0…3 (walk), 0…1 (everything else). */
  frame: number;
}

export interface Figure {
  rows: readonly string[];
  /** Grid size; the feet stand on row `foot`, the body's middle is column `mid`. */
  w: number;
  h: number;
  /** Rows above the ground: top of the head (without hats), and the front hand. */
  head: number;
  hand: number;
}

/** The grid every figure is drawn in: room around the body for hats and tools. */
export const FIGURE_W = 14;
export const FIGURE_H = 14;
const W = FIGURE_W;
const H = FIGURE_H;
/** Where the inner body (x 0…5, y 0…7) sits in the grid; row 7 + OY is the ground row. */
const OX = 4;
const OY = 5;
const GROUND = 7;
/** Grid row the feet stand on. */
export const FOOT_ROW = OY + GROUND;

/**
 * Colours of the fixed letters (the person's own colours come from the
 * caller: o outline, s skin, e eye, h hair, c cloth, p dark cloth, d shoes,
 * z blade).
 */
export const FIGURE_COLORS: Record<string, string> = {
  t: '#9e4539',
  T: '#4c3e24',
  m: '#c7dcd0',
  M: '#7f708a',
  g: '#f9c22b',
  r: '#e83b3b',
  w: '#ffffff',
  F: '#f04f78',
  k: '#fbb954',
  K: '#e6904e',
  a: '#ab947a',
  A: '#966c6c',
  L: '#4c3e24',
  v: '#c7dcd0',
  R: '#6e2727',
  n: '#cd683d',
  N: '#9e4539',
  b: '#4d65b4',
  u: '#4d9be6',
  x: '#313638',
  /** The realm's colour (set per figure). */
  j: '#ffffff',
};

/** Hand positions (inner coordinates, relative to the shoulder row S). */
type Hand = 'down' | 'fwd' | 'up' | 'in';

/**
 * Tools as little pictures: 'H' marks the hand holding it (painted as skin).
 * Each tool has a resting picture and two work frames, each with the hand
 * position it needs.
 */
interface ToolArt {
  hand: Hand;
  art: string[];
}
const TOOL_ART: Record<Tool, { rest: ToolArt; work: [ToolArt, ToolArt] }> = {
  hoe: {
    rest: { hand: 'down', art: ['mm', 't.', 't.', 'H.', 't.'] },
    work: [
      { hand: 'up', art: ['.mm', '.t.', '.H.'] },
      { hand: 'fwd', art: ['H..', '.t.', '..t', '..m', '.mm'] },
    ],
  },
  axe: {
    rest: { hand: 'down', art: ['tm', 'tm', 't.', 'H.'] },
    work: [
      { hand: 'up', art: ['mm.', 'mt.', '.H.'] },
      { hand: 'fwd', art: ['Ht.', '..t', '.mm', '.mm'] },
    ],
  },
  pick: {
    rest: { hand: 'down', art: ['MMM', '.t.', '.t.', '.H.'] },
    work: [
      { hand: 'up', art: ['M..', '.MM', '.tH'] },
      { hand: 'fwd', art: ['Ht..', '..tM', '...M'] },
    ],
  },
  hammer: {
    rest: { hand: 'down', art: ['MM', 't.', 'H.'] },
    work: [
      { hand: 'up', art: ['MM', 't.', 'H.'] },
      { hand: 'fwd', art: ['Ht.', '.MM'] },
    ],
  },
  brush: {
    rest: { hand: 'down', art: ['F', 't', 'H'] },
    work: [
      { hand: 'fwd', art: ['.F', 'H.'] },
      { hand: 'fwd', art: ['H.', '.F'] },
    ],
  },
  sword: {
    rest: { hand: 'down', art: ['H', 'z', 'z', 'z'] },
    work: [
      { hand: 'up', art: ['z', 'z', 'z', 'g', 'H'] },
      { hand: 'fwd', art: ['Hgzz'] },
    ],
  },
  club: {
    rest: { hand: 'down', art: ['RR', 'tR', 'H.'] },
    work: [
      { hand: 'up', art: ['RR', 'RR', 't.', 'H.'] },
      { hand: 'fwd', art: ['HtRR', '..RR'] },
    ],
  },
  musket: {
    rest: { hand: 'down', art: ['x', 'x', 'x', 'x', 'H', 't'] },
    work: [
      { hand: 'fwd', art: ['Htxx'] },
      { hand: 'fwd', art: ['Htxg'] },
    ],
  },
  rod: {
    rest: { hand: 'down', art: ['...t', '..t.', '.t..', 'H...'] },
    work: [
      { hand: 'fwd', art: ['..tt', '.t.w', 'H..w', '...w'] },
      { hand: 'fwd', art: ['..t.', '.t.t', 'H..w', '...w', '...w'] },
    ],
  },
  crook: {
    rest: { hand: 'down', art: ['tt', '.t', '.t', '.H', '.t', '.t'] },
    work: [
      { hand: 'fwd', art: ['tt', '.t', '.H', '.t', '.t', '.t'] },
      { hand: 'fwd', art: ['tt', '.t', '.H', '.t', '.t', '.t'] },
    ],
  },
  book: {
    rest: { hand: 'in', art: ['bbH', 'bw.'] },
    work: [
      { hand: 'up', art: ['bw', 'bb', 'H.'] },
      { hand: 'up', art: ['wb', 'bb', 'H.'] },
    ],
  },
  lute: {
    rest: { hand: 'in', art: ['...t', '..t.', 'nnH.', 'Nn..'] },
    work: [
      { hand: 'in', art: ['...t', '..t.', 'nnH.', 'Nn..'] },
      { hand: 'in', art: ['...t', '..t.', 'nnt.', 'NnH.'] },
    ],
  },
  cane: {
    rest: { hand: 'down', art: ['Ht', '.t', '.t', '.t', '.t'] },
    work: [
      { hand: 'down', art: ['Ht', '.t', '.t', '.t', '.t'] },
      { hand: 'down', art: ['Ht', '.t', '.t', '.t', '.t'] },
    ],
  },
};

const cache = new Map<string, Figure>();

/** The composed figure for this spec (the same object every time). */
export function composeFigure(spec: FigureSpec): Figure {
  const key = `${spec.age}${spec.female ? 'f' : 'm'}${spec.build}${spec.hair}${spec.beard ? 'b' : ''}${spec.hat}${spec.pattern}${spec.sash ? 'j' : ''}${spec.tool ?? ''}${spec.pose}${spec.frame}`;
  let fig = cache.get(key);
  if (!fig) {
    fig = spec.age === 'child' ? child(spec) : grownUp(spec);
    cache.set(key, fig);
  }
  return fig;
}

/** How many figures have been composed (for the debug overlay). */
export function figureCount() {
  return cache.size;
}

function grid(): string[][] {
  return Array.from({ length: H }, () => Array<string>(W).fill('.'));
}

/** A 1-px outline around everything drawn so far (4 neighbours). */
function outline(g: string[][]) {
  const out: [number, number][] = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (g[y][x] !== '.') continue;
      if ((y > 0 && isBody(g[y - 1][x])) || (y < H - 1 && isBody(g[y + 1][x])) || (x > 0 && isBody(g[y][x - 1])) || (x < W - 1 && isBody(g[y][x + 1]))) out.push([x, y]);
    }
  for (const [x, y] of out) g[y][x] = 'o';
}
function isBody(c: string) {
  return c !== '.' && c !== 'o';
}

function finish(g: string[][], head: number, hand: number): Figure {
  return { rows: g.map((r) => r.join('')), w: W, h: H, head, hand };
}

function grownUp(spec: FigureSpec): Figure {
  const g = grid();
  const old = spec.age === 'old';
  const short = spec.build === 2;
  // Shoulder row; the head sits on the three rows above it
  const S = short ? 4 : 3;
  const torsoRows = short ? 2 : 3;
  // Lift of the upper body: up in the passing frames of a walk, down in the bob while standing
  const walk = spec.pose === 'walk';
  const passing = walk && spec.frame % 2 === 1;
  const lift = passing || (spec.pose === 'stand' && spec.frame === 1 && !old) ? -1 : 0;
  const bend = old ? 1 : 0;
  const set = (x: number, y: number, c: string) => {
    const gx = OX + x;
    const gy = OY + y;
    if (gx >= 0 && gx < W && gy >= 0 && gy < H && y <= GROUND) g[gy][gx] = c;
  };
  // Upper body rows are lifted (and bent forward for the old)
  const up = (x: number, y: number, c: string) => set(x + (y <= S ? bend : 0), y + lift, c);

  /* legs */
  const leg = spec.female && spec.pattern !== 'robe' ? 's' : 'p';
  if (spec.pattern === 'robe') {
    // A long robe down to the shoes
    for (let y = S + torsoRows + lift; y < GROUND; y++) for (let x = 1; x <= 4; x++) set(x, y, 'v');
    if (walk && !passing) {
      set(0, GROUND - 1, 'v');
      set(5, GROUND - 1, 'v');
    }
    set(1, GROUND, 'd');
    set(4, GROUND, 'd');
    if (walk && spec.frame % 2 === 0) set(spec.frame === 0 ? 5 : 0, GROUND, 'd');
  } else if (passing) {
    set(2, GROUND - 1, leg);
    set(3, GROUND - 1, leg);
    set(2, GROUND, 'd');
    set(3, GROUND, 'd');
  } else if (walk) {
    set(1, GROUND - 1, leg);
    set(4, GROUND - 1, leg);
    set(spec.frame === 0 ? 0 : 1, GROUND, 'd');
    set(spec.frame === 0 ? 5 : 4, GROUND, 'd');
  } else {
    set(1, GROUND - 1, leg);
    set(4, GROUND - 1, leg);
    set(1, GROUND, 'd');
    set(4, GROUND, 'd');
  }
  // Lifted: the hips fill the gap above the legs
  if (lift < 0 && spec.pattern !== 'robe') for (let x = 1; x <= 4; x++) set(x, GROUND - 2, spec.female ? 'c' : 'p');

  /* torso */
  for (let x = 0; x <= 5; x++) up(x, S, 'c');
  for (let x = 1; x <= 4; x++) up(x, S + 1, 'c');
  if (!short) {
    const wide = spec.female || spec.build === 1;
    for (let x = wide ? 0 : 1; x <= (wide ? 5 : 4); x++) up(x, S + 2, 'c');
    if (spec.build === 1 && !spec.female) up(5, S + 1, 'c');
  } else if (spec.female) {
    for (let x = 0; x <= 5; x++) up(x, S + 1, 'c');
  }
  pattern(spec.pattern, S, torsoRows, up);
  // The realm's sash, from the right shoulder down to the left hip
  if (spec.sash) for (let i = 0; i < torsoRows; i++) up(4 - i, S + i, 'j');

  /* head */
  const h0 = S - 3;
  for (let x = 1; x <= 4; x++) {
    up(x, h0 + 1, 's');
    up(x, h0 + 2, 's');
  }
  up(4, h0 + 1, 'e');
  hair(spec.hair, h0, up);
  if (spec.beard) for (let x = 1; x <= 4; x++) up(x, h0 + 2, 'h');
  if (spec.beard) up(4, h0 + 1, 'e');
  hat(spec.hat, h0, up);

  /* arms and the tool */
  const art = spec.tool ? (spec.pose === 'work' ? TOOL_ART[spec.tool].work[spec.frame % 2] : TOOL_ART[spec.tool].rest) : null;
  let front: Hand = art ? art.hand : 'down';
  let back: Hand = 'down';
  if (spec.pose === 'dance') {
    front = spec.frame % 2 === 0 ? 'up' : 'down';
    back = spec.frame % 2 === 0 ? 'down' : 'up';
    if (art && art.hand === 'down') front = 'up';
  } else if (spec.pose === 'raise') {
    front = 'up';
    back = 'up';
  }
  if (old) back = 'down';
  // Back arm (behind, x 0)
  if (back === 'up') {
    up(0, S - 1, 'c');
    up(0, S - 2, 's');
  } else {
    up(0, S + 1, 's');
  }
  // Front arm (x 5); `hx, hy` = where the hand ends up, in inner coordinates before lift
  let hx = 5;
  let hy = S + 1;
  if (front === 'fwd') {
    hx = 6;
    hy = S;
  } else if (front === 'up') {
    up(5, S - 1, 'c');
    hy = S - 2;
  } else if (front === 'in') {
    hx = 4;
  }
  // Old people's hands are bent forward with the rest of them
  const handX = hx + (hy <= S || old ? bend : 0);
  const handY = hy + lift;
  set(handX, handY, 's');

  if (art) {
    let ax = 0;
    let ay = 0;
    art.art.forEach((row, y) => {
      const x = row.indexOf('H');
      if (x >= 0) {
        ax = x;
        ay = y;
      }
    });
    art.art.forEach((row, y) =>
      [...row].forEach((c, x) => {
        if (c === '.' || c === 'H') return;
        set(handX + x - ax, handY + y - ay, c);
      }),
    );
  }
  // The outline goes around the tool too, so it reads on any ground
  outline(g);
  return finish(g, GROUND - (h0 + lift) + 1, GROUND - handY);
}

function child(spec: FigureSpec): Figure {
  const g = grid();
  const set = (x: number, y: number, c: string) => {
    const gx = OX + x;
    const gy = OY + y;
    if (gx >= 0 && gx < W && gy >= 0 && gy < H) g[gy][gx] = c;
  };
  const walk = spec.pose === 'walk';
  const lift = walk && spec.frame % 2 === 1 ? -1 : 0;
  const up = (x: number, y: number, c: string) => set(x, y + lift, c);
  // Head (4 wide, three rows), body, feet: 6 rows in all
  for (let x = 1; x <= 4; x++) up(x, 2, 'h');
  up(1, 3, 'h');
  up(2, 3, 's');
  up(3, 3, 's');
  up(4, 3, 'e');
  for (let x = 2; x <= 4; x++) up(x, 4, 's');
  up(1, 4, spec.hair === 'long' || spec.hair === 'braid' ? 'h' : 's');
  if (spec.hair === 'long' || spec.hair === 'braid') up(0, 3, 'h');
  if (spec.hair === 'bun' || spec.hair === 'spiky') up(2, 1, 'h');
  if (spec.hat === 'flower') up(4, 1, 'F');
  const arms = spec.pose === 'dance' && spec.frame % 2 === 0;
  for (let x = 1; x <= 4; x++) up(x, 5, 'c');
  if (arms) {
    up(0, 4, 's');
    up(5, 4, 's');
  } else {
    up(0, 5, 's');
    up(5, 5, 's');
  }
  for (let x = spec.female ? 0 : 1; x <= (spec.female ? 5 : 4); x++) up(x, 6, 'c');
  if (walk && spec.frame % 2 === 0) {
    set(spec.frame === 0 ? 1 : 2, 7, 'd');
    set(spec.frame === 0 ? 4 : 3, 7, 'd');
  } else {
    set(2, 7, 'd');
    set(3, 7, 'd');
  }
  if (lift) {
    set(2, 6, 'p');
    set(3, 6, 'p');
  }
  outline(g);
  return finish(g, GROUND - (2 + lift) + 1, 2);
}

type Put = (x: number, y: number, c: string) => void;

/** The pattern of their people (or a priest's robe, a warrior's chainmail) over the clothes. */
function pattern(p: Pattern, S: number, rows: number, up: Put) {
  switch (p) {
    case 'stripes':
      // Sailors of the coast: white stripes
      for (let x = 1; x <= 4; x++) up(x, S + 1, 'w');
      break;
    case 'fur':
      // Mountain folk: a fur collar over the shoulders
      for (let x = 0; x <= 5; x++) up(x, S, x === 0 || x === 5 ? 'A' : 'a');
      break;
    case 'linen':
      // Islanders: a light linen shirt under a vest in their colour
      up(2, S, 'w');
      up(3, S, 'w');
      up(3, S + 1, 'w');
      break;
    case 'leather':
      // The steppe: a leather strap across the chest and a belt
      up(1, S, 'L');
      up(2, S + 1, 'L');
      for (let x = 1; x <= 4; x++) up(x, S + rows - 1, x === 3 ? 'g' : 'L');
      break;
    case 'cloak':
      // The forest: a dark cloak falling down the back
      for (let y = S; y < S + rows; y++) up(0, y, 'p');
      up(-1, S + rows - 1, 'p');
      break;
    case 'robe':
      // Priests: a pale robe with a stole in the colour of their people
      for (let y = S; y < S + rows; y++) for (let x = 1; x <= 4; x++) up(x, y, 'v');
      up(0, S, 'v');
      up(5, S, 'v');
      for (let y = S; y < S + rows; y++) up(3, y, 'c');
      break;
    case 'mail':
      // Chainmail: grey rings over the chest
      for (let y = S; y < S + 2; y++) for (let x = 1; x <= 4; x++) up(x, y, (x + y) % 2 ? 'm' : 'M');
      break;
  }
}

/** Hair on the head, whose top row is h0. */
function hair(style: HairStyle, h0: number, up: Put) {
  const top = style === 'bald' ? 's' : 'h';
  for (let x = 1; x <= 4; x++) up(x, h0, top);
  up(1, h0, 'h');
  up(1, h0 + 1, 'h');
  switch (style) {
    case 'long':
      up(0, h0 + 1, 'h');
      up(0, h0 + 2, 'h');
      up(1, h0 + 2, 'h');
      up(0, h0 + 3, 'h');
      break;
    case 'bun':
      up(1, h0 - 1, 'h');
      up(0, h0, 'h');
      break;
    case 'spiky':
      up(1, h0 - 1, 'h');
      up(3, h0 - 1, 'h');
      break;
    case 'braid':
      up(0, h0 + 1, 'h');
      up(0, h0 + 2, 'h');
      up(-1, h0 + 3, 'h');
      up(-1, h0 + 4, 'r');
      break;
  }
}

/** Headwear: by people, rank or own choice. */
function hat(kind: Hat, h0: number, up: Put) {
  const row = (y: number, x0: number, x1: number, c: string) => {
    for (let x = x0; x <= x1; x++) up(x, y, c);
  };
  switch (kind) {
    case 'hat':
      row(h0, 0, 5, 'T');
      row(h0 - 1, 1, 4, 't');
      break;
    case 'crown':
      row(h0 - 1, 1, 4, 'g');
      up(1, h0 - 2, 'g');
      up(4, h0 - 2, 'g');
      up(2, h0 - 2, 'g');
      up(3, h0 - 1, 'r');
      break;
    case 'circlet':
      row(h0, 1, 4, 'g');
      up(3, h0, 'r');
      break;
    case 'hood':
      row(h0, 1, 4, 'p');
      row(h0 - 1, 2, 3, 'p');
      up(1, h0 + 1, 'p');
      up(1, h0 + 2, 'p');
      up(0, h0 + 1, 'p');
      break;
    case 'flower':
      up(4, h0 - 1, 'F');
      up(5, h0, 'F');
      up(4, h0, 'g');
      break;
    case 'fur':
      row(h0, 1, 4, 'A');
      row(h0 - 1, 1, 4, 'a');
      up(0, h0, 'A');
      break;
    case 'band':
      row(h0, 1, 4, 'r');
      up(0, h0 + 1, 'r');
      break;
    case 'straw':
      row(h0, 0, 5, 'k');
      row(h0 - 1, 2, 3, 'K');
      break;
    case 'helmet':
      row(h0, 1, 4, 'M');
      row(h0 - 1, 2, 3, 'm');
      up(1, h0 + 1, 'M');
      break;
    case 'fool':
      row(h0, 1, 2, 'r');
      row(h0, 3, 4, 'g');
      up(0, h0 - 1, 'r');
      up(5, h0 - 1, 'g');
      up(-1, h0 - 1, 'w');
      up(6, h0 - 1, 'w');
      break;
  }
}
