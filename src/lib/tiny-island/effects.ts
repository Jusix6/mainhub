/**
 * Movement and juice (Update 4, phase E): one shared pool of at most 2000
 * particles for everything small that flies, falls, drifts or flutters.
 *
 * - Life around: flocks of birds crossing the view, gulls circling over the
 *   shallows, butterflies over meadows, fireflies over swamps and in the gloom,
 *   leaves falling from the woods with the wind, the wake of ships, dust at the
 *   feet of walkers. (Smoke, sparks and flags are drawn where they belong.)
 * - Events: a heart rises at a birth, confetti in both peoples' colours at a
 *   wedding, a dust puff with falling planks and a little hop when a house is
 *   done, a beam of light with gold at a crowning, a dust cloud and a small
 *   shake at a battle, sparks where swords meet, a ghost rising from a fallen
 *   main character, a light bulb over an inventor, a wave of light over the
 *   whole map when a new age begins.
 * - The puffs of the simulation (hits, deaths …) are taken into the pool too.
 *
 * Nothing is made outside the screen, and what leaves it is dropped. The
 * clock is real time (effects look the same at every game speed) and stands
 * still while the game is paused. Only for the look, never in the save.
 */
import { PEOPLE_COLORS, type Fx, type People } from './agents';
import type { Atlas } from './atlas';
import type { ChronicleEntry } from './chronicle';
import { pal } from './palette';
import type { Sim } from './sim';
import type { Ambience, Sfx, Sounds } from './sounds';
import { biomeAt, MEADOW, SWAMP } from './tiles';
import { T, TILE } from './world';

export const MAX_PARTICLES = 2000;

/* ---- kinds and sprites ---------------------------------------------------------------- */

const DOT = 0;
const HEART = 1;
const BULB = 2;
const GHOST = 3;
const PLANK = 4;
const LEAF = 5;
const BIRD = 6;
const GULL = 7;
const BUTTERFLY = 8;
const FIREFLY = 9;
const KINDS = 10;

const SPRITES: Record<number, { rows: string[]; colors: Record<string, string> }> = {
  [HEART]: { rows: ['rr.rr', 'rwrrr', '.rrr.', '..r..'], colors: { r: '#f04f78', w: '#ffffff' } },
  [BULB]: { rows: ['.yyy.', 'yWyyy', 'yyyyy', '.yyy.', '..s..', '.sss.'], colors: { y: '#fbff86', W: '#ffffff', s: '#9babb2' } },
  [GHOST]: { rows: ['.www.', 'wwwww', 'wPwPw', 'wwwww', 'wwwww', 'w.w.w'], colors: { w: '#ffffff', P: '#625565' } },
};

/** A gull: wings up and wings level, grey tips so it shows on the foam. */
const GULL_UP = { rows: ['g...g', '.w.w.', '..w..'], colors: { w: '#ffffff', g: '#7f708a' } };
const GULL_FLAT = { rows: ['gwwwg', '..w..'], colors: GULL_UP.colors };

/** Ambient creatures fade in as well as out. */
const AMBIENT = new Set([BIRD, GULL, BUTTERFLY, FIREFLY, LEAF]);

const LEAVES = ['#239063', '#1ebc73', '#91db69', '#cddf6c', '#239063', '#f79617'];
const WINGS = ['#f04f78', '#fbff86', '#ffffff', '#8fd3ff', '#f79617', '#a884f3'];
const DUST = ['#c7dcd0', '#b2ba90', '#9babb2', '#d5e04b'];
const BATTLE_DUST = ['#c7dcd0', '#9babb2', '#b2ba90', '#fdcbb0', '#966c6c', '#c7dcd0'];
const GOLD = ['#f9c22b', '#fbff86', '#ffffff', '#e6904e'];
const SPARKS = ['#ffffff', '#fbff86', '#f9c22b'];

/** Colours by number (snapped to the palette once). */
const colors: string[] = [];
const colorIds = new Map<string, number>();
function cid(c: string) {
  let id = colorIds.get(c);
  if (id === undefined) {
    id = colors.length;
    colors.push(pal(c));
    colorIds.set(c, id);
  }
  return id;
}
const pick = <A>(list: readonly A[]) => list[Math.floor(Math.random() * list.length)];
const between = (a: number, b: number) => a + Math.random() * (b - a);

