/**
 * Inventions (Phase 9). Every people researches the same chain, one after
 * the other. Research points come once a second from its villages: a little
 * from every grown-up, more from wise ones, from a smithy, a town hall and
 * from being a city; writing speeds it all up. Each invention changes
 * something you can see:
 *
 *  - tools: the smith can make tools, all work a bit faster
 *  - agriculture: farmers plough fields (before, they only forage), crops grow faster
 *  - wheel: loads go on a little cart, twice as much per trip
 *  - masonry: stone houses, town houses and city walls become possible
 *  - bronze: smiths forge bronze swords and armour; tools are made faster
 *  - writing: research 50 % faster
 *  - iron: smiths forge iron swords; tools last longer
 *  - boats: fishers row out in boats and catch more
 *
 * A god gift (Rules tab) hands a people its next invention at once.
 *
 * Update 5, phase E: inventions spread to realms in contact (places close by
 * on the same land, trade partners), the inventor gets a title, and the first
 * thing that comes of an invention is shown on the map («First cart!»,
 * `first`, queued in `sim.firsts` for the renderer).
 */
import { realmIds } from './realms';
import { researchBonus } from './wonders';
import { celebrate } from './culture';
import { has, hasPower, stage, stat, type Human, type People } from './agents';
import type { Sim } from './sim';
import { peopleBelieves } from './religion';
import { cultureResearch } from './society';
import { refOf, story } from './social';
import { BALANCE } from './balance';

export const INVENTIONS = [
  'tools',
  'agriculture',
  'wheel',
  'masonry',
  'bronze',
  'writing',
  'iron',
  'boats',
  'windmill',
  'castle',
  'chainmail',
  'navigation',
  'printing',
  'gunpowder',
  'banking',
  'steam',
  'railway',
] as const;
export type Invention = (typeof INVENTIONS)[number];

/**
 * Research points each invention takes, in order. The later ones are set for
 * the research of big peoples (about 100–800 points a year from year 100 on):
 * measured over 350 years, the leading people reaches the Middle Ages
 * around year 95–105, the Renaissance around 160–200 and industry around
 * 210–240, then a progress level every 20–30 years; slower peoples stay a
 * whole age or more behind.
 */
export const COSTS: Record<Invention, number> = {
  tools: 60,
  agriculture: 100,
  wheel: 160,
  masonry: 240,
  bronze: 340,
  writing: 460,
  iron: 620,
  boats: 800,
  windmill: 2600,
  castle: 3400,
  chainmail: 4200,
  navigation: 5000,
  printing: 6000,
  gunpowder: 7200,
  banking: 8500,
  steam: 10500,
  railway: 13000,
};

/** The six ages (Update 2, phase E) and the invention that opens each one. */
export const AGES = ['stone', 'bronze', 'iron', 'medieval', 'renaissance', 'industry'] as const;
export type Age = (typeof AGES)[number];
export const AGE_OF: Record<Invention, Age> = {
  tools: 'stone',
  agriculture: 'stone',
  wheel: 'bronze',
  masonry: 'bronze',
  bronze: 'bronze',
  writing: 'bronze',
  iron: 'iron',
  boats: 'iron',
  windmill: 'medieval',
  castle: 'medieval',
  chainmail: 'medieval',
  navigation: 'medieval',
  printing: 'renaissance',
  gunpowder: 'renaissance',
  banking: 'renaissance',
  steam: 'industry',
  railway: 'industry',
};

/** After the last invention: endless progress levels, each a little dearer. */
export const progressCost = (level: number) => 15000 + 4000 * (level - 1);

/** Who found an invention out, and when (World window → Inventions). */
export interface Found {
  /** Year. */
  y: number;
  /** The inventor (id, name at the time, home village id); missing for gifts. */
  h?: number;
  n?: string;
  v?: number;
  /** A gift from the gods. */
  g?: 1;
  /** Learned from this realm (Update 5, phase E). */
  s?: People;
}

export interface Tech {
  known: Invention[];
  progress: number;
  /** Progress levels reached after the last invention. */
  level?: number;
  /** When and by whom each invention was found (saves from before this have none). */
  by?: Partial<Record<Invention, Found>>;
  /** Inventions whose first result was already shown on the map (Update 5, phase E). */
  first?: Invention[];
}

/** The age a people lives in (0 = Stone Age … 5 = industry). */
export function ageIndex(sim: Sim, p: People): number {
  let i = 0;
  for (const inv of techOf(sim, p).known) i = Math.max(i, AGES.indexOf(AGE_OF[inv]));
  return i;
}

