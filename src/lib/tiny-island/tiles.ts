/**
 * How the land looks (Update 4, phase A): every tile is painted pixel by pixel
 * into a 32-bit buffer of the whole map (world width × 8 pixels wide), in the
 * colours of the palette (palette.ts). Pure code without a canvas, so the
 * renderer and the preview-image script (scripts/tiny-island-art.mjs) share it.
 *
 *  - Round edges: where sand meets water, grass meets sand or forest meets
 *    grass, the corners are rounded and the straight edges a little ragged
 *    (each corner looks at its two neighbours and the one in between, so a
 *    tile has 16 kinds of edges and more).
 *  - Depth and height: water runs from turquoise at the shore to dark blue far
 *    out, low land is a deeper green than high land, mountains are lit from
 *    the top left with snow on the high peaks. Worked out per tile (fields
 *    below) and blended between tile centres with an ordered dither.
 *  - Biomes, only for the eye: meadow, dry steppe and wet swamp, from a noise
 *    of the world's seed; trees and little details change with them.
 *  - 3–4 variants of every kind of tile, picked by a stable hash.
 *
 * The moving parts of the water (glints, waves, foam, fish) are drawn on top
 * by the renderer; `paintTile` hands it the water pixels and the foam bands.
 */
import { createNoise2D, fbm, type Noise2D } from './noise';
import { darker, P, PALETTE, pixel } from './palette';
import { randFor, tileHash } from './rng';
import { DEPOSIT, T, TILE, type World } from './world';

/** Colours other code needs: the sea around the map and the terrain swatches. */
export const COLORS = {
  deep: P.deep,
  shallow: P.sea,
  sand: P.sand,
  grass: P.grass,
  leaf: P.forest,
  rock: P.slate,
} as const;

/** Every colour the painter uses, as pixels. */
const C = Object.fromEntries(Object.entries(P).map(([k, v]) => [k, pixel(v)])) as Record<keyof typeof P, number>;
const SOIL = pixel('#966c6c');

/** A pixel one palette step darker, for the shadows trees and bushes cast (Update 4, phase B). */
const HEX = new Map<number, string>(PALETTE.map((h) => [pixel(h), h]));
const SHADE = new Map<number, number>();
function shade(c: number) {
  let s = SHADE.get(c);
  if (s === undefined) {
    const hex = HEX.get(c);
    s = hex ? pixel(darker(hex)) : c;
    SHADE.set(c, s);
  }
  return s;
}
const SOIL_DARK = pixel('#694f62');

/* ---- the fields: depth, height, relief, biomes ----------------------------------------- */

const WATER = 0;
const SAND = 1;
const GROUND = 2;
const WOOD = 3;
const ROCK = 4;

/** The layer a terrain belongs to, low to high: water, sand, ground (grass, fields), forest, mountain. */
const LEVEL = [WATER, WATER, SAND, GROUND, WOOD, ROCK, GROUND];

export const MEADOW = 0;
export const STEPPE = 1;
export const SWAMP = 2;

interface Look {
  uid: number;
  shape: number;
  w: number;
  h: number;
  /** Water: distance to land in tiles (shallow water at most 1.6, deep at least 2.2). Land: 0. */
  depth: Float32Array;
  /** Land: 0 (low, by the sea) … 1 (high inland). */
  height: Float32Array;
  /** Mountains: how high the rock is (0 off the mountains). */
  rock: Float32Array;
  /** How much a tile is steppe or swamp (0…1 each), for blending the biomes. */
  dry: Float32Array;
  wet: Float32Array;
  /** The biome at the tile centre (MEADOW, STEPPE, SWAMP). */
  biome: Uint8Array;
}

const looks = new WeakMap<World, Look>();
/** The seed's noise per tile (hills, moisture, ridges): the same for the whole life of a world, so made once. */
const noises = new Map<string, { hills: Float32Array; moist: Float32Array; ridge: Float32Array }>();

function noisesFor(seed: string, w: number, h: number) {
  const key = `${seed}|${w}|${h}`;
  let n = noises.get(key);
  if (!n) {
    const rand = randFor(seed, 'look');
    const relief: Noise2D = createNoise2D(rand);
    const moist: Noise2D = createNoise2D(rand);
    const hills: Noise2D = createNoise2D(rand);
    n = { hills: new Float32Array(w * h), moist: new Float32Array(w * h), ridge: new Float32Array(w * h) };
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        n.hills[i] = fbm(hills, x / 22, y / 22, 3);
        n.moist[i] = fbm(moist, x / 30, y / 30, 3);
        n.ridge[i] = 1 - Math.abs(fbm(relief, x / 4.5, y / 4.5, 3));
      }
    if (noises.size > 4) noises.clear();
    noises.set(key, n);
  }
  return n;
}