export interface View {
  /** The part of the world on screen, in world pixels. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  zoom: number;
}

interface Beam {
  x: number;
  y: number;
  t: number;
}

interface Ring {
  x: number;
  y: number;
  t: number;
  speed: number;
  reach: number;
}

const BEAM_TIME = 2.4;
/** Seconds before the same kind of effect shows again (at high game speed a city is busy). */
const EVENT_GAP: Record<string, number> = { birth: 0.12, wedding: 0.25, built: 0.08, crown: 0.6, battle: 0.6, ghost: 0.25, invention: 0.3 };
const HOP_TIME = 0.35;

export class Effects {
  /* The pool: one entry per particle, packed at the front (a removed one swaps with the last). */
  private readonly x = new Float32Array(MAX_PARTICLES);
  private readonly y = new Float32Array(MAX_PARTICLES);
  private readonly vx = new Float32Array(MAX_PARTICLES);
  private readonly vy = new Float32Array(MAX_PARTICLES);
  private readonly grav = new Float32Array(MAX_PARTICLES);
  private readonly age = new Float32Array(MAX_PARTICLES);
  private readonly life = new Float32Array(MAX_PARTICLES);
  /** Free numbers per particle: drag or phase, the centre of a gull's circle and its start angle. */
  private readonly a1 = new Float32Array(MAX_PARTICLES);
  private readonly a2 = new Float32Array(MAX_PARTICLES);
  private readonly a3 = new Float32Array(MAX_PARTICLES);
  private readonly col = new Uint16Array(MAX_PARTICLES);
  private readonly kind = new Uint8Array(MAX_PARTICLES);
  private readonly size = new Uint8Array(MAX_PARTICLES);
  /** Particles alive. */
  count = 0;
  /** How many of each kind are alive (counted every step). */
  private readonly counts = new Uint16Array(KINDS);
  /** The effect clock in seconds: real time, standing still while the game is paused. */
  now = 0;
  private lastReal = 0;
  private view: View = { x0: 0, y0: 0, x1: 0, y1: 0, zoom: 1 };
  /** Size of the map in world pixels. */
  private mapW = 0;
  private mapH = 0;
  private readonly beams: Beam[] = [];
  private readonly rings: Ring[] = [];
  /** Houses and buildings that were just finished (tile key → time), for their hop. */
  private readonly hops = new Map<number, number>();
  private shakeUntil = 0;
  private shakePower = 0;
  /** The last chronicle entry looked at (−1: none yet, nothing old is replayed). */
  private seen = -1;
  private nextFlock = 2;
  private nextListen = 0;
  /** When each kind of effect last showed. */
  private readonly lastAt = new Map<string, number>();
  /** Swords meeting on screen since the sounds last listened. */
  private clashes = 0;
  /** The sounds that go with it (set by the page; null without sound). */
  sounds: Sounds | null = null;

  constructor(private readonly atlas: Atlas) {}

  /* ---- each frame -------------------------------------------------------------------- */

  /** Takes in what happened, lets the life around appear and moves everything on. */
  update(sim: Sim, view: View, windX: number, dark: number) {
    const real = performance.now() / 1000;
    let dt = this.lastReal ? Math.min(0.05, Math.max(0, real - this.lastReal)) : 0;
    this.lastReal = real;
    // Paused: everything stands still
    if (sim.speed === 0) dt = 0;
    this.view = view;
    this.mapW = sim.world.w * TILE;
    this.mapH = sim.world.h * TILE;
    this.now += dt;
    this.intake(sim);
    if (dt <= 0) return;
    this.step(dt, windX);
    this.around(sim, dt, windX, dark);
    if (this.now >= this.nextListen) {
      this.nextListen = this.now + 0.3;
      this.listen(sim, dark);
    }
  }

  /** The shake of the picture in screen pixels (a battle close up). */
  shake(): [number, number] {
    if (this.now >= this.shakeUntil) return [0, 0];
    const p = this.shakePower * Math.min(1, (this.shakeUntil - this.now) / 0.35);
    return [Math.round((Math.random() - 0.5) * 2 * p), Math.round((Math.random() - 0.5) * 2 * p)];
  }

  /** How many pixels a house or building at this tile jumps right now (it was just finished). */
  hop(tx: number, ty: number) {
    if (!this.hops.size) return 0;
    const key = ty * 65536 + tx;
    const t0 = this.hops.get(key);
    if (t0 === undefined) return 0;
    const t = (this.now - t0) / HOP_TIME;
    if (t >= 1 || t < 0) {
      this.hops.delete(key);
      return 0;
    }
    return Math.round(Math.sin(Math.PI * t) * 2);
  }

  /** Everything gone at once (a new or loaded world). */
  clear() {
    for (let i = 0; i < KINDS; i++) this.counts[i] = 0;
    this.count = 0;
    this.beams.length = 0;
    this.rings.length = 0;
    this.hops.clear();
    this.lastAt.clear();
    this.seen = -1;
    this.shakeUntil = 0;
  }

