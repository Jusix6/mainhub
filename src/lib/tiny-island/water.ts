/**
 * The moving water (Update 4, phase A), drawn over the painted map:
 *
 *  - waves and glints: a small pattern of short wave lines and twinkles, laid
 *    over the open water only (a mask of the water pixels the tile painter
 *    marks), drifting slowly with the world
 *  - shore foam that runs up the beach and back: every coast tile keeps four
 *    foam frames in an atlas, played back and forth, a little later the
 *    further along the coast, so the waves travel
 *  - fish jumping out where there are fish, now and then a whale far out
 *
 * Only what is on screen is drawn; everything moves on real time, so the sea
 * stays alive while the island is paused. Pixels only in palette colours.
 */
import { P } from './palette';
import { tileHash } from './rng';
import { depthAt } from './tiles';
import { TILE, type World } from './world';

type Ctx2D = CanvasRenderingContext2D;

const canvas = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h });

const SLOT_W = TILE * 4;
const PER_ROW = 64;
/** The foam frames played in a loop: out, further out, back. */
const SEQ = [0, 1, 2, 3, 2, 1];
const PATTERN = 128;

interface Jump {
  x: number;
  y: number;
  t0: number;
  dir: number;
  whale: boolean;
}

export class Water {
  /** One byte per map pixel: 1 = open water that carries waves (filled by the tile painter). */
  bytes = new Uint8Array(0);
  /** Foam bands of the tile just painted (filled by the tile painter). */
  readonly foamOut = new Uint8Array(TILE * TILE);
  private mask = canvas(1, 1);
  private maskCtx = this.mask.getContext('2d')!;
  private mapW = 0;
  private mapH = 0;
  private foam = new Map<number, number>();
  private free: number[] = [];
  private slots = 0;
  private foamCanvas = canvas(PER_ROW * SLOT_W, 512);
  private foamCtx = this.foamCanvas.getContext('2d')!;
  private overlay = canvas(1, 1);
  private octx = this.overlay.getContext('2d')!;
  private patternCanvas = canvas(PATTERN, PATTERN);
  private pctx = this.patternCanvas.getContext('2d')!;
  private pattern: CanvasPattern | null = null;
  private patternStep = -1;
  private jumps: Jump[] = [];
  private last = 0;
  private nextWhale = 12;

  constructor(private readonly world: World) {}

  /** A map of another size (or a new world): everything starts over. */
  size(w: number, h: number) {
    if (w !== this.mapW || h !== this.mapH) {
      this.mapW = w;
      this.mapH = h;
      this.bytes = new Uint8Array(w * h);
      this.mask = canvas(w, h);
      this.maskCtx = this.mask.getContext('2d')!;
    }
    this.foam.clear();
    this.free = [];
    this.slots = 0;
    this.foamCtx.clearRect(0, 0, this.foamCanvas.width, this.foamCanvas.height);
    this.jumps = [];
  }

  /** After tile i was painted: keep (or drop) its four foam frames. */
  tile(i: number, x: number, y: number, hasFoam: boolean) {
    let slot = this.foam.get(i);
    if (!hasFoam) {
      if (slot !== undefined) {
        this.foam.delete(i);
        this.free.push(slot);
      }
      return;
    }
    if (slot === undefined) {
      slot = this.free.pop() ?? this.slots++;
      this.foam.set(i, slot);
      this.room(slot);
    }
    const sx = (slot % PER_ROW) * SLOT_W;
    const sy = Math.floor(slot / PER_ROW) * TILE;
    const c = this.foamCtx;
    c.clearRect(sx, sy, SLOT_W, TILE);
    for (let f = 0; f < 4; f++)
      for (let p = 0; p < TILE * TILE; p++) {
        const band = this.foamOut[p];
        if (!band) continue;
        const px = p % TILE;
        const py = (p / TILE) | 0;
        const h = tileHash(x * TILE + px, y * TILE + py, 5);
        // Frame 0: only the edge; 1: one more row; 2: the wave further out; 3: it breaks up
        let color: string | null = null;
        if (f === 0) color = band === 1 ? P.white : null;
        else if (f === 1) color = band === 1 ? P.white : band === 2 && h < 0.6 ? P.surf : null;
        else if (f === 2) color = band === 2 ? P.white : band === 3 && h < 0.5 ? P.surf : band === 1 && h < 0.3 ? P.surf : null;
        else color = band === 3 && h < 0.55 ? P.white : band === 2 && h < 0.25 ? P.surf : null;
        if (!color) continue;
        c.fillStyle = color;
        c.fillRect(sx + f * TILE + px, sy + py, 1, 1);
      }
  }

