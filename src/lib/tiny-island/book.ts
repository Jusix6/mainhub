/**
 * The Book of the World (Update 4, phase H): the story of the island in
 * chapters, written while it happens. This is the data side; book-panel.ts
 * turns it into pages (and pictures).
 *
 * - A new chapter begins when the narrator opens a new act or sets off a
 *   turning point (once the chapter is at least a few years old), or after
 *   80 years at the latest.
 * - Each chapter keeps its most important events (copies: the chronicle
 *   itself forgets after 200 lines), how many were born and died, the named
 *   dead, who ruled, its main characters (with their looks, for a portrait),
 *   and at its end a small map of the borders and the peoples' numbers.
 * - When a people dies out, or the world reaches year 1000, the book writes
 *   an epilogue, then goes on.
 * - When a chapter ends, a chronicle line "chapter" says so (the cinema shows
 *   it as a chapter card).
 */
import { colorIndex, isNative, isRealm, realmIds } from './realms';
import { ageOf, type Human, type Look, type People, type Power } from './agents';
import type { ChronicleEntry, Ref } from './chronicle';
import { TENSION } from './chronicle';
import type { CastRole } from './narrator';
import type { Sim } from './sim';
import { T } from './world';

/** An event worth telling, as it was (without the copied artwork). */
export type BookEvent = Omit<ChronicleEntry, 'work'> & { score: number };

/** What a person looked like (for the portrait). */
export interface Likeness {
  female: boolean;
  hair: string;
  skin: string;
  people: People;
  look?: Look;
  powers?: Power[];
  job?: string;
  age: number;
  king?: boolean;
}

export interface BookPerson extends Ref {
  role: CastRole | 'founder';
  /** Year of birth (roughly), of death. */
  born?: number;
  died?: number;
  /** Where they died (for "jump to the grave"). */
  x?: number;
  y?: number;
  /** Chapters they were a main character in. */
  chapters: number[];
}

export interface Chapter {
  n: number;
  from: number;
  /** Year the chapter ended (open: still being written). */
  to?: number;
  /** What opened it: 'start', 'resume', 'time', 'act:<act>', 'twist:<key>', 'after' (an epilogue). */
  why: string;
  events: BookEvent[];
  births: number;
  deaths: number;
  /** Named dead (main characters, rulers, favourites, own characters). */
  dead: (Ref & { n?: number; cause?: string })[];
  /** Who ruled: kings and queens of the peoples (at the start and new ones). */
  rulers: (Ref & { since: number })[];
  /** Main characters of the chapter: id → role, how often they turned up, their looks. */
  cast: { id: number; name: string; people: People; role: CastRole; score: number; looks?: Likeness }[];
  /** At the end: the borders (see `mapOf`) and the peoples' numbers. */
  map?: string;
  mapW?: number;
  pops?: Partial<Record<People, number>>;
  /** An epilogue page instead of a chapter: 'extinct:<people>' or 'year1000'. */
  epilogue?: string;
}

export interface WorldBook {
  chapters: Chapter[];
  /** Everyone who was ever a main character (newest last, at most 300). */
  people: BookPerson[];
  /** Peoples alive at the last look (for "a people died out"). */
  alive: People[];
  /** Year 1000 was celebrated. */
  millennium?: boolean;
  /** Turning points and acts already seen (so each opens one chapter). */
  seenActs: number;
  seenTwists: number;
}

/** A chapter ends after this many years at the latest; a new one needs at least this many. */
export const CHAPTER_MAX = 80;
const CHAPTER_MIN = 6;
const EVENTS_MAX = 14;
const DEAD_MAX = 12;
const PEOPLE_MAX = 300;
/** The border map is the world shrunk by this much. */
const MAP_STEP = 2;