/** Progress makes all work a little faster: 2 % per level, at most 30 %. */
export const progressWork = (sim: Sim, p: People) => Math.max(0.7, 1 - 0.02 * (techOf(sim, p).level ?? 0));

export function techOf(sim: Sim, p: People): Tech {
  let t = sim.tech.get(p);
  if (!t) {
    t = { known: [], progress: 0 };
    sim.tech.set(p, t);
  }
  return t;
}

/** Does this people know the invention? */
export const knows = (sim: Sim, p: People, inv: Invention) => techOf(sim, p).known.includes(inv);

/** The next invention a people is working on, or null when it knows them all. */
export const nextInvention = (sim: Sim, p: People): Invention | null => INVENTIONS.find((i) => !techOf(sim, p).known.includes(i)) ?? null;

/** Points a people gains per second right now. */
export function researchRate(sim: Sim, p: People): number {
  let rate = 0;
  for (const v of sim.villages) {
    if (v.ruin || v.people !== p) continue;
    if (v.buildings.some((b) => b.kind === 'smithy')) rate += 0.4;
    if (v.buildings.some((b) => b.kind === 'townhall')) rate += 0.3;
    if (v.tier === 'city') rate += 0.5;
    // Libraries (from writing, Update 3); with printing they add a lot
    if (v.buildings.some((b) => b.kind === 'library')) rate += knows(sim, p, 'printing') ? 1.5 : 0.6;
    // Update 3: universities and observatories
    if (v.buildings.some((b) => b.kind === 'university')) rate += 2;
    if (v.buildings.some((b) => b.kind === 'observatory')) rate += 1;
  }
  for (const h of sim.humans) {
    if (h.people !== p || h.village === undefined || stage(h, sim.time) === 'child') continue;
    // Intelligence 5 = as before; wise and curious people add more
    rate += 0.03 * (stat(h, 'intelligence') / 5) + (has(h, 'wise') ? 0.15 : 0) + (has(h, 'curious') ? 0.02 : 0);
  }
  // A living genius makes the whole people research three times as fast
  const genius = sim.humans.some((h) => h.people === p && hasPower(h, 'genius'));
  // A faith of knowledge: a quarter faster (Update 3)
  const learned = peopleBelieves(sim, p, 'knowledge') ? 1.25 : 1;
  // Educated places and books (society.ts)
  rate += cultureResearch(sim, p);
  return rate * (knows(sim, p, 'writing') ? 1.5 : 1) * (genius ? 3 : 1) * researchBonus(sim, p) * learned;
}

/** Once a second: research moves on, and inventions are made. */
export function researchTick(sim: Sim) {
  for (const p of realmIds()) {
    const next = nextInvention(sim, p);
    const rate = researchRate(sim, p);
    if (!rate) continue;
    const t = techOf(sim, p);
    t.progress += rate;
    if (next) {
      if (t.progress >= COSTS[next]) invent(sim, p, next);
      continue;
    }
    // Everything invented: progress never stops
    const level = (t.level ?? 0) + 1;
    if (t.progress >= progressCost(level)) {
      t.level = level;
      t.progress = 0;
      const v = capitalOf(sim, p);
      sim.chronicle.add({ year: sim.year, kind: 'progress', a: { id: 0, name: '', people: p }, p, n: level, x: v?.x ?? 0, y: v?.y ?? 0 });
    }
  }
}

/**
 * The people learns it; the wisest grown-up among them gets the credit (a gift:
 * the gods; spread: learned from `from`, no inventor).
 */