  /** Makes the foam atlas tall enough for a slot. */
  private room(slot: number) {
    const need = (Math.floor(slot / PER_ROW) + 1) * TILE;
    if (need <= this.foamCanvas.height) return;
    const bigger = canvas(this.foamCanvas.width, this.foamCanvas.height * 2);
    const ctx = bigger.getContext('2d')!;
    ctx.drawImage(this.foamCanvas, 0, 0);
    this.foamCanvas = bigger;
    this.foamCtx = ctx;
  }

  /** Copies the water mask of a rectangle (map pixels) into its canvas. */
  putMask(x0: number, y0: number, w: number, h: number) {
    if (w <= 0 || h <= 0) return;
    const img = this.maskCtx.createImageData(w, h);
    const px = new Uint32Array(img.data.buffer);
    for (let y = 0; y < h; y++) {
      const o = (y0 + y) * this.mapW + x0;
      for (let x = 0; x < w; x++) if (this.bytes[o + x]) px[y * w + x] = 0xffffffff;
    }
    this.maskCtx.putImageData(img, x0, y0);
  }

  /** The wave pattern of this moment (eight steps a second, like the rest of the pixel animation). */
  private waves(t: number) {
    const step = Math.floor(t * 8);
    if (step === this.patternStep && this.pattern) return this.pattern;
    this.patternStep = step;
    const c = this.pctx;
    const ts = step / 8;
    c.clearRect(0, 0, PATTERN, PATTERN);
    for (let k = 0; k < 22; k++) {
      const period = 3 + tileHash(k, 3, 11) * 3;
      const ph = (ts / period + tileHash(k, 4, 11)) % 1;
      const len = Math.round(Math.sin(ph * Math.PI) * 4.4);
      if (len <= 0) continue;
      const x = Math.floor(tileHash(k, 1, 11) * PATTERN + ph * 6);
      const y = Math.floor(tileHash(k, 2, 11) * PATTERN);
      c.fillStyle = P.sea;
      for (let i = 0; i < len; i++) c.fillRect((x + i) % PATTERN, y, 1, 1);
      if (len >= 3) {
        c.fillStyle = P.sky;
        c.fillRect((x + 1) % PATTERN, (y + PATTERN - 1) % PATTERN, Math.min(2, len - 1), 1);
      }
    }
    c.fillStyle = P.white;
    for (let k = 0; k < 12; k++) {
      const ph = (ts * 0.6 + tileHash(k, 6, 12)) % 1;
      if (ph > 0.1) continue;
      c.fillRect(Math.floor(tileHash(k, 7, 12) * PATTERN), Math.floor(tileHash(k, 8, 12) * PATTERN), 1, 1);
    }
    this.pattern = this.octx.createPattern(this.patternCanvas, 'repeat');
    return this.pattern;
  }

  /** Draws the moving water of the visible part (map pixels vx0…vx1, vy0…vy1) with the world transform set. */
  draw(ctx: Ctx2D, vx0: number, vy0: number, vx1: number, vy1: number) {
    const now = performance.now() / 1000;
    const dt = this.last ? Math.min(0.25, now - this.last) : 0;
    this.last = now;
    const w = vx1 - vx0;
    const h = vy1 - vy0;
    if (w <= 0 || h <= 0) return;

    // Waves and glints, only on the open water
    if (this.overlay.width < w || this.overlay.height < h) {
      this.overlay = canvas(Math.max(w, this.overlay.width), Math.max(h, this.overlay.height));
      this.octx = this.overlay.getContext('2d')!;
      this.pattern = null;
    }
    const pattern = this.waves(now);
    if (pattern) {
      const o = this.octx;
      o.imageSmoothingEnabled = false;
      o.globalCompositeOperation = 'copy';
      o.drawImage(this.mask, vx0, vy0, w, h, 0, 0, w, h);
      o.globalCompositeOperation = 'source-in';
      pattern.setTransform(new DOMMatrix([1, 0, 0, 1, Math.round(now * 1.6) - vx0, Math.round(now * 0.5) - vy0]));
      o.fillStyle = pattern;
      o.fillRect(0, 0, w, h);
      o.globalCompositeOperation = 'source-over';
      ctx.drawImage(this.overlay, 0, 0, w, h, vx0, vy0, w, h);
    }

    // Foam along the coasts
    const W = this.world.w;
    const tx0 = Math.floor(vx0 / TILE) - 1;
    const ty0 = Math.floor(vy0 / TILE) - 1;
    const tx1 = Math.ceil(vx1 / TILE) + 1;
    const ty1 = Math.ceil(vy1 / TILE) + 1;
    for (const [i, slot] of this.foam) {
      const x = i % W;
      const y = (i / W) | 0;
      if (x < tx0 || x > tx1 || y < ty0 || y > ty1) continue;
      const f = SEQ[Math.floor(now * 3 - x * 0.37 - y * 0.23 + 600) % SEQ.length];
      ctx.drawImage(this.foamCanvas, (slot % PER_ROW) * SLOT_W + f * TILE, Math.floor(slot / PER_ROW) * TILE, TILE, TILE, x * TILE, y * TILE, TILE, TILE);
    }

    this.life(ctx, now, dt, tx0, ty0, tx1, ty1);
  }