  /* ---- what happened ------------------------------------------------------------------ */

  private intake(sim: Sim) {
    // The puffs of the simulation (hits, deaths, finished houses, hammering …)
    const puffs = sim.puffs;
    for (const p of puffs) {
      const age = sim.time - p.born;
      if (age >= p.life) continue;
      this.add(DOT, p.x * TILE, p.y * TILE, p.vx * TILE, p.vy * TILE, p.life - age, cid(p.color), 1.2 * TILE);
    }
    puffs.length = 0;
    // Events the simulation marked for the eye
    for (const e of sim.fx) {
      if (e.kind === 'built') this.hops.set(Math.floor(e.y) * 65536 + Math.floor(e.x), this.now);
      this.event(e.kind, e.x * TILE, e.y * TILE, e.p, e.q);
    }
    sim.fx.length = 0;
    // And the big ones from the chronicle
    const last = sim.chronicle.nextIdValue - 1;
    if (this.seen < 0 || last < this.seen) this.seen = last;
    else if (last > this.seen) {
      for (const e of sim.chronicle.entries) {
        if (e.id <= this.seen) break;
        this.story(e);
      }
      this.seen = last;
    }
  }

  private story(e: ChronicleEntry) {
    const x = e.x * TILE + 4;
    const y = e.y * TILE + 4;
    switch (e.kind) {
      case 'royalWedding':
        this.event('wedding', x, y, e.a.people, e.b?.people);
        break;
      case 'kingdom':
      case 'succession':
      case 'newDynasty':
      case 'godCrowned':
      case 'wonderBuilt':
        this.event('crown', x, y);
        break;
      case 'battle':
        this.event('battle', x, y);
        break;
      case 'invention':
        if (e.x || e.y) this.event('invention', x, y - 8);
        else this.sounds?.play('invention');
        break;
      case 'newAge':
        this.event('newAge', x, y);
        break;
      // Update 4, phase G: the sign of the prophecy and its fulfilment go round the whole island, the chosen one gets a beam
      case 'sign':
        this.event('newAge', e.x || e.y ? x : this.mapW / 2, e.x || e.y ? y : this.mapH / 2);
        break;
      case 'prophecy':
        this.event('crown', x, y);
        this.event('newAge', x, y);
        break;
      case 'chosen':
        this.event('crown', x, y);
        break;
    }
  }

