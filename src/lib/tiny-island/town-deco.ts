/**
 * The little things between the houses (Update 4, phase D): gardens behind
 * fences or hedges, laundry lines, wood piles, barrels, crates and carts by
 * the workshops, lanterns at the street corners and benches by the square of
 * towns, a fountain, statue or tree in the middle of a paved square. Fields
 * get scarecrows while they grow and hay bales once they are harvested.
 *
 * Only for the look: worked out per place from its houses and buildings and
 * kept until the place changes (or a new year begins), never in the save.
 */
import { tileHash } from './rng';
import { onStreet, livingRadius } from './roads';
import type { Sim } from './sim';
import type { Village } from './villages';
import { T, TILE } from './world';

export type DecoKind = 'veg' | 'flowers' | 'laundry' | 'woodpile' | 'barrels' | 'crates' | 'cart' | 'lantern' | 'bench';

export interface Deco {
  kind: DecoKind;
  /** Bottom centre in world pixels. */
  x: number;
  y: number;
  v: number;
}

/* ---- sprites ------------------------------------------------------------------- */

export const DECO_COLORS: Record<string, string> = {
  k: '#9e4539',
  K: '#6e2727',
  e: '#966c6c',
  E: '#694f62',
  l: '#1ebc73',
  L: '#239063',
  h: '#239063',
  H: '#165a4c',
  f: '#f04f78',
  F: '#f9c22b',
  u: '#a884f3',
  b: '#cd683d',
  B: '#4c3e24',
  x: '#ffffff',
  z: '#4d9be6',
  q: '#e83b3b',
  s: '#c7dcd0',
  S: '#9babb2',
  P: '#3e3546',
  n: '#fbff86',
  y: '#f9c22b',
  Y: '#e6904e',
  w: '#4d9be6',
  W: '#8fd3ff',
  o: '#cd683d',
};

export const DECO: Record<DecoKind, string[][]> = {
  veg: [
    ['kkkkkkkkk', 'kelelelek', 'keLeLeLek', 'kelelelek', 'KKKK.KKKK'],
    ['kkkkkkkkk', 'kLeLeLeLk', 'keeeeeeek', 'kYeYeYeYk', 'KKKK.KKKK'],
  ],
  flowers: [
    ['hhhhhhhhh', 'hfLFlulfH', 'hlFlfLFlH', 'hLulFlfLH', 'HHHH.HHHH'],
    ['.hhhhhhh.', 'hlfFlufLh', 'hFlLlLlfH', 'hluflFlLH', '.HHH.HHH.'],
  ],
  laundry: [
    ['P.......P', 'PsssssssP', 'PxzzSqqxP', 'Px.zz.q.P', 'P.......P'],
    ['P......P', 'PssssssP', 'PqqxxzzP', 'P.q.x.zP', 'P......P'],
  ],
  woodpile: [
    ['.oooo.', 'oKoKoK', 'KoKoKo', 'kkkkkk'],
    ['..oo..', '.oKoK.', 'oKoKoK', 'kkkkkk'],
  ],
  barrels: [
    ['.bb.bb', 'bBbbBb', 'bbbbbb', 'BBbBBb'],
    ['.bb...', 'bBb.bb', 'bbbbBb', 'BBbbbb'],
  ],
  crates: [
    ['kkk...', 'kKk.kk', 'kkkkKk', 'KKKkkk'],
    ['.kkk.', 'kkKkk', 'kKkKk', 'KKKKK'],
  ],
  cart: [
    ['.yyyy...', 'kyYyyk..', 'kkkkkkkk', '.B..B...'],
    ['.bb.....', 'kbbkkk..', 'kkkkkkkk', '.B..B...'],
  ],
  lantern: [['.n.', 'PnP', '.P.', '.P.', '.P.', 'PPP']],
  bench: [['kkkk', 'kkkk', 'K..K']],
};

/** A fountain for the square of a city (the water sparkles on top), a tree for a town, the hay and the scarecrow. */
export const FOUNTAIN = ['....W....', '...wWw...', '.sssWsss.', 'sWwwwwwWs', 'SwwWwwwwS', '.SSSSSSS.'];
export const SQUARE_TREE = ['..lll..', '.lllLl.', 'lLllllL', 'llLlLLl', '.LlLLL.', '...k...', '..kkk..'];
export const HAY = [
  ['.yy.', 'yYyy', 'YYYY'],
  ['yyyy', 'yYyY', 'YYYY'],
];
export const SCARECROW = ['.yyy.', 'yyyyy', '..o..', 'qqqqq', 'k.q.k', '..k..', '..k..'];
export const FIELD_COLORS = { y: '#f9c22b', Y: '#e6904e', o: '#fdcbb0', q: '#e83b3b', k: '#4c3e24' };

/* ---- placement ------------------------------------------------------------------- */

const cache = new Map<number, { key: string; items: Deco[] }>();

