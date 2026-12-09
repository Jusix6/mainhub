/**
 * Update 5, phase D: from wolf to dog.
 *
 * - Wolves live 10–15 years in packs of 3–6 (`pack`) and have pups. Under
 *   `protectedBelow` wolves on the map they attack nobody and nobody hunts
 *   them (people only ever fight a wolf that attacked).
 * - Tameness 0…100 (`tame`): every place of six or more has a scrap heap at
 *   its edge (`v.dump`); a wolf that eats there gets a little tamer. Kind and
 *   friendly people sometimes feed a wolf close by (a big step), a wolf
 *   whisperer makes all of it much faster. Pups inherit the tameness of their
 *   parents plus a bonus, so each generation near people is tamer.
 * - At 100 a wolf becomes a dog of the nearest place (with a name and a fur
 *   colour) when it has room for one more; the place's first dog goes into
 *   the chronicle. Far from people wolves slowly turn wild again, and when
 *   hardly any wild ones are left a new pack comes out of the deep forest.
 * - Dogs have pups in their place (a few per head of people). The place gives
 *   them work (`assignDogs`): herding dogs at the pens first (wolves leave a
 *   guarded pen alone, pens.ts `guarded`), then hunting dogs that run with a
 *   hunter (the hunt goes twice as fast, ai.ts), war dogs from the iron age
 *   while the place is at war, and the rest are pets of a family (good for
 *   their mood; they mourn a pet that dies).
 * - The god gift «Tame» (Disasters window) turns a wolf into a dog at once.
 */
import { ageOf, goTo, hasPower, MAX_HP, stage, tileOf, type Animal, type DogRole, type Human } from './agents';
import { setTask, task, wander } from './animals';
import { BALANCE } from './balance';
import { ageIndex } from './inventions';
import { pensOf } from './pens';
import { livingRadius } from './roads';
import { CAPS, type Sim } from './sim';
import { story, think } from './social';
import { freeSpot, type Village } from './villages';
import { atWar, isEnemy, isWarrior } from './war';
import { T } from './world';

const D = BALANCE.dogs;

export const DOG_NAMES = ['Bram', 'Fenn', 'Pip', 'Rook', 'Moss', 'Juno', 'Odo', 'Tess', 'Bodo', 'Kit', 'Nell', 'Rusty', 'Skye', 'Toby', 'Wren', 'Ash', 'Barley', 'Biscuit', 'Clover', 'Dusty', 'Ember', 'Finn', 'Hazel', 'Lupo', 'Mabel', 'Nutmeg', 'Pepper', 'Rolo', 'Sable', 'Tuck', 'Bran', 'Fable', 'Gus', 'Ivy', 'Kona', 'Loki', 'Milo', 'Otis', 'Pippa', 'Scout'];

/** Fur colours of dogs, from the game's palette: body and the darker legs. */
export const FURS: readonly { f: string; d: string }[] = [
  { f: '#9e4539', d: '#6e2727' },
  { f: '#cd683d', d: '#9e4539' },
  { f: '#e6904e', d: '#cd683d' },
  { f: '#fbb954', d: '#cd683d' },
  { f: '#ffffff', d: '#ab947a' },
  { f: '#3e3546', d: '#2e222f' },
  { f: '#966c6c', d: '#625565' },
  { f: '#ab947a', d: '#694f62' },
];

const tameOf = (a: Animal) => a.tame ?? 0;
export const wolvesProtected = (sim: Sim) => sim.count('wolf') < D.protectedBelow;
const placeById = (sim: Sim, id: number | undefined) => (id === undefined ? undefined : sim.villages.find((v) => v.id === id && !v.ruin && !v.merged));

/** A pack of wolves around a random spot (a new island). */
export function placePack(sim: Sim, spots: { x: number; y: number }[], n: number, rand: () => number, maxAge = 6) {
  if (!spots.length) return;
  const at = spots[Math.floor(rand() * spots.length)];
  let pack: number | undefined;
  for (let k = 0; k < n; k++) {
    const s = sim.freeNear(at.x, at.y, 3, rand) ?? at;
    const w = sim.addAnimal('wolf', s.x, s.y, 1 + rand() * (maxAge - 1));
    pack ??= w.id;
    w.pack = pack;
  }
}

/* ---- wolves ------------------------------------------------------------------------ */

/** A wolf whisperer close by (the editor's special power) makes taming much faster. */
const whisperer = (sim: Sim, a: Animal) => sim.nearest(a.x, a.y, 6, (o) => o.kind === 'human' && hasPower(o as Human, 'wolfWhisperer')) as Human | null;

