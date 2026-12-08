/**
 * Update 5, phase A: the tools get numbers.
 *
 * - The terrain brush is 1–30 tiles across, round or square
 *   (`brushTiles`: size 5 round is the old "M", 9 the old "L").
 * - Life is placed in groups of 1–50 (`spawnGroup`): spread loosely around
 *   the click on walkable tiles of the same land, people mixed (about half
 *   women, mostly grown-ups, a few children and elders; looks and character
 *   are rolled for each), never past `CREATURE_LIMIT` creatures on the map.
 * - The settings are kept in localStorage (`TOOLS_KEY`).
 */
import type { AnimalKind } from './agents';
import type { Sim } from './sim';

export type BrushShape = 'round' | 'square';
export const BRUSH = { min: 1, max: 30, start: 5 } as const;
export const COUNT = { min: 1, max: 50, start: 1 } as const;
/** More creatures than this on the map and the Life tools stop (the game stays smooth). */
export const CREATURE_LIMIT = 1500;
export const TOOLS_KEY = 'jxsi_tiny_island_tools';

export interface ToolPrefs {
  size: number;
  shape: BrushShape;
  count: number;
}

export const clampInt = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(v) ? v : lo)));

export function loadPrefs(): ToolPrefs {
  const prefs: ToolPrefs = { size: BRUSH.start, shape: 'round', count: COUNT.start };
  try {
    const raw = JSON.parse(localStorage.getItem(TOOLS_KEY) ?? 'null') as Partial<ToolPrefs> | null;
    if (raw) {
      prefs.size = clampInt(Number(raw.size), BRUSH.min, BRUSH.max);
      prefs.shape = raw.shape === 'square' ? 'square' : 'round';
      prefs.count = clampInt(Number(raw.count), COUNT.min, COUNT.max);
    }
  } catch {
    /* storage blocked or broken: the defaults */
  }
  return prefs;
}

export function savePrefs(p: ToolPrefs) {
  try {
    localStorage.setItem(TOOLS_KEY, JSON.stringify(p));
  } catch {
    /* private mode: not remembered */
  }
}

const offsets = new Map<string, readonly (readonly [number, number])[]>();

/**
 * The tiles a brush of `size` tiles across covers around (cx, cy). Round
 * brushes keep the tiles whose middle lies within size / 2 of the brush's
 * middle (for even sizes that middle sits on a tile corner).
 */
export function brushTiles(cx: number, cy: number, size: number, shape: BrushShape): (readonly [number, number])[] {
  const key = `${size}|${shape}`;
  let list = offsets.get(key);
  if (!list) {
    const lo = -Math.floor((size - 1) / 2);
    const hi = lo + size - 1;
    const mid = (lo + hi) / 2;
    const r2 = (size / 2) ** 2 + 1e-6;
    const out: [number, number][] = [];
    for (let dy = lo; dy <= hi; dy++) for (let dx = lo; dx <= hi; dx++) if (shape === 'square' || (dx - mid) ** 2 + (dy - mid) ** 2 <= r2) out.push([dx, dy]);
    list = out;
    offsets.set(key, list);
  }
  return list.map(([dx, dy]) => [cx + dx, cy + dy] as const);
}

/** How far (tiles) a group of `count` spreads from the click: a loose crowd, about one creature per 6 tiles. */
export const spreadOf = (count: number) => (count <= 1 ? 0 : Math.ceil(Math.sqrt(count) * 1.2));

/** Creatures alive on the map. */
export const creatureCount = (sim: Sim) => sim.humans.length + sim.animals.reduce((n, a) => n + (a.dead ? 0 : 1), 0);

/**
 * Places a group of `count` around (cx, cy). Returns how many were placed
 * and whether the creature limit stopped it.
 */
export function spawnGroup(sim: Sim, kind: 'human' | AnimalKind, cx: number, cy: number, count: number): { placed: number; full: boolean } {
  const w = sim.world;
  const walkable = (x: number, y: number) => w.isLand(w.get(x, y)) && Number.isFinite(w.cost(x, y));
  // A single one needs the very tile; a group may stand around a mountain or a lake
  if (!w.isLand(w.get(cx, cy)) || (count === 1 && !walkable(cx, cy))) return { placed: 0, full: false };
  const room = CREATURE_LIMIT - creatureCount(sim);
  if (room <= 0) return { placed: 0, full: true };
  const n = Math.min(count, room);
  const r = spreadOf(n);
  // Free tiles of this land within reach, nearest first in rings, shuffled inside a ring
  const spots: [number, number][] = [];
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r * r + r) continue;
      const x = cx + dx;
      const y = cy + dy;
      if (walkable(x, y) && w.sameLand(cx, cy, x, y)) spots.push([x, y]);
    }
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(sim.rand() * (i + 1));
    [spots[i], spots[j]] = [spots[j], spots[i]];
  }
  if (n === 1) spots.unshift([cx, cy]);
  if (!spots.length) return { placed: 0, full: false };
  // People: half women (the odd one by chance), mostly grown-ups, a few children and elders
  const people = kind === 'human' ? sim.peopleAt(spots[0][0], spots[0][1]) : undefined;
  const women = Math.floor(n / 2) + (n % 2 && sim.rand() < 0.5 ? 1 : 0);
  const female = Array.from({ length: n }, (_, i) => i < women);
  for (let i = female.length - 1; i > 0; i--) {
    const j = Math.floor(sim.rand() * (i + 1));
    [female[i], female[j]] = [female[j], female[i]];
  }
  for (let i = 0; i < n; i++) {
    const [x, y] = spots[i % spots.length];
    if (kind !== 'human') {
      sim.addAnimal(kind, x, y);
      continue;
    }
    let age: number | undefined;
    if (n > 1) {
      const roll = sim.rand();
      age = roll < 0.18 ? 4 + sim.rand() * 11 : roll < 0.28 ? 50 + sim.rand() * 15 : 18 + sim.rand() * 24;
    }
    sim.addHuman(x, y, people!, female[i], age);
  }
  return { placed: n, full: n < count };
}
