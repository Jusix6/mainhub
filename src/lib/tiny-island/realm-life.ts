/**
 * Update 5, phase C: the life of realms (see realms.ts for the table).
 *
 * - A realm without places sends its last people on the road (wanderers)
 *   and is gone; its colour is free again.
 * - Peaceful union: a small realm that loves a big neighbour on its land
 *   (or has been ruled by its king for a while, a personal union) joins it.
 * - Secession: a colony that won its freedom becomes a realm of its own
 *   (`secede`, called from colonies.ts).
 *
 * - Traditions (`traditionYear`): what a place does for years becomes what it
 *   is good at (the old people perks).
 *
 * Conquest needs nothing here: war.ts gives a taken place the winner's realm.
 */
import type { Sim } from './sim';
import type { Human } from './agents';
import type { Village } from './villages';
import { FOUND_SIZE, switchPeople } from './villages';
import { fallRealm, foundRealm, isRealm, realmById, riseAgain, WANDERER, livingRealms, natureOfRealm, styleOf, TRADITIONS, type Nature, type People, type Tradition } from './realms';
import { atWar, moodOf, warBetween } from './war';
import { BALANCE } from './balance';
import { pensOf } from './pens';

/** Since when a realm has no place (not saved: after loading it simply starts again). */
const placeless = new Map<People, number>();
export const resetRealmLife = () => placeless.clear();

/** Once a second; acts once a year. */
export function realmTick(sim: Sim) {
  if (sim.year === sim.realmYear) return;
  sim.realmYear = sim.year;
  const places = new Map<People, Village[]>();
  for (const v of sim.villages) if (!v.ruin && isRealm(v.people)) places.set(v.people, [...(places.get(v.people) ?? []), v]);
  // A fallen realm that has a place again (resettled, its people landed late) stands again
  for (const p of places.keys()) if (realmById(p)?.fell !== undefined) riseAgain(p, sim.rand);
  for (const r of livingRealms()) {
    // Young realms get time to settle (a ship of newcomers is still at sea)
    if (places.has(r.id) || sim.year - r.founded < 2) {
      placeless.delete(r.id);
      continue;
    }
    // No place (yet): enough of them on the road found one (a new start, a lost war), else after a few years they give up.
    // Then those living in a place of another realm (married there) become its people, the rest take to the road.
    const left = sim.humans.filter((h) => !h.dead && h.people === r.id);
    if (left.some((h) => h.aboard !== undefined)) continue;
    const since = (placeless.get(r.id) ?? placeless.set(r.id, sim.year).get(r.id))!;
    const roaming = left.filter((h) => h.village === undefined).length;
    if (roaming >= FOUND_SIZE && sim.year - since < BALANCE.realms.placelessYears) continue;
    placeless.delete(r.id);
    for (const h of left) switchPeople(h, homeRealm(sim, h) ?? WANDERER, sim);
    fallRealm(r.id, sim.year);
    sim.chronicle.add({ year: sim.year, kind: 'realmFell', a: { id: 0, name: r.name, people: r.id }, p: r.id, x: 0, y: 0 });
  }
  // Nobody in a place stays a wanderer
  for (const h of sim.humans) if (!h.dead && !isRealm(h.people) && h.village !== undefined) {
    const p = homeRealm(sim, h);
    if (p) switchPeople(h, p, sim);
  }
  union(sim, places);
  traditionsYear(sim);
}

/**
 * Traditions come from what a place does better than the rest of the island:
 * each year the share of its people in a trade, measured against the island's
 * average, is added to `craft` (the old value fading). A trade a place has
 * stood out in for years becomes a tradition (at most two); one given up
 * fades away. They stay with the place when it changes hands.
 */