/** Distance (in tiles, about round) from every cell to the nearest source cell, at most `cap`. */
function chamfer(w: number, h: number, source: (i: number) => boolean, cap: number) {
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = source(i) ? 0 : cap;
  const D = Math.SQRT2;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let v = d[i];
      if (v === 0) continue;
      if (x > 0) v = Math.min(v, d[i - 1] + 1);
      if (y > 0) {
        v = Math.min(v, d[i - w] + 1);
        if (x > 0) v = Math.min(v, d[i - w - 1] + D);
        if (x < w - 1) v = Math.min(v, d[i - w + 1] + D);
      }
      d[i] = v;
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      let v = d[i];
      if (v === 0) continue;
      if (x < w - 1) v = Math.min(v, d[i + 1] + 1);
      if (y < h - 1) {
        v = Math.min(v, d[i + w] + 1);
        if (x < w - 1) v = Math.min(v, d[i + w + 1] + D);
        if (x > 0) v = Math.min(v, d[i + w - 1] + D);
      }
      d[i] = v;
    }
  return d;
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function buildLook(world: World): Look {
  const { w, h, tiles } = world;
  const n = noisesFor(world.seed || 'island', w, h);
  const land = (i: number) => tiles[i] !== T.DEEP && tiles[i] !== T.SHALLOW;
  const toLand = chamfer(w, h, land, 12);
  const toSea = chamfer(w, h, (i) => !land(i), 12);
  const toFoot = chamfer(w, h, (i) => tiles[i] !== T.MOUNTAIN, 8);
  const toShelf = chamfer(w, h, (i) => tiles[i] !== T.DEEP, 12);
  const look: Look = {
    uid: world.uid,
    shape: world.shape,
    w,
    h,
    depth: new Float32Array(w * h),
    height: new Float32Array(w * h),
    rock: new Float32Array(w * h),
    dry: new Float32Array(w * h),
    wet: new Float32Array(w * h),
    biome: new Uint8Array(w * h),
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const t = tiles[i];
      if (!land(i)) {
        // Shallow water lightens towards the shore; past the edge of the shelf the sea darkens slowly
        look.depth[i] = t === T.SHALLOW ? 0.45 + Math.min(toLand[i] - 1, 4) * 0.4 : 2.3 + (toShelf[i] - 1) * 0.75;
        continue;
      }
      const hills = n.hills[i];
      const height = Math.min(1, Math.max(0, (Math.min(toSea[i], 10) / 10) * 0.8 + hills * 0.3 + 0.05));
      look.height[i] = height;
      // Ridges (where the noise crosses zero) on a range that rises towards its middle
      if (t === T.MOUNTAIN) look.rock[i] = toFoot[i] * 0.42 + n.ridge[i] * 1.5;
      const m = n.moist[i];
      const inland = Math.min(1, Math.max(0, (toSea[i] - 4) / 5));
      look.dry[i] = smooth(-0.14, -0.36, m) * inland;
      look.wet[i] = smooth(0.18, 0.4, m) * Math.min(1, Math.max(0, (0.62 - height) / 0.2));
      look.biome[i] = look.dry[i] > 0.5 ? STEPPE : look.wet[i] > 0.5 ? SWAMP : MEADOW;
    }
  return look;
}

/** The look fields of a world, built again when its coasts or mountains changed. */
function lookFor(world: World): Look {
  let look = looks.get(world);
  if (!look || look.uid !== world.uid || look.shape !== world.shape || look.w !== world.w || look.h !== world.h) {
    look = buildLook(world);
    looks.set(world, look);
  }
  return look;
}

/**
 * Gets the look fields ready before painting. Returns the tiles whose depth,
 * height, relief or biome changed since last time (they and their neighbours
 * need painting again), or null when everything is new.
 */
export function prepareLook(world: World, force = false): number[] | null {
  const old = looks.get(world);
  if (force || !old || old.uid !== world.uid || old.w !== world.w || old.h !== world.h) {
    looks.set(world, buildLook(world));
    return null;
  }
  if (old.shape === world.shape) return [];
  const look = buildLook(world);
  looks.set(world, look);
  const changed: number[] = [];
  const near = (a: number, b: number) => Math.abs(a - b) < 0.02;
  for (let i = 0; i < look.depth.length; i++) {
    if (
      near(old.depth[i], look.depth[i]) &&
      near(old.height[i], look.height[i]) &&
      near(old.rock[i], look.rock[i]) &&
      old.biome[i] === look.biome[i] &&
      near(old.dry[i], look.dry[i]) &&
      near(old.wet[i], look.wet[i])
    )
      continue;
    changed.push(i);
  }
  return changed;
}