/** What changes a place enough to lay out its deco again. */
function keyOf(v: Village, sim: Sim) {
  let levels = 0;
  for (const h of v.houses) levels += h.level + 1;
  return `${v.x},${v.y}|${v.houses.length}|${levels}|${v.buildings.length}|${v.tier ?? 'village'}|${v.site ? 1 : 0}|${v.ruin ? 1 : 0}|${sim.year}`;
}

/** The deco of a place (cached). */
export function decoOf(v: Village, sim: Sim): Deco[] {
  const key = keyOf(v, sim);
  const hit = cache.get(v.id);
  if (hit && hit.key === key) return hit.items;
  const items = v.ruin ? [] : layout(v, sim);
  cache.set(v.id, { key, items });
  return items;
}

const NEXT = [
  [-1, 0],
  [1, 0],
  [0, -1],
];

function layout(v: Village, sim: Sim): Deco[] {
  const w = sim.world;
  const taken = new Set<number>();
  const take = (x: number, y: number) => taken.add(y * w.w + x);
  for (const h of v.houses) take(h.x, h.y);
  for (const b of v.buildings) {
    const r = b.kind === 'castle' || b.kind === 'pen' ? 2 : 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) take(b.x + dx, b.y + dy);
  }
  if (v.site) take(v.site.x, v.site.y);
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) take(v.x + dx, v.y + dy);
  for (const a of v.art ?? []) take(a.x, a.y);
  const free = (x: number, y: number) => {
    if (!w.inside(x, y)) return false;
    const i = y * w.w + x;
    const t = w.tiles[i];
    return (t === T.GRASS || t === T.SAND) && !w.road[i] && !taken.has(i);
  };
  const items: Deco[] = [];
  const at = (kind: DecoKind, x: number, y: number, seed: number) => {
    take(x, y);
    items.push({ kind, x: x * TILE + 4, y: y * TILE + 7, v: Math.floor(seed * 7) % DECO[kind].length });
  };
  const beside = (x: number, y: number, k: number) => {
    const start = Math.floor(tileHash(x, y, k) * 3);
    for (let n = 0; n < 3; n++) {
      const [dx, dy] = NEXT[(start + n) % 3];
      if (free(x + dx, y + dy)) return [x + dx, y + dy] as const;
    }
    return null;
  };

  // Gardens, laundry and wood by the houses: flower gardens behind hedges at the rich stone houses
  for (const h of v.houses) {
    const a = tileHash(h.x, h.y, 11);
    const spot = beside(h.x, h.y, 12);
    if (spot) {
      if (h.level >= 2) {
        if (a < 0.8) at('flowers', spot[0], spot[1], a);
      } else if (h.level === 1) {
        if (a < 0.45) at('veg', spot[0], spot[1], a);
        else if (a < 0.75) at('laundry', spot[0], spot[1], a);
        else at('woodpile', spot[0], spot[1], a);
      } else if (a < 0.35) at('woodpile', spot[0], spot[1], a);
    }
    if (h.level >= 1 && tileHash(h.x, h.y, 13) < 0.25) {
      const more = beside(h.x, h.y, 14);
      if (more) at(h.level >= 2 ? 'veg' : 'barrels', more[0], more[1], a);
    }
  }
  // Barrels, crates and carts by the workshops, the market and the stores
  const goods: Partial<Record<string, DecoKind[]>> = {
    tavern: ['barrels', 'barrels'],
    smithy: ['woodpile', 'cart'],
    market: ['cart', 'crates'],
    granary: ['cart', 'crates'],
    warehouse: ['crates', 'barrels'],
    farm: ['cart'],
    windmill: ['cart'],
    harbor: ['crates', 'barrels'],
    smokehouse: ['woodpile'],
  };
  for (const b of v.buildings) {
    for (const [n, kind] of (goods[b.kind] ?? []).entries()) {
      const spot = beside(b.x, b.y, 20 + n);
      if (spot) at(kind, spot[0], spot[1], tileHash(b.x, b.y, 21 + n));
    }
  }
  // Towns: lanterns at the street corners, benches by the square
  const tier = v.tier ?? 'village';
  if (tier !== 'village') {
    const r = livingRadius(v);
    let lanterns = 0;
    for (let y = v.y - r; y <= v.y + r && lanterns < 18; y++)
      for (let x = v.x - r; x <= v.x + r && lanterns < 18; x++) {
        if (!w.inside(x, y) || !w.road[y * w.w + x] || !onStreet(v, x, y)) continue;
        if ((x - v.x) % 4 !== 0 || (y - v.y) % 4 !== 0 || (x === v.x && y === v.y)) continue;
        items.push({ kind: 'lantern', x: x * TILE + 1, y: y * TILE + 2, v: 0 });
        lanterns++;
      }
    const cx = v.x * TILE + 4;
    const cy = v.y * TILE + 4;
    const half = tier === 'city' ? 13 : 10;
    items.push({ kind: 'bench', x: cx - half + 3, y: cy + 2, v: 0 }, { kind: 'bench', x: cx + half - 3, y: cy + 2, v: 0 });
  }
  return items;
}