function traditionsYear(sim: Sim) {
  const T = BALANCE.traditions;
  const shares = new Map<Village, Record<Tradition, number>>();
  for (const v of sim.villages) {
    if (v.ruin) continue;
    const people = sim.humans.filter((h) => !h.dead && h.village === v.id);
    if (people.length < T.minPeople) continue;
    const jobs = (...js: string[]) => people.filter((h) => h.job !== undefined && js.includes(h.job)).length / people.length;
    shares.set(v, {
      seafarers: jobs('fisher'),
      woodcutters: jobs('woodcutter'),
      stonemasons: jobs('stonemason', 'miner'),
      // Riders: horses in the stable and in pens (shepherds of sheep and cows count a little)
      horseLords: jobs('shepherd') * (pensOf(v).some((b) => b.animal === 'horse') ? 1 : 0.3) + Math.min(0.2, (v.horses ?? 0) / people.length / 2),
      farmers: jobs('farmer'),
      warriors: jobs('soldier') + (atWar(sim, { people: v.people, village: v.id }) ? 0.05 : 0),
    });
  }
  if (shares.size < 2) return;
  const avg = {} as Record<Tradition, number>;
  for (const t of TRADITIONS) avg[t] = Math.max(T.floor, [...shares.values()].reduce((s, x) => s + x[t], 0) / shares.size);
  for (const [v, share] of shares) {
    const craft = (v.craft ??= {});
    const had = new Set(v.traditions ?? []);
    for (const t of TRADITIONS) {
      // Traditions from before (old saves, a starting realm) start out strong
      const before = craft[t] ?? (had.has(t) ? T.gain / (1 - T.keep) : 0);
      const stand = share[t] >= T.minShare ? Math.min(3, share[t] / avg[t]) : 0;
      craft[t] = Math.round((before * T.keep + stand) * 100) / 100;
    }
    // Kept while above `lose`, won above `gain`; the two strongest count
    const level = (t: Tradition) => (craft[t] ?? 0) * (1 - T.keep);
    const next = TRADITIONS.filter((t) => level(t) >= (had.has(t) ? T.lose : T.gain))
      .sort((a, b) => level(b) - level(a))
      .slice(0, T.max);
    for (const t of next)
      if (!had.has(t)) sim.chronicle.add({ year: sim.year, kind: 'tradition', a: { id: 0, name: v.name, people: v.people }, v: v.name, w: t, x: v.x, y: v.y });
    v.traditions = next.length ? next : undefined;
  }
}

/** The realm of the place someone lives in. */
function homeRealm(sim: Sim, h: Human): People | undefined {
  const v = h.village !== undefined ? sim.villages.find((o) => o.id === h.village && !o.ruin) : undefined;
  return v && isRealm(v.people) ? v.people : undefined;
}

function union(sim: Sim, places: Map<People, Village[]>) {
  const R = BALANCE.realms;
  const members = new Map<People, number>();
  for (const h of sim.humans) if (!h.dead && isRealm(h.people)) members.set(h.people, (members.get(h.people) ?? 0) + 1);
  for (const [small, own] of places) {
    if (own.length > R.unionMaxPlaces) continue;
    const k = sim.kingdoms.get(small);
    const ruler = k?.union;
    let into: People | undefined;
    if (ruler && places.has(ruler) && sim.rand() < R.personalUnionChance) into = ruler;
    else {
      for (const [big, theirs] of places) {
        if (big === small || theirs.length <= own.length || (members.get(big) ?? 0) < 2 * (members.get(small) ?? 0)) continue;
        if (moodOf(sim, small, big) < R.unionMood || warBetween(sim, small, big)) continue;
        if (!theirs.some((t) => own.some((o) => sim.world.sameLand(t.x, t.y, o.x, o.y)))) continue;
        if (sim.rand() < R.unionChance) into = big;
        break;
      }
    }
    if (!into) continue;
    absorb(sim, small, into, own);
    places.delete(small);
    places.get(into)?.push(...own);
    return; // one union a year is plenty
  }
}

/** All of `small` becomes part of `big`; their traditions stay with their places. */
function absorb(sim: Sim, small: People, big: People, own: Village[]) {
  for (const v of own) v.people = big;
  for (const h of sim.humans) if (!h.dead && h.people === small) switchPeople(h, big, sim);
  fallRealm(small, sim.year);
  const at = own[0];
  sim.chronicle.add({ year: sim.year, kind: 'realmUnion', a: { id: 0, name: at.name, people: big }, p: small, q: big, x: at.x, y: at.y });
}

/** A colony that won its freedom (colonies.ts) becomes a realm of its own, if a colour is free. */
export function secede(sim: Sim, v: Village) {
  const mother = v.people;
  const nature = natureOfRealm(mother);
  const realm = foundRealm(sim.rand, sim.year, {
    style: styleOf(mother),
    mother,
    founder: v.leader,
    nature: nature ? drift(nature, sim.rand) : undefined,
  });
  if (!realm) return;
  v.people = realm.id;
  for (const h of sim.humans) if (!h.dead && h.village === v.id) switchPeople(h, realm.id, sim);
  sim.chronicle.add({ year: sim.year, kind: 'secession', a: { id: 0, name: v.name, people: realm.id }, v: v.name, p: realm.id, q: mother, x: v.x, y: v.y });
}

/** A daughter realm is like its mother, but not quite. */
function drift(n: Nature, rand: () => number): Nature {
  const d = (x: number) => Math.round(Math.max(-1, Math.min(1, x + (rand() - 0.5) * 0.8)) * 100) / 100;
  return { war: d(n.war), faith: d(n.faith), sea: d(n.sea), open: d(n.open) };
}
