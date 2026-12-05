/**
 * The world as a grid of tiles, each drawn as 8 × 8 pixels. Old islands are
 * 160 × 100; new random worlds (phase G) are 320 × 200: the main island in
 * the middle, the size the old island had, and 3 to 6 smaller islands around
 * it under a fog that only explorers (and settlers) lift. Some of the small
 * islands hold gold or spices.
 *
 * Knows the terrain of every tile, builds a random world from a seed, lets
 * the player paint terrain and lets nature grow back: forests spread, berry
 * bushes refill (Update 3: few of them, only at forest edges, each lives
 * 10–20 years), fish in the water recover. Every change marks
 * the tile (and its neighbours, whose look depends on it) as dirty, so the
 * renderer only redraws what changed.
 */
import { BALANCE } from './balance';
import { islandName } from './names';
import { createNoise2D, fbm } from './noise';
import { randFor, type Rand } from './rng';
import type { IslandShape } from './saga';

/** The classic island (and every save from before phase G). */
export const W = 160;
export const H = 100;
/** New random worlds (phase G). */
export const BIG_W = 320;
export const BIG_H = 200;
export const TILE = 8;

export const T = {
  DEEP: 0,
  SHALLOW: 1,
  SAND: 2,
  GRASS: 3,
  FOREST: 4,
  MOUNTAIN: 5,
  /** Farmland, ploughed by farmers (Phase 7). */
  FIELD: 6,
} as const;
export type Terrain = (typeof T)[keyof typeof T];

/** Rare goods on the small islands (phase G). */
export const DEPOSIT = { NONE: 0, GOLD: 1, SPICE: 2 } as const;

/** Tool keys of the Shape tab, in toolbar order. */
export const TERRAIN_KEYS = ['deep', 'shallow', 'sand', 'grass', 'forest', 'mountain'] as const;
export type TerrainKey = (typeof TERRAIN_KEYS)[number];
export const TERRAIN_BY_KEY: Record<TerrainKey, Terrain> = {
  deep: T.DEEP,
  shallow: T.SHALLOW,
  sand: T.SAND,
  grass: T.GRASS,
  forest: T.FOREST,
  mountain: T.MOUNTAIN,
};

/** Walking cost per terrain (Infinity = blocked). Shallow water: wading. */
const COST = [Infinity, 2.6, 1, 1, 1.6, Infinity, 1.2];

export const MAX_BERRIES = 3;
export const MAX_FISH = 4;

const N4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** An island of a generated world: its middle, size and name, and when it was found. */
export interface Island {
  x: number;
  y: number;
  rx: number;
  ry: number;
  name: string;
  main: boolean;
  /** Year it was discovered (0 = still under the fog). */
  found: number;
  /** Update 4, phase F: the whole shape for the camera, when the middle (x, y) had to move onto land (a ring's lagoon). */
  frame?: { x: number; y: number; rx: number; ry: number };
}

/** A blot of land for the generator (Update 4, phase F): an ellipse, maybe bent, a ring, or with a volcano in the middle. */
interface Blot {
  x: number;
  y: number;
  rx: number;
  ry: number;
  /** Land as a ring around a lagoon (distance of the ring). */
  ring?: number;
  /** A long island bends up and down this many tiles. */
  bend?: number;
  /** A volcano cone in the middle. */
  cone?: boolean;
}

/** How much a blot lifts the land at (x, y): 0.38 in its heart, negative outside. */
function lift(b: Blot, x: number, y: number) {
  const nx = (x - b.x) / b.rx;
  const yc = b.bend ? b.y + Math.sin(nx * Math.PI * 1.2) * b.bend : b.y;
  const ny = (y - yc) / b.ry;
  const r = Math.sqrt(nx * nx + ny * ny);
  const d = r * 0.72;
  if (b.ring) {
    const k = (d - b.ring) / 0.24;
    return 0.38 - 0.95 * k * k;
  }
  return 0.38 - d * d * 0.95 + (b.cone ? Math.max(0, 1 - r / 0.32) * 0.55 : 0);
}

/** Inside the ring of a ring island (its lagoon). */
function lagoon(blots: Blot[], x: number, y: number) {
  for (const b of blots) {
    if (!b.ring) continue;
    const nx = (x - b.x) / b.rx;
    const ny = (y - b.y) / b.ry;
    if (Math.sqrt(nx * nx + ny * ny) * 0.72 < b.ring - 0.14) return true;
  }
  return false;
}