  /** One effect at a spot (world pixels), with its sound; nothing at all when it is off screen (but the new age). */
  event(kind: Fx['kind'] | 'crown' | 'battle' | 'invention' | 'newAge', x: number, y: number, p?: People, q?: People) {
    if (kind === 'newAge') {
      const v = this.view;
      if (this.rings.length >= 2) this.rings.shift();
      this.rings.push({ x, y, t: this.now, speed: 0, reach: 0 });
      const ring = this.rings[this.rings.length - 1];
      // Far enough to pass every corner of the map
      ring.reach = Math.hypot(Math.max(x, this.mapW - x), Math.max(y, this.mapH - y)) + 16;
      ring.speed = Math.max(250, Math.hypot(v.x1 - v.x0, v.y1 - v.y0) / 4);
      this.sounds?.play('newAge');
      return;
    }
    if (!this.onScreen(x, y, 24)) return;
    const gap = EVENT_GAP[kind];
    if (gap) {
      const prev = this.lastAt.get(kind);
      if (prev !== undefined && this.now - prev < gap && this.now >= prev) return;
      this.lastAt.set(kind, this.now);
    }
    let sound: Sfx | null = kind;
    switch (kind) {
      case 'birth':
        this.add(HEART, x, y - 6, 0, -9, 1.8, 0, 0, 1, Math.random() * 6);
        break;
      case 'wedding': {
        const c = [PEOPLE_COLORS[p ?? 'coast'].cloth, PEOPLE_COLORS[q ?? p ?? 'coast'].cloth, PEOPLE_COLORS[p ?? 'coast'].dark, PEOPLE_COLORS[q ?? p ?? 'coast'].dark, '#ffffff'];
        for (let i = 0; i < 30; i++) this.add(DOT, x + between(-2, 2), y - 5, between(-26, 26), between(-55, -25), between(1.4, 2.4), cid(c[i % c.length]), 70, 1, 1.4);
        this.add(HEART, x - 3, y - 8, 0, -8, 1.8, 0, 0, 1, 1);
        this.add(HEART, x + 3, y - 9, 0, -8, 1.8, 0, 0, 1, 4);
        break;
      }
      case 'built':
        for (let i = 0; i < 14; i++) this.add(DOT, x + between(-5, 5), y - between(0, 3), between(-22, 22), between(-14, -3), between(0.6, 1.1), cid(pick(DUST)), 0, 2, 3);
        // The scaffold falls away: planks tumbling down
        for (let i = 0; i < 5; i++) this.add(PLANK, x + between(-5, 5), y - between(6, 14), between(-14, 14), between(-16, -4), between(0.7, 1), cid(i % 2 ? '#9e4539' : '#cd683d'), 90);
        break;
      case 'crown':
        if (this.beams.length >= 4) this.beams.shift();
        this.beams.push({ x: Math.round(x), y: Math.round(y), t: this.now });
        for (let i = 0; i < 36; i++) this.add(DOT, x + between(-6, 6), y - between(0, 30), between(-6, 6), between(-22, -6), between(1.2, 2.4), cid(pick(GOLD)), 0, Math.random() < 0.3 ? 2 : 1, 0.5);
        break;
      case 'battle':
        for (let i = 0; i < 70; i++)
          this.add(DOT, x + between(-26, 26), y + between(-8, 6), between(-14, 14), between(-9, -1), between(1.8, 3.2), cid(pick(BATTLE_DUST)), 0, 2 + Math.floor(Math.random() * 3), 0.9);
        if (this.view.zoom >= 2.5) {
          this.shakeUntil = this.now + 0.4;
          this.shakePower = 2;
        }
        break;
      case 'clash':
        this.clashes++;
        for (let i = 0; i < 4; i++) this.add(DOT, x, y - 2, between(-40, 40), between(-40, -5), between(0.18, 0.32), cid(pick(SPARKS)), 140);
        if (Math.random() < 0.3) this.add(DOT, x + between(-3, 3), y + 2, between(-6, 6), between(-6, -1), 1, cid(pick(DUST)), 0, 2, 1.5);
        break;
      case 'ghost':
        this.add(GHOST, x, y, 0, -7, 3.2, 0, 0, 1, Math.random() * 6);
        break;
      case 'invention':
        this.add(BULB, x, y, 0, -2, 1.6, 0, 0, 1, 0);
        // The flash: rays all round
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          this.add(DOT, x + Math.cos(a) * 4, y - 3 + Math.sin(a) * 4, Math.cos(a) * 26, Math.sin(a) * 26, 0.35, cid(i % 2 ? '#fbff86' : '#ffffff'), 0, 1, 2);
        }
        break;
      default:
        sound = null;
    }
    if (sound) this.sounds?.play(sound);
  }

  /* ---- the pool ------------------------------------------------------------------------ */

  private onScreen(x: number, y: number, margin: number) {
    const v = this.view;
    return x >= v.x0 - margin && x <= v.x1 + margin && y >= v.y0 - margin && y <= v.y1 + margin;
  }

  /** A new particle (none when the pool is full or the spot is off screen). `a1` is the drag, or the phase of a wobble. */
  private add(kind: number, x: number, y: number, vx: number, vy: number, life: number, col: number, grav = 0, size = 1, a1 = 0, a2 = 0, a3 = 0) {
    if (this.count >= MAX_PARTICLES || !this.onScreen(x, y, 8)) return -1;
    const i = this.count++;
    this.x[i] = x;
    this.y[i] = y;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.grav[i] = grav;
    this.age[i] = 0;
    this.life[i] = life;
    this.col[i] = col;
    this.kind[i] = kind;
    this.size[i] = size;
    this.a1[i] = a1;
    this.a2[i] = a2;
    this.a3[i] = a3;
    this.counts[kind]++;
    return i;
  }

  private remove(i: number) {
    const j = --this.count;
    this.counts[this.kind[i]]--;
    if (i === j) return;
    this.x[i] = this.x[j];
    this.y[i] = this.y[j];
    this.vx[i] = this.vx[j];
    this.vy[i] = this.vy[j];
    this.grav[i] = this.grav[j];
    this.age[i] = this.age[j];
    this.life[i] = this.life[j];
    this.col[i] = this.col[j];
    this.kind[i] = this.kind[j];
    this.size[i] = this.size[j];
    this.a1[i] = this.a1[j];
    this.a2[i] = this.a2[j];
    this.a3[i] = this.a3[j];
  }