/** The biome of a tile (for the renderer and the info). */
export function biomeAt(world: World, i: number) {
  return lookFor(world).biome[i];
}

/** How deep the water is at a tile, in tiles from the shore (0 on land). */
export function depthAt(world: World, i: number) {
  return lookFor(world).depth[i];
}

/* ---- sprites ------------------------------------------------------------------------------ */

// 8 × 8, one letter per pixel ('.' = keep the ground below)
const TREE_ROUND = ['..LLLL..', '.LLHHLL.', 'LLHHLLLL', 'LLLLLLDL', '.LLLLDD.', '..DDDD..', '...TT...', '...TT...'];
const TREE_PINE = ['...LL...', '..LHLL..', '..LLLL..', '.LHLLLD.', '.LLLLDD.', 'LLLLLDDD', '...TT...', '...TT...'];
const TREE_BIRCH = ['..HLL...', '.HHLLL..', '.HLLLLD.', '..LLLD..', '...WD...', '...WK...', '...KW...', '...WW...'];
const TREE_TWIN = ['........', '.LL..HL.', 'LHLL.LLL', 'LLLD.LLD', '.DD..DD.', '.T....T.', '.T....T.', '........'];
const TREE_ACACIA = ['........', '.HHLLLL.', 'LLLLLLDD', '.DDDDDD.', '...TT...', '....T...', '....T...', '....T...'];
const SHRUB_DRY = ['........', '........', '..H.L...', '.LHLLD..', 'LLLLDLD.', '.DLDDD..', '..T.T...', '........'];
const TREE_WILLOW = ['..LLLL..', '.LHHLLL.', 'LLHLLLLD', 'L.LLL.LD', 'L.L.TL.D', 'L...T..D', '....T...', '...TT...'];
const TREE_DEAD = ['........', '.K...K..', '..K.K...', '...KK.K.', '....KK..', '....K...', '....K...', '...KK...'];
const BUSH = ['........', '...bb...', '..bBBb..', '.bBBBBb.', '.BBBBBB.', '..BBBB..', '........', '........'];
const BERRIES = [
  [3, 2],
  [5, 3],
  [2, 4],
];
const TREES = [
  [TREE_ROUND, TREE_PINE, TREE_BIRCH, TREE_TWIN],
  [TREE_ACACIA, SHRUB_DRY, TREE_ACACIA, TREE_PINE],
  [TREE_WILLOW, TREE_DEAD, TREE_WILLOW, TREE_ROUND],
];
/** Tree colours per biome: canopy, light, shadow, trunk, birch bark, dark bark. */
const TREE_HEX: Record<string, string>[] = [
  { L: P.emerald, H: P.grass, D: P.pine, T: P.bark, W: P.frost, K: P.coal },
  { L: P.forest, H: P.emerald, D: P.pine, T: P.bark, W: P.frost, K: P.mud },
  { L: P.forest, H: P.mossLight, D: P.pine, T: P.mud, W: P.frost, K: P.mud },
];
const TREE_COLORS = TREE_HEX.map((c) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, pixel(v)])) as Record<string, number>);
const FLOOR_HEX = [P.forest, P.olive, P.moss];
const BUSH_COLORS: Record<string, number> = { B: C.forest, b: C.emerald };

/** Ground per biome and layer: base, darker speckle, lighter speckle. */
const GROUNDS = [
  { base: C.grass, dark: C.emerald, light: C.lime, lip: C.emerald },
  { base: C.lime, dark: C.olive, light: C.yellowGreen, lip: C.olive },
  { base: C.moss, dark: C.bog, light: C.mossLight, lip: C.bog },
];
const FLOORS = [
  { base: C.forest, dark: C.pine, light: C.emerald },
  { base: C.olive, dark: C.oliveDark, light: C.lime },
  { base: C.moss, dark: C.bog, light: C.mossLight },
];
const WATER_RAMP = [C.lagoon, C.sea, C.ocean, C.deep];
const WATER_STEPS = [0.75, 2.2, 5.2];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const FLOWERS = [C.pink, C.gold, C.white, C.violet];

/* ---- painting ----------------------------------------------------------------------------- */

/** Extra output of `paintTile` for the moving water on top. */
export interface PaintOut {
  /** Map-sized: 1 where a water pixel may carry waves and glints. */
  mask?: Uint8Array;
  /** 64 entries for this tile: 0, or 1–3 = foam band (pixels from the shore). */
  foam?: Uint8Array;
}

// Scratch space, reused for every tile
const LV = new Int8Array(25);
const CLS = new Int8Array(14 * 14);
const R = 6;

