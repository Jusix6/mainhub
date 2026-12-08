/**
 * The six start situations (Update 4, phase F): who starts where, and the
 * two that keep playing after the start.
 *
 * - Two Rivals: two peoples of the same size close together, already wary.
 * - The Empire: one strong people and three small tribes.
 * - Islands Apart: each people on its own island; they meet only by boat.
 * - The Exiles: one people at home; the other arrives by ship a year later
 *   on its coast (drawn by the renderer, here only when and where).
 * - The Old Ruins: two ruined places of a vanished people with a relic each;
 *   whoever walks in first finds it, and their people learns something.
 * - Scarce Paradise: few berries, a few patches of rich soil, food grows slower.
 */
import { YEAR, WANDERER, type Human, type People } from './agents';
import { gift } from './inventions';
import { randFor, type Rand } from './rng';
import { relicName, type Saga } from './saga';
import type { Sim } from './sim';
import { refOf } from './social';
import { newVillage } from './villages';
import { pairKey } from './war';
import { T } from './world';

type Spot = { x: number; y: number };
const dist = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);

/** Food grows this much slower in a scarce paradise. */
export const SCARCE_FOOD = 0.65;

const RUIN_NAMES = ['{L} Hold', 'Halls of the {L}', 'Fallen {L}', "The {L}'s Rest", 'Old Gate of the {L}', 'Last Hearth of the {L}'];

/**
 * Puts the peoples of the saga on the island. `grass` are grass tiles on the
 * main island (shuffled by the seed), `far` grass on the other islands.
 */
export function placeStart(sim: Sim, saga: Saga, rand: Rand, grass: Spot[], far: Spot[]) {
  const w = sim.world;
  const [first, second] = saga.peoples;
  const camp = (people: People, at: Spot, n: number, children = 0) => {
    for (let k = 0; k < n + children; k++) {
      const spot = sim.freeNear(at.x, at.y, 3, rand);
      if (spot) sim.addHuman(spot.x, spot.y, people, k % 2 === 1, k < n ? 18 + rand() * 14 : 4 + rand() * 8);
    }
  };
  /** The spot of `list` farthest from all of `from`. */
  const farthest = (list: Spot[], from: Spot[]) => {
    let best = list[0];
    let score = -1;
    for (const s of list) {
      const d = Math.min(...from.map((f) => dist(f, s)));
      if (d > score) {
        score = d;
        best = s;
      }
    }
    return best;
  };
  const a = grass[0];
  switch (saga.start) {
    case 'rivals': {
      // Close neighbours: 18 to 30 tiles apart, and no friends from the start
      const near = grass.filter((g) => dist(g, a) >= 18 && dist(g, a) <= 30);
      const b = near.length ? near[0] : farthest(grass, [a]);
      camp(first, a, 5);
      camp(second, b, 5);
      sim.mood.set(pairKey(first, second), -30);
      break;
    }
    case 'empire': {
      // One strong people with children, three small tribes far from it and from each other
      camp(first, a, 10, 4);
      const taken = [a];
      for (const p of saga.peoples.slice(1)) {
        const at = farthest(grass, taken);
        taken.push(at);
        camp(p, at, 3);
      }
      break;
    }
    case 'apart': {
      // The second people on the biggest other island (if there is none: as far away as possible)
      camp(first, a, 5);
      const lands = new Map<number, Spot[]>();
      for (const s of far) {
        const id = w.landAt(s.x, s.y);
        lands.set(id, [...(lands.get(id) ?? []), s]);
      }
      const home = [...lands.values()].sort((x, y) => y.length - x.length)[0];
      if (home && home.length >= 10) {
        const mid = home.reduce((m, s) => ({ x: m.x + s.x / home.length, y: m.y + s.y / home.length }), { x: 0, y: 0 });
        camp(second, home.sort((x, y) => dist(x, mid) - dist(y, mid))[0], 5);
      } else camp(second, farthest(grass, [a]), 5);
      break;
    }
    case 'exiles': {
      // The home people now; the exiles' ship comes in a year and a half later, onto their coast
      camp(first, a, 6);
      if (!sendShip(sim, second, a, 1.5, false, rand)) camp(second, farthest(grass, [a]), 5);
      break;
    }
    case 'ruins': {
      const b = farthest(grass, [a]);
      camp(first, a, 4);
      camp(second, b, 4);
      oldRuins(sim, saga, grass, [a, b]);
      break;
    }
    case 'scarce': {
      const b = farthest(grass, [a]);
      camp(first, a, 4);
      camp(second, b, 4);
      break;
    }
  }
}

/**
 * A ship of `people` sails in from the open sea to a beach 16–40 tiles from
 * `near`, starting in `years`: the exiles, or a strange ship the narrator
 * sends (phase G, `twist`). False if there is no beach.
 */
export function sendShip(sim: Sim, people: People, near: Spot, years: number, twist: boolean, rand: Rand = sim.rand): boolean {
  const saga = sim.saga;
  const shore = beachNear(sim, near, 16, 40, rand);
  if (!saga || !shore) return false;
  const from = seaward(sim, shore);
  const t0 = sim.time + years * YEAR;
  saga.arrival = { people, x0: from.x, y0: from.y, x1: shore.x, y1: shore.y, t0, t1: t0 + 30, n: 7, ...(twist ? { twist } : {}) };
  return true;
}