  /** Everything moves on; what is done or has left the screen goes. */
  private step(dt: number, windX: number) {
    const v = this.view;
    const m = 24;
    const { x, y, vx, vy, age } = this;
    for (let i = 0; i < this.count;) {
      const a = (age[i] += dt);
      if (a >= this.life[i]) {
        this.remove(i);
        continue;
      }
      switch (this.kind[i]) {
        case GULL: {
          const ang = this.a3[i] + a * vx[i];
          x[i] = this.a1[i] + Math.cos(ang) * vy[i];
          y[i] = this.a2[i] + Math.sin(ang) * vy[i] * 0.45;
          break;
        }
        case LEAF:
          x[i] += (vx[i] + windX * 12 + Math.sin(a * 3 + this.a1[i]) * 7) * dt;
          y[i] += vy[i] * dt;
          break;
        case BUTTERFLY:
        case FIREFLY: {
          const slow = this.kind[i] === FIREFLY ? 0.4 : 1;
          if (Math.random() < dt * 1.5) {
            vx[i] = (Math.random() - 0.5) * 18 * slow;
            vy[i] = (Math.random() - 0.5) * 8 * slow;
          }
          x[i] += vx[i] * dt;
          y[i] += (vy[i] + Math.sin(a * 9 * slow + this.a1[i]) * 8 * slow) * dt;
          break;
        }
        case HEART:
        case GHOST:
        case BULB:
          x[i] += (vx[i] + Math.sin(a * 3 + this.a1[i]) * 5) * dt;
          y[i] += vy[i] * dt;
          break;
        default: {
          vy[i] += this.grav[i] * dt;
          const drag = this.a1[i];
          if (drag) {
            const d = Math.exp(-drag * dt);
            vx[i] *= d;
            vy[i] *= d;
          }
          x[i] += vx[i] * dt;
          y[i] += vy[i] * dt;
        }
      }
      if (x[i] < v.x0 - m || x[i] > v.x1 + m || y[i] < v.y0 - m || y[i] > v.y1 + m) this.remove(i);
      else i++;
    }
    if (this.beams.length) for (let i = this.beams.length - 1; i >= 0; i--) if (this.now - this.beams[i].t > BEAM_TIME) this.beams.splice(i, 1);
  }

  /* ---- life around ------------------------------------------------------------------- */

  /** A tile somewhere on screen. */
  private someTile(sim: Sim) {
    const v = this.view;
    const w = sim.world;
    const tx = Math.floor((v.x0 + Math.random() * (v.x1 - v.x0)) / TILE);
    const ty = Math.floor((v.y0 + Math.random() * (v.y1 - v.y0)) / TILE);
    if (tx < 0 || ty < 0 || tx >= w.w || ty >= w.h) return -1;
    return ty * w.w + tx;
  }