/** Paints tile (x, y) of `world` into `buf`. Returns true when the tile has shore foam. */
export function paintTile(world: World, buf: Uint32Array, x: number, y: number, out?: PaintOut): boolean {
  const look = lookFor(world);
  const W = world.w;
  const stride = W * TILE;
  const i = y * W + x;
  const t = world.get(x, y);
  const gx0 = x * TILE;
  const gy0 = y * TILE;

  // The layers of the 5 × 5 tiles around
  let mixed = false;
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const l = LEVEL[world.get(x + dx, y + dy)];
      LV[(dy + 2) * 5 + dx + 2] = l;
      if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1 && l !== LV[12]) mixed = true;
    }
  const me = LV[12];

  /** The layer of a pixel, lx/ly relative to this tile's top left (−3 … 10). */
  const layerAt = (lx: number, ly: number) => {
    const ox = lx < 0 ? -1 : lx >= TILE ? 1 : 0;
    const oy = ly < 0 ? -1 : ly >= TILE ? 1 : 0;
    const px = lx - ox * TILE;
    const py = ly - oy * TILE;
    const c = (oy + 2) * 5 + ox + 2;
    const own = LV[c];
    const qx = px < 4 ? -1 : 1;
    const qy = py < 4 ? -1 : 1;
    const hl = LV[c + qx];
    const vl = LV[c + qy * 5];
    const dl = LV[c + qy * 5 + qx];
    const cx = qx < 0 ? px : 7 - px;
    const cy = qy < 0 ? py : 7 - py;
    if (cx < R && cy < R) {
      const ex = R - cx - 0.5;
      const ey = R - cy - 0.5;
      if (ex * ex + ey * ey > R * R) {
        if (hl < own && vl < own) return Math.max(hl, vl);
        if (hl > own && vl > own && dl > own) return Math.min(hl, vl);
      }
    }
    // Ragged straight edges: now and then a pixel of the lower neighbour bites in
    if (cx === 0 && hl < own && tileHash(gx0 + lx, gy0 + ly, 61) < 0.3) return hl;
    if (cy === 0 && vl < own && tileHash(gx0 + lx, gy0 + ly, 62) < 0.3) return vl;
    return own;
  };

  // The layers of this tile's pixels and a border of 3 around them
  const foamy = mixed && (me === WATER || LV[11] === WATER || LV[13] === WATER || LV[7] === WATER || LV[17] === WATER || LV[6] === WATER || LV[8] === WATER || LV[16] === WATER || LV[18] === WATER);
  const B = foamy ? 3 : 1;
  for (let ly = -B; ly < TILE + B; ly++) for (let lx = -B; lx < TILE + B; lx++) CLS[(ly + 3) * 14 + lx + 3] = mixed ? layerAt(lx, ly) : me;
  const cls = (lx: number, ly: number) => CLS[(ly + 3) * 14 + lx + 3];

  // Fields around the tile centre, for blending
  const F = (field: Float32Array, dx: number, dy: number, soil = false) => {
    const xx = Math.min(W - 1, Math.max(0, x + dx));
    const yy = Math.min(world.h - 1, Math.max(0, y + dy));
    // Biomes only spread over grass and forest: beaches and water do not thin them out at the edge
    if (soil && LV[(dy + 2) * 5 + dx + 2] < GROUND) return field[i];
    return field[yy * W + xx];
  };
  const blend = (field: Float32Array, px: number, py: number, soil = false) => {
    const u = (px + 0.5) / TILE - 0.5;
    const v = (py + 0.5) / TILE - 0.5;
    const i0 = u < 0 ? -1 : 0;
    const j0 = v < 0 ? -1 : 0;
    const fu = u - i0;
    const fv = v - j0;
    const a = F(field, i0, j0, soil) * (1 - fu) + F(field, i0 + 1, j0, soil) * fu;
    const b = F(field, i0, j0 + 1, soil) * (1 - fu) + F(field, i0 + 1, j0 + 1, soil) * fu;
    return a * (1 - fv) + b * fv;
  };
  /** The relief height anywhere on the map (in world pixels), for the light on mountains. */
  const reliefAt = (gx: number, gy: number) => {
    const u = (gx + 0.5) / TILE - 0.5;
    const v = (gy + 0.5) / TILE - 0.5;
    const tx = Math.floor(u);
    const ty = Math.floor(v);
    const fu = u - tx;
    const fv = v - ty;
    const at = (xx: number, yy: number) => (xx < 0 || yy < 0 || xx >= W || yy >= world.h ? 0 : look.rock[yy * W + xx]);
    const a = at(tx, ty) * (1 - fu) + at(tx + 1, ty) * fu;
    const b = at(tx, ty + 1) * (1 - fu) + at(tx + 1, ty + 1) * fu;
    return a * (1 - fv) + b * fv + (tileHash(gx, gy, 71) - 0.5) * 0.08;
  };

  let mixedBiome = false;
  for (let dy = -1; dy <= 1 && !mixedBiome; dy++) for (let dx = -1; dx <= 1; dx++) if (F(look.dry, dx, dy) > 0 || F(look.wet, dx, dy) > 0) mixedBiome = true;
  const biomeOf = (px: number, py: number, d: number) => {
    if (look.dry[i] === 0 && look.wet[i] === 0 && !mixedBiome) return look.biome[i];
    if (blend(look.dry, px, py, true) + (d - 0.5) * 0.5 > 0.5) return STEPPE;
    if (blend(look.wet, px, py, true) + (d - 0.5) * 0.5 > 0.5) return SWAMP;
    return MEADOW;
  };

  const fertile = world.fertile[i] > 0;
  const variant = Math.floor(tileHash(x, y, 41) * 4);
  let foam = false;
  if (out?.foam) out.foam.fill(0);

  for (let py = 0; py < TILE; py++) {
    let o = (gy0 + py) * stride + gx0;
    for (let px = 0; px < TILE; px++, o++) {
      const gx = gx0 + px;
      const gy = gy0 + py;
      const d = BAYER[(gy & 3) * 4 + (gx & 3)];
      const k = cls(px, py);
      const r = tileHash(gx, gy, 3);
      let c: number;
      if (k === WATER) {
        const depth = blend(look.depth, px, py) + (d - 0.5) * 0.55;
        let s = 0;
        while (s < 3 && depth >= WATER_STEPS[s]) s++;
        c = WATER_RAMP[s];
        // A light line right at the shore; the foam moves on top of it
        if (cls(px - 1, py) !== WATER || cls(px + 1, py) !== WATER || cls(px, py - 1) !== WATER || cls(px, py + 1) !== WATER) c = C.surf;
        if (out?.mask) out.mask[gy * stride + gx] = depth > 0.9 ? 1 : 0;
        if (foamy && out?.foam) {
          let band = 0;
          for (let rr = 1; rr <= 3 && !band; rr++)
            for (let yy = -rr; yy <= rr && !band; yy++)
              for (let xx = -rr; xx <= rr; xx++)
                if (cls(px + xx, py + yy) !== WATER) {
                  band = rr;
                  break;
                }
          if (band) {
            out.foam[py * TILE + px] = band;
            foam = true;
          }
        }
      } else {
        if (out?.mask) out.mask[gy * stride + gx] = 0;
        if (k === SAND) {
          c = r < 0.03 ? C.sandDark : r < 0.045 ? C.sandLight : C.sand;
          if (variant === 1 && (gx + gy * 2) % 6 === 0 && r < 0.35) c = C.sandLight;
          // Wet sand along the water
          if (cls(px - 1, py) === WATER || cls(px + 1, py) === WATER || cls(px, py - 1) === WATER || cls(px, py + 1) === WATER) c = C.sandDark;
        } else if (k === GROUND) {
          const g = GROUNDS[biomeOf(px, py, d)];
          const height = blend(look.height, px, py);
          const dark = g === GROUNDS[MEADOW] ? 0.03 + (1 - height) * 0.09 + (fertile ? 0.12 : 0) : 0.08;
          const light = g === GROUNDS[MEADOW] ? height * height * 0.16 : 0.04;
          c = r < dark ? g.dark : r > 1 - light ? g.light : g.base;
          if (fertile && r < 0.05) c = C.forest;
          // A darker lip where the ground drops to sand or water below
          const below = cls(px, py + 1);
          if (below < GROUND) c = g.lip;
        } else if (k === WOOD) {
          const f = FLOORS[biomeOf(px, py, d)];
          c = r < 0.14 ? f.dark : r > 0.95 ? f.light : f.base;
        } else {
          // Rock lit from the top left, snow on the high peaks
          const hgt = reliefAt(gx, gy);
          const slope = (reliefAt(gx - 1, gy - 1) - reliefAt(gx + 1, gy + 1)) * 2.2 + (d - 0.5) * 0.25;
          const snow = !world.melted && hgt > 2.95 + (tileHash(gx >> 2, gy >> 2, 72) - 0.5) * 0.3;
          if (snow) c = slope > -0.12 ? C.white : slope > -0.45 ? C.frost : C.mist;
          else c = slope > 0.18 ? C.mist : slope > -0.12 ? C.slate : slope > -0.5 ? C.plum : C.night;
          // The foot of the mountain casts a dark rim
          if (cls(px, py + 1) !== ROCK || cls(px + 1, py) !== ROCK) c = C.night;
        }
      }
      buf[o] = c;
    }
  }

  // Things on top: trees, bushes, fields, little details
  if (t === T.FOREST) {
    const b = look.biome[i];
    const rows = TREES[b][Math.floor(tileHash(x, y, 7) * 4)];
    sprite(buf, stride, gx0, gy0, rows, TREE_COLORS[b], tileHash(x, y, 8) < 0.5, true);
    if (b !== STEPPE && tileHash(x, y, 9) < 0.12) dot(buf, stride, gx0 + (tileHash(x, y, 10) < 0.5 ? 0 : 7), gy0 + 7, C.red);
  } else if (t === T.GRASS) {
    details(world, buf, stride, x, y, look.biome[i], variant);
    const berries = world.bush[i];
    if (berries >= 0) {
      sprite(buf, stride, gx0, gy0, BUSH, BUSH_COLORS, false, true);
      for (let k = 0; k < berries; k++) dot(buf, stride, gx0 + BERRIES[k][0], gy0 + BERRIES[k][1], C.red);
    }
  } else if (t === T.SAND) {
    if (variant === 2 && tileHash(x, y, 43) < 0.7) {
      const sx = gx0 + 1 + Math.floor(tileHash(x, y, 44) * 5);
      const sy = gy0 + 1 + Math.floor(tileHash(x, y, 45) * 5);
      if (cls(sx - gx0, sy - gy0) === SAND && cls(sx - gx0 + 1, sy - gy0) === SAND) {
        dot(buf, stride, sx, sy, C.sandLight);
        dot(buf, stride, sx + 1, sy, C.rose);
      }
    } else if (variant === 3) {
      for (let k = 0; k < 2; k++) {
        const sx = 1 + Math.floor(tileHash(x, y, 46 + k) * 6);
        const sy = 1 + Math.floor(tileHash(x, y, 48 + k) * 6);
        if (cls(sx, sy) === SAND) dot(buf, stride, gx0 + sx, gy0 + sy, k ? C.mist : C.tan);
      }
    }
  } else if (t === T.FIELD) field(world, buf, stride, x, y);

  // Update 3, phase C: a road (a bridge on shallow water) and rails on top
  if (world.road[i]) road(world, buf, stride, x, y, world.road[i]);
  if (world.rail[i]) rails(world, buf, stride, x, y);
  // Phase G: gold glitters, spice plants grow red
  const dep = world.deposit[i];
  if (dep === DEPOSIT.GOLD) {
    for (const [px, py] of GOLD_DOTS) dot(buf, stride, gx0 + px, gy0 + py, C.gold);
    dot(buf, stride, gx0 + 5, gy0 + 2, C.white);
  } else if (dep === DEPOSIT.SPICE) {
    for (const [px, py] of SPICE_LEAVES) dot(buf, stride, gx0 + px, gy0 + py, C.forest);
    for (const [px, py] of SPICE_PODS) dot(buf, stride, gx0 + px, gy0 + py, C.red);
  }
  return foam;
}

