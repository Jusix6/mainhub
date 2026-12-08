/**
 * The narrator (Update 4, phase G), in place of the storyteller of Update 2.
 * It never acts itself: it only sets things going that the islanders then
 * play out. Once a year:
 *
 * 1. It measures the tension (0 … 100): wars and feuds, how hot the last two
 *    years were (battles, disasters, coups …), the worst mood between two
 *    peoples, blood feuds, hunger, fast growth.
 * 2. It compares it with what the current act wants (rise 20, conflict 45,
 *    climax 75, aftermath 20): too calm → a turning point from the catalog
 *    (each only once per world) or a small push; too wild → some rest (moods
 *    soften, a feast); fits → it lets the story run.
 * 3. It looks after its cast: 2–4 main characters per act (ruler, hero,
 *    rival, prophet, and the chosen one of the prophecy). They survive more
 *    often until the climax, the hero hits harder, the rival schemes more,
 *    the cinema shows them more often.
 * 4. It watches the prophecy: when its sign comes (by itself or set going by
 *    the narrator) and, if it speaks of a child, marks the chosen one; when
 *    the deed happens, the prophecy is fulfilled: a huge moment, the climax.
 *
 * The acts run in a circle: rise → conflict → climax → aftermath → rise.
 * Every new act is a line in the chronicle (the chapters of the book, phase H).
 */
import { ageOf, stage, YEAR, type Human, type People } from './agents';
import { foundRealm, isRealm, livingRealms, STYLES, WANDERER } from './realms';
import { BALANCE } from './balance';
import { TENSION, type ChronicleEntry, type Ref } from './chronicle';
import { celebrate } from './culture';
import { hurricane, heatwave, wakeVolcano } from './disasters';
import { forbiddenLove } from './drama';
import { kingOf } from './kingdoms';
import { foundReligion } from './religion';
import type { Sim } from './sim';
import { refOf } from './social';
import { sendShip } from './starts';
import type { Village } from './villages';
import { feudKey, pairKey, shiftMood, startFeud, warBetween } from './war';
import { T } from './world';

export type Act = 'rise' | 'conflict' | 'climax' | 'aftermath';
export const ACTS: Act[] = ['rise', 'conflict', 'climax', 'aftermath'];
export type CastRole = 'ruler' | 'hero' | 'rival' | 'prophet' | 'chosen';

export interface CastMember {
  id: number;
  role: CastRole;
  name: string;
  people: People;
  /** Year they joined the cast, and the year they died (they stay listed until the act ends). */
  since: number;
  gone?: number;
}

export interface Story {
  act: Act;
  /** Acts so far (the first is 1). */
  acts: number;
  actSince: number;
  /** The tension now and per year (the last 200 years). */
  tension: number;
  curve: [number, number][];
  cast: CastMember[];
  /** Everyone who was ever in the cast (for the book's index, phase H). */
  hall: CastMember[];
  /** Turning points used in this world (each only once), with their year. */
  used: [string, number][];
  lastTwist: number;
  lastNudge: number;
  lastRest: number;
  /** Chronicle entries already read (id). */
  seen: number;
  /** The prophecy: the year and entry of its sign, the chosen one, the year the chosen one died. */
  omenYear?: number;
  omenId?: number;
  chosen?: number;
  chosenDied?: number;
  /** A vanished heir and when they come back. */
  heir?: { id: number; people: People; from: string; back: number };
  /** When each alliance was first seen (for the betrayal). */
  allies: [string, number][];
  /** Population of the last years (for fast growth). */
  pops: number[];
}

/** The tension each act aims at. */
export const TARGET: Record<Act, number> = { rise: 20, conflict: 45, climax: 75, aftermath: 20 };
/** Years between two turning points, and between two small pushes. */
const TWIST_GAP = 10;
const NUDGE_GAP = BALANCE.storyteller.quietYears;

export function newStory(year: number): Story {
  return { act: 'rise', acts: 1, actSince: year, tension: 0, curve: [], cast: [], hall: [], used: [], lastTwist: year, lastNudge: year, lastRest: 0, seen: 0, allies: [], pops: [] };
}

/** How hot an event is (for the tension of the last two years). */
const HEAT: Partial<Record<ChronicleEntry['kind'], number>> = {
  ...TENSION,
  war: 70,
  battle: 60,
  battleWon: 55,
  conquest: 80,
  breach: 70,
  revolt: 60,
  overthrown: 75,
  coup: 70,
  betrayal: 70,
  successionWar: 70,
  fall: 85,
  bloodFeud: 50,
  siege: 60,
  army: 50,
  armySails: 55,
  shipSunk: 50,
  exodus: 45,
  feud: 45,
} as Partial<Record<ChronicleEntry['kind'], number>>;