  private around(sim: Sim, dt: number, windX: number, dark: number) {
    const v = this.view;
    const z = v.zoom;
    const w = sim.world;
    const n = this.counts;
    // A flock of birds in a V now and then, across the screen
    if (z >= 0.7 && this.now >= this.nextFlock) {
      this.nextFlock = this.now + between(7, 16);
      const dir = Math.random() < 0.5 ? 1 : -1;
      const birds = 4 + Math.floor(Math.random() * 5);
      const rows = Math.ceil(birds / 2);
      const lx = dir > 0 ? v.x0 + 4 + rows * 5 : v.x1 - 4 - rows * 5;
      const ly = v.y0 + (v.y1 - v.y0) * between(0.15, 0.75);
      const speed = between(40, 60);
      const drift = between(-6, 6);
      const ink = cid(dark > 0.4 ? '#625565' : '#3e3546');
      for (let k = 0; k < birds; k++) {
        const row = Math.ceil(k / 2);
        const side = k % 2 ? -1 : 1;
        this.add(BIRD, lx - dir * row * 5, ly + side * row * 3, dir * speed, drift, 300, ink, 0, 1, Math.random() * 2);
      }
    }
    // Gulls circling over the shallows
    if (z >= 1.5 && n[GULL] < 4 && Math.random() < dt * 0.8) {
      for (let k = 0; k < 10; k++) {
        const i = this.someTile(sim);
        if (i < 0 || w.tiles[i] !== T.SHALLOW) continue;
        const cx = (i % w.w) * TILE + 4;
        const cy = Math.floor(i / w.w) * TILE - 6;
        const r = between(8, 22);
        const a0 = Math.random() * Math.PI * 2;
        this.add(GULL, cx + Math.cos(a0) * r, cy + Math.sin(a0) * r * 0.45, (Math.random() < 0.5 ? -1 : 1) * between(0.6, 1.1), r, between(14, 24), cid('#ffffff'), 0, 1, cx, cy, a0);
        break;
      }
    }
    // Butterflies over the meadows (not in the rain)
    if (z >= 2 && dark < 0.4 && n[BUTTERFLY] < 8 && Math.random() < dt * 1.2) {
      for (let k = 0; k < 6; k++) {
        const i = this.someTile(sim);
        if (i < 0 || w.tiles[i] !== T.GRASS || biomeAt(w, i) !== MEADOW) continue;
        this.add(BUTTERFLY, (i % w.w) * TILE + between(1, 7), Math.floor(i / w.w) * TILE + between(0, 4), 0, 0, between(8, 14), cid(pick(WINGS)), 0, 1, Math.random() * 6);
        break;
      }
    }
    // Fireflies over the swamps, and anywhere green when the sky is dark
    if (z >= 1.5 && n[FIREFLY] < 36 && Math.random() < dt * 4) {
      for (let k = 0; k < 4; k++) {
        const i = this.someTile(sim);
        if (i < 0) continue;
        const t = w.tiles[i];
        if (t !== T.GRASS && t !== T.FOREST) continue;
        if (dark < 0.35 && biomeAt(w, i) !== SWAMP) continue;
        this.add(FIREFLY, (i % w.w) * TILE + between(0, 8), Math.floor(i / w.w) * TILE + between(-2, 6), 0, 0, between(4, 8), cid('#fbff86'), 0, 1, Math.random() * 6);
        break;
      }
    }
    // Leaves falling from the woods, carried by the wind
    if (z >= 1.5 && n[LEAF] < 50 && Math.random() < dt * 10) {
      for (let k = 0; k < 3; k++) {
        const i = this.someTile(sim);
        if (i < 0 || w.tiles[i] !== T.FOREST) continue;
        this.add(LEAF, (i % w.w) * TILE + between(1, 7), Math.floor(i / w.w) * TILE + between(0, 3), windX * 4, between(4, 8), between(2.5, 4.5), cid(pick(LEAVES)), 0, 1, Math.random() * 6);
        break;
      }
    }
    // The wake behind ships under way
    if (z >= 1)
      for (const s of sim.ships) {
        if (!s.path || !s.path.length || Math.random() > dt * 14) continue;
        const sx = s.x * TILE + 4 - s.facing * 7;
        const sy = s.y * TILE + 6 + between(-1, 1);
        this.add(DOT, sx, sy, -s.facing * between(2, 6), between(-1, 1), between(0.8, 1.3), cid(Math.random() < 0.7 ? '#ffffff' : '#8fd3ff'), 0, 1, 1);
      }
    // Dust at the feet of walkers, close up
    if (z >= 2)
      for (const h of sim.humans) {
        if (!h.moving || h.aboard !== undefined || Math.random() > dt * 3) continue;
        const px = h.x * TILE;
        const py = h.y * TILE + 3;
        if (!this.onScreen(px, py, 0)) continue;
        const t = w.get(Math.floor(h.x), Math.floor(h.y));
        if (t === T.DEEP || t === T.SHALLOW || t === T.FOREST) continue;
        this.add(DOT, px + between(-1, 1), py, between(-4, 4), between(-5, -2), 0.5, cid(t === T.SAND ? '#ede19e' : t === T.FIELD ? '#a08662' : '#c7dcd0'), 0, 1, 2);
      }
    // Gold sparkles where the wave of a new age passes
    for (const r of this.rings) {
      const rad = (this.now - r.t) * r.speed;
      for (let k = 0; k < 4; k++) {
        const a = Math.random() * Math.PI * 2;
        this.add(DOT, r.x + Math.cos(a) * rad, r.y + Math.sin(a) * rad, 0, -8, 0.8, cid(pick(GOLD)));
      }
    }
  }

  /** How the screen sounds: sea, birds, hammering, market and battle by what is on it and how close. */
  private listen(sim: Sim, dark: number) {
    if (!this.sounds) return;
    const v = this.view;
    const w = sim.world;
    let water = 0;
    let land = 0;
    for (let k = 0; k < 24; k++) {
      const i = this.someTile(sim);
      if (i < 0) continue;
      if (w.tiles[i] <= T.SHALLOW) water++;
      else land++;
    }
    const seen = Math.max(1, water + land);
    const close = Math.min(1, Math.max(0, (v.zoom - 0.6) / 1.4));
    let sites = 0;
    let towns = 0;
    let villages = 0;
    for (const vg of sim.villages) {
      if (vg.ruin || !this.onScreen(vg.x * TILE, vg.y * TILE, 16)) continue;
      if (vg.site) sites++;
      if (vg.tier && vg.tier !== 'village') towns++;
      else villages++;
    }
    const amb: Ambience = {
      waves: (water / seen) * (0.35 + 0.65 * close),
      birds: (land / seen) * (0.3 + 0.7 * close) * (1 - dark),
      hammer: v.zoom >= 1.5 ? Math.min(1, sites * 0.5) * close : 0,
      market: v.zoom >= 1.5 ? Math.min(1, towns * 0.6 + villages * 0.2) * close : 0,
      battle: Math.min(1, this.clashes / 8),
    };
    this.clashes = 0;
    this.sounds.ambience(amb);
  }

