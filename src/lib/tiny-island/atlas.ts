/**
 * The sprite atlas (Update 4, phase A): every pixel sprite (rows of letters
 * plus a colour per letter) is painted once into a shared offscreen canvas
 * and from then on copied with one drawImage, instead of one fillRect per
 * pixel every frame. Colours are snapped to the palette when painted.
 */
import { pal } from './palette';

interface Slot {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Size of the sprite itself (without its shadow), for placing it. */
  sw: number;
  sh: number;
}

/** The shadow every sprite may cast to the bottom right (Update 4, phase B). */
const SHADOW = 'rgba(46, 34, 47, 0.32)';

const SIZE = 2048;
/** Each rows array gets a small number, so keys stay short. */
const rowIds = new WeakMap<readonly string[], number>();
/** The letters each rows array uses, in a fixed order (for the colour part of the key). */
const letters = new WeakMap<readonly string[], string[]>();
let nextRows = 1;

export class Atlas {
  readonly canvas: HTMLCanvasElement | OffscreenCanvas;
  private readonly ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  private readonly slots = new Map<string, Slot>();
  /** Slots of sprites whose colours object never changes (houses, buildings, deco), found without building a key (Update 4, phase D). */
  private stable = new WeakMap<object, Map<number, Slot>>();
  private shelfX = 0;
  private shelfY = 0;
  private shelfH = 0;

  constructor() {
    this.canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(SIZE, SIZE) : Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE });
    this.ctx = this.canvas.getContext('2d') as CanvasRenderingContext2D;
  }

  /** Room for a w × h sprite; when the atlas is full it starts over (the cache refills itself). */
  private place(w: number, h: number): Slot {
    if (this.shelfX + w > SIZE) {
      this.shelfX = 0;
      this.shelfY += this.shelfH + 1;
      this.shelfH = 0;
    }
    if (this.shelfY + h > SIZE) {
      this.ctx.clearRect(0, 0, SIZE, SIZE);
      this.slots.clear();
      this.stable = new WeakMap();
      this.shelfX = 0;
      this.shelfY = 0;
      this.shelfH = 0;
    }
    const slot = { x: this.shelfX, y: this.shelfY, w, h, sw: w, sh: h };
    this.shelfX += w + 1;
    this.shelfH = Math.max(this.shelfH, h);
    return slot;
  }

  /**
   * The slot of a letter sprite in these colours (painted on first use). With
   * `shadow` (dx, dy) its silhouette is painted once more, dark and see-through,
   * shifted to the bottom right behind it: a small cast shadow.
   */
  sprite(rows: readonly string[], colors: Record<string, string>, flip: boolean, shadow?: readonly [number, number], stable = false): Slot {
    let id = rowIds.get(rows);
    // A colours object that is kept (not made anew every frame): the slot is remembered by it directly
    const quick = stable && id ? id * 8 + (flip ? 1 : 0) + (shadow ? shadow[0] * 2 : 0) : 0;
    const hit = quick ? this.stable.get(colors)?.get(quick) : undefined;
    if (hit) return hit;
    let used = letters.get(rows);
    if (!id || !used) {
      id = nextRows++;
      rowIds.set(rows, id);
      used = [...new Set(rows.join('').replace(/\./g, ''))].sort();
      letters.set(rows, used);
    }
    let key = `${id}${flip ? 'f' : ''}${shadow ? `s${shadow[0]}${shadow[1]}` : ''}`;
    for (const l of used) key += `|${colors[l] ?? ''}`;
    let slot = this.slots.get(key);
    if (slot) {
      if (stable) this.remember(colors, id * 8 + (flip ? 1 : 0) + (shadow ? shadow[0] * 2 : 0), slot);
      return slot;
    }
    const w = rows[0].length;
    const h = rows.length;
    const [sx, sy] = shadow ?? [0, 0];
    slot = this.place(w + sx, h + sy);
    slot.sw = w;
    slot.sh = h;
    const ctx = this.ctx;
    if (shadow) {
      ctx.fillStyle = SHADOW;
      for (let r = 0; r < h; r++)
        for (let c = 0; c < w; c++) {
          if (!colors[rows[r][flip ? w - 1 - c : c]]) continue;
          // The sprite itself is painted over it (opaque), so only the rim to the bottom right shows
          ctx.fillRect(slot.x + c + sx, slot.y + r + sy, 1, 1);
        }
    }
    for (let r = 0; r < h; r++) {
      const row = rows[r];
      for (let c = 0; c < w; c++) {
        const col = colors[row[flip ? w - 1 - c : c]];
        if (!col) continue;
        ctx.fillStyle = pal(col);
        ctx.fillRect(slot.x + c, slot.y + r, 1, 1);
      }
    }
    this.slots.set(key, slot);
    if (stable) this.remember(colors, id * 8 + (flip ? 1 : 0) + (shadow ? shadow[0] * 2 : 0), slot);
    return slot;
  }

  private remember(colors: object, quick: number, slot: Slot) {
    let known = this.stable.get(colors);
    if (!known) this.stable.set(colors, (known = new Map()));
    known.set(quick, slot);
  }

  /** Any other small picture, painted by `paint(ctx, x, y)` into a w × h slot once per key. */
  custom(key: string, w: number, h: number, paint: (ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, x: number, y: number) => void): Slot {
    let slot = this.slots.get(key);
    if (slot) return slot;
    slot = this.place(w, h);
    paint(this.ctx, slot.x, slot.y);
    this.slots.set(key, slot);
    return slot;
  }
}
