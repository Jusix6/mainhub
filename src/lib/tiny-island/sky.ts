/**
 * The sky over the island (Update 4, phase B), drawn on top of the land:
 *  - cloud shadows: big soft dithered blots that drift with the wind,
 *  - the weather fronts (weather.ts): darker land and slanting drops under
 *    the rain, flakes where it falls on mountains, puddles, banks of fog,
 *    a flash when lightning strikes,
 *  - soft halos around lights (fires, forges, lava, windows), brighter when
 *    the sky is dark,
 *  - a colour mood for the age the world is in: warm and earthy in the stone
 *    age, rich in the Middle Ages, grey and hazy with industry.
 * Everything uses whole pixels; only what is on screen is drawn.
 */
import { ageIndex } from './inventions';
import { P } from './palette';
import { randFor, tileHash } from './rng';
import type { Sim } from './sim';
import { frontPower } from './weather';
import { T, TILE } from './world';
import type { People } from './agents';

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

/** Size of the cloud texture in world pixels (it repeats). */
const CLOUD = 1024;
/** How strongly the cloud shadows darken the land. */
const CLOUD_SHADE = 0.13;

type Canvas = HTMLCanvasElement | OffscreenCanvas;
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function canvas(w: number, h: number): Canvas {
  return typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
}

/** Colour moods per age (stone … industry): warm tint, saturation (+ richer, − greyer), haze. */
const MOODS = [
  { warm: 0.13, sat: 0, haze: 0 },
  { warm: 0.09, sat: 0.04, haze: 0 },
  { warm: 0.05, sat: 0.07, haze: 0 },
  { warm: 0, sat: 0.14, haze: 0 },
  { warm: 0.04, sat: 0.08, haze: 0 },
  { warm: 0, sat: -0.16, haze: 0.045 },
];

const PEOPLES: People[] = ['coast', 'forest', 'mountain', 'steppe', 'islanders'];

export class Sky {
  private readonly clouds: Canvas;
  private pattern: CanvasPattern | null = null;
  /** Discs for the fronts in world pixels (solid inside, dithered at the rim), by colour, size and shape. */
  private readonly discs = new Map<string, Canvas>();
  /** Halos of three sizes. */
  private readonly halos: Canvas[];
  /** How far the clouds have drifted (world px). */
  private drift = { x: 0, y: 0 };
  private last = 0;
  /** The mood now (it follows the age slowly) and when the age was last looked up. */
  private mood = { ...MOODS[0] };
  private goal = MOODS[0];
  private moodAt = -1;
  /** 0 … 1: how dark the weather makes the screen, for the halos. */
  private gloom = 0;
  /** How dark the weather makes the screen (0 … 1), for the fireflies (Update 4, phase E). */
  get dark() {
    return this.gloom;
  }

  constructor() {
    this.clouds = this.paintClouds();
    this.halos = [3, 6, 10].map((r) => this.paintHalo(r));
  }