function gain(sim: Sim, w: Animal, n: number) {
  w.tame = Math.min(100, tameOf(w) + n * (whisperer(sim, w) ? D.whisperer : 1));
}

/** Wolves no longer fear people from `calm` on. */
export const calmWolf = (w: Animal) => tameOf(w) >= D.calm;
/** Wolves leave herds alone from `peaceful` on. */
export const peacefulWolf = (w: Animal) => tameOf(w) >= D.peaceful;
/** …and people too; while there are only a few wolves none of them attacks anyone. */
export const harmless = (sim: Sim, w: Animal) => peacefulWolf(w) || wolvesProtected(sim);

/**
 * Taming chances for a wolf (animals.ts `thinkWolf` asks each think).
 * Returns true when the wolf is busy with it (walking to the scrap heap).
 */
export function tameWolf(w: Animal, sim: Sim): boolean {
  // A kind or friendly person close by throws it something; a whisperer always does
  const friend = whisperer(sim, w) ?? (sim.nearest(w.x, w.y, 3, (o) => o.kind === 'human' && !(o as Human).asleep && stage(o as Human, sim.time) !== 'child' && ((o as Human).traits.includes('kind') || (o as Human).traits.includes('friendly'))) as Human | null);
  if (friend && w.task?.kind !== 'hunt' && sim.rand() < (hasPower(friend, 'wolfWhisperer') ? 0.5 : D.feedChance)) {
    gain(sim, w, D.fed);
    w.hunger = Math.min(100, w.hunger + 20);
    think(friend, 'heart', 2, sim);
    sim.puff(w.x, w.y - 0.5, 3, ['#f04f78', '#ffffff']);
    const v = friend.village !== undefined ? placeById(sim, friend.village) : undefined;
    const last = friend.story.findLast((e) => e.kind === 'fedWolf');
    if (v && (!last || sim.year - last.year >= 5)) story(friend, sim, 'fedWolf', v.name);
  }
  if (tameOf(w) >= 100 && adopt(sim, w, 'tamed')) return true;
  // Far from people a wolf slowly turns wild again
  if (tameOf(w) > 0 && !nearestPlace(sim, w, D.wildAfter)) w.tame = Math.max(0, tameOf(w) - D.wildLoss);
  // Hungry: the scrap heap of a place close by
  if (w.hunger < 70 && w.task?.kind !== 'hunt') {
    const v = nearestHeap(sim, w);
    if (v?.dump) {
      if (w.task?.scrap === v.id) return true;
      setTask(w, task('wander', sim, v.dump.x, v.dump.y, { scrap: v.id, work: 2, until: sim.time + 25 }));
      goTo(w, sim.world, v.dump.x, v.dump.y);
      return true;
    }
  }
  return false;
}

/** The scrap heap close by; a starving wolf goes much further for it (that is how packs from the deep forest find people). */
function nearestHeap(sim: Sim, w: Animal): Village | undefined {
  let best: Village | undefined;
  let bestD: number = w.hunger < D.starving ? D.starvingRange : D.scrapRange;
  for (const v of sim.villages) {
    if (!v.dump || v.ruin || v.merged || v.food < 1) continue;
    const d = Math.hypot(v.dump.x - w.x, v.dump.y - w.y);
    if (d < bestD && sim.world.sameLand(v.dump.x, v.dump.y, w.x, w.y)) {
      best = v;
      bestD = d;
    }
  }
  return best;
}

/** Arrived at the scrap heap (animals.ts, end of the walk). */
export function eatScrap(w: Animal, sim: Sim, villageId: number) {
  const v = placeById(sim, villageId);
  if (!v?.dump || Math.hypot(v.dump.x + 0.5 - w.x, v.dump.y + 0.5 - w.y) > 3) return;
  w.hunger = Math.min(100, w.hunger + D.scrapFood);
  gain(sim, w, D.scrap);
}