/* ---- the yearly loop ------------------------------------------------------------------- */

/** Once a second (it acts once a year). */
export function narratorTick(sim: Sim) {
  const s = sim.story;
  const year = sim.year;
  const last = s.curve[s.curve.length - 1];
  if (last && last[0] >= year) return;
  const alive = sim.humans.filter((h) => !h.dead);
  if (!alive.length) {
    s.curve.push([year, 0]);
    return;
  }
  watch(sim);
  heirBack(sim);
  measure(sim, alive.length);
  nextAct(sim);
  tend(sim);
  // The first years belong to the settlers
  if (year < 6) return;
  const t = s.tension;
  const want = TARGET[s.act];
  if (t > want + 25) rest(sim);
  else if (t < want - 15 && s.act !== 'aftermath') twist(sim) || nudge(sim);
}

/** The tension of this year, 0 … 100 (smoothed a little). */
function measure(sim: Sim, people: number) {
  const s = sim.story;
  const year = sim.year;
  let raw = 0;
  // Wars between peoples weigh most, feuds between villages less
  let wars = 0;
  for (const w of sim.wars.values()) wars += w.va !== undefined ? 6 : 16;
  raw += Math.min(45, wars);
  // How hot the last two years were
  let heat = 0;
  for (const e of sim.chronicle.entries) {
    if (e.year < year - 2) break;
    heat += Math.max(0, (HEAT[e.kind] ?? 15) - 40);
  }
  raw += Math.min(35, heat * 0.25);
  // The worst mood between two peoples
  let worst = 0;
  for (const m of sim.mood.values()) worst = Math.min(worst, m);
  raw += Math.min(15, -worst / 4);
  raw += Math.min(10, sim.bloodFeuds.size * 3);
  // Hunger in the last three years
  const hungry = sim.deaths.recent.filter(([y, c]) => c === 'hunger' && y >= year - 3).length;
  raw += Math.min(12, hungry * 1.5);
  // Fast growth makes for crowding
  s.pops.push(people);
  if (s.pops.length > 6) s.pops.shift();
  if (s.pops.length >= 6 && people > 30 && people > s.pops[0] * 1.3) raw += 8;
  s.tension = Math.round(Math.min(100, s.tension * 0.5 + raw * 0.5));
  s.curve.push([year, s.tension]);
  if (s.curve.length > 200) s.curve.shift();
}

/** The acts follow each other when the tension says so (or when one has gone on too long). */
function nextAct(sim: Sim) {
  const s = sim.story;
  const t = s.tension;
  const age = sim.year - s.actSince;
  const next: Act | null =
    s.act === 'rise'
      ? age >= 12 && (t >= 35 || age >= 30)
        ? 'conflict'
        : null
      : s.act === 'conflict'
        ? t >= 65 || age >= 45
          ? 'climax'
          : null
        : s.act === 'climax'
          ? (age >= 4 && t < 45) || age >= 25
            ? 'aftermath'
            : null
          : (age >= 10 && t < 30) || age >= 25
            ? 'rise'
            : null;
  if (next) beginAct(sim, next);
}

export function beginAct(sim: Sim, act: Act) {
  const s = sim.story;
  if (s.act === act) return;
  s.act = act;
  s.acts++;
  s.actSince = sim.year;
  // A new act: the dead leave the cast, and in a new rise the cast is chosen anew
  s.cast = s.cast.filter((c) => c.gone === undefined && (act !== 'rise' || c.role === 'chosen'));
  cast(sim);
  const lead = s.cast.map((c) => sim.byId(c.id) as Human | undefined).find((h) => h && !h.dead);
  const at = lead ?? biggest(sim);
  sim.chronicle.add({ year: sim.year, kind: 'act', a: lead ? refOf(lead) : { id: 0, name: '', people: 'coast' }, w: act, n: s.acts, x: at ? Math.floor(at.x) : 0, y: at ? Math.floor(at.y) : 0 });
}

/* ---- the cast --------------------------------------------------------------------------- */

/** Who is in the cast right now (for the sim's hot paths: hits, deaths, plots). */
export function syncCast(sim: Sim) {
  sim.castIds.clear();
  for (const c of sim.story.cast) if (c.gone === undefined) sim.castIds.add(c.id);
}