function dot(buf: Uint32Array, stride: number, gx: number, gy: number, color: number) {
  buf[gy * stride + gx] = color;
}

function sprite(buf: Uint32Array, stride: number, gx0: number, gy0: number, rows: string[], colors: Record<string, number>, flip: boolean, shadow = false) {
  const at = (px: number, py: number) => colors[rows[py][flip ? TILE - 1 - px : px]];
  for (let py = 0; py < TILE; py++)
    for (let px = 0; px < TILE; px++) {
      const c = at(px, py);
      if (c === undefined) continue;
      buf[(gy0 + py) * stride + gx0 + px] = c;
      // A shadow one pixel to the bottom right, on the ground of the same tile
      if (shadow && px < TILE - 1 && py < TILE - 1 && at(px + 1, py + 1) === undefined) {
        const o = (gy0 + py + 1) * stride + gx0 + px + 1;
        buf[o] = shade(buf[o]);
      }
    }
}

/**
 * The tree on a forest tile, for the wind (Update 4, phase B): its rows, colours,
 * whether it is mirrored and the colour of the forest floor under it.
 */
export function treeOf(world: World, x: number, y: number) {
  const b = lookFor(world).biome[y * world.w + x];
  return { rows: TREES[b][Math.floor(tileHash(x, y, 7) * 4)], colors: TREE_HEX[b], flip: tileHash(x, y, 8) < 0.5, floor: FLOOR_HEX[b] };
}