/** Wolf pups: in the pack (a new one when it is full), with the parents' tameness and a bonus near people. */
export function wolfPup(w: Animal, sim: Sim) {
  // A tame wolf waiting for a place with room has no pups; tame ones have fewer
  if (ageOf(w, sim.time) < 2 || sim.count('wolf') >= CAPS.wolf || tameOf(w) >= 99 || (tameOf(w) >= D.calm && sim.rand() < 0.5)) return;
  const mate = sim.nearest(w.x, w.y, 6, (o) => o !== w && o.kind === 'wolf' && ageOf(o, sim.time) >= 2) as Animal | null;
  if (!mate) return;
  const t = tileOf(w);
  const spot = sim.freeNear(t.x, t.y, 1, sim.rand);
  if (!spot) return;
  const pup = sim.addAnimal('wolf', spot.x, spot.y, 0);
  const pack = w.pack ?? w.id;
  w.pack = pack;
  pup.pack = sim.animals.filter((o) => o.kind === 'wolf' && !o.dead && o.pack === pack).length > 6 ? pup.id : pack;
  const tame = (tameOf(w) + tameOf(mate)) / 2;
  pup.tame = Math.min(100, tame + (tame >= 20 ? D.pupBonus : 0));
  if (pup.tame >= 100) adopt(sim, pup, 'born');
}

/** A fully tame wolf becomes a dog of the place close by, if it has room for one more; else it stays a tame wolf for now. */
function adopt(sim: Sim, w: Animal, how: 'born' | 'tamed'): boolean {
  const v = nearestPlace(sim, w);
  if (!v || dogsOf(sim, v).length >= dogRoom(v)) {
    w.tame = 99;
    return false;
  }
  becomeDog(sim, w, v, how);
  return true;
}

/** How many dogs a place keeps: one per few people, at least a couple. */
const dogRoom = (v: Village) => Math.max(D.minDogs, Math.floor(v.members / D.perMembers));

/** Wolves keep together: back to the pack when it has gone too far. */
export function followPack(w: Animal, sim: Sim): boolean {
  if (w.pack === undefined) return false;
  const mate = sim.nearest(w.x, w.y, 30, (o) => o !== w && o.kind === 'wolf' && (o as Animal).pack === w.pack);
  if (!mate || Math.hypot(mate.x - w.x, mate.y - w.y) < 7) return false;
  const t = tileOf(mate);
  setTask(w, task('wander', sim, t.x, t.y, { work: 1, until: sim.time + 10 }));
  goTo(w, sim.world, t.x, t.y);
  return true;
}

function nearestPlace(sim: Sim, a: Animal, range = 40): Village | undefined {
  let best: Village | undefined;
  let bestD = range;
  for (const v of sim.villages) {
    if (v.ruin || v.merged || !sim.world.sameLand(v.x, v.y, a.x, a.y)) continue;
    const d = Math.hypot(v.x - a.x, v.y - a.y);
    if (d < bestD) {
      best = v;
      bestD = d;
    }
  }
  return best;
}

/** A wolf becomes a dog (of the place close by, or a stray until it finds one). */
export function becomeDog(sim: Sim, a: Animal, v: Village | undefined, how: 'born' | 'tamed' | 'gods') {
  a.kind = 'dog';
  a.pack = undefined;
  a.tame = 100;
  a.hunger = 100;
  a.maxHp = MAX_HP.dog;
  a.hp = Math.min(a.hp, a.maxHp);
  a.name = dogName(sim, v);
  a.fur = Math.floor(sim.rand() * FURS.length);
  a.village = v?.id;
  // An old wolf still has a few good years as a dog
  a.lifespan = Math.max(a.lifespan, ageOf(a, sim.time) + 3 + sim.rand() * 3);
  setTask(a, null);
  sim.puff(a.x, a.y - 0.5, 6, ['#f9c22b', '#ffffff', '#f04f78']);
  if (how === 'gods') {
    sim.chronicle.add({ year: sim.year, kind: 'godTame', a: { id: 0, name: a.name, people: v?.people ?? 'wanderer' }, v: v?.name, u: a.name, x: Math.floor(a.x), y: Math.floor(a.y) });
    if (v) v.firstDog ??= sim.year;
  } else if (v && v.firstDog === undefined) {
    v.firstDog = sim.year;
    sim.chronicle.add({ year: sim.year, kind: how === 'born' ? 'firstDog' : 'firstDogTamed', a: { id: 0, name: a.name, people: v.people }, v: v.name, u: a.name, x: Math.floor(a.x), y: Math.floor(a.y) });
  }
}

/** A name no other dog of the place has (if there is one left). */
function dogName(sim: Sim, v: Village | undefined): string {
  const taken = new Set(v ? dogsOf(sim, v).map((d) => d.name) : []);
  const free = DOG_NAMES.filter((n) => !taken.has(n));
  const list = free.length ? free : DOG_NAMES;
  return list[Math.floor(sim.rand() * list.length)];
}