interface Plan {
  blots: Blot[];
  /** The islands (first the main one); `found` ones start without fog. */
  islands: { x: number; y: number; rx: number; ry: number; found: boolean }[];
  /** Between twin lands. */
  strait?: { x: number; y: number; h: number };
}

/**
 * Where the land goes for each island shape (Update 4, phase F). `apart`: the
 * start "Islands Apart" needs a second island big enough for a people.
 */
function layout(shape: IslandShape, rand: Rand, w: number, h: number, apart: boolean): Plan {
  const isles: Plan['islands'] = [];
  const blots: Blot[] = [];
  const add = (b: Blot, found: boolean, island = true) => {
    blots.push(b);
    if (island) isles.push({ x: b.x, y: b.y, rx: b.rx, ry: b.ry, found });
  };
  /** Small islands around a middle, spread over the compass, with deep water between (the old way). */
  const around = (mx: number, my: number, mrx: number, mry: number, count: number, gap: number, big: boolean) => {
    const small: { x: number; y: number; rx: number; ry: number }[] = [];
    const turn = rand() * Math.PI * 2;
    for (let k = 0; k < count * 8 && small.length < count; k++) {
      const ang = turn + (small.length / count) * Math.PI * 2 + (rand() - 0.5) * 0.7;
      const rx = big && !small.length ? 20 + rand() * 4 : 11 + rand() * 12;
      const ry = rx * (0.6 + rand() * 0.25);
      const x = mx + Math.cos(ang) * (mrx + rx + gap + rand() * 10);
      const y = my + Math.sin(ang) * (mry + ry + gap * 0.78 + rand() * 8);
      if (x - rx * 1.2 < 4 || y - ry * 1.2 < 4 || x + rx * 1.2 > w - 4 || y + ry * 1.2 > h - 4) continue;
      if (small.some((o) => Math.hypot((o.x - x) / (o.rx + rx + 14), (o.y - y) / (o.ry + ry + 10)) < 1)) continue;
      if (blots.some((o) => !o.bend && Math.hypot((o.x - x) / (o.rx * 0.95 + rx + 6), (o.y - y) / (o.ry * 0.95 + ry + 5)) < 1)) continue;
      small.push({ x, y, rx, ry });
    }
    for (const is of small) add(is, false);
  };
  switch (shape) {
    case 'great': {
      // The main island has the shape of the old one, a little moved and stretched per seed
      const mrx = 80 / (1.05 + rand() * 0.2);
      const mry = 50 / (1.05 + rand() * 0.2);
      const main = { x: w / 2 + (rand() - 0.5) * 12, y: h / 2 + (rand() - 0.5) * 8, rx: mrx * 0.72, ry: mry * 0.72 };
      add(main, true);
      around(main.x, main.y, main.rx, main.ry, 3 + Math.floor(rand() * 4), 18, apart);
      break;
    }
    case 'archipelago': {
      // A middle island and many around it, close enough that some are joined by shallows
      add({ x: w / 2 + (rand() - 0.5) * 16, y: h / 2 + (rand() - 0.5) * 10, rx: 30 + rand() * 6, ry: 21 + rand() * 4 }, true);
      const m = blots[0];
      around(m.x, m.y, m.rx, m.ry, 5, 5, true);
      // The near ones are known from the start (they are what makes it an archipelago), the far ones wait in the fog
      for (const is of isles.slice(1)) is.found = true;
      around(m.x, m.y, m.rx + 40, m.ry + 26, 4, 4, false);
      break;
    }
    case 'twin': {
      // Two lands side by side, a narrow strait between them
      const cx = w / 2 + (rand() - 0.5) * 10;
      const cy = h / 2 + (rand() - 0.5) * 8;
      const rx = 42 + rand() * 6;
      const ry = 34 + rand() * 6;
      const dy = (rand() - 0.5) * 16;
      add({ x: cx - rx * 0.93 - 4, y: cy - dy, rx, ry }, true);
      add({ x: cx + rx * 0.93 + 4, y: cy + dy, rx: rx * (0.9 + rand() * 0.15), ry: ry * (0.9 + rand() * 0.15) }, true);
      const strait = { x: cx, y: cy, h: ry * 1.1 + Math.abs(dy) };
      around(cx, cy, rx * 2, ry, 2 + Math.floor(rand() * 2), 14, false);
      return { blots, islands: isles, strait };
    }
    case 'ring': {
      // A ring of land around a lagoon
      add({ x: w / 2 + (rand() - 0.5) * 10, y: h / 2 + (rand() - 0.5) * 8, rx: 66 + rand() * 8, ry: 46 + rand() * 6, ring: 0.5 }, true);
      const m = blots[0];
      around(m.x, m.y, m.rx * 0.9, m.ry * 0.9, 2 + Math.floor(rand() * 3), 14, apart);
      break;
    }
    case 'volcano': {
      // A round island with a volcano cone in its heart
      add({ x: w / 2 + (rand() - 0.5) * 12, y: h / 2 + (rand() - 0.5) * 8, rx: 56 + rand() * 8, ry: 44 + rand() * 6, cone: true }, true);
      const m = blots[0];
      around(m.x, m.y, m.rx, m.ry, 3 + Math.floor(rand() * 3), 16, apart);
      break;
    }
    case 'long': {
      // Long and narrow, bending like a sleeping snake
      add({ x: w / 2 + (rand() - 0.5) * 10, y: h / 2 + (rand() - 0.5) * 20, rx: 125 + rand() * 10, ry: 18 + rand() * 4, bend: 6 + rand() * 6 }, true);
      const m = blots[0];
      for (let k = 0, made = 0; k < 40 && made < 2 + (apart ? 1 : Math.floor(rand() * 2)); k++) {
        const big = apart && made === 0;
        const rx = big ? 22 + rand() * 4 : 11 + rand() * 9;
        const ry = rx * (0.6 + rand() * 0.25);
        const x = m.x + (rand() - 0.5) * m.rx * 1.6;
        const side = rand() < 0.5 ? -1 : 1;
        const y = m.y + side * (m.ry + ry + 16 + rand() * 12);
        if (y - ry * 1.2 < 4 || y + ry * 1.2 > h - 4 || x - rx < 4 || x + rx > w - 4) continue;
        if (blots.slice(1).some((o) => Math.hypot((o.x - x) / (o.rx + rx + 12), (o.y - y) / (o.ry + ry + 8)) < 1)) continue;
        add({ x, y, rx, ry }, false);
        made++;
      }
      break;
    }
  }
  return { blots, islands: isles };
}

