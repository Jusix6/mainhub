/**
 * The story of a world on screen (Update 4, phase F):
 *
 * - The title card when a new world starts: its name, the myth and the
 *   prophecy, while the camera flies in from the open sea, over the island,
 *   past the camps of the peoples (and ruins or the landing beach), and
 *   back to the whole island. A click or Enter begins the game.
 * - The Saga tab in the World window: name, shape and start, myth,
 *   prophecy, the peoples' characters, relics and the exiles' ship, and a
 *   choice of start for the next new world.
 */
import type { People } from './agents';
import type { Camera } from './camera';
import { NATURE_KEYS, type IslandShape, type Saga, type StartKind } from './saga';
import type { Sim } from './sim';
import { TILE, type World } from './world';

export interface SagaStrings {
  title: string;
  kicker: string;
  myth: string;
  prophecy: string;
  fulfilled: string;
  waiting: string;
  begin: string;
  beginHint: string;
  shapes: Record<IslandShape, string>;
  starts: Record<StartKind, string>;
  startInfo: Record<StartKind, string>;
  natures: Record<(typeof NATURE_KEYS)[number], [string, string]>;
  characters: string;
  faith: string;
  relics: string;
  relicFound: string;
  relicHidden: string;
  ship: string;
  legacy: string;
  none: string;
}

/** One stop of the flight: where (world px) and how close. */
interface Shot {
  x: number;
  y: number;
  zoom: number;
}

/** Seconds from one stop to the next. */
const LEG = 5.5;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const smooth = (t: number) => t * t * (3 - 2 * t);

/** The whole island in view (on a big world the main island). */
export function islandShot(world: World, cam: Camera): Shot {
  // All islands known from the start (twin lands, an archipelago), the main one when that is all
  const known = world.islands.filter((is) => is.found).map((is) => is.frame ?? is);
  if (!known.length) return { x: (world.w * TILE) / 2, y: (world.h * TILE) / 2, zoom: Math.max(cam.min, cam.fitZoom() * 1.3) };
  const x0 = Math.min(...known.map((f) => f.x - f.rx * 1.15));
  const x1 = Math.max(...known.map((f) => f.x + f.rx * 1.15));
  const y0 = Math.min(...known.map((f) => f.y - f.ry * 1.2));
  const y1 = Math.max(...known.map((f) => f.y + f.ry * 1.2));
  const zoom = Math.min(cam.vw / ((x1 - x0) * TILE), cam.vh / ((y1 - y0) * TILE));
  return { x: ((x0 + x1) / 2) * TILE, y: ((y0 + y1) / 2) * TILE, zoom: Math.min(cam.max, Math.max(cam.min, zoom)) };
}

export class TitleCard {
  active = false;
  private t = 0;
  private path: Shot[] = [];
  private saga: Saga | null = null;

  constructor(
    private readonly el: HTMLElement,
    private readonly S: SagaStrings,
    private readonly peoples: Record<string, string>,
    private readonly cam: Camera,
    private readonly onDone: () => void,
  ) {
    el.addEventListener('click', () => this.close());
  }

  /** Enter, Space or Escape end the card (true if it took the key). */
  key(e: KeyboardEvent) {
    if (!this.active || !['Enter', ' ', 'Escape'].includes(e.key)) return false;
    e.preventDefault();
    this.close();
    return true;
  }

  show(sim: Sim, world: World) {
    const saga = sim.saga;
    if (!saga) return;
    this.saga = saga;
    const S = this.S;
    this.el.innerHTML = `
      <div class="ti__saga-shade"></div>
      <div class="ti__saga-card">
        <p class="ti__saga-kicker">${esc(S.starts[saga.start])} · ${esc(S.shapes[saga.shape])}</p>
        <h2 class="ti__saga-name">${esc(saga.name)}</h2>
        <p class="ti__saga-myth">${esc(saga.myth)}</p>
        <p class="ti__saga-label">${esc(S.prophecy)}</p>
        <p class="ti__saga-prophecy">«${esc(saga.prophecy.text)}»</p>
        <p class="ti__saga-begin"><span>▶ ${esc(S.begin)}</span> <small>${esc(S.beginHint)}</small></p>
      </div>`;
    this.path = this.flight(sim, world);
    this.t = 0;
    this.active = true;
    this.el.hidden = false;
    this.el.classList.remove('is-leaving');
    this.el.closest('.ti')?.classList.add('is-saga');
    this.apply();
  }

  close() {
    if (!this.active) return;
    this.active = false;
    if (this.saga) this.saga.told = true;
    this.el.classList.add('is-leaving');
    this.el.closest('.ti')?.classList.remove('is-saga');
    window.setTimeout(() => {
      if (!this.active) this.el.hidden = true;
    }, 450);
    this.onDone();
  }

  /** Each frame while it is shown: the camera moves on. */
  update(dt: number) {
    if (!this.active) return;
    this.t += Math.min(dt, 0.1);
    this.apply();
  }

