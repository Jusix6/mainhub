/**
 * Update 5, phase C: realms instead of fixed peoples.
 *
 * A "people" in the rest of the code is now the id of a realm (`People` is a
 * string). Realms are born when wanderers found a village (villages.ts
 * `settle`), grow with daughter villages, change hands by conquest, unite in
 * peace and split off; a realm without places and people is gone and its
 * colour is free again. Old saves keep their ids ('coast', 'forest', …),
 * which become four ordinary realms (and the islanders).
 *
 * - `WANDERER`: people without a realm (spawned ones, newcomers). They wear
 *   plain clothes, belong to nobody and found a realm when four or more of
 *   them stay together.
 * - Twelve colours (`REALM_COLORS`), one per living realm; with all twelve
 *   taken no new realm is founded, wanderers join existing places instead.
 * - The look of a realm's houses, clothes and names comes from one of the
 *   five old styles (`Style`), picked from the land it was founded on.
 * - The old people perks are traditions of a place now (`TRADITIONS`), won by
 *   what the place does (`traditionTick`) and kept when it is conquered.
 *
 * The table is module-wide (one island at a time), so the many places that
 * used `PEOPLE_COLORS[p]`, `S.peoples[p]` or `PERKS[...]` keep working
 * through small lookups (`colorOf`, `realmName`, `perksOf`).
 */
import type { Rand } from './rng';

export type People = string;
export const WANDERER = 'wanderer';
export const isRealm = (p: People | undefined): p is People => !!p && p !== WANDERER;

export const STYLES = ['coast', 'forest', 'mountain', 'steppe', 'islanders'] as const;
export type Style = (typeof STYLES)[number];

/** Peaceful (−1) … warlike (1), sceptical … pious, farmers … seafarers, closed … open. */
export interface Nature {
  war: number;
  faith: number;
  sea: number;
  open: number;
}

export const TRADITIONS = ['seafarers', 'woodcutters', 'stonemasons', 'horseLords', 'farmers', 'warriors'] as const;
export type Tradition = (typeof TRADITIONS)[number];

export interface Realm {
  id: People;
  name: string;
  /** Index into `REALM_COLORS`. */
  color: number;
  style: Style;
  nature: Nature;
  /** The year it was founded and (once it is gone) fell. */
  founded: number;
  fell?: number;
  /** The founder (a person id), if known. */
  founder?: number;
  /** The realm it split off from. */
  mother?: People;
  /** The natives of a far island (phase G): they join a friendly realm that settles there. */
  native?: boolean;
}

/** Twelve colours that stay apart on the map (clothes, flags, roofs, borders). */
export const REALM_COLORS: readonly { cloth: string; dark: string }[] = [
  { cloth: '#4d65b4', dark: '#484a77' },
  { cloth: '#1ebc73', dark: '#239063' },
  { cloth: '#9babb2', dark: '#7f708a' },
  { cloth: '#e83b3b', dark: '#b33831' },
  { cloth: '#f79617', dark: '#cd683d' },
  { cloth: '#905ea9', dark: '#6b3e75' },
  { cloth: '#f9c22b', dark: '#e6904e' },
  { cloth: '#0eaf9b', dark: '#0b8a8f' },
  { cloth: '#f04f78', dark: '#c32454' },
  { cloth: '#8fd3ff', dark: '#4d9be6' },
  { cloth: '#cddf6c', dark: '#a2a947' },
  { cloth: '#9e4539', dark: '#6e2727' },
];
/** Plain clothes of wanderers. */
export const WANDERER_COLOR = { cloth: '#ab947a', dark: '#966c6c' };

/** The old peoples (saves before Update 5) and their colour, style and name. */
const OLD: Record<string, { color: number; name: string }> = {
  coast: { color: 0, name: 'Coastfolk' },
  forest: { color: 1, name: 'Forestfolk' },
  mountain: { color: 2, name: 'Mountainfolk' },
  steppe: { color: 3, name: 'Steppefolk' },
  islanders: { color: 4, name: 'Islanders' },
};
export const OLD_PEOPLES = Object.keys(OLD);

/* ---- the table ------------------------------------------------------------------- */

const table = new Map<People, Realm>();
let wandererName = 'Wanderers';

/** All realms ever (the fallen ones too, for the chronicle and the book). */
export const realms = () => [...table.values()];
export const realmById = (p: People | undefined) => (p === undefined ? undefined : table.get(p));
export const livingRealms = () => realms().filter((r) => r.fell === undefined);
/** Ids of all realms ever (what loops over "the peoples" used before Update 5). */
export const realmIds = (): People[] => [...table.keys()];