/** Once a year: the dead are marked, missing roles filled. */
function tend(sim: Sim) {
  const s = sim.story;
  for (const c of s.cast) {
    if (c.gone !== undefined) continue;
    const h = sim.byId(c.id) as Human | undefined;
    if (!h || h.dead) {
      c.gone = sim.year;
      const hall = s.hall.find((x) => x.id === c.id);
      if (hall) hall.gone = sim.year;
      if (c.role === 'chosen' && !sim.saga?.prophecy.fulfilled) s.chosenDied = sim.year;
    }
  }
  cast(sim);
}

/** Fills the roles that are free: a ruler, a hero, a rival, a prophet (2–4 in all, own characters first). */
function cast(sim: Sim) {
  const s = sim.story;
  const living = s.cast.filter((c) => c.gone === undefined);
  const taken = new Set(living.map((c) => c.id));
  const has = (r: CastRole) => living.some((c) => c.role === r);
  const add = (h: Human | undefined, role: CastRole) => {
    if (!h || taken.has(h.id) || living.filter((c) => c.role !== 'chosen').length >= 4) return;
    const m: CastMember = { id: h.id, role, name: h.name, people: h.people, since: sim.year };
    s.cast.push(m);
    living.push(m);
    taken.add(h.id);
    s.hall = s.hall.filter((x) => x.id !== h.id || x.role !== role);
    s.hall.push({ ...m });
    if (s.hall.length > 80) s.hall.shift();
  };
  const adults = sim.humans.filter((h) => !h.dead && h.aboard === undefined && stage(h, sim.time) !== 'child' && !taken.has(h.id));
  const own = (h: Human) => (h.custom ? 10 : 0);
  const best = (list: Human[], score: (h: Human) => number) =>
    list
      .map((h) => [h, score(h) + own(h)] as const)
      .filter(([, n]) => n > 0)
      .sort((a, b) => b[1] - a[1])[0]?.[0];
  // The chosen one of the prophecy is always in it
  if (s.chosen !== undefined && !taken.has(s.chosen)) {
    const c = sim.byId(s.chosen) as Human | undefined;
    if (c && !c.dead) {
      const m: CastMember = { id: c.id, role: 'chosen', name: c.name, people: c.people, since: sim.year };
      s.cast.push(m);
      living.push(m);
      taken.add(c.id);
      if (!s.hall.some((x) => x.id === c.id)) s.hall.push({ ...m });
    }
  }
  if (!has('ruler')) {
    // The king or queen of the biggest realm, else the leader of the biggest place
    const kings = [...sim.kingdoms.values()].map((k) => kingOf(sim, k)).filter((h): h is Human => !!h && !h.dead);
    const realm = (h: Human) => sim.villages.filter((v) => !v.ruin && v.people === h.people).length;
    const king = kings.filter((h) => !taken.has(h.id)).sort((a, b) => realm(b) + own(b) - realm(a) - own(a))[0];
    const leader = biggest(sim)?.leader;
    add(king ?? (leader !== undefined ? (sim.byId(leader) as Human | undefined) : undefined), 'ruler');
  }
  if (!has('hero')) {
    const hero = best(
      adults.filter((h) => ageOf(h, sim.time) <= 40),
      (h) =>
        (h.traits.includes('brave') ? 3 : 0) + (h.traits.includes('kind') ? 1 : 0) + (h.traits.includes('charismatic') ? 1 : 0) + Math.min(3, (h.kills ?? 0) / 2) + (h.saves ?? 0) + friends(h) * 0.3,
    );
    add(hero, 'hero');
  }
  if (!has('rival')) {
    const hero = living.find((c) => c.role === 'hero');
    const rival = best(adults, (h) => {
      const dark = (h.traits.includes('ambitious') ? 2 : 0) + (h.traits.includes('scheming') ? 2 : 0) + (h.traits.includes('cruel') ? 2 : 0);
      return dark ? dark + (hero && hero.people !== h.people ? 1 : 0) : 0;
    });
    add(rival, 'rival');
  }
  if (!has('prophet')) {
    const prophet = adults.find((h) => h.prophet !== undefined && sim.religions.some((r) => r.id === h.prophet && !r.gone));
    add(prophet, 'prophet');
  }
  syncCast(sim);
}

const friends = (h: Human) => {
  let n = 0;
  for (const v of h.rel.values()) if (v >= 50) n++;
  return n;
};

const biggest = (sim: Sim) => sim.villages.filter((v) => !v.ruin && !v.merged).sort((a, b) => b.members - a.members)[0] as Village | undefined;

/* ---- turning points ---------------------------------------------------------------------- */