/** How much an event matters for the book (0–100); below 40 it is left out. */
const WEIGHT: Partial<Record<ChronicleEntry['kind'], number>> = {
  ...TENSION,
  war: 70,
  peace: 55,
  conquest: 70,
  kingdom: 80,
  succession: 55,
  newDynasty: 70,
  overthrown: 85,
  revolt: 55,
  fall: 90,
  godCrowned: 70,
  godDeposed: 70,
  successionWar: 80,
  royalWedding: 55,
  loveEndsWar: 75,
  forbiddenLove: 60,
  eloped: 55,
  union: 70,
  alliance: 50,
  firstContact: 50,
  allianceEnd: 50,
  betrayal: 70,
  betrayalCaught: 55,
  coup: 80,
  coupCaught: 60,
  leagueFounded: 55,
  battleWon: 60,
  independence: 60,
  independent: 70,
  colony: 55,
  discovered: 50,
  wonderBuilt: 75,
  newAge: 65,
  legend: 50,
  exodus: 50,
  fusion: 50,
  capital: 45,
  village: 30,
  ruin: 40,
  bloodFeud: 45,
  act: 0,
  festival: 0,
  died: 0,
  birth: 0,
};

/** How much a kind of event matters (0–100), also for the chronicle's highlights (Update 6). */
export const weightOf = (kind: ChronicleEntry['kind']) => WEIGHT[kind] ?? 35;

/** In the chronicle some lines matter more than in the book: everything about war and realms. */
const CHRONICLE_WEIGHT: Partial<Record<ChronicleEntry['kind'], number>> = {
  feud: 60,
  army: 55,
  breach: 70,
  joinWar: 60,
  battleWon: 65,
  invention: 60,
  realmFounded: 70,
  realmFell: 80,
  realmUnion: 75,
  secession: 70,
  firstDog: 50,
  tier: 50,
};

/** Events about fighting and falling get red highlights, the rest gold. */
const DARK = new Set<string>(['war', 'conquest', 'battleWon', 'breach', 'successionWar', 'revolt', 'overthrown', 'coup', 'fall', 'realmFell', 'ruin', 'bloodFeud', 'joinWar', 'betrayal', 'army', 'secession']);

/** Highlight of a chronicle line: '' for everyday things, else big or notable, red or gold. */
export function highlightOf(kind: ChronicleEntry['kind']): string {
  const w = CHRONICLE_WEIGHT[kind] ?? weightOf(kind);
  if (w < 50) return '';
  return `${w >= 70 ? 'is-big' : 'is-notable'} ${DARK.has(kind) ? 'is-dark' : 'is-gold'}`;
}

export function newBook(year: number, why = 'start'): WorldBook {
  return { chapters: [openChapter(1, year, why)], people: [], alive: [], seenActs: 1, seenTwists: 0 };
}

function openChapter(n: number, year: number, why: string): Chapter {
  return { n, from: year, why, events: [], births: 0, deaths: 0, dead: [], rulers: [], cast: [] };
}

/** The chapter being written. */
export function current(book: WorldBook): Chapter {
  return book.chapters[book.chapters.length - 1];
}

/** Every chronicle line passes here (from `Chronicle.onAdd`). */
export function bookNote(sim: Sim, e: ChronicleEntry) {
  const book = sim.book;
  const ch = current(book);
  if (e.kind === 'died') {
    ch.deaths++;
    const known = book.people.find((p) => p.id === e.a.id);
    if (known) {
      known.died = e.year;
      known.x = e.x;
      known.y = e.y;
    }
    if ((known || sim.favorites.has(e.a.id) || sim.registry.get(e.a.id)?.custom || ch.rulers.some((r) => r.id === e.a.id)) && ch.dead.length < DEAD_MAX) {
      ch.dead.push({ ...e.a, n: e.n, cause: e.cause });
    }
    return;
  }
  if (e.kind === 'kingdom' || e.kind === 'succession' || e.kind === 'newDynasty' || e.kind === 'overthrown' || e.kind === 'godCrowned') {
    if (e.a.id && !ch.rulers.some((r) => r.id === e.a.id)) ch.rulers.push({ ...e.a, since: e.year });
  }
  if (e.kind === 'prophet') remember(sim, e.a, 'prophet', sim.byId(e.a.id) as Human | undefined);
  const score = WEIGHT[e.kind] ?? 35;
  if (score < 40) return;
  // A main character turns up: they count for the portrait
  for (const r of [e.a, e.b, e.c]) {
    const c = r && ch.cast.find((x) => x.id === r.id);
    if (c) c.score += 1 + score / 50;
  }
  const { work: _work, ...rest } = e;
  const ev: BookEvent = { ...rest, score };
  if (ch.events.length < EVENTS_MAX) ch.events.push(ev);
  else {
    // Full: the least important one goes (the order of time stays)
    let low = 0;
    for (let i = 1; i < ch.events.length; i++) if (ch.events[i].score < ch.events[low].score) low = i;
    if (ch.events[low].score < score) {
      ch.events.splice(low, 1);
      ch.events.push(ev);
    }
  }
}