export function clearRealms() {
  table.clear();
}

export function setRealms(list: readonly Realm[]) {
  table.clear();
  for (const r of list) table.set(r.id, { ...r });
}

export function setWandererName(name: string) {
  wandererName = name;
}

/** The name of a realm ("Varria"), of the wanderers, or of an unknown id. */
export function realmName(p: People | undefined): string {
  if (p === WANDERER || p === undefined) return wandererName;
  return table.get(p)?.name ?? OLD[p]?.name ?? p;
}

export function colorOf(p: People | undefined): { cloth: string; dark: string } {
  if (!isRealm(p)) return WANDERER_COLOR;
  const r = table.get(p);
  return REALM_COLORS[r ? r.color : (OLD[p]?.color ?? 0)] ?? REALM_COLORS[0];
}

/** Relative brightness of a #rrggbb colour (WCAG). */
function luminance(hex: string) {
  const c = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/** Text on a realm's colour: white or dark brown, whichever reads better. */
export function inkOn(hex: string) {
  const l = luminance(hex);
  return (1.05) / (l + 0.05) >= (l + 0.05) / (luminance('#2b1d12') + 0.05) ? '#ffffff' : '#2b1d12';
}

const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * A realm's name in its colours (Update 6): the same little chip in every
 * window, the chronicle and the realm bar. `extra` comes before the name
 * (an icon, already HTML).
 */
export function realmTag(p: People | undefined, name = realmName(p), extra = ''): string {
  const c = colorOf(p);
  return `<span class="ti-realm${isRealm(p) ? '' : ' is-wanderer'}" style="--rc:${c.cloth};--rd:${c.dark};--ri:${inkOn(c.cloth)}">${extra}${escHtml(name)}</span>`;
}

/** The index of a realm's colour (for compact maps). */
export function colorIndex(p: People): number {
  return table.get(p)?.color ?? OLD[p]?.color ?? 0;
}

/** The look of houses, clothes and names (wanderers dress like nobody in particular). */
export function styleOf(p: People | undefined): Style {
  if (!isRealm(p)) return 'steppe';
  return table.get(p)?.style ?? ((STYLES as readonly string[]).includes(p) ? (p as Style) : 'coast');
}

/** A realm's character; the neutral middle for wanderers and unknown ids. */
export function natureOfRealm(p: People | undefined): Nature | undefined {
  return isRealm(p) ? table.get(p)?.nature : undefined;
}

export const isNative = (p: People | undefined) => isRealm(p) && !!table.get(p)?.native;

/** Is a colour free for a new realm? */
export function freeColor(rand: Rand): number | null {
  const used = new Set(livingRealms().map((r) => r.color));
  const free = REALM_COLORS.map((_, i) => i).filter((i) => !used.has(i));
  return free.length ? free[Math.floor(rand() * free.length)] : null;
}

/* ---- names --------------------------------------------------------------------------- */

const ROOT_A = ['Var', 'Ost', 'Kal', 'Mer', 'Thal', 'Bry', 'Esk', 'Lun', 'Cor', 'Dra', 'Hal', 'Ith', 'Mor', 'Sel', 'Tor', 'Vel', 'Ash', 'Ny', 'Ren', 'Ul', 'Zar', 'Fen', 'Gal', 'Oss', 'Riv', 'Sund'];
const ROOT_B = ['r', 'el', 'dra', 'en', 'is', 'ok', 'um', 'ara', 'ith', 'os', 'wyn', 'eth', 'an', 'or', 'yr', 'und', 'ek', 'ol', 'ys'];
const FORMS = ['{R}ia', '{R}mark', '{R}land', '{R}heim', '{R}or', '{R}ania', '{R}ia', '{R}mere'];

/** A new realm name, never one that is in use (fallen realms included). */
export function realmNameFor(rand: Rand, used: readonly string[] = realms().map((r) => r.name)): string {
  const taken = new Set(used);
  // Names should look apart: no two realms start alike, no vowel pile-ups ("Ossaeia")
  const starts = new Set(used.map((n) => n.slice(0, 3)));
  const vowel = (c: string) => 'aeiouy'.includes(c);
  for (let k = 0; k < 60; k++) {
    const a = ROOT_A[Math.floor(rand() * ROOT_A.length)];
    const b = ROOT_B[Math.floor(rand() * ROOT_B.length)];
    const form = FORMS[Math.floor(rand() * FORMS.length)];
    const end = form.replace('{R}', '');
    if ((vowel(a.at(-1)!) && vowel(b[0])) || (vowel(b.at(-1)!) && vowel(end[0]))) continue;
    const name = (a + b).charAt(0).toUpperCase() + (a + b).slice(1) + end;
    if (!taken.has(name) && (k > 40 || !starts.has(name.slice(0, 3)))) return name;
  }
  return `Realm ${table.size + 1}`;
}

const round = (n: number) => Math.round(n * 100) / 100;

export function rollNature(rand: Rand): Nature {
  return { war: round(rand() * 2 - 1), faith: round(rand() * 2 - 1), sea: round(rand() * 2 - 1), open: round(rand() * 2 - 1) };
}

/* ---- founding and falling ------------------------------------------------------------- */

let nextRealm = 1;

export function setNextRealm(n: number) {
  nextRealm = n;
}
export const nextRealmId = () => nextRealm;

/**
 * A new realm (`null` when all twelve colours are taken). `opts.id` is only
 * for the old peoples (migration) and fixed starts.
 */
export function foundRealm(
  rand: Rand,
  year: number,
  opts: { style: Style; nature?: Nature; name?: string; founder?: number; mother?: People; native?: boolean; id?: People; color?: number },
): Realm | null {
  const color = opts.color ?? freeColor(rand);
  if (color === null) return null;
  const r: Realm = {
    id: opts.id ?? `r${nextRealm++}`,
    name: opts.name ?? realmNameFor(rand),
    color,
    style: opts.style,
    nature: opts.nature ?? rollNature(rand),
    founded: year,
  };
  if (opts.founder !== undefined) r.founder = opts.founder;
  if (opts.mother !== undefined) r.mother = opts.mother;
  if (opts.native) r.native = true;
  table.set(r.id, r);
  return r;
}

/** An old people (save before Update 5, or the islanders of a far island) as a realm. */
export function oldRealm(p: People, year: number, nature?: Nature): Realm {
  const old = OLD[p] ?? { color: 0, name: p };
  const r: Realm = { id: p, name: old.name, color: old.color, style: (STYLES as readonly string[]).includes(p) ? (p as Style) : 'coast', nature: nature ?? { war: 0, faith: 0, sea: 0, open: 0 }, founded: year };
  if (p === 'islanders') r.native = true;
  table.set(p, r);
  return r;
}

export function fallRealm(p: People, year: number) {
  const r = table.get(p);
  if (r && r.fell === undefined) r.fell = year;
}

/** A fallen realm that gets a place back (resettled, a rebel place) stands again, if its colour is free. */
export function riseAgain(p: People, rand: Rand): boolean {
  const r = table.get(p);
  if (!r || r.fell === undefined) return true;
  const used = new Set(livingRealms().map((o) => o.color));
  if (used.has(r.color)) {
    const c = freeColor(rand);
    if (c === null) return false;
    r.color = c;
  }
  r.fell = undefined;
  return true;
}

/* ---- traditions (what a place does, instead of people perks) ------------------------------ */

export interface Perks {
  fish: number;
  wood: number;
  stone: number;
  speed: number;
  fight: number;
  hp: number;
  farm: number;
}

export const BASE_PERKS: Readonly<Perks> = { fish: 1, wood: 1, stone: 1, speed: 1, fight: 1, hp: 100, farm: 1 };

/** What each tradition adds (the old people perks). */
export const TRADITION_PERKS: Record<Tradition, Partial<Perks>> = {
  seafarers: { fish: 2 },
  woodcutters: { wood: 2 },
  stonemasons: { stone: 1.5, hp: 115 },
  horseLords: { speed: 1.2 },
  farmers: { farm: 1.3 },
  warriors: { fight: 1.4 },
};

const perkCache = new Map<string, Perks>();

/** The perks of a place with these traditions. */
export function perksFor(traditions: readonly Tradition[] | undefined): Perks {
  if (!traditions?.length) return BASE_PERKS;
  const key = traditions.join('|');
  let p = perkCache.get(key);
  if (!p) {
    p = { ...BASE_PERKS };
    for (const t of traditions) Object.assign(p, TRADITION_PERKS[t]);
    perkCache.set(key, p);
  }
  return p;
}

/** The traditions an old people brings along (migration of saves before Update 5). */
export const OLD_TRADITIONS: Record<string, Tradition[]> = {
  coast: ['seafarers'],
  forest: ['woodcutters'],
  mountain: ['stonemasons'],
  steppe: ['horseLords', 'warriors'],
  islanders: ['seafarers'],
};

/** The tradition a new place starts with, from the land its realm was founded on (it fades if the place does other things). */
export const FIRST_TRADITION: Record<Style, Tradition> = {
  coast: 'seafarers',
  forest: 'woodcutters',
  mountain: 'stonemasons',
  steppe: 'horseLords',
  islanders: 'seafarers',
};