let nextUid = 1;

export class World {
  /** Tells worlds apart (the path cache is shared by all of them). */
  readonly uid = nextUid++;
  w = W;
  h = H;
  tiles = new Uint8Array(W * H);
  /** Indexes of tiles to redraw; `all` means redraw everything. */
  readonly dirty = new Set<number>();
  all = true;
  seed = '';
  /** Goes up with every terrain change; cached paths of older versions are stale. */
  version = 0;
  /** Berry bush per tile: -1 = none, 0…3 = berries on it. Only on grass. */
  bush = new Int8Array(W * H).fill(-1);
  /** Fish per water tile, 0…4. */
  fish = new Uint8Array(W * H);
  /** Crop on a field tile: 0 = bare, 1–3 growing, 4 = ripe. */
  crop = new Uint8Array(W * H);
  /** Year a tree falls (0 = not set yet; set on the next nature check). */
  treeEnd = new Uint16Array(W * H);
  /** Year a berry bush dies (0 = not set yet; set on the next nature check). Not saved. */
  bushEnd = new Uint16Array(W * H);
  /** Share of the grass with a bush, counted each second. */
  bushShare = 0;
  /** Update 3, phase B: the place (village id) each tile belongs to, −1 = nobody (territory.ts). */
  owner = new Int32Array(W * H).fill(-1);
  /** Goes up whenever land changes hands (the map redraws the borders). */
  ownerVersion = 0;
  /** Update 3, phase C: roads (0 none, 1 path, 2 gravel, 3 paving; on shallow water a bridge) and railways (roads.ts). */
  road = new Uint8Array(W * H);
  rail = new Uint8Array(W * H);
  /** Update 3, phase F: rich soil where lava once flowed; no snow on the peaks when the world is warm. */
  fertile = new Uint8Array(W * H);
  melted = false;
  /** Tiles where no new tree may grow (around squares, houses, sites); filled by the sim each second. */
  noTree = new Uint8Array(W * H);
  /** Phase G: 1 = still under the fog; `fogVersion` goes up when some of it lifts. */
  fog = new Uint8Array(W * H);
  fogVersion = 0;
  /** Update 4: goes up when a coast or a mountain range changes (the look of depth and height follows). */
  shape = 0;
  /** Gold and spices (DEPOSIT). */
  deposit = new Uint8Array(W * H);
  /** The islands of a generated world (old islands: none). */
  islands: Island[] = [];
  /** Share of the land covered by forest, counted each second. */
  forestShare = 0;
  private natureClock = 0;
  /** Land masses (land and shallow water, 4 neighbours), worked out again after terrain changes. */
  private landId = new Int32Array(W * H);
  private landVersion = -1;
  /** Land tiles (no water) per land mass. */
  private landTiles = new Map<number, number>();