/** Little things in the grass: flowers, tufts and stones on the meadow, dry tufts on the steppe, reeds and puddles in the swamp. */
function details(world: World, buf: Uint32Array, stride: number, x: number, y: number, biome: number, variant: number) {
  const gx0 = x * TILE;
  const gy0 = y * TILE;
  const at = (k: number) => [1 + Math.floor(tileHash(x, y, 80 + k) * 6), 1 + Math.floor(tileHash(x, y, 90 + k) * 6)];
  if (world.bush[y * world.w + x] >= 0) return;
  if (biome === MEADOW) {
    if (variant === 1) {
      // Tufts of grass
      for (let k = 0; k < 2; k++) {
        const [px, py] = at(k);
        dot(buf, stride, gx0 + px, gy0 + py, C.emerald);
        dot(buf, stride, gx0 + px + 1, gy0 + py - 1, C.emerald);
        dot(buf, stride, gx0 + px - 1, gy0 + py - 1, C.emerald);
      }
    } else if (variant === 2 && tileHash(x, y, 12) < 0.55) {
      // Flowers
      const color = FLOWERS[Math.floor(tileHash(x, y, 13) * FLOWERS.length)];
      for (let k = 0; k < 3; k++) {
        const [px, py] = at(k);
        dot(buf, stride, gx0 + px, gy0 + py, color);
      }
    } else if (variant === 3 && tileHash(x, y, 14) < 0.25) {
      // A stone
      const [px, py] = at(0);
      dot(buf, stride, gx0 + px, gy0 + py, C.mist);
      dot(buf, stride, gx0 + px + 1, gy0 + py, C.slate);
      dot(buf, stride, gx0 + px, gy0 + py + 1, C.plum);
    } else if (variant === 3 && tileHash(x, y, 15) < 0.2) {
      // A mushroom
      const [px, py] = at(1);
      dot(buf, stride, gx0 + px, gy0 + py, C.red);
      dot(buf, stride, gx0 + px + 1, gy0 + py, C.red);
      dot(buf, stride, gx0 + px, gy0 + py + 1, C.frost);
    }
  } else if (biome === STEPPE) {
    if (variant <= 1) {
      for (let k = 0; k < 2; k++) {
        const [px, py] = at(k);
        dot(buf, stride, gx0 + px, gy0 + py, C.oliveDark);
        dot(buf, stride, gx0 + px + 1, gy0 + py - 1, C.olive);
        dot(buf, stride, gx0 + px - 1, gy0 + py - 1, C.olive);
      }
    } else if (variant === 2 && tileHash(x, y, 16) < 0.35) {
      const [px, py] = at(2);
      dot(buf, stride, gx0 + px, gy0 + py, C.tan);
      dot(buf, stride, gx0 + px + 1, gy0 + py, C.dusk);
    }
  } else {
    if (variant <= 1 && tileHash(x, y, 17) < 0.6) {
      // A puddle
      const [px, py] = at(3);
      const sx = Math.min(px, 4);
      for (let k = 0; k < 3; k++) dot(buf, stride, gx0 + sx + k, gy0 + py, C.tealDeep);
      dot(buf, stride, gx0 + sx + 1, gy0 + py - 1, C.tealDeep);
      dot(buf, stride, gx0 + sx + 1, gy0 + py, C.tealDark);
    } else {
      // Reeds
      for (let k = 0; k < 2; k++) {
        const [px, py] = at(k + 4);
        dot(buf, stride, gx0 + px, gy0 + py + 1, C.reed);
        dot(buf, stride, gx0 + px, gy0 + py, C.olive);
        dot(buf, stride, gx0 + px, gy0 + py - 1, C.rust);
      }
    }
  }
}