/** The god gift «Tame»: the wolf closest to the click becomes a dog. Returns its name, or null without a wolf. */
export function tameAt(sim: Sim, x: number, y: number): string | null {
  const w = sim.nearest(x + 0.5, y + 0.5, 3, (o) => o.kind === 'wolf') as Animal | null;
  if (!w) return null;
  becomeDog(sim, w, nearestPlace(sim, w, 60), 'gods');
  return w.name ?? null;
}

/* ---- dogs ---------------------------------------------------------------------------- */

const dogsOf = (sim: Sim, v: Village) => sim.animals.filter((a) => a.kind === 'dog' && !a.dead && a.village === v.id);

/** A dog's think (animals.ts): its place, pups, and its job. */
export function thinkDog(a: Animal, sim: Sim) {
  let v = placeById(sim, a.village);
  if (!v) {
    // A stray (its place is gone): it joins a place close by
    v = nearestPlace(sim, a, 25);
    a.village = v?.id;
    a.role = undefined;
    a.master = undefined;
    if (!v) {
      if (!a.task) wander(a, sim, 6);
      return;
    }
  }
  if (sim.rand() < D.breed) dogPup(a, v, sim);
  if (a.task?.kind === 'hunt' || a.task?.kind === 'flee') return;
  const stay = (x: number, y: number, r: number) => {
    if (Math.hypot(x - a.x, y - a.y) > r) {
      setTask(a, task('wander', sim, Math.floor(x), Math.floor(y), { work: 0.5 + sim.rand(), until: sim.time + 12 }));
      goTo(a, sim.world, Math.floor(x), Math.floor(y));
    } else if (!a.task) wander(a, sim, 2);
  };
  switch (a.role) {
    case 'herd': {
      const pen = pensOf(v).sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y))[0];
      if (pen) return stay(pen.x + 0.5, pen.y + 0.5, 2.5);
      break;
    }
    case 'hunt': {
      const hunter = sim.nearest(a.x, a.y, 30, (o) => o.kind === 'human' && (o as Human).village === v.id && (o as Human).task?.source === 'hunt');
      if (hunter) return stay(hunter.x, hunter.y, 1.5);
      break;
    }
    case 'war': {
      const foe = sim.nearest(a.x, a.y, 4, (o) => o.kind === 'human' && isEnemy(sim, { people: v.people, village: v.id }, o as Human));
      if (foe) {
        const t = tileOf(foe);
        setTask(a, task('hunt', sim, t.x, t.y, { target: foe.id, until: sim.time + 8 }));
        goTo(a, sim.world, t.x, t.y);
        return;
      }
      const warrior = sim.nearest(a.x, a.y, 40, (o) => o.kind === 'human' && (o as Human).village === v.id && isWarrior(o as Human, sim));
      if (warrior) return stay(warrior.x, warrior.y, 2);
      break;
    }
    case 'pet': {
      const m = sim.byId(a.master) as Human | undefined;
      if (m && !m.dead && m.village === v.id && m.aboard === undefined) {
        if (Math.hypot(m.x - a.x, m.y - a.y) < 3) m.social = Math.min(100, m.social + 0.4);
        return stay(m.x, m.y, 2);
      }
      break;
    }
  }
  stay(v.x + 0.5, v.y + 0.5, livingRadius(v));
}

/** Pups of a place's dogs, up to a few per head of people. */
function dogPup(a: Animal, v: Village, sim: Sim) {
  if (ageOf(a, sim.time) < 1.5 || sim.count('dog') >= CAPS.dog) return;
  const dogs = dogsOf(sim, v);
  if (dogs.length >= dogRoom(v) || !dogs.some((o) => o !== a && ageOf(o, sim.time) >= 1.5)) return;
  const t = tileOf(a);
  const spot = sim.freeNear(t.x, t.y, 1, sim.rand);
  if (!spot) return;
  const pup = sim.addAnimal('dog', spot.x, spot.y, 0);
  pup.tame = 100;
  pup.hunger = 100;
  pup.village = v.id;
  pup.name = dogName(sim, v);
  pup.fur = sim.rand() < 0.7 ? (a.fur ?? 0) : Math.floor(sim.rand() * FURS.length);
}

/** A dog died: its family mourns. */
export function onDogDeath(sim: Sim, a: Animal) {
  const m = sim.byId(a.master) as Human | undefined;
  if (!m || m.dead || m.kind !== 'human') return;
  story(m, sim, 'dogDied', a.name ?? '');
  think(m, 'tear', 4, sim);
  m.social = Math.max(0, m.social - 20);
}

let dogClock = 0;
let wildYear = -1;

/**
 * Once a year: when hardly any wild wolves are left, a new pack comes out of
 * the deep forest (the tile farthest from any place, of a few tried).
 */