/** Someone was born (all births are counted, only some are in the chronicle). */
export function bookBirth(sim: Sim) {
  current(sim.book).births++;
}

/** Once a year, after the narrator: new chapters, the cast, epilogues. */
export function bookTick(sim: Sim) {
  const book = sim.book;
  let ch = current(book);
  const story = sim.story;
  // The cast of the narrator are the chapter's main characters
  for (const c of story.cast) {
    if (c.gone !== undefined) continue;
    let m = ch.cast.find((x) => x.id === c.id);
    if (!m) {
      m = { id: c.id, name: c.name, people: c.people, role: c.role, score: c.role === 'chosen' || c.role === 'hero' ? 1.5 : 1 };
      ch.cast.push(m);
    }
    m.score += 0.1;
    const h = sim.byId(c.id) as Human | undefined;
    if (h && !h.dead) m.looks = likeness(sim, h);
    remember(sim, c, c.role, h);
  }
  for (const k of sim.kingdoms.values()) {
    const king = k.king !== undefined ? sim.registry.get(k.king) : undefined;
    if (king && !ch.rulers.some((r) => r.id === king.id)) ch.rulers.push({ id: king.id, name: king.name, people: king.people, since: sim.year });
  }
  // A new chapter: a new act, a turning point, or a long time
  const age = sim.year - ch.from;
  let why = '';
  if (story.acts > book.seenActs) {
    book.seenActs = story.acts;
    why = `act:${story.act}`;
  }
  if (story.used.length > book.seenTwists) {
    book.seenTwists = story.used.length;
    why = `twist:${story.used[story.used.length - 1][0]}`;
  }
  if (why && age < CHAPTER_MIN) why = '';
  if (!why && age >= CHAPTER_MAX) why = 'time';
  // Epilogues: a people that is gone, the year 1000
  const alive = realmIds().filter((p) => sim.humans.some((h) => !h.dead && h.people === p));
  const gone = book.alive.filter((p) => !alive.includes(p) && !isNative(p));
  book.alive = alive;
  let epilogue = gone.length ? `extinct:${gone[0]}` : '';
  if (!epilogue && sim.year >= 1000 && !book.millennium) {
    book.millennium = true;
    epilogue = 'year1000';
  }
  if (epilogue) {
    closeChapter(sim, ch);
    const ep = openChapter(ch.n + 1, sim.year, epilogue);
    ep.epilogue = epilogue;
    ep.to = sim.year;
    finish(sim, ep);
    book.chapters.push(ep);
    ch = openChapter(ep.n + 1, sim.year, 'after');
    book.chapters.push(ch);
    return;
  }
  if (why) {
    closeChapter(sim, ch);
    book.chapters.push(openChapter(ch.n + 1, sim.year, why));
  }
}