/** Ploughed soil in furrows; the crop grows from sprouts to golden ears. A fence where the field ends (Update 3). */
function field(world: World, buf: Uint32Array, stride: number, x: number, y: number) {
  const gx0 = x * TILE;
  const gy0 = y * TILE;
  for (let py = 0; py < TILE; py++) for (let px = 0; px < TILE; px++) dot(buf, stride, gx0 + px, gy0 + py, py % 2 ? SOIL_DARK : SOIL);
  const c = world.crop[y * world.w + x];
  if (c) {
    const color = c >= 4 ? C.gold : c === 3 ? C.lime : C.grass;
    const tall = c >= 3 ? 3 : c;
    for (let px = 1; px < TILE; px += 2) {
      for (let h = 0; h < tall; h++) dot(buf, stride, gx0 + px, gy0 + 6 - h, color);
      if (c >= 4) dot(buf, stride, gx0 + px, gy0 + 6 - tall, C.lemon);
    }
  }
  const edge = (dx: number, dy: number) => world.get(x + dx, y + dy) !== T.FIELD;
  for (let k = 0; k < TILE; k++) {
    const post = k % 3 === 0 ? C.rust : C.clay;
    if (edge(0, -1)) dot(buf, stride, gx0 + k, gy0, post);
    if (edge(0, 1)) dot(buf, stride, gx0 + k, gy0 + 7, post);
    if (edge(-1, 0)) dot(buf, stride, gx0, gy0 + k, post);
    if (edge(1, 0)) dot(buf, stride, gx0 + 7, gy0 + k, post);
  }
}