/** A sand tile by the sea, between `min` and `max` tiles from `from`. */
function beachNear(sim: Sim, from: Spot, min: number, max: number, rand: Rand): Spot | null {
  const w = sim.world;
  const options: Spot[] = [];
  for (let k = 0; k < 6000 && options.length < 40; k++) {
    const x = Math.round(from.x + (rand() * 2 - 1) * max);
    const y = Math.round(from.y + (rand() * 2 - 1) * max);
    const d = dist(from, { x, y });
    if (d < min || d > max || w.get(x, y) !== T.SAND || !w.sameLand(x, y, from.x, from.y)) continue;
    if (![-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => w.get(x + dx, y + dy) === T.DEEP || w.get(x + dx, y + dy) === T.SHALLOW))) continue;
    options.push({ x, y });
  }
  return options[0] ?? null;
}

/** A spot out at sea, straight out from the coast (where the ship comes from). */
function seaward(sim: Sim, shore: Spot): Spot {
  const w = sim.world;
  // Straight out the way with the longest open water (so the ship sails in over water only)
  let best = { x: shore.x, y: shore.y };
  let most = -1;
  for (let k = 0; k < 24; k++) {
    const ang = (k / 24) * Math.PI * 2;
    let reach = 0;
    for (let s = 1; s <= 30; s++) {
      const t = w.get(Math.round(shore.x + Math.cos(ang) * s), Math.round(shore.y + Math.sin(ang) * s));
      if (t !== T.DEEP && t !== T.SHALLOW) {
        if (s <= 2) continue;
        break;
      }
      reach = s;
    }
    if (reach > most) {
      most = reach;
      best = { x: shore.x + Math.cos(ang) * reach, y: shore.y + Math.sin(ang) * reach };
    }
  }
  return { x: Math.max(2, Math.min(w.w - 3, best.x)), y: Math.max(2, Math.min(w.h - 3, best.y)) };
}

/** Two ruined places of the vanished people, each with a relic in it. */
function oldRuins(sim: Sim, saga: Saga, grass: Spot[], camps: Spot[]) {
  const w = sim.world;
  const rand = randFor(w.seed, 'ruins');
  const lost = saga.lost ?? 'Old Ones';
  saga.relics = [];
  // Not in a camp, but near enough that someone walks in within a few years
  const spots = grass.filter((g) => camps.every((c) => dist(c, g) > 10) && camps.some((c) => dist(c, g) < 34));
  const used: Spot[] = [];
  const form = Math.floor(rand() * RUIN_NAMES.length);
  for (const at of spots) {
    if (used.length >= 2) break;
    if (used.some((u) => dist(u, at) < 18)) continue;
    used.push(at);
    const v = newVillage(sim, WANDERER, at.x, at.y);
    const name = RUIN_NAMES[(form + used.length - 1) % RUIN_NAMES.length].replace('{L}', lost);
    v.name = sim.villages.some((o) => o !== v && o.name === name) ? `${name} II` : name;
    v.ruin = true;
    v.founded = 0;
    for (let k = 0; k < 40 && v.houses.length < 5 + Math.floor(rand() * 3); k++) {
      const x = at.x + Math.round((rand() * 2 - 1) * 4);
      const y = at.y + Math.round((rand() * 2 - 1) * 3);
      if ((x === at.x && y === at.y) || !w.isLand(w.get(x, y)) || w.get(x, y) === T.MOUNTAIN || v.houses.some((h) => h.x === x && h.y === y)) continue;
      v.houses.push({ x, y, level: rand() < 0.5 ? 1 : 2, owners: [] });
    }
    saga.relics.push({
      x: at.x,
      y: at.y,
      name: relicName(
        rand,
        lost,
        saga.relics.map((r) => r.name),
      ),
    });
    sim.chronicle.add({ year: sim.year, kind: 'oldRuins', a: { id: 0, name: lost, people: WANDERER }, u: lost, v: v.name, x: at.x, y: at.y });
  }
}

/** Once a second: the exiles land, relics are found. */
export function sagaTick(sim: Sim) {
  const saga = sim.saga;
  if (!saga) return;
  const arr = saga.arrival;
  if (arr && !arr.done && sim.time >= arr.t1) {
    arr.done = true;
    const landed: Human[] = [];
    for (let k = 0; k < arr.n; k++) {
      const spot = sim.freeNear(arr.x1, arr.y1, 2, sim.rand);
      if (spot) landed.push(sim.addHuman(spot.x, spot.y, arr.people, k % 2 === 1, k < arr.n - 2 ? 18 + sim.rand() * 14 : 5 + sim.rand() * 6));
    }
    // What is left of their boat stays on the beach for a while
    sim.wrecks.push({ x: arr.x1, y: arr.y1, until: sim.time + 4 * YEAR, people: arr.people });
    const near = sim.villages.filter((v) => !v.ruin).sort((a, b) => Math.hypot(a.x - arr.x1, a.y - arr.y1) - Math.hypot(b.x - arr.x1, b.y - arr.y1))[0];
    if (landed.length) sim.chronicle.add({ year: sim.year, kind: arr.twist ? 'foreignShip' : 'exiles', a: refOf(landed[0]), p: arr.people, v: near?.name, x: arr.x1, y: arr.y1 });
  }
  for (const r of saga.relics ?? []) {
    if (r.found) continue;
    const h = sim.humans.find((o) => !o.dead && Math.abs(o.x - r.x - 0.5) < 2.5 && Math.abs(o.y - r.y - 0.5) < 2.5);
    if (!h) continue;
    r.found = sim.year;
    const ruin = sim.villages.find((v) => v.ruin && v.x === r.x && v.y === r.y);
    sim.chronicle.add({ year: sim.year, kind: 'relic', a: refOf(h), u: r.name, v: ruin?.name ?? saga.lost, p: h.people, x: r.x, y: r.y });
    // What they learn from it comes as its own line (the invention)
    gift(sim, h.people);
  }
}