  /* ---- drawing ------------------------------------------------------------------------ */

  /** All particles and beams (world transform). */
  draw(ctx: CanvasRenderingContext2D) {
    this.drawBeams(ctx);
    const { x, y, age, life, kind, size, col } = this;
    for (let i = 0; i < this.count; i++) {
      const k = kind[i];
      const a = age[i];
      const left = life[i] - a;
      let alpha = Math.min(1, left / (life[i] * 0.35 + 0.001));
      if (AMBIENT.has(k)) alpha = Math.min(alpha, a / 0.6, left / 0.6);
      if (alpha <= 0.02) continue;
      const px = Math.round(x[i]);
      const py = Math.round(y[i]);
      ctx.fillStyle = colors[col[i]];
      switch (k) {
        case BIRD: {
          // A little "v" that flaps: wings up, then level
          ctx.globalAlpha = alpha;
          if (Math.floor(a * 6 + this.a1[i]) % 2) {
            ctx.fillRect(px - 2, py - 1, 1, 1);
            ctx.fillRect(px + 2, py - 1, 1, 1);
            ctx.fillRect(px - 1, py, 3, 1);
          } else {
            ctx.fillRect(px - 2, py, 5, 1);
            ctx.fillRect(px, py + 1, 1, 1);
          }
          break;
        }
        case GULL: {
          // Its shadow on the water below, then the gull
          ctx.fillStyle = colors[cid('#2e222f')];
          ctx.globalAlpha = alpha * 0.25;
          ctx.fillRect(px - 1, py + 8, 3, 1);
          const s = Math.floor(a * 4 + this.a3[i]) % 2 ? GULL_UP : GULL_FLAT;
          const slot = this.atlas.sprite(s.rows, s.colors, false, undefined, true);
          ctx.globalAlpha = alpha;
          ctx.drawImage(this.atlas.canvas, slot.x, slot.y, slot.w, slot.h, px - 2, py - 1, slot.w, slot.h);
          break;
        }
        case BUTTERFLY: {
          ctx.globalAlpha = alpha;
          if (Math.floor(a * 10 + this.a1[i]) % 2) {
            ctx.fillRect(px - 1, py, 1, 1);
            ctx.fillRect(px + 1, py, 1, 1);
          } else ctx.fillRect(px, py - 1, 1, 1);
          ctx.fillStyle = colors[cid('#3e3546')];
          ctx.fillRect(px, py, 1, 1);
          break;
        }
        case FIREFLY: {
          const glow = alpha * (0.5 + 0.5 * Math.sin(a * 4 + this.a1[i]));
          ctx.globalAlpha = glow * 0.25;
          ctx.fillRect(px - 1, py - 1, 3, 3);
          ctx.globalAlpha = glow;
          ctx.fillRect(px, py, 1, 1);
          break;
        }
        case LEAF:
          ctx.globalAlpha = alpha;
          if (Math.floor(a * 5 + this.a1[i]) % 2) ctx.fillRect(px, py, 2, 1);
          else ctx.fillRect(px, py, 1, 1);
          break;
        case PLANK:
          ctx.globalAlpha = alpha;
          if (Math.floor(a * 9) % 2) ctx.fillRect(px - 1, py, 3, 1);
          else ctx.fillRect(px, py - 1, 1, 3);
          break;
        case HEART:
        case BULB:
        case GHOST: {
          const s = SPRITES[k];
          const slot = this.atlas.sprite(s.rows, s.colors, false, undefined, true);
          ctx.globalAlpha = alpha * (k === GHOST ? 0.75 : 1);
          ctx.drawImage(this.atlas.canvas, slot.x, slot.y, slot.w, slot.h, px - (slot.w >> 1), py - slot.h, slot.w, slot.h);
          break;
        }
        default: {
          ctx.globalAlpha = alpha;
          const sz = size[i];
          ctx.fillRect(px, py, sz, sz);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Beams of light from above at a crowning: a bright core in a wider glow, a pool of light at the foot. */
  private drawBeams(ctx: CanvasRenderingContext2D) {
    if (!this.beams.length) return;
    const top = this.view.y0;
    for (const b of this.beams) {
      const t = (this.now - b.t) / BEAM_TIME;
      const alpha = t < 0.12 ? t / 0.12 : 1 - (t - 0.12) / 0.88;
      if (alpha <= 0) continue;
      const h = b.y - top;
      if (h <= 0) continue;
      ctx.fillStyle = colors[cid('#fbff86')];
      ctx.globalAlpha = alpha * 0.22;
      ctx.fillRect(b.x - 5, top, 11, h);
      ctx.globalAlpha = alpha * 0.35;
      ctx.fillRect(b.x - 3, top, 7, h);
      ctx.fillStyle = colors[cid('#ffffff')];
      ctx.globalAlpha = alpha * 0.6;
      ctx.fillRect(b.x - 1, top, 3, h);
      ctx.fillStyle = colors[cid('#fbff86')];
      ctx.globalAlpha = alpha * 0.4;
      ctx.fillRect(b.x - 8, b.y - 1, 17, 3);
      ctx.fillRect(b.x - 6, b.y - 2, 13, 5);
    }
    ctx.globalAlpha = 1;
  }

  /** The wave of light of a new age: a ring of blocks going out over the whole map (only the part on screen is drawn). */
  drawRings(ctx: CanvasRenderingContext2D) {
    if (!this.rings.length) return;
    const v = this.view;
    const blk = Math.max(2, Math.round(3 / v.zoom));
    for (let r = this.rings.length - 1; r >= 0; r--) {
      const ring = this.rings[r];
      const rad = (this.now - ring.t) * ring.speed;
      if (rad > ring.reach) {
        this.rings.splice(r, 1);
        continue;
      }
      const fade = 1 - (rad / ring.reach) * 0.6;
      // A bright front with a glow trailing behind it
      const bands: [number, string, number][] = [
        [rad, '#ffffff', 0.7],
        [rad - blk, '#fbff86', 0.55],
        [rad - blk * 3, '#fbff86', 0.35],
        [rad - blk * 6, '#fbff86', 0.2],
        [rad - blk * 10, '#f9c22b', 0.1],
      ];
      for (const [br, color, a] of bands) {
        if (br <= 0) continue;
        // Skip a ring that does not touch the screen
        const nx = Math.max(v.x0, Math.min(ring.x, v.x1));
        const ny = Math.max(v.y0, Math.min(ring.y, v.y1));
        if (Math.hypot(nx - ring.x, ny - ring.y) > br + blk) continue;
        const far = Math.max(Math.hypot(v.x0 - ring.x, v.y0 - ring.y), Math.hypot(v.x1 - ring.x, v.y0 - ring.y), Math.hypot(v.x0 - ring.x, v.y1 - ring.y), Math.hypot(v.x1 - ring.x, v.y1 - ring.y));
        if (far < br - blk) continue;
        ctx.fillStyle = colors[cid(color)];
        ctx.globalAlpha = a * fade;
        // Only the angles that can reach the screen: all round when the centre is on it, else between its corners
        let from = 0;
        let span = Math.PI * 2;
        if (ring.x < v.x0 || ring.x > v.x1 || ring.y < v.y0 || ring.y > v.y1) {
          const base = Math.atan2((v.y0 + v.y1) / 2 - ring.y, (v.x0 + v.x1) / 2 - ring.x);
          let lo = 0;
          let hi = 0;
          for (const [cx, cy] of [
            [v.x0, v.y0],
            [v.x1, v.y0],
            [v.x0, v.y1],
            [v.x1, v.y1],
          ]) {
            let d = Math.atan2(cy - ring.y, cx - ring.x) - base;
            while (d > Math.PI) d -= Math.PI * 2;
            while (d < -Math.PI) d += Math.PI * 2;
            lo = Math.min(lo, d);
            hi = Math.max(hi, d);
          }
          from = base + lo - 0.02;
          span = hi - lo + 0.04;
        }
        const steps = Math.ceil((span * br) / blk);
        for (let s = 0; s <= steps; s++) {
          const ang = from + (s / steps) * span;
          const px = Math.round((ring.x + Math.cos(ang) * br) / blk) * blk;
          const py = Math.round((ring.y + Math.sin(ang) * br) / blk) * blk;
          if (px < v.x0 - blk || px > v.x1 || py < v.y0 - blk || py > v.y1) continue;
          ctx.fillRect(px, py, blk, blk);
        }
      }
    }
    ctx.globalAlpha = 1;
  }
}