  private apply() {
    const p = this.path;
    if (!p.length) return;
    const leg = this.t / LEG;
    const i = Math.min(p.length - 1, Math.floor(leg));
    let x: number;
    let y: number;
    let zoom: number;
    if (i >= p.length - 1) {
      // At the end the camera drifts slowly over the island
      const last = p[p.length - 1];
      const d = this.t - (p.length - 1) * LEG;
      x = last.x + Math.sin(d * 0.12) * 40;
      y = last.y + Math.sin(d * 0.08) * 18;
      zoom = last.zoom * (1 + Math.sin(d * 0.1) * 0.04);
    } else {
      const a = p[i];
      const b = p[i + 1];
      const k = smooth(leg - i);
      x = a.x + (b.x - a.x) * k;
      y = a.y + (b.y - a.y) * k;
      // Zoom in steps that feel even (in and out the same)
      zoom = Math.exp(Math.log(a.zoom) + (Math.log(b.zoom) - Math.log(a.zoom)) * k);
    }
    this.cam.x = x;
    this.cam.y = y;
    this.cam.zoom = Math.min(this.cam.max, Math.max(this.cam.min, zoom));
    this.cam.clamp();
  }

  /** From the open sea onto the island, past each people, and back over all of it. */
  private flight(sim: Sim, world: World): Shot[] {
    const cam = this.cam;
    const island = islandShot(world, cam);
    const shots: Shot[] = [{ x: island.x, y: island.y, zoom: Math.max(cam.min, island.zoom * 0.45) }, island];
    const close = Math.min(cam.max, Math.max(island.zoom * 2.2, 2.4));
    const saga = sim.saga!;
    for (const p of saga.peoples) {
      const ours = sim.humans.filter((h) => h.people === p && !h.dead);
      if (!ours.length) continue;
      const x = ours.reduce((s, h) => s + h.x, 0) / ours.length;
      const y = ours.reduce((s, h) => s + h.y, 0) / ours.length;
      shots.push({ x: x * TILE, y: y * TILE, zoom: close });
    }
    for (const r of saga.relics ?? []) shots.push({ x: (r.x + 0.5) * TILE, y: (r.y + 0.5) * TILE, zoom: close });
    const arr = saga.arrival;
    if (arr && !arr.done) shots.push({ x: arr.x1 * TILE, y: arr.y1 * TILE, zoom: close * 0.7 });
    // Not more than five stops on the way, then the whole island again
    const stops = shots.slice(2, 7);
    return [...shots.slice(0, 2), ...stops, { ...island, zoom: island.zoom * 1.05 }];
  }

  /* ---- the Saga tab ----------------------------------------------------------------- */

  /** What the Saga tab shows (a key so it is only redrawn when something changed). */
  static key(sim: Sim) {
    const s = sim.saga;
    return s ? `${s.name}|${s.relics?.map((r) => r.found ?? '').join(',')}|${s.arrival?.done}|${s.prophecy.fulfilled ?? ''}` : 'none';
  }

  static panel(sim: Sim, S: SagaStrings, peoples: Record<string, string>): string {
    const saga = sim.saga;
    if (!saga) return `<p class="ti__note">${esc(S.none)}</p>`;
    const bar = (v: number) => `<span class="ti__nat-bar"><i style="left:${Math.round(((v + 1) / 2) * 100)}%"></i></span>`;
    // The peoples of the start first, then whoever else lives here
    const living = new Set(sim.humans.filter((h) => !h.dead).map((h) => h.people));
    const shown: People[] = [...saga.peoples, ...([...living] as People[]).filter((p) => !saga.peoples.includes(p))];
    const natures = shown
      .map((p) => {
        const n = saga.natures[p];
        if (!n) return '';
        const rows = NATURE_KEYS.map((k) => `<span class="ti__nat-lo">${esc(S.natures[k][0])}</span>${bar(n[k])}<span class="ti__nat-hi">${esc(S.natures[k][1])}</span>`).join('');
        return `<li class="ti__nat"><b class="ti__nat-name" data-people="${p}">${esc(peoples[p] ?? p)}</b><div class="ti__nat-grid">${rows}</div></li>`;
      })
      .join('');
    const relics = saga.relics?.length
      ? `<h4 class="ti__saga-h">${esc(S.relics.replace('{l}', saga.lost ?? ''))}</h4><ul class="ti__saga-relics">${saga.relics
          .map((r) => `<li>${esc(r.name.charAt(0).toUpperCase() + r.name.slice(1))}: ${esc(r.found !== undefined ? S.relicFound.replace('{y}', String(r.found)) : S.relicHidden)}</li>`)
          .join('')}</ul>`
      : '';
    const ship = saga.arrival && !saga.arrival.done ? `<p class="ti__note">⛵ ${esc(S.ship.replace('{p}', peoples[saga.arrival.people] ?? ''))}</p>` : '';
    const p = saga.prophecy;
    return `
      <h3 class="ti__saga-tname">${esc(saga.name)}</h3>
      <p class="ti__saga-tkicker">${esc(S.starts[saga.start])} · ${esc(S.shapes[saga.shape])}</p>
      ${saga.legacy ? `<p class="ti__note">${esc(S.legacy)}</p>` : `<p class="ti__note">${esc(S.startInfo[saga.start])}</p>`}
      <h4 class="ti__saga-h">📖 ${esc(S.myth)}</h4>
      <p class="ti__saga-tmyth">${esc(saga.myth)}</p>
      <p class="ti__note">${esc(S.faith.replace('{f}', saga.faith))}</p>
      <h4 class="ti__saga-h">🔮 ${esc(S.prophecy)}</h4>
      <p class="ti__saga-tmyth">«${esc(p.text)}»</p>
      <p class="ti__note">${esc(p.fulfilled !== undefined ? S.fulfilled.replace('{y}', String(p.fulfilled)) : S.waiting)}</p>
      ${ship}${relics}
      <h4 class="ti__saga-h">🧭 ${esc(S.characters)}</h4>
      <ul class="ti__nat-list">${natures}</ul>`;
  }
}