function wildPack(sim: Sim) {
  if (wildYear === sim.year) return;
  wildYear = sim.year;
  const wild = sim.animals.filter((a) => a.kind === 'wolf' && !a.dead && tameOf(a) < D.calm).length;
  if (wild >= D.wildMin || sim.count('wolf') >= CAPS.wolf - 3 || sim.rand() > D.packChance) return;
  const w = sim.world;
  // In the forest at the edge of what people know: far enough to stay wild, close enough to smell the scrap heaps
  let best: { x: number; y: number } | null = null;
  let bestD: number = D.wildAfter;
  let edge: { x: number; y: number; off: number } | null = null;
  for (let k = 0; k < 300; k++) {
    const x = Math.floor(sim.rand() * w.w);
    const y = Math.floor(sim.rand() * w.h);
    if (w.get(x, y) !== T.FOREST) continue;
    // Only where there is game to hunt
    if (!sim.nearest(x + 0.5, y + 0.5, 40, (o) => (o.kind === 'sheep' || o.kind === 'chicken') && (o as Animal).pen === undefined && w.sameLand(x, y, o.x, o.y))) continue;
    let d = Infinity;
    for (const v of sim.villages) if (!v.ruin && !v.merged) d = Math.min(d, Math.hypot(v.x - x, v.y - y));
    // The closest to the middle of that band wins, else the farthest spot
    const off = Math.abs(d - (D.wildAfter + D.starvingRange) / 2);
    if (d > D.wildAfter && (!edge || off < edge.off)) edge = { x, y, off };
    if (d > bestD) {
      best = { x, y };
      bestD = d;
    }
  }
  if (edge) best = { x: edge.x, y: edge.y };
  // A young pack, so it has years left to find its way to people
  if (best) placePack(sim, [best], 3 + Math.floor(sim.rand() * 3), sim.rand, D.wildPackAge);
}

/** Once a second: every few seconds the places lay out their scrap heap and hand out jobs to their dogs. */
export function dogTick(sim: Sim) {
  dogClock = (dogClock + 1) % 5;
  if (dogClock !== 0) return;
  wildPack(sim);
  for (const v of sim.villages) {
    if (v.ruin || v.merged) continue;
    if (!v.dump && v.members >= 6) {
      const r = livingRadius(v);
      const spot = freeSpot(sim, v.x, v.y, r + 1, r + 4);
      if (spot) v.dump = spot;
    }
    assignDogs(sim, v);
  }
}

/** Herding dogs for the pens first, then hunting dogs, war dogs in a war from the iron age on, the rest are pets. */
function assignDogs(sim: Sim, v: Village) {
  const dogs = dogsOf(sim, v).filter((d) => ageOf(d, sim.time) >= 1);
  if (!dogs.length) return;
  const want: DogRole[] = [];
  for (let k = 0; k < pensOf(v).length; k++) want.push('herd');
  const rest = Math.max(0, dogs.length - want.length);
  const war = atWar(sim, { people: v.people, village: v.id }) && ageIndex(sim, v.people) >= 2 ? Math.ceil(rest * D.warShare) : 0;
  for (let k = 0; k < war; k++) want.push('war');
  for (let k = 0; k < Math.min(2, rest - war); k++) want.push('hunt');
  // Dogs keep their job if it is still wanted
  const left = [...want];
  const open: Animal[] = [];
  for (const d of dogs) {
    const i = d.role ? left.indexOf(d.role) : -1;
    if (i >= 0) left.splice(i, 1);
    else open.push(d);
  }
  for (const d of open) d.role = left.shift() ?? 'pet';
  // Pets live with a family: grown-ups of the place without a dog of their own
  const masters = new Set(dogs.map((d) => d.master));
  for (const d of dogs) {
    if (d.role !== 'pet') {
      d.master = undefined;
      continue;
    }
    const m = sim.byId(d.master) as Human | undefined;
    if (m && !m.dead && m.village === v.id) continue;
    const next = sim.humans.find((h) => !h.dead && h.village === v.id && stage(h, sim.time) === 'adult' && !masters.has(h.id));
    d.master = next?.id;
    if (next) {
      masters.add(next.id);
      story(next, sim, 'gotDog', d.name ?? '');
    }
  }
}

/** A hunting dog of the hunter's place close by: the hunt goes faster (ai.ts). */
export const huntDog = (sim: Sim, h: Human) => !!sim.nearest(h.x, h.y, 3, (o) => o.kind === 'dog' && (o as Animal).role === 'hunt' && (o as Animal).village === h.village);