interface Twist {
  key: string;
  acts: Act[];
  /** The action if it fits right now, else null. */
  fits: (sim: Sim) => (() => void) | null;
}

const pick = <A>(sim: Sim, list: A[]) => list[Math.floor(sim.rand() * list.length)];
const used = (sim: Sim, key: string) => sim.story.used.some(([k]) => k === key);
const peoplesHere = (sim: Sim) => [...new Set(sim.humans.filter((h) => !h.dead).map((h) => h.people))];

/** The catalog: each can happen once per world. */
const TWISTS: Twist[] = [
  {
    // The sign of the prophecy (a child of destiny is born under it, if the prophecy speaks of one)
    key: 'sign',
    acts: ['rise', 'conflict', 'climax'],
    fits: (sim) => {
      const p = sim.saga?.prophecy;
      if (!p || p.fulfilled || sim.story.omenYear !== undefined || p.omen === 'mountain' || sim.year < 25) return null;
      return () => sign(sim);
    },
  },
  {
    // The mountain of the prophecy wakes
    key: 'volcano',
    acts: ['conflict', 'climax'],
    fits: (sim) => {
      const p = sim.saga?.prophecy;
      if (!p || p.omen !== 'mountain' || sim.story.omenYear !== undefined || sim.year < 25) return null;
      const spot = mountainNearPeople(sim);
      return spot ? () => void wakeVolcano(sim, spot.x, spot.y) : null;
    },
  },
  {
    // A strange ship lands: on an island with few peoples, from one that is not here yet
    key: 'ship',
    acts: ['rise', 'conflict'],
    fits: (sim) => {
      // Update 5: a realm from overseas, new to this island (only while a colour is free)
      const here = peoplesHere(sim).filter(isRealm);
      if (here.length > 3 || livingRealms().length >= 12 || !sim.saga || (sim.saga.arrival && !sim.saga.arrival.done)) return null;
      const v = biggest(sim);
      return v
        ? () => {
            const r = foundRealm(sim.rand, sim.year, { style: pick(sim, [...STYLES.slice(0, 4)]) });
            if (r) sendShip(sim, r.id, v, 0.5, true);
          }
        : null;
    },
  },
  {
    // Rich ore at the border of two peoples who already dislike each other
    key: 'borderOre',
    acts: ['rise', 'conflict'],
    fits: (sim) => {
      const live = sim.villages.filter((v) => !v.ruin && !v.merged);
      let best: [Village, Village] | null = null;
      let d = Infinity;
      for (const a of live)
        for (const b of live) {
          if (a.people >= b.people || (sim.mood.get(pairKey(a.people, b.people)) ?? 0) > -10 || warBetween(sim, a.people, b.people)) continue;
          const dd = Math.hypot(a.x - b.x, a.y - b.y);
          if (dd < d) {
            d = dd;
            best = [a, b];
          }
        }
      if (!best) return null;
      const [a, b] = best;
      return () => {
        a.ore += BALANCE.storyteller.oreFind * 2;
        shiftMood(sim, a.people, b.people, -20);
        sim.puff(a.x + 0.5, a.y - 0.3, 12, ['#f9c22b', '#ffffff', '#7f708a']);
        sim.chronicle.add({ year: sim.year, kind: 'omen', a: { id: 0, name: a.name, people: a.people }, v: a.name, p: a.people, q: b.people, w: 'borderOre', x: a.x, y: a.y });
      };
    },
  },
  {
    // A prophet rises: when no faith is alive, or after a disaster
    key: 'prophet',
    acts: ['rise', 'conflict', 'aftermath'],
    fits: (sim) => {
      const faiths = sim.religions.filter((r) => !r.gone).length;
      if (faiths && sim.year - sim.disasterYear > 10) return null;
      const pious = sim.humans.filter(
        (h) => !h.dead && h.prophet === undefined && h.village !== undefined && stage(h, sim.time) === 'adult' && (h.traits.includes('pious') || h.traits.includes('charismatic')),
      );
      if (!pious.length) return null;
      const faith = (h: Human) => (sim.saga?.natures[h.people]?.faith ?? 0) + (h.traits.includes('pious') ? 1 : 0) + (h.custom ? 3 : 0);
      const h = pious.sort((a, b) => faith(b) - faith(a))[0];
      return () => void foundReligion(sim, h);
    },
  },
  {
    // An old alliance breaks: the ruler of one side turns on the other
    key: 'betrayal',
    acts: ['conflict', 'climax'],
    fits: (sim) => {
      const since = new Map(sim.story.allies);
      for (const key of sim.alliances) {
        if (sim.year - (since.get(key) ?? sim.year) < 15) continue;
        const [a, b] = key.split('|') as [People, People];
        const [p, ally] = sim.rand() < 0.5 ? [a, b] : [b, a];
        const ruler = rulerOf(sim, p);
        const target = sim.villages.find((v) => !v.ruin && v.people === ally);
        if (!ruler || !target || sim.plots.some((x) => x.by === ruler.id)) continue;
        // Set going as a plot: whether it works, the islanders play out
        return () => void sim.plots.push({ id: sim.nextPlotId++, by: ruler.id, ends: sim.time + YEAR, kind: 'betrayal', target: target.id, people: ally });
      }
      return null;
    },
  },
  {
    // Forbidden love between two peoples at war, best of royal blood
    key: 'forbiddenLove',
    acts: ['conflict', 'climax'],
    fits: (sim) => {
      for (const w of sim.wars.values()) {
        if (w.va !== undefined) continue;
        const single = (p: People) =>
          sim.humans.filter((h) => !h.dead && h.people === p && h.partner === undefined && stage(h, sim.time) === 'adult' && ageOf(h, sim.time) <= 35).sort((x, y) => royal(sim, y) - royal(sim, x));
        const as = single(w.a);
        const b = single(w.b);
        for (const a of as.slice(0, 6)) {
          const match = b.find((o) => (a.female ? o.likesWomen : o.likesMen) && (o.female ? a.likesWomen : a.likesMen));
          if (!match) continue;
          return () => {
            a.partner = match.id;
            match.partner = a.id;
            a.rel.set(match.id, 90);
            match.rel.set(a.id, 90);
            forbiddenLove(sim, a, match);
          };
        }
      }
      return null;
    },
  },
  {
    // The heir vanishes: the ruler is old and the succession unsure
    key: 'heirGone',
    acts: ['rise', 'conflict'],
    fits: (sim) => {
      for (const k of sim.kingdoms.values()) {
        const king = kingOf(sim, k);
        if (!king || ageOf(king, sim.time) < 55) continue;
        const heirs = king.children.map((id) => sim.byId(id) as Human | undefined).filter((h): h is Human => !!h && !h.dead && stage(h, sim.time) === 'adult' && h.people === k.people);
        if (!heirs.length) continue;
        const heir = heirs[0];
        const capital = sim.villages.find((v) => v.id === k.capital);
        const spot = wilderness(sim);
        if (!spot) continue;
        return () => {
          for (const house of sim.villages.flatMap((v) => v.houses)) house.owners = house.owners.filter((id) => id !== heir.id);
          heir.village = undefined;
          heir.job = undefined;
          heir.home = spot;
          sim.story.heir = { id: heir.id, people: k.people, from: capital?.name ?? '', back: sim.year + 8 + Math.floor(sim.rand() * 8) };
          sim.chronicle.add({ year: sim.year, kind: 'omen', a: refOf(heir), v: capital?.name, p: k.people, w: 'heirGone', x: Math.floor(heir.x), y: Math.floor(heir.y) });
        };
      }
      return null;
    },
  },
];