/** Which of the four neighbours carry a road (or rails): left, right, up, down. */
function links(world: World, x: number, y: number, layer: Uint8Array) {
  const at = (dx: number, dy: number) => world.inside(x + dx, y + dy) && layer[(y + dy) * world.w + x + dx] > 0;
  return { l: at(-1, 0), r: at(1, 0), u: at(0, -1), d: at(0, 1) };
}

/** A road 4 px wide, reaching out to the neighbours it joins; paths, gravel, paving, or planks on the water. */
function road(world: World, buf: Uint32Array, stride: number, x: number, y: number, level: number) {
  const n = links(world, x, y, world.road);
  const bridge = world.get(x, y) === T.SHALLOW;
  const base = bridge ? C.clay : level >= 3 ? C.mist : level === 2 ? C.mist : C.tan;
  const dark = bridge ? C.rust : level >= 3 ? C.slate : level === 2 ? C.slate : C.dusk;
  const lone = !n.l && !n.r && !n.u && !n.d;
  const x0 = n.l ? 0 : 2;
  const x1 = n.r ? 7 : 5;
  const y0 = n.u ? 0 : 2;
  const y1 = n.d ? 7 : 5;
  const gx0 = x * TILE;
  const gy0 = y * TILE;
  const put = (px: number, py: number) => {
    let c = base;
    if (bridge) c = (n.l || n.r ? px : py) % 2 ? dark : base;
    else if (level >= 3) c = (px + py * 3) % 4 === 0 ? dark : base;
    else if (tileHash(gx0 + px, gy0 + py, 33) < (level === 2 ? 0.3 : 0.18)) c = dark;
    else if (level === 2 && tileHash(gx0 + px, gy0 + py, 34) < 0.15) c = C.frost;
    dot(buf, stride, gx0 + px, gy0 + py, c);
  };
  for (let py = 2; py <= 5; py++) for (let px = x0; px <= x1; px++) put(px, py);
  for (let py = y0; py <= y1; py++) for (let px = 2; px <= 5; px++) put(px, py);
  if (lone) return;
  // Railings on a bridge
  if (bridge) {
    if (n.l || n.r)
      for (let px = x0; px <= x1; px += 2) {
        dot(buf, stride, gx0 + px, gy0 + 1, C.rust);
        dot(buf, stride, gx0 + px, gy0 + 6, C.rust);
      }
    if (n.u || n.d)
      for (let py = y0; py <= y1; py += 2) {
        dot(buf, stride, gx0 + 1, gy0 + py, C.rust);
        dot(buf, stride, gx0 + 6, gy0 + py, C.rust);
      }
  }
}

/** Two rails on wooden sleepers, along the line. */
function rails(world: World, buf: Uint32Array, stride: number, x: number, y: number) {
  const n = links(world, x, y, world.rail);
  const across = n.l || n.r || (!n.u && !n.d);
  const along = n.u || n.d;
  const gx0 = x * TILE;
  const gy0 = y * TILE;
  if (across) {
    const x0 = n.l || !along ? 0 : 2;
    const x1 = n.r || !along ? 7 : 5;
    for (let px = x0; px <= x1; px += 2) for (let py = 2; py <= 5; py++) dot(buf, stride, gx0 + px, gy0 + py, C.bark);
    for (let px = x0; px <= x1; px++) {
      dot(buf, stride, gx0 + px, gy0 + 3, C.plum);
      dot(buf, stride, gx0 + px, gy0 + 5, C.plum);
    }
  }
  if (along) {
    const y0 = n.u || !across ? 0 : 2;
    const y1 = n.d || !across ? 7 : 5;
    for (let py = y0; py <= y1; py += 2) for (let px = 2; px <= 5; px++) dot(buf, stride, gx0 + px, gy0 + py, C.bark);
    for (let py = y0; py <= y1; py++) {
      dot(buf, stride, gx0 + 2, gy0 + py, C.plum);
      dot(buf, stride, gx0 + 4, gy0 + py, C.plum);
    }
  }
}

const GOLD_DOTS = [
  [2, 5],
  [3, 5],
  [3, 4],
  [5, 6],
  [6, 6],
  [5, 3],
];
const SPICE_LEAVES = [
  [3, 6],
  [3, 5],
  [2, 4],
  [4, 4],
  [3, 3],
];
const SPICE_PODS = [
  [2, 3],
  [4, 3],
  [3, 2],
];