  /** Tileable cloud blots: clusters of round puffs, wrapped around the edges, dithered at the rim. */
  private paintClouds(): Canvas {
    const rand = randFor('tiny-island', 'clouds');
    const S = CLOUD;
    const dens = new Float32Array(S * S);
    for (let c = 0; c < 22; c++) {
      const cx = rand() * S;
      const cy = rand() * S;
      const n = 3 + Math.floor(rand() * 5);
      for (let k = 0; k < n; k++) {
        const bx = cx + (rand() - 0.5) * 180;
        const by = cy + (rand() - 0.5) * 100;
        const r = 32 + rand() * 60;
        for (let y = Math.floor(by - r * 2); y <= by + r * 2; y++)
          for (let x = Math.floor(bx - r * 2); x <= bx + r * 2; x++) {
            const d2 = ((x - bx) ** 2 + (y - by) ** 2) / (r * r);
            if (d2 > 4) continue;
            const i = (((y % S) + S) % S) * S + (((x % S) + S) % S);
            dens[i] += Math.exp(-d2);
          }
      }
    }
    const cv = canvas(S, S);
    const ctx = cv.getContext('2d') as Ctx;
    const img = ctx.createImageData(S, S);
    const [r, g, b] = [0x2e, 0x22, 0x2f];
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const i = y * S + x;
        if (dens[i] < 0.55 + (BAYER[(y & 3) * 4 + (x & 3)] - 0.5) * 0.5) continue;
        img.data[i * 4] = r;
        img.data[i * 4 + 1] = g;
        img.data[i * 4 + 2] = b;
        img.data[i * 4 + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
    return cv;
  }

  /**
   * A disc of radius R world pixels (flattened to an ellipse by `flat`), solid
   * inside and dithered pixel by pixel thinner towards the rim; one per size.
   */
  private disc(hex: string, R: number, flat = 1): Canvas {
    R = Math.max(4, Math.round(R / 2) * 2);
    const key = `${hex}|${R}|${flat}`;
    let cv = this.discs.get(key);
    if (cv) return cv;
    const W = R * 2;
    const H = Math.round(R * 2 * flat);
    cv = canvas(W, H);
    const ctx = cv.getContext('2d') as Ctx;
    ctx.fillStyle = hex;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const d = Math.hypot((x + 0.5 - R) / R, (y + 0.5 - H / 2) / (H / 2));
        if (d > 1) continue;
        if (d < 0.6 || (1 - d) / 0.4 > BAYER[(y & 3) * 4 + (x & 3)]) ctx.fillRect(x, y, 1, 1);
      }
    if (this.discs.size > 40) this.discs.clear();
    this.discs.set(key, cv);
    return cv;
  }