function rulerOf(sim: Sim, p: People): Human | undefined {
  const k = sim.kingdoms.get(p);
  const king = k && kingOf(sim, k);
  if (king) return king;
  const v = sim.villages.filter((x) => !x.ruin && x.people === p).sort((a, b) => b.members - a.members)[0];
  return v?.leader !== undefined ? (sim.byId(v.leader) as Human | undefined) : undefined;
}

/** How royal someone is (child of a king or a leader). */
function royal(sim: Sim, h: Human) {
  if ([...sim.kingdoms.values()].some((k) => k.king !== undefined && h.parents.includes(k.king))) return 2;
  return sim.villages.some((v) => v.leader !== undefined && h.parents.includes(v.leader)) ? 1 : 0;
}

/** Tries the turning points that fit the act, in a random order; true if one happened. */
function twist(sim: Sim): boolean {
  const s = sim.story;
  if (sim.year - s.lastTwist < TWIST_GAP) return false;
  const options = TWISTS.filter((t) => t.acts.includes(s.act) && !used(sim, t.key));
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(sim.rand() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  for (const t of options) {
    const run = t.fits(sim);
    if (!run) continue;
    run();
    s.used.push([t.key, sim.year]);
    s.lastTwist = sim.year;
    return true;
  }
  return false;
}

/** Too wild: moods soften between peoples at war, and somewhere there is a feast. */
function rest(sim: Sim) {
  const s = sim.story;
  for (const w of sim.wars.values()) if (w.va === undefined) shiftMood(sim, w.a, w.b, 6);
  if (sim.year - s.lastRest < 6) return;
  s.lastRest = sim.year;
  const calm = sim.villages.filter((v) => !v.ruin && !v.merged && v.members >= 6 && !sim.humans.some((h) => h.people === v.people && warBetween(sim, v.people, h.people)));
  const v = calm.sort((a, b) => b.members - a.members)[0];
  if (v) celebrate(sim, v, 'harvest');
}

/* ---- the small pushes (the storyteller of Update 2, still there when no turning point fits) ---- */

function nudge(sim: Sim) {
  const s = sim.story;
  if (sim.year - s.lastNudge < NUDGE_GAP) return;
  s.lastNudge = sim.year;
  const places = sim.villages.filter((v) => !v.ruin);
  if (!places.length) return;
  const options: (() => boolean)[] = [() => !!destined(sim, 'hero'), () => stranger(sim, places), () => claimant(sim), () => oreFind(sim, places)];
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(sim.rand() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  for (const o of options) if (o()) return;
}

/** A child of destiny: brave and wise, born to a couple of a village. `why` 'hero' (a small push) or 'chosen' (the prophecy). */
function destined(sim: Sim, why: 'hero' | 'chosen'): Human | null {
  const mothers = sim.humans.filter((h) => {
    if (h.dead || !h.female || h.partner === undefined || h.village === undefined) return false;
    const age = ageOf(h, sim.time);
    const p = sim.byId(h.partner) as Human | undefined;
    return age >= 18 && age <= 45 && !!p && !p.dead && !p.female && p.village === h.village;
  });
  if (!mothers.length) return null;
  const mother = pick(sim, mothers);
  const father = sim.byId(mother.partner!) as Human;
  const baby = sim.addHuman(Math.floor(mother.x), Math.floor(mother.y), sim.rand() < 0.5 ? mother.people : father.people, sim.rand() < 0.5, 0, {
    parents: [mother, father],
    traits: ['brave', 'wise'],
  });
  baby.hunger = 100;
  mother.lastBirth = sim.time;
  sim.puff(mother.x, mother.y - 0.8, 16, ['#f9c22b', '#ffffff', '#4d9be6']);
  const v = sim.villages.find((x) => x.id === mother.village);
  if (why === 'hero') {
    sim.favorites.add(baby.id);
    sim.chronicle.add({ year: sim.year, kind: 'omen', a: refOf(baby), b: refOf(mother), c: refOf(father), v: v?.name, w: 'hero', x: mother.x, y: mother.y });
  } else {
    sim.chronicle.add({ year: sim.year, kind: 'chosen', a: refOf(baby), b: refOf(mother), c: refOf(father), v: v?.name, u: sim.saga?.prophecy.text, x: mother.x, y: mother.y });
  }
  return baby;
}

function stranger(sim: Sim, places: Village[]): boolean {
  const v = pick(sim, places);
  const w = sim.world;
  for (let k = 0; k < 80; k++) {
    const ang = sim.rand() * Math.PI * 2;
    const d = 4 + sim.rand() * 20;
    const x = Math.round(v.x + Math.cos(ang) * d);
    const y = Math.round(v.y + Math.sin(ang) * d);
    if (w.get(x, y) !== T.SAND) continue;
    // A stranger belongs to no realm here (Update 5): a wanderer
    const people = WANDERER;
    const h = sim.addHuman(x, y, people, sim.rand() < 0.5, 20 + sim.rand() * 15);
    sim.puff(x + 0.5, y, 10, ['#ffffff', '#8fd3ff']);
    sim.chronicle.add({ year: sim.year, kind: 'omen', a: refOf(h), v: v.name, w: 'stranger', p: people, x, y });
    return true;
  }
  return false;
}

function claimant(sim: Sim): boolean {
  for (const k of sim.kingdoms.values()) {
    const capital = sim.villages.find((v) => v.id === k.capital);
    if (!capital) continue;
    const vassals = sim.villages.filter((v) => !v.ruin && !v.free && v.people === k.people && v.id !== k.capital && v.members >= 6 && !sim.wars.has(feudKey(v.id, capital.id)));
    if (!vassals.length) continue;
    const v = pick(sim, vassals);
    const pretender = (v.leader !== undefined ? (sim.byId(v.leader) as Human | undefined) : undefined) ?? sim.humans.find((h) => h.village === v.id && stage(h, sim.time) === 'adult');
    if (!pretender) continue;
    v.free = true;
    v.loyalty = 10;
    startFeud(sim, v, capital, { year: sim.year, kind: 'omen', a: refOf(pretender), v: v.name, p: k.people, w: 'claimant', x: v.x, y: v.y });
    return true;
  }
  return false;
}

function oreFind(sim: Sim, places: Village[]): boolean {
  const rocky = places.filter((v) => v.rock);
  if (!rocky.length) return false;
  const v = pick(sim, rocky);
  v.ore += BALANCE.storyteller.oreFind;
  sim.puff(v.x + 0.5, v.y - 0.3, 12, ['#f9c22b', '#ffffff', '#7f708a']);
  sim.chronicle.add({ year: sim.year, kind: 'omen', a: { id: 0, name: v.name, people: v.people }, v: v.name, w: 'ore', n: BALANCE.storyteller.oreFind, x: v.x, y: v.y });
  return true;
}

/* ---- the prophecy -------------------------------------------------------------------- */

/** Events that are the sign of a prophecy when they happen by themselves. */
const OMEN_KINDS: Record<string, ChronicleEntry['kind'][]> = {
  mountain: ['volcanoWakes', 'eruption'],
  sea: ['seaRises'],
  storm: ['hurricane'],
  fool: ['jester'],
  fire: ['fire'],
  tower: ['wonderBuilt'],
  brothers: ['feud', 'successionWar'],
  drought: ['heatwave'],
  ruins: ['relic'],
  sails: ['exiles', 'foreignShip'],
  crown: ['fall'],
  mocked: ['prophet'],
};

/** What the prophecy says will happen, as chronicle events (unite, vanish and peace are looked at directly). */
const DEED_KINDS: Record<string, ChronicleEntry['kind'][]> = {
  eldestFalls: ['fall'],
  newFaith: ['prophet'],
  greatCity: ['tier'],
  dynastyEnds: ['newDynasty', 'overthrown'],
  seaTakes: ['seaRises'],
  foolKing: ['jester'],
  exodus: ['exodus', 'settlersSail'],
  wonder: ['wonderBuilt'],
  traitor: ['betrayal'],
  marriage: ['royalWedding', 'weddingPeace'],
  invention: ['newAge'],
  hero: ['legend', 'firebreaker'],
  tyrant: ['overthrown', 'revolt'],
  lostIsland: ['discovered'],
  golden: ['cultureLevel'],
  revolt: ['revolt'],
  voice: ['prophet'],
  rebuild: ['resettle'],
  peace: ['peace', 'weddingPeace', 'loveEndsWar'],
};

/** The narrator brings the sign (a storm, heat, or a sign in the sky), and the chosen child if the prophecy wants one. */
function sign(sim: Sim) {
  const p = sim.saga!.prophecy;
  if (p.omen === 'storm') hurricane(sim);
  else if (p.omen === 'drought') heatwave(sim, 2);
  else {
    const at = biggest(sim);
    sim.chronicle.add({ year: sim.year, kind: 'sign', a: { id: 0, name: '', people: at?.people ?? 'coast' }, w: p.omen, v: at?.name, x: at?.x ?? 0, y: at?.y ?? 0 });
  }
  omenSeen(sim, sim.chronicle.entries[0]?.id ?? 0);
}

function omenSeen(sim: Sim, id: number) {
  const s = sim.story;
  const p = sim.saga?.prophecy;
  if (!p || s.omenYear !== undefined) return;
  s.omenYear = sim.year;
  s.omenId = id;
  // "A child born under …": the narrator marks the child
  if (p.child) {
    const baby = destined(sim, 'chosen');
    if (baby) {
      s.chosen = baby.id;
      cast(sim);
    }
  }
}

/** Once a year: new chronicle lines checked for the sign and the deed of the prophecy. */
function watch(sim: Sim) {
  const s = sim.story;
  const saga = sim.saga;
  // Alliances: when each was first seen
  const allies = new Map(s.allies.filter(([k]) => sim.alliances.has(k)));
  for (const k of sim.alliances) if (!allies.has(k)) allies.set(k, sim.year);
  s.allies = [...allies];
  const fresh = sim.chronicle.entries.filter((e) => e.id > s.seen).reverse();
  if (fresh.length) s.seen = fresh[fresh.length - 1].id;
  const p = saga?.prophecy;
  if (!saga || !p || p.fulfilled !== undefined || saga.legacy) return;
  for (const e of fresh) {
    if (s.omenYear === undefined) {
      if (OMEN_KINDS[p.omen]?.includes(e.kind)) omenSeen(sim, e.id);
      continue;
    }
    if (e.id <= (s.omenId ?? 0)) continue;
    if (DEED_KINDS[p.deed]?.includes(e.kind) && (p.deed !== 'greatCity' || e.w === 'city') && (p.deed !== 'peace' || ![...sim.wars.values()].some((w) => w.va === undefined))) {
      fulfil(sim, e);
      return;
    }
  }
  if (s.omenYear === undefined) return;
  // The deeds that are a state of the world, not an event
  const live = sim.villages.filter((v) => !v.ruin && !v.merged);
  const peoples = new Set(live.map((v) => v.people));
  if (p.deed === 'unite' && live.length >= 5 && peoples.size === 1 && saga.peoples.length >= 2) fulfil(sim, undefined, live[0]);
  else if (p.deed === 'vanish') {
    const gone = saga.peoples.find((x) => !sim.humans.some((h) => !h.dead && h.people === x));
    if (gone) fulfil(sim, undefined, live[0]);
  }
}

/** The prophecy comes true: a huge moment, and the climax of the story. */
function fulfil(sim: Sim, e?: ChronicleEntry, at?: Village) {
  const saga = sim.saga!;
  const s = sim.story;
  // A child prophecy needs its chosen one alive (else it waits; when the chosen one is dead, it can no longer come true)
  if (saga.prophecy.child) {
    const c = s.chosen !== undefined ? (sim.byId(s.chosen) as Human | undefined) : undefined;
    if (!c || c.dead) return;
  }
  saga.prophecy.fulfilled = sim.year;
  const who: Ref | undefined = s.chosen !== undefined ? sim.registry.get(s.chosen) : e?.a.id ? e.a : undefined;
  const x = e?.x ?? at?.x ?? 0;
  const y = e?.y ?? at?.y ?? 0;
  sim.chronicle.add({ year: sim.year, kind: 'prophecy', a: who ? { id: who.id, name: who.name, people: who.people } : { id: 0, name: '', people: 'coast' }, u: saga.prophecy.text, x, y });
  if (s.act !== 'climax') beginAct(sim, 'climax');
}

/* ---- the vanished heir ---------------------------------------------------------------- */

function heirBack(sim: Sim) {
  const s = sim.story;
  const heir = s.heir;
  if (!heir || sim.year < heir.back) return;
  s.heir = undefined;
  const h = sim.byId(heir.id) as Human | undefined;
  if (!h || h.dead) return;
  const k = sim.kingdoms.get(heir.people);
  const capital = sim.villages.find((v) => v.id === k?.capital) ?? sim.villages.find((v) => !v.ruin && v.people === heir.people);
  if (!capital) return;
  h.home = { x: capital.x, y: capital.y };
  sim.chronicle.add({ year: sim.year, kind: 'omen', a: refOf(h), v: capital.name, p: heir.people, w: 'heirBack', x: Math.floor(h.x), y: Math.floor(h.y) });
}

/* ---- places ----------------------------------------------------------------------------- */

/** A big mountain not far from where people live. */
function mountainNearPeople(sim: Sim): { x: number; y: number } | null {
  const w = sim.world;
  const places = sim.villages.filter((v) => !v.ruin);
  for (let k = 0; k < 400; k++) {
    const v = places.length ? pick(sim, places) : null;
    const x = v ? Math.round(v.x + (sim.rand() * 2 - 1) * 25) : Math.floor(sim.rand() * w.w);
    const y = v ? Math.round(v.y + (sim.rand() * 2 - 1) * 18) : Math.floor(sim.rand() * w.h);
    if (w.get(x, y) !== T.MOUNTAIN) continue;
    let rock = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (w.get(x + dx, y + dy) === T.MOUNTAIN) rock++;
    if (rock >= 14) return { x, y };
  }
  return null;
}

/** Grass far from every place (where the vanished heir lives). */
function wilderness(sim: Sim): { x: number; y: number } | null {
  const w = sim.world;
  const places = sim.villages.filter((v) => !v.ruin);
  let best: { x: number; y: number } | null = null;
  let far = 14;
  for (let k = 0; k < 300; k++) {
    const x = Math.floor(sim.rand() * w.w);
    const y = Math.floor(sim.rand() * w.h);
    if (w.get(x, y) !== T.GRASS || w.fog[y * w.w + x]) continue;
    const d = Math.min(...places.map((v) => Math.hypot(v.x - x, v.y - y)));
    if (d > far) {
      far = d;
      best = { x, y };
    }
  }
  return best;
}