  /** Fish jumping out of the water, and now and then a whale far out. */
  private life(ctx: Ctx2D, now: number, dt: number, tx0: number, ty0: number, tx1: number, ty1: number) {
    const world = this.world;
    const tiles = Math.max(1, (tx1 - tx0) * (ty1 - ty0));
    const pick = () => {
      const x = tx0 + Math.floor(Math.random() * (tx1 - tx0));
      const y = ty0 + Math.floor(Math.random() * (ty1 - ty0));
      return world.inside(x, y) ? { x, y, i: y * world.w + x } : null;
    };
    // About one fish a second on a screen full of water
    let tries = (dt * tiles) / 1500;
    while (tries > 0 && this.jumps.length < 12) {
      if (Math.random() < tries) {
        const at = pick();
        if (at && !world.isLand(world.get(at.x, at.y)) && world.fish[at.i] > 0 && depthAt(world, at.i) > 1.1)
          this.jumps.push({ x: at.x * TILE + 1 + Math.floor(Math.random() * 6), y: at.y * TILE + 2 + Math.floor(Math.random() * 5), t0: now, dir: Math.random() < 0.5 ? -1 : 1, whale: false });
      }
      tries -= 1;
    }
    this.nextWhale -= dt;
    if (this.nextWhale <= 0) {
      this.nextWhale = 18 + Math.random() * 25;
      for (let k = 0; k < 40; k++) {
        const at = pick();
        if (at && !world.isLand(world.get(at.x, at.y)) && depthAt(world, at.i) >= 5) {
          this.jumps.push({ x: at.x * TILE + 4, y: at.y * TILE + 4, t0: now, dir: Math.random() < 0.5 ? -1 : 1, whale: true });
          break;
        }
      }
    }
    const dot = (x: number, y: number, c: string) => {
      ctx.fillStyle = c;
      ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
    };
    this.jumps = this.jumps.filter((j) => {
      const life = j.whale ? 6 : 0.8;
      const t = (now - j.t0) / life;
      if (t >= 1) return false;
      if (j.whale) {
        // The back comes up, blows a spout, and goes down again, drifting along
        const x = j.x + j.dir * t * 10;
        const rows = t < 0.12 || t > 0.88 ? 1 : 2;
        for (let k = -3; k <= 3; k++) dot(x + k, j.y, P.night);
        if (rows === 2) for (let k = -2; k <= 2; k++) dot(x + k, j.y - 1, k === -j.dir ? P.plum : P.night);
        if (rows === 2) dot(x + j.dir * 5, j.y, P.night);
        if (t > 0.25 && t < 0.6) {
          const s = (t - 0.25) / 0.35;
          const top = Math.round(s * 5);
          for (let k = 1; k <= top; k++) dot(x - j.dir, j.y - 1 - k, k === top ? P.white : P.sky);
          if (top >= 4) {
            dot(x - j.dir - 1, j.y - 1 - top, P.white);
            dot(x - j.dir + 1, j.y - 1 - top, P.white);
          }
        }
        dot(x - 4 * j.dir, j.y + 1, P.sky);
        dot(x + 4 * j.dir, j.y + 1, P.sky);
        return true;
      }
      // A little silver fish in an arc, with a splash where it leaves and lands
      const x = j.x + j.dir * t * 6;
      const y = j.y - Math.sin(t * Math.PI) * 6;
      if (t > 0.1 && t < 0.9) {
        dot(x, y, P.frost);
        dot(x - j.dir, y + (t < 0.5 ? 1 : -1) * 0, P.mist);
        dot(x - 2 * j.dir, y + (t < 0.5 ? 1 : -1), P.slate);
      }
      if (t < 0.2 || t > 0.8) {
        const sx = t < 0.2 ? j.x : j.x + j.dir * 6;
        dot(sx - 1, j.y, P.white);
        dot(sx + 1, j.y, P.white);
        dot(sx, j.y - 1, P.sky);
      }
      return true;
    });
  }
}