  /** A world of another size: every layer starts empty. */
  resize(w: number, h: number) {
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    const n = w * h;
    this.tiles = new Uint8Array(n);
    this.bush = new Int8Array(n).fill(-1);
    this.fish = new Uint8Array(n);
    this.crop = new Uint8Array(n);
    this.treeEnd = new Uint16Array(n);
    this.bushEnd = new Uint16Array(n);
    this.owner = new Int32Array(n).fill(-1);
    this.road = new Uint8Array(n);
    this.rail = new Uint8Array(n);
    this.fertile = new Uint8Array(n);
    this.noTree = new Uint8Array(n);
    this.fog = new Uint8Array(n);
    this.deposit = new Uint8Array(n);
    this.landId = new Int32Array(n);
    this.landVersion = -1;
    this.dirty.clear();
    this.all = true;
  }

  get big() {
    return this.w > W;
  }

  inside(x: number, y: number) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  get(x: number, y: number): Terrain {
    return (this.inside(x, y) ? this.tiles[y * this.w + x] : T.DEEP) as Terrain;
  }

  set(x: number, y: number, t: Terrain) {
    if (!this.inside(x, y)) return;
    const w = this.w;
    const i = y * w + x;
    if (this.tiles[i] === t) return;
    const was = this.tiles[i] as Terrain;
    this.tiles[i] = t;
    this.version++;
    // Update 4: coasts and mountain ranges changed (depth, height and relief are worked out again)
    if (this.isLand(was) !== this.isLand(t) || (was === T.MOUNTAIN) !== (t === T.MOUNTAIN) || (was === T.SHALLOW) !== (t === T.SHALLOW)) this.shape++;
    if (t !== T.GRASS) this.bush[i] = -1;
    // Roads only on land (and as bridges on shallow water)
    if (t === T.DEEP || t === T.MOUNTAIN || t === T.FIELD) {
      this.road[i] = 0;
      this.rail[i] = 0;
    }
    this.crop[i] = 0;
    this.treeEnd[i] = 0;
    this.fish[i] = this.isLand(t) ? 0 : 2;
    if (!this.isLand(t)) this.deposit[i] = 0;
    // Neighbours too: round edges, shore foam and the rims of land reach two tiles (Update 4)
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (this.inside(x + dx, y + dy)) this.dirty.add((y + dy) * w + x + dx);
  }

  isLand(t: Terrain) {
    return t !== T.DEEP && t !== T.SHALLOW;
  }

  /** Is the tile at index i land? */
  landTile(i: number) {
    const t = this.tiles[i];
    return t !== T.DEEP && t !== T.SHALLOW;
  }

  /** Walking cost of a tile, Infinity where nobody can walk; roads are faster, a bridge is like land (Update 3). */
  cost(x: number, y: number) {
    if (!this.inside(x, y)) return Infinity;
    const i = y * this.w + x;
    const t = this.tiles[i];
    const r = this.road[i];
    if (!r) return COST[t];
    return (t === T.SHALLOW ? 1 : COST[t]) / BALANCE.roads.speed[r];
  }

  /** Lays (or improves) a road; redraws the tile and its neighbours, paths are worked out again. */
  setRoad(i: number, level: number) {
    if (this.road[i] === level) return;
    this.road[i] = level;
    this.version++;
    this.touchAround(i);
  }

  setRail(i: number, on: number) {
    if (this.rail[i] === on) return;
    this.rail[i] = on;
    this.touchAround(i);
  }