  /** A halo of radius r: three rings, brighter towards the middle (drawn added on top). */
  private paintHalo(r: number): Canvas {
    const S = r * 2 + 1;
    const cv = canvas(S, S);
    const ctx = cv.getContext('2d') as Ctx;
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const d = Math.hypot(x - r, y - r) / r;
        if (d > 1) continue;
        // Whole steps, not a smooth gradient: the pixel look
        const a = d < 0.34 ? 0.55 : d < 0.67 ? 0.32 : 0.15;
        if (d > 0.67 && BAYER[(y & 3) * 4 + (x & 3)] > 0.6) continue;
        ctx.fillStyle = `rgba(247, 150, 23, ${a})`;
        ctx.fillRect(x, y, 1, 1);
      }
    return cv;
  }

  /** Moves the clouds with the wind (real time, so they also drift slowly while paused). */
  update(sim: Sim) {
    const now = performance.now() / 1000;
    const dt = this.last ? Math.min(0.1, now - this.last) : 0;
    this.last = now;
    const w = sim.weather;
    const speed = 3 + w.strength * 14;
    this.drift.x += Math.cos(w.angle) * speed * dt;
    this.drift.y += Math.sin(w.angle) * speed * dt;
    // The age of the world: the most advanced living people sets the mood
    if (now - this.moodAt > 2) {
      this.moodAt = now;
      const alive = new Set(sim.humans.map((h) => h.people));
      let age = 0;
      for (const p of PEOPLES) if (alive.has(p)) age = Math.max(age, ageIndex(sim, p));
      this.goal = MOODS[age];
    }
    const k = Math.min(1, dt * 0.5);
    this.mood.warm += (this.goal.warm - this.mood.warm) * k;
    this.mood.sat += (this.goal.sat - this.mood.sat) * k;
    this.mood.haze += (this.goal.haze - this.mood.haze) * k;
  }

  /** Cloud shadows over the visible part of the world (vx/vy in world px). */
  drawClouds(ctx: CanvasRenderingContext2D, vx0: number, vy0: number, vx1: number, vy1: number) {
    if (!this.pattern) this.pattern = ctx.createPattern(this.clouds as CanvasImageSource, 'repeat');
    const pat = this.pattern;
    if (!pat) return;
    pat.setTransform(new DOMMatrix([1, 0, 0, 1, Math.round(this.drift.x), Math.round(this.drift.y)]));
    ctx.globalAlpha = CLOUD_SHADE;
    ctx.fillStyle = pat;
    ctx.fillRect(vx0, vy0, vx1 - vx0, vy1 - vy0);
    ctx.globalAlpha = 1;
  }

  /** Rain, snow, fog, puddles and lightning of the weather fronts on screen. */
  drawWeather(ctx: CanvasRenderingContext2D, sim: Sim, vx0: number, vy0: number, vx1: number, vy1: number, zoom: number) {
    const w = sim.weather;
    const world = sim.world;
    const now = performance.now() / 1000;
    let gloom = 0;
    const cx = (vx0 + vx1) / 2;
    const cy = (vy0 + vy1) / 2;
    const slant = Math.cos(w.angle) * (0.3 + w.strength * 0.9);
    const rain = new Path2D();
    const snow = new Path2D();
    const puddles = new Path2D();
    for (const f of w.fronts) {
      const p = frontPower(f, sim.time);
      if (p <= 0) continue;
      const fx = f.x * TILE;
      const fy = f.y * TILE;
      const R = f.r * TILE;
      if (fx + R < vx0 || fx - R > vx1 || fy + R < vy0 || fy - R > vy1) continue;
      // How much of the screen it covers, for the halos
      const inside = Math.hypot(cx - fx, cy - fy) < R;
      if (f.kind === 'fog') {
        const bank = this.disc(P.frost, R, 0.7);
        ctx.globalAlpha = 0.4 * p;
        ctx.drawImage(bank as CanvasImageSource, Math.round(fx - bank.width / 2), Math.round(fy - bank.height / 2));
        // Two smaller banks that wander and breathe a little
        for (let k = 0; k < 2; k++) {
          const small = this.disc(P.white, R * 0.55, 0.6);
          const ox = Math.sin(now * 0.12 + f.born + k * 2.1) * R * 0.45;
          const oy = Math.cos(now * 0.09 + f.born + k * 1.3) * R * 0.2;
          ctx.globalAlpha = (0.22 + Math.sin(now * 0.5 + k) * 0.06) * p;
          ctx.drawImage(small as CanvasImageSource, Math.round(fx + ox - small.width / 2), Math.round(fy + oy - small.height / 2));
        }
        ctx.globalAlpha = 1;
        if (inside) gloom = Math.max(gloom, p * 0.6);
        continue;
      }
      const storm = f.kind === 'storm';
      // The land goes darker under the clouds
      const shade = this.disc(P.ink, R);
      ctx.globalAlpha = (storm ? 0.3 : 0.17) * p;
      ctx.drawImage(shade as CanvasImageSource, Math.round(fx - shade.width / 2), Math.round(fy - shade.height / 2));
      ctx.globalAlpha = 1;
      if (inside) gloom = Math.max(gloom, p * (storm ? 1 : 0.7));
      // Drops: a fixed set per front, each falling over and over through its own column
      // Far away single drops cannot be seen: there the darker land is enough
      const n = zoom < 0.9 ? 0 : Math.round(Math.min(storm ? 1400 : 900, (R * R) / (storm ? 14 : 24)) * p * Math.min(1, zoom / 2));
      const fall = storm ? 150 : 95;
      for (let k = 0; k < n; k++) {
        const a = tileHash(k, f.born | 0, 81) * Math.PI * 2;
        const d = Math.sqrt(tileHash(k, f.born | 0, 82)) * R;
        const x0 = fx + Math.cos(a) * d;
        const top = fy + Math.sin(a) * d - 24;
        const life = (now * fall + tileHash(k, 7, 83) * 48) % 48;
        const y = top + life;
        const x = x0 + slant * life;
        if (x < vx0 || x > vx1 || y < vy0 || y > vy1) continue;
        // On a mountain it snows: slow white flakes that sway
        const tx = Math.floor(x / TILE);
        const ty = Math.floor(y / TILE);
        if (world.get(tx, ty) === T.MOUNTAIN) {
          const sy = top + ((now * 18 + tileHash(k, 9, 84) * 48) % 48);
          const sx = x0 + Math.sin(now * 1.6 + k) * 2 + slant * (sy - top) * 0.4;
          snow.rect(Math.round(sx), Math.round(sy), k % 3 ? 1 : 2, k % 3 ? 1 : 2);
          continue;
        }
        const len = storm ? 5 : 4;
        for (let j = 0; j < len; j++) rain.rect(Math.round(x - slant * j), Math.round(y - j), 1, 1);
      }
      // Puddles on open land once it has rained a while, with a ring now and then
      if (zoom >= 1.5 && sim.time - f.born > 8) {
        const tx0 = Math.max(0, Math.floor(Math.max(vx0, fx - R) / TILE));
        const tx1 = Math.min(world.w - 1, Math.floor(Math.min(vx1, fx + R) / TILE));
        const ty0 = Math.max(0, Math.floor(Math.max(vy0, fy - R) / TILE));
        const ty1 = Math.min(world.h - 1, Math.floor(Math.min(vy1, fy + R) / TILE));
        for (let ty = ty0; ty <= ty1; ty++)
          for (let tx = tx0; tx <= tx1; tx++) {
            if (tileHash(tx, ty, 77) > 0.07 * p) continue;
            const t = world.get(tx, ty);
            if (t !== T.GRASS && t !== T.SAND && t !== T.FIELD) continue;
            if (Math.hypot(tx * TILE + 4 - fx, ty * TILE + 4 - fy) > R * 0.85) continue;
            const px = tx * TILE + 2 + Math.floor(tileHash(tx, ty, 78) * 3);
            const py = ty * TILE + 3 + Math.floor(tileHash(tx, ty, 79) * 3);
            puddles.rect(px, py, 3, 1);
            puddles.rect(px + 1, py - 1, 1, 1);
          }
      }
    }
    if (w.fronts.length) {
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = P.sea;
      ctx.fill(puddles);
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = P.frost;
      ctx.fill(rain);
      ctx.globalAlpha = 1;
      ctx.fillStyle = P.white;
      ctx.fill(snow);
      ctx.globalAlpha = 1;
    }
    this.gloom += (gloom - this.gloom) * 0.05;
  }

  /** Soft halos around the lights: size 0 a window, 1 a forge or shrine, 2 a fire or lava. */
  drawHalos(ctx: CanvasRenderingContext2D, lights: readonly (readonly [number, number, number])[], time: number) {
    if (!lights.length) return;
    ctx.globalCompositeOperation = 'lighter';
    const base = 0.35 + this.gloom * 0.65;
    for (const [x, y, size] of lights) {
      // Windows only glow when the sky is dark
      if (size === 0 && this.gloom < 0.15) continue;
      const halo = this.halos[size];
      const r = (halo.width - 1) / 2;
      ctx.globalAlpha = base * (size === 0 ? this.gloom : 1) * (0.8 + 0.2 * Math.sin(time * 5 + x * 0.9 + y * 1.7));
      ctx.drawImage(halo as CanvasImageSource, Math.round(x) - r, Math.round(y) - r);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /** A short white flash over the screen when lightning strikes. */
  drawFlash(ctx: CanvasRenderingContext2D, sim: Sim, width: number, height: number) {
    const b = sim.bolts[sim.bolts.length - 1];
    if (!b) return;
    const age = sim.time - b.t;
    if (age < 0 || age > 0.15) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 0.18 * (1 - age / 0.15);
    ctx.fillStyle = P.white;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  /** The colour mood of the age over the whole screen (before the signs). */
  drawMood(ctx: CanvasRenderingContext2D, width: number, height: number) {
    const m = this.mood;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (m.warm > 0.005) {
      ctx.globalCompositeOperation = 'soft-light';
      ctx.globalAlpha = m.warm;
      ctx.fillStyle = P.amber;
      ctx.fillRect(0, 0, width, height);
    }
    if (Math.abs(m.sat) > 0.005) {
      ctx.globalCompositeOperation = 'saturation';
      ctx.globalAlpha = Math.abs(m.sat);
      ctx.fillStyle = m.sat > 0 ? '#ff2000' : '#808080';
      ctx.fillRect(0, 0, width, height);
    }
    if (m.haze > 0.005) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = m.haze;
      ctx.fillStyle = P.mist;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
  }
}