export function invent(sim: Sim, p: People, inv: Invention, gifted = false, from?: People) {
  const t = techOf(sim, p);
  if (t.known.includes(inv)) return;
  const before = ageIndex(sim, p);
  t.known.push(inv);
  t.progress = 0;
  // A new age: a big line in the chronicle and a feast in the capital
  if (AGES.indexOf(AGE_OF[inv]) > before) {
    const capital = capitalOf(sim, p);
    sim.chronicle.add({ year: sim.year, kind: 'newAge', a: { id: 0, name: '', people: p }, p, w: AGE_OF[inv], x: capital?.x ?? 0, y: capital?.y ?? 0 });
    celebrate(sim, capital, 'newAge');
  }
  t.by ??= {};
  // Learned from neighbours: a smaller line, no inventor
  if (from) {
    t.by[inv] = { y: sim.year, s: from };
    const capital = capitalOf(sim, p);
    sim.chronicle.add({ year: sim.year, kind: 'inventionSpread', a: { id: 0, name: '', people: p }, p, q: from, w: inv, v: capital?.name, x: capital?.x ?? 0, y: capital?.y ?? 0 });
    return;
  }
  const people = sim.humans.filter((h) => h.people === p && h.village !== undefined && stage(h, sim.time) !== 'child');
  const inventor = gifted ? undefined : (people.filter((h) => has(h, 'wise')).sort((a, b) => a.born - b.born)[0] ?? people.sort((a, b) => a.born - b.born)[0] ?? (undefined as Human | undefined));
  t.by[inv] = gifted || !inventor ? { y: sim.year, ...(gifted ? { g: 1 as const } : {}) } : { y: sim.year, h: inventor.id, n: inventor.name, v: inventor.village };
  if (inventor) {
    story(inventor, sim, 'invented', inv);
    // A title for the first thing they found (Update 5, phase E)
    inventor.inventor ??= inv;
    sim.puff(inventor.x, inventor.y - 0.6, 10, ['#f9c22b', '#ffffff', '#4d9be6']);
  }
  sim.chronicle.add({
    year: sim.year,
    kind: 'invention',
    a: inventor ? refOf(inventor) : { id: 0, name: '', people: p },
    p,
    w: inv,
    // Without an inventor the banner (Update 5, phase E) flies to the capital
    x: inventor?.x ?? capitalOf(sim, p)?.x ?? 0,
    y: inventor?.y ?? capitalOf(sim, p)?.y ?? 0,
  });
}

/**
 * Once a year: a realm may learn its next invention from a realm it is in
 * contact with that already knows it (places close by on the same land, or a
 * trade partner): each such neighbour gives a chance.
 */
let spreadYear = -1;
export function spreadTick(sim: Sim) {
  if (spreadYear === sim.year) return;
  spreadYear = sim.year;
  const B = BALANCE.inventions;
  const live = sim.villages.filter((v) => !v.ruin && !v.merged);
  for (const p of realmIds()) {
    const next = nextInvention(sim, p);
    if (!next) continue;
    const mine = live.filter((v) => v.people === p);
    if (!mine.length) continue;
    const teachers = new Set<People>();
    for (const o of live) {
      if (o.people === p || teachers.has(o.people) || !knows(sim, o.people, next)) continue;
      const near = mine.some((v) => (Math.hypot(v.x - o.x, v.y - o.y) < B.spreadRange && sim.world.sameLand(v.x, v.y, o.x, o.y)) || v.tradedWith === o.name || o.tradedWith === v.name);
      if (near) teachers.add(o.people);
    }
    if (!teachers.size) continue;
    if (sim.rand() < Math.min(B.spreadMax, B.spreadChance * teachers.size)) invent(sim, p, next, false, [...teachers][Math.floor(sim.rand() * teachers.size)]);
  }
}

/**
 * The first thing that comes of an invention in a realm (the first cart, the
 * first field …): a sparkle, a sign on the map and a line in the chronicle,
 * once per realm and invention.
 */
export function first(sim: Sim, p: People, inv: Invention, x: number, y: number) {
  const t = techOf(sim, p);
  if (!t.known.includes(inv) || t.first?.includes(inv)) return;
  (t.first ??= []).push(inv);
  sim.puff(x, y - 0.6, 12, ['#f9c22b', '#fbff86', '#ffffff']);
  if (sim.firsts.length < 20) sim.firsts.push({ x, y, w: inv });
  const v = sim.villages.filter((o) => !o.ruin && o.people === p).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
  sim.chronicle.add({ year: sim.year, kind: 'firstThing', a: { id: 0, name: '', people: p }, p, w: inv, v: v?.name, x: Math.floor(x), y: Math.floor(y) });
}

/** The capital of a people, else its biggest place. */
function capitalOf(sim: Sim, p: People) {
  const k = sim.kingdoms.get(p);
  return sim.villages.find((v) => v.id === k?.capital && !v.ruin) ?? sim.villages.filter((v) => !v.ruin && v.people === p).sort((a, b) => b.members - a.members)[0];
}

/** God gift: the next invention, right now. */
export function gift(sim: Sim, p: People): Invention | null {
  const next = nextInvention(sim, p);
  if (next) invent(sim, p, next, true);
  return next;
}