  private touchAround(i: number) {
    const x = i % this.w;
    const y = (i / this.w) | 0;
    for (const [dx, dy] of [[0, 0], ...N4]) if (this.inside(x + dx, y + dy)) this.dirty.add((y + dy) * this.w + x + dx);
  }

  /** Only this tile needs a redraw (berries changed). */
  touch(i: number) {
    this.dirty.add(i);
  }

  /* ---- fog (phase G) ----------------------------------------------------------- */

  /** Is this tile seen (no fog)? Outside the map counts as seen. */
  seen(x: number, y: number) {
    return !this.inside(x, y) || this.fog[y * this.w + x] === 0;
  }

  /** Lifts the fog in a circle; returns how many tiles became visible. */
  reveal(cx: number, cy: number, r: number): number {
    let n = 0;
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(this.w - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(this.h - 1, Math.ceil(cy + r));
    const r2 = r * r;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * this.w + x;
        if (!this.fog[i]) continue;
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        if (dx * dx + dy * dy > r2) continue;
        this.fog[i] = 0;
        n++;
      }
    }
    if (n) this.fogVersion++;
    return n;
  }

  /* ---- land masses ---------------------------------------------------------------- */

  /** Id of the land mass a tile belongs to (0 = open water). Two tiles with the same id can be walked between, mountains aside. */
  landAt(x: number, y: number): number {
    if (!this.inside(x, y)) return 0;
    if (this.landVersion !== this.version) this.findLand();
    return this.landId[y * this.w + x];
  }

  /** Can someone walk (or wade) from one tile to the other? */
  sameLand(ax: number, ay: number, bx: number, by: number) {
    const a = this.landAt(Math.floor(ax), Math.floor(ay));
    return a !== 0 && a === this.landAt(Math.floor(bx), Math.floor(by));
  }

  private findLand() {
    const { w, h } = this;
    const id = this.landId;
    id.fill(0);
    this.landTiles.clear();
    const stack: number[] = [];
    let next = 0;
    for (let i = 0; i < w * h; i++) {
      if (id[i] || this.tiles[i] === T.DEEP) continue;
      next++;
      id[i] = next;
      stack.push(i);
      let size = 0;
      while (stack.length) {
        const c = stack.pop()!;
        if (this.tiles[c] !== T.SHALLOW) size++;
        const cx = c % w;
        const cy = (c / w) | 0;
        for (const [dx, dy] of N4) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const ni = ny * w + nx;
          if (id[ni] || this.tiles[ni] === T.DEEP) continue;
          id[ni] = next;
          stack.push(ni);
        }
      }
      this.landTiles.set(next, size);
    }
    this.landVersion = this.version;
  }

  /** How many land tiles a land mass has (for how many people it can feed). */
  landSize(id: number) {
    if (this.landVersion !== this.version) this.findLand();
    return this.landTiles.get(id) ?? 0;
  }

  /** The named island under a tile (generated worlds only). */
  islandAt(x: number, y: number): Island | undefined {
    const id = this.landAt(Math.floor(x), Math.floor(y));
    if (!id) return undefined;
    return this.islands.find((is) => this.landAt(Math.round(is.x), Math.round(is.y)) === id) ?? this.islands.find((is) => Math.hypot((is.x - x) / is.rx, (is.y - y) / is.ry) < 1.3);
  }

  /* ---- making worlds ------------------------------------------------------------------ */

  /**
   * A new random world for a seed (phase G): 320 × 200 with the main island
   * in the middle and 3–6 small ones around it, all but the main one under
   * fog. Simplex noise, falling off towards the edge of each island.
   */
  generate(seed: string, shape: IslandShape = 'great', opts: { apart?: boolean; scarce?: boolean } = {}) {
    this.resize(BIG_W, BIG_H);
    this.seed = seed;
    const { w, h } = this;
    const rand = randFor(seed, 'island');
    const elev = createNoise2D(rand);
    const moist = createNoise2D(rand);
    // Update 4, phase F: one of six shapes (the great island is the old one)
    const plan = layout(shape, rand, w, h, !!opts.apart);
    const blots = plan.blots;
    const main = plan.islands[0];
    const all = plan.islands;
    const strait = plan.strait;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        // The blot whose shape counts most here
        let best = -Infinity;
        for (const b of blots) best = Math.max(best, lift(b, x, y));
        let e = (fbm(elev, x / 34, y / 34, 5) + 1) / 2 + best;
        // Between twin lands: a shallow strait to wade through, or deep water when they start apart
        if (strait && e >= 0.3 && Math.abs(x - strait.x - Math.sin(y * 0.21) * 2) < 2.5 + Math.sin(y * 0.13 + 1) && Math.abs(y - strait.y) < strait.h)
          e = opts.apart ? Math.min(e, 0.27) : Math.min(0.39, Math.max(e, 0.33));
        const m = (fbm(moist, x / 16 + 100, y / 16, 3) + 1) / 2;
        let t: Terrain;
        if (e < 0.3) t = T.DEEP;
        else if (e < 0.4) t = T.SHALLOW;
        else if (e < 0.45) t = T.SAND;
        else if (e > 0.83) t = T.MOUNTAIN;
        else if (m > 0.55 && e > 0.5) t = T.FOREST;
        else t = T.GRASS;
        // Always open sea at the border
        if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) t = T.DEEP;
        // A ring island's lagoon is light, shallow water
        if (t === T.DEEP && lagoon(blots, x, y)) t = T.SHALLOW;
        const i = y * w + x;
        this.tiles[i] = t;
        this.bush[i] = t === T.GRASS && rand() < BALANCE.bushes.start * (opts.scarce ? 0.3 : 1) ? MAX_BERRIES : -1;
        this.bushEnd[i] = 0;
        this.fish[i] = this.isLand(t) ? 0 : MAX_FISH;
        this.crop[i] = 0;
        this.deposit[i] = 0;
        // The first forests are of every age: they fall over the first 120 years
        this.treeEnd[i] = t === T.FOREST ? 1 + Math.floor(rand() * BALANCE.trees.lifeMax) : 0;
      }
    }
    // Names, and the fog over everything but the main island and its shore
    const taken: string[] = [];
    this.islands = all.map((is, k) => {
      const name = islandName(rand, taken);
      taken.push(name);
      return { x: is.x, y: is.y, rx: is.rx, ry: is.ry, name, main: k === 0, found: is.found ? 1 : 0 };
    });
    // The middle of each island must be land (islands are told apart by it): a ring's lagoon moves it onto the ring
    for (const is of this.islands) {
      if (this.isLand(this.get(Math.round(is.x), Math.round(is.y)))) continue;
      const near = this.nearestLand(Math.round(is.x), Math.round(is.y), Math.ceil(Math.max(is.rx, is.ry)));
      if (!near) continue;
      is.frame = { x: is.x, y: is.y, rx: is.rx, ry: is.ry };
      is.x = near.x;
      is.y = near.y;
    }
    // Fog over everything but the known islands and their shores
    const known = this.islands.filter((is) => is.found).map((is) => is.frame ?? is);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const open = known.some((is) => Math.hypot((x - is.x) / (is.rx * 1.18), (y - is.y) / (is.ry * 1.22)) < 1);
        this.fog[y * w + x] = open ? 0 : 1;
      }
    }
    // Gold on some small islands, spices on others: a few tiles each
    for (const is of this.islands) {
      if (is.main) continue;
      const kind = rand() < 0.5 ? DEPOSIT.GOLD : rand() < 0.75 ? DEPOSIT.SPICE : DEPOSIT.NONE;
      if (kind === DEPOSIT.NONE) continue;
      let placed = 0;
      for (let k = 0; k < 400 && placed < 3 + Math.floor(rand() * 3); k++) {
        const x = Math.round(is.x + (rand() - 0.5) * is.rx * 1.4);
        const y = Math.round(is.y + (rand() - 0.5) * is.ry * 1.4);
        const t = this.get(x, y);
        const fits = kind === DEPOSIT.GOLD ? t === T.MOUNTAIN || t === T.GRASS || t === T.SAND : t === T.GRASS || t === T.FOREST;
        if (!fits || this.deposit[y * w + x]) continue;
        this.deposit[y * w + x] = kind;
        placed++;
      }
    }
    this.owner.fill(-1);
    this.ownerVersion++;
    this.road.fill(0);
    this.rail.fill(0);
    this.fertile.fill(0);
    // Scarce paradise: a few patches of rich soil worth fighting over
    if (opts.scarce) {
      for (let k = 0, made = 0; k < 400 && made < 4; k++) {
        const x = Math.round(main.x + (rand() - 0.5) * main.rx * 1.4);
        const y = Math.round(main.y + (rand() - 0.5) * main.ry * 1.4);
        if (this.get(x, y) !== T.GRASS) continue;
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (dx * dx + dy * dy <= 10 && this.isLand(this.get(x + dx, y + dy))) this.fertile[(y + dy) * w + x + dx] = 1;
        made++;
      }
    }
    this.melted = false;
    this.version++;
    this.fogVersion++;
    this.all = true;
    this.dirty.clear();
  }

  /** The nearest land tile within r of (x, y). */
  nearestLand(x: number, y: number, r: number): { x: number; y: number } | null {
    for (let d = 1; d <= r; d++)
      for (let dy = -d; dy <= d; dy++)
        for (let dx = -d; dx <= d; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
          if (this.isLand(this.get(x + dx, y + dy))) return { x: x + dx, y: y + dy };
        }
    return null;
  }

  /** A bare little beach in the open sea, for building your own island (the old size, no fog). */
  generateEmpty() {
    this.resize(W, H);
    this.seed = 'empty';
    this.islands = [];
    const { w, h } = this;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const d = Math.hypot((x - w / 2) / 1.3, y - h / 2);
        const i = y * w + x;
        const t = d < 6 ? T.GRASS : d < 9 ? T.SAND : d < 13 ? T.SHALLOW : T.DEEP;
        this.tiles[i] = t;
        this.bush[i] = t === T.GRASS && (x + y) % 5 === 0 ? MAX_BERRIES : -1;
        this.bushEnd[i] = 0;
        this.fish[i] = this.isLand(t) ? 0 : MAX_FISH;
        this.crop[i] = 0;
        this.treeEnd[i] = 0;
        this.deposit[i] = 0;
      }
    }
    this.fog.fill(0);
    this.owner.fill(-1);
    this.ownerVersion++;
    this.road.fill(0);
    this.rail.fill(0);
    this.fertile.fill(0);
    this.melted = false;
    this.version++;
    this.fogVersion++;
    this.all = true;
    this.dirty.clear();
  }

  /** Paints a round brush of `radius` tiles (0 = a single tile). */
  paint(cx: number, cy: number, radius: number, t: Terrain) {
    const r2 = radius * radius + radius;
    for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) if (dx * dx + dy * dy <= r2) this.set(cx + dx, cy + dy, t);
  }

  /** How many of the 8 neighbours are forest. */
  forestAround(x: number, y: number) {
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && this.get(x + dx, y + dy) === T.FOREST) n++;
    return n;
  }

  /** True if any of the 4 direct neighbours has the terrain. */
  touches(x: number, y: number, t: Terrain) {
    return N4.some(([dx, dy]) => this.get(x + dx, y + dy) === t);
  }

  /**
   * Once per game second: berries grow back on bushes, fish recover, now and
   * then a new bush sprouts at a forest edge (never near squares, houses or
   * sites, and only while bushes cover less than 3 % of the grass), old
   * bushes die (10–20 years) and old trees fall (60–120 years). Also counts
   * how much of the land is forest and of the grass has bushes.
   */
  growNature(rand: Rand, dt: number, food = 1, year = 1) {
    this.natureClock += dt;
    if (this.natureClock < 1) return;
    this.natureClock -= 1;
    const w = this.w;
    const n = w * this.h;
    const life = BALANCE.trees;
    const B = BALANCE.bushes;
    const sprout = this.bushShare < B.maxShare;
    let land = 0;
    let forest = 0;
    let grass = 0;
    let bushes = 0;
    for (let i = 0; i < n; i++) {
      const t = this.tiles[i];
      if (t !== T.DEEP && t !== T.SHALLOW) land++;
      if (t === T.FOREST) {
        forest++;
        if (!this.treeEnd[i]) this.treeEnd[i] = year + life.lifeMin + Math.floor(rand() * (life.lifeMax - life.lifeMin));
        else if (year >= this.treeEnd[i]) this.set(i % w, (i / w) | 0, T.GRASS);
        continue;
      }
      if (t === T.GRASS) grass++;
      const b = this.bush[i];
      if (b >= 0) {
        bushes++;
        // The bushes of a new island (or a loaded one) are of every age
        if (!this.bushEnd[i]) this.bushEnd[i] = year + 1 + Math.floor(rand() * B.lifeMax);
        else if (year >= this.bushEnd[i]) {
          this.bush[i] = -1;
          this.bushEnd[i] = 0;
          this.touch(i);
        } else if (b < MAX_BERRIES && rand() < 0.12 * food) {
          this.bush[i] = b + 1;
          this.touch(i);
        }
      } else if (t === T.FIELD) {
        const c = this.crop[i];
        if (c >= 1 && c < 4 && rand() < 0.14 * food * (this.fertile[i] ? 1.6 : 1)) {
          this.crop[i] = c + 1;
          this.touch(i);
        }
      } else if (t === T.GRASS) {
        if (sprout && !this.noTree[i] && rand() < B.sprout * food && this.touchesIndex(i, T.FOREST)) {
          this.bush[i] = 0;
          this.bushEnd[i] = year + B.lifeMin + Math.floor(rand() * (B.lifeMax - B.lifeMin));
          this.touch(i);
        }
      } else if (this.fish[i] < MAX_FISH && t === T.SHALLOW && rand() < 0.03 * food) {
        this.fish[i]++;
      } else if (this.fish[i] < MAX_FISH && t === T.DEEP && rand() < 0.03 * food) {
        this.fish[i]++;
      }
    }
    this.forestShare = land ? forest / land : 0;
    this.bushShare = grass ? bushes / grass : 0;
  }

  /** Does the tile at index i have a neighbour (4 sides) of this terrain? */
  private touchesIndex(i: number, t: Terrain) {
    const w = this.w;
    return this.touches(i % w, (i / w) | 0, t);
  }

  /**
   * Old saves (before Update 3): bushes above 3 % of the grass and forest
   * above 30 % of the land are cleared away, bushes away from forest edges
   * first, the rest at random.
   */
  trimNature(rand: Rand) {
    const n = this.w * this.h;
    const grass: number[] = [];
    const bushes: number[] = [];
    const forest: number[] = [];
    let land = 0;
    for (let i = 0; i < n; i++) {
      const t = this.tiles[i];
      if (t !== T.DEEP && t !== T.SHALLOW) land++;
      if (t === T.GRASS) grass.push(i);
      if (t === T.FOREST) forest.push(i);
      if (this.bush[i] >= 0) bushes.push(i);
    }
    const shuffle = (a: number[]) => {
      for (let k = a.length - 1; k > 0; k--) {
        const j = Math.floor(rand() * (k + 1));
        [a[k], a[j]] = [a[j], a[k]];
      }
      return a;
    };
    const keepBushes = Math.floor(grass.length * BALANCE.bushes.maxShare);
    if (bushes.length > keepBushes) {
      // Bushes at a forest edge are kept first
      const order = shuffle(bushes).sort((a, b) => Number(this.touchesIndex(b, T.FOREST)) - Number(this.touchesIndex(a, T.FOREST)));
      for (const i of order.slice(keepBushes)) {
        this.bush[i] = -1;
        this.bushEnd[i] = 0;
      }
    }
    const keepForest = Math.floor(land * BALANCE.trees.maxForestShare);
    if (forest.length > keepForest) {
      for (const i of shuffle(forest).slice(keepForest)) this.set(i % this.w, (i / this.w) | 0, T.GRASS);
    }
    this.all = true;
  }

  /**
   * Forests spread slowly onto grass: a few random tiles per tick (more on a
   * bigger world, so the pace per island stays the same), and only grass
   * with at least two forest neighbours can turn into forest. They stop at
   * 30 % of the land and never grow close to squares, houses or sites.
   */
  growTrees(rand: Rand, samples: number = BALANCE.trees.spreadSamples, chance: number = BALANCE.trees.spreadChance) {
    if (this.forestShare >= BALANCE.trees.maxForestShare) return;
    const w = this.w;
    const n = w * this.h;
    const count = Math.round((samples * n) / (W * H));
    for (let s = 0; s < count; s++) {
      const i = Math.floor(rand() * n);
      if (this.tiles[i] !== T.GRASS || this.noTree[i]) continue;
      const x = i % w;
      const y = (i / w) | 0;
      if (this.forestAround(x, y) >= 2 && rand() < chance) this.set(x, y, T.FOREST);
    }
  }
}