/** The end of a chapter: its map and numbers, and a line in the chronicle. */
function closeChapter(sim: Sim, ch: Chapter) {
  ch.to = sim.year;
  finish(sim, ch);
  const top = topEvent(ch);
  sim.chronicle.add({ year: sim.year, kind: 'chapter', a: { id: 0, name: '', people: 'coast' }, n: ch.n, x: top?.x ?? 0, y: top?.y ?? 0 });
}

function finish(sim: Sim, ch: Chapter) {
  const m = mapOf(sim);
  ch.map = m.map;
  ch.mapW = m.w;
  const pops: Partial<Record<People, number>> = {};
  for (const h of sim.humans) if (!h.dead) pops[h.people] = (pops[h.people] ?? 0) + 1;
  ch.pops = pops;
}

/** The event a chapter is named after. */
export function topEvent(ch: Chapter): BookEvent | undefined {
  let best: BookEvent | undefined;
  for (const e of ch.events) if (!best || e.score > best.score || (e.score === best.score && e.year > best.year)) best = e;
  return best;
}

/** The main character of a chapter (the one who turned up most). */
export function heroOf(ch: Chapter) {
  return [...ch.cast].sort((a, b) => b.score - a.score)[0];
}

/** Into the list of persons of the book (once; their roles and chapters add up). */
function remember(sim: Sim, r: Ref, role: CastRole | 'founder', h?: Human) {
  const book = sim.book;
  const n = current(book).n;
  let p = book.people.find((x) => x.id === r.id);
  if (!p) {
    p = { id: r.id, name: r.name, people: r.people, role, chapters: [] };
    if (h) p.born = Math.round(sim.year - ageOf(h, sim.time));
    book.people.push(p);
    if (book.people.length > PEOPLE_MAX) book.people.shift();
  }
  if (!p.chapters.includes(n)) p.chapters.push(n);
}

export function likeness(sim: Sim, h: Human): Likeness {
  let king = false;
  for (const k of sim.kingdoms.values()) if (k.king === h.id) king = true;
  return { female: h.female, hair: h.hair, skin: h.skin, people: h.people, look: h.look, powers: h.powers, job: h.job, age: Math.floor(ageOf(h, sim.time)), ...(king ? { king } : {}) };
}

/**
 * The borders now, shrunk by MAP_STEP: one letter per cell, '.' sea, '-' free
 * land, '^' mountains, the realm's colour (A–L; before Update 5 the first letter of the people) for its land, as runs
 * ("12.4-…" means 12 sea cells, 4 free ones).
 */
export function mapOf(sim: Sim): { map: string; w: number } {
  const w = sim.world;
  const mw = Math.ceil(w.w / MAP_STEP);
  const mh = Math.ceil(w.h / MAP_STEP);
  const peopleOf = new Map(sim.villages.map((v) => [v.id, v.people]));
  let out = '';
  let last = '';
  let run = 0;
  const push = (c: string) => {
    if (c === last) run++;
    else {
      if (run) out += (run > 1 ? run : '') + last;
      last = c;
      run = 1;
    }
  };
  for (let y = 0; y < mh; y++)
    for (let x = 0; x < mw; x++) {
      const tx = x * MAP_STEP;
      const ty = y * MAP_STEP;
      const t = w.get(tx, ty);
      let c = '.';
      if (w.isLand(t)) {
        const o = w.owner[ty * w.w + tx];
        const p = o >= 0 ? peopleOf.get(o) : undefined;
        // Update 5: the realm's colour as a capital letter A–L (old books keep c/f/m/s/i)
        c = isRealm(p) ? String.fromCharCode(65 + colorIndex(p)) : t === T.MOUNTAIN ? '^' : '-';
      }
      push(c);
    }
  if (run) out += (run > 1 ? run : '') + last;
  return { map: out, w: mw };
}

/** The cells of a map again. */
export function unpackMap(map: string): string[] {
  const out: string[] = [];
  const re = /(\d*)(\D)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(map))) {
    const n = m[1] ? Number(m[1]) : 1;
    for (let i = 0; i < n; i++) out.push(m[2]);
  }
  return out;
}
