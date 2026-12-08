/**
 * The seed of a world's story (Update 4, phase F): every new world rolls its
 * own starting point from the seed.
 *
 * - A name ("The Isle of Varr") and one of six island shapes.
 * - One of six start situations, each with its own question: two rivals on
 *   too little room, an empire and three small tribes, peoples on islands of
 *   their own, exiles arriving by ship, the ruins of a vanished people, a
 *   beautiful island with too little food. Rolled by default, or picked in the
 *   World window for the next new world.
 * - A character per people for this world: warlike or peaceful, pious or
 *   sceptical, seafarers or farmers, open or closed (−1 … 1 each). The steppe
 *   people is not warlike in every world any more.
 * - A creation myth and a prophecy, put together from text pieces. The myth
 *   names the first faith; the prophecy waits for the narrator (phase G).
 *
 * All text is English, like the rest of the game. Saved with the world.
 */
import type { People } from './agents';
import { natureOfRealm, realmNameFor, type Style } from './realms';
import { randFor, type Rand } from './rng';

export const SHAPES = ['great', 'archipelago', 'twin', 'ring', 'volcano', 'long'] as const;
export type IslandShape = (typeof SHAPES)[number];

export const STARTS = ['rivals', 'empire', 'apart', 'exiles', 'ruins', 'scarce'] as const;
export type StartKind = (typeof STARTS)[number];

/** A people's character in one world, each −1 … 1. */
export interface Nature {
  /** Peaceful (−1) … warlike (1). */
  war: number;
  /** Sceptical … pious. */
  faith: number;
  /** Farmers … seafarers. */
  sea: number;
  /** Closed … open. */
  open: number;
}

export const NATURE_KEYS = ['war', 'faith', 'sea', 'open'] as const;

export interface Prophecy {
  /** The sign and what will happen (keys, for the narrator), and the sentence. */
  omen: string;
  deed: string;
  child: boolean;
  text: string;
  /** Year it came true. */
  fulfilled?: number;
}

export interface Relic {
  x: number;
  y: number;
  name: string;
  /** Year someone found it. */
  found?: number;
}

/** The exiles' ship on its way (tiles, game time). */
export interface Arrival {
  people: People;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t0: number;
  t1: number;
  n: number;
  done?: boolean;
  /** A strange ship the narrator sent (phase G), not the exiles of the start. */
  twist?: boolean;
}

export interface Saga {
  /** The world's name and the root word of it ("Varr", for "The Book of Varr"). */
  name: string;
  root: string;
  shape: IslandShape;
  start: StartKind;
  /** The start was picked by the player, not rolled. */
  picked?: boolean;
  /** The peoples of the start (realm ids), the leading one first. */
  peoples: People[];
  natures: Record<People, Nature>;
  /** Update 5, phase C: the realms of the start (name and look); the islanders' realm too, if the world has room for one. */
  realms?: { id: People; name: string; style: Style }[];
  /** The creator of the myth ("the Tide Mother"), the myth and the name of the first faith. */
  creator: string;
  myth: string;
  faith: string;
  prophecy: Prophecy;
  /** The Old Ruins: the vanished people and their relics. */
  lost?: string;
  relics?: Relic[];
  /** The Exiles: their ship. */
  arrival?: Arrival;
  /** The title card was shown (it is not shown again after loading). */
  told?: boolean;
  /** Given to a world saved before phase F: name, myth and characters, but it did not start this way. */
  legacy?: boolean;
}

/* ---- text pieces ---------------------------------------------------------------------- */

const ROOT_A = ['Var', 'Ost', 'Kal', 'Mer', 'Thal', 'Bry', 'Esk', 'Lun', 'Cor', 'Dra', 'Hal', 'Ith', 'Mor', 'Sel', 'Tor', 'Vel', 'Ash', 'Ny', 'Ren', 'Ul', 'Zar', 'Fen'];
const ROOT_B = ['r', 'el', 'dra', 'en', 'is', 'ok', 'um', 'ara', 'ith', 'os', 'wyn', 'eth', 'an', 'or', 'ae', 'und', 'ia', 'ek', 'ol', 'ys'];

const NAME_FORMS: Record<IslandShape, string[]> = {
  great: ['The Isle of {R}', '{R}', 'Great {R}', 'The Green Isle of {R}'],
  archipelago: ['The {R} Isles', 'The Scattered Isles of {R}', 'The Shattered Reach of {R}', 'The Thousand Shores of {R}'],
  twin: ['The Twin Lands of {R}', '{R} and {Q}', 'The Divided Isle of {R}', 'The Two Shores of {R}'],
  ring: ['The Ring of {R}', "{R}'s Crown", 'The Lagoon of {R}', 'The Hollow Isle of {R}'],
  volcano: ["{R}'s Fire", 'The Burning Isle of {R}', 'Mount {R}', 'The Ember Isle of {R}'],
  long: ['The Long Reach of {R}', 'The Spine of {R}', "{R}'s Blade", 'The Narrow Isle of {R}'],
};

interface Creator {
  name: string;
  /** Subject, object, possessive. */
  s: string;
  o: string;
  p: string;
}

const her = { s: 'she', o: 'her', p: 'her' };
const him = { s: 'he', o: 'him', p: 'his' };
const it = { s: 'it', o: 'it', p: 'its' };
const them = { s: 'they', o: 'them', p: 'their' };

const CREATORS: Creator[] = [
  { name: 'Tide Mother', ...her },
  { name: 'Sky Whale', ...it },
  { name: 'Old Fox', ...him },
  { name: 'Ember King', ...him },
  { name: 'Salt Weaver', ...her },
  { name: 'Sleeping Giant', ...him },
  { name: 'Moon Heron', ...her },
  { name: 'Drowned God', ...him },
  { name: 'Thunder Ox', ...it },
  { name: 'Grey Wanderer', ...him },
  { name: 'Honey Queen', ...her },
  { name: 'First Fisher', ...him },
  { name: 'Coral Serpent', ...it },
  { name: 'Wind Sisters', ...them },
  { name: 'Lantern Child', ...it },
  { name: 'Stone Grandmother', ...her },
  { name: 'Black Gull', ...it },
  { name: 'Twin Moons', ...them },
  { name: 'Ash Hound', ...it },
  { name: 'Weeping Star', ...her },
  { name: 'Iron Bear', ...him },
  { name: 'Mist Singer', ...her },
  { name: 'Hollow King', ...him },
  { name: 'Green Lady', ...her },
];

const OPENINGS = [
  'In the beginning, ',
  'Before the first year, ',
  'Long ago, when the sea had no shores, ',
  'The old songs say that ',
  'Before there were names, ',
  'When the stars were still young, ',
];

/** What the creator did; {w} is the world's root name. */
const ACTS = [
  'raised {w} from the sea',
  'pulled {w} up on a fishing line',
  'dreamed {w} out of the morning fog',
  'carved {w} from a fallen star',
  'sang {w} out of the deep',
  'built {w} from the bones of a whale',
  'spat {w} out in a burst of fire',
  'wove {w} from seaweed and starlight',
  'dropped {w} like a pebble into the waves',
  'shaped {w} from warm ash',
  'woke {w} from under the ice',
  'stole {w} from the bottom of the sea',
  'grew {w} from a single seed',
  'breathed {w} out of a sleeping mountain',
  'stitched {w} together from three drifting rocks',
  'scooped {w} out of a storm',
  'knocked {w} loose from the moon',
  'traced {w} in the sand with one claw',
  'cooled {w} in the tears of a whale',
  'hammered {w} flat on an anvil of cloud',
];

/** Who the land was given to, fitting the start. */
const HEIRS: Record<StartKind, string[]> = {
  rivals: ['{p} two quarrelling sons', '{p} two jealous daughters', 'two twins who never agreed on anything', 'two children who both wanted the same hill'],
  empire: ['{p} proud eldest child and three small ones', 'one strong child and three timid ones', 'four children, though {s} loved only one', 'one child who grew tall and three who stayed small'],
  apart: [
    'two children who would not share a shore',
    'two lonely children, one on each side of the sea',
    '{p} two children, and then put the sea between them',
    'two children who could only meet by boat',
  ],
  exiles: [
    '{p} favourite child, and sent the other away over the sea',
    'one child who stayed and one who wandered',
    'two children; the younger was cast out and swore to return',
    'one child, and promised the other a ship',
  ],
  ruins: [
    'a people now forgotten, and later to two more',
    'the {l}, who vanished, and then to two new peoples',
    'those who came first, and those who came after',
    'the {l} first; when they were gone, to two others',
  ],
  scarce: ['two hungry children, with too little bread for both', 'two children and one basket of fruit', '{p} two children, and told them to share', 'two children, and kept the rain for {o}self'],
};

/** A second sentence; {S}/{s} subject, {o} object, {p} possessive. */
const ENDINGS = [
  'Since then, the sea has been listening.',
  'That is why the waves still whisper {p} name.',
  '{S} still sleeps beneath the highest peak.',
  'Every storm is {p} anger at their quarrels.',
  '{S} promised to return when the land forgets {o}.',
  'The first fire was {p} parting gift.',
  'Some say {s} watches from the clouds and keeps count.',
  'The gulls are {p} messengers.',
  '{S} left only one rule: never fish on the first day of spring.',
  'When the island grows old, {s} will want it back.',
  'The salt in the sea is {p} tears.',
  'The mountains are where {s} knelt to rest.',
  'Whoever hears {p} song is never lost.',
  'The first harvest was offered to {o}, and every one since.',
  'No one has seen {o} since, but the old ones leave bread on the shore.',
  '{S} sank into the deep, and the tides are {p} breathing.',
  'The stars are the lanterns {s} forgot to take along.',
  'Since that day, no bird sings at noon.',
  'The rivers run the way {s} walked away.',
  '{S} carved {p} name into the oldest stone, but no one can read it.',
];

const FAITH_FORMS = ['The Children of the {C}', 'The Way of the {C}', 'The Keepers of the {C}', "The {C}'s Faith", 'The Song of the {C}'];

/** Signs: as a time ("when …") and as a birth ("a child born …"). */
const OMENS: { key: string; when: string; under: string }[] = [
  { key: 'comet', when: 'the red comet returns', under: 'under the red comet' },
  { key: 'mountain', when: 'the mountain wakes', under: 'in the year the mountain wakes' },
  { key: 'eclipse', when: 'the sun goes dark at noon', under: 'in the shadow of a dark noon' },
  { key: 'sea', when: 'the sea climbs over the shore', under: 'on the day the sea climbs the shore' },
  { key: 'storm', when: 'the great storm comes', under: 'in the eye of the great storm' },
  { key: 'famine', when: 'the fields stay empty for three years', under: 'in the hungry years' },
  { key: 'twins', when: 'twins are born to a king', under: 'as a twin of royal blood' },
  { key: 'fool', when: 'a fool sits on a throne', under: 'to a fool' },
  { key: 'stag', when: 'a white stag is seen in the forest', under: 'on the night of the white stag' },
  { key: 'whale', when: 'a whale dies on the shore', under: 'beside a dying whale' },
  { key: 'fire', when: 'a city burns for three days', under: 'in the ashes of a burning city' },
  { key: 'frost', when: 'snow falls on the beaches', under: 'in the year snow falls on the beaches' },
  { key: 'tower', when: 'the tallest tower is finished', under: 'beneath the tallest tower' },
  { key: 'brothers', when: 'brothers draw swords against brothers', under: 'in a war between brothers' },
  { key: 'silence', when: 'no child is born for a whole year', under: 'after a year without children' },
  { key: 'bells', when: 'the bells ring by themselves', under: 'as the bells ring by themselves' },
  { key: 'stars', when: 'seven stars fall in one night', under: 'under seven falling stars' },
  { key: 'sails', when: 'a ship with black sails comes from the west', under: 'on a ship with black sails' },
  { key: 'mocked', when: 'a prophet is laughed at in three cities', under: 'to a prophet everyone laughs at' },
  { key: 'ruins', when: 'the old ruins speak', under: 'among the old ruins' },
  { key: 'drought', when: 'the rivers dry up', under: 'in the summer the rivers dry up' },
  { key: 'crown', when: 'a crown is found in the mud', under: 'beside a crown lost in the mud' },
];

/** What will happen: as a sentence and as what the child will do. {C} the creator. */
const DEEDS: { key: string; will: string; act: string }[] = [
  { key: 'unite', will: 'one ruler will unite the island', act: 'unite the island' },
  { key: 'eldestFalls', will: 'the eldest kingdom will fall', act: 'bring down the eldest kingdom' },
  { key: 'peace', will: 'the peoples will lay down their swords', act: 'end every war' },
  { key: 'newFaith', will: 'a new faith will sweep the land', act: 'found a faith that sweeps the land' },
  { key: 'greatCity', will: 'a village will become the greatest city', act: 'raise a village into the greatest city' },
  { key: 'dynastyEnds', will: 'the oldest royal line will end', act: 'end the oldest royal line' },
  { key: 'seaTakes', will: 'the sea will take back what it gave', act: 'watch the sea take back what it gave' },
  { key: 'foolKing', will: 'a fool will wear the crown', act: 'wear a crown, and be laughed at for it' },
  { key: 'exodus', will: 'a whole people will leave the island', act: 'lead a people across the sea' },
  { key: 'wonder', will: 'a wonder will outlast every king', act: 'build a wonder that outlasts every king' },
  { key: 'traitor', will: 'a trusted friend will betray a king', act: 'betray the one who trusts them most' },
  { key: 'marriage', will: 'two enemy houses will be joined by marriage', act: 'marry into an enemy house' },
  { key: 'invention', will: 'one invention will change everything', act: 'invent something that changes everything' },
  { key: 'hero', will: 'a hero will save a hundred lives', act: 'save a hundred lives' },
  { key: 'tyrant', will: 'a cruel ruler will rise and fall', act: 'rule cruelly and fall' },
  { key: 'lostIsland', will: 'a lost island will be found', act: 'find the lost island' },
  { key: 'vanish', will: 'one people will vanish from the island', act: 'see the last of a people' },
  { key: 'golden', will: 'a golden age will begin', act: 'begin a golden age' },
  { key: 'revolt', will: 'the villages will rise against the crown', act: 'lead the villages against the crown' },
  { key: 'voice', will: 'someone will speak again for the {C}', act: 'speak for the {C}' },
  { key: 'rebuild', will: 'a ruined city will live again', act: 'bring a ruined city back to life' },
];

const PROPHECY_FORMS = ['When {when}, {will}.', 'A child born {under} will {act}.', 'It is written: when {when}, {will}.', 'Mark this: a child born {under} will {act}.'];

/** The vanished people of the Old Ruins and their relics. */
const LOST = ['Ulmar', 'Tessari', 'Old Kin', 'Varga', 'Moth People', 'Sunken Folk', 'Aurel', 'Grey Builders'];
const RELICS = ['the Bronze Mask', 'the Star Map', 'the Singing Bowl', 'the Iron Seed', 'the Glass Crown', 'the Bone Flute', 'the Sun Disc', 'the Sealed Jar'];

/* ---- rolling --------------------------------------------------------------------------- */

const pick = <A>(rand: Rand, list: readonly A[]) => list[Math.floor(rand() * list.length)];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const round = (n: number) => Math.round(n * 100) / 100;

function rootName(rand: Rand, not = '') {
  for (let k = 0; k < 20; k++) {
    const r = pick(rand, ROOT_A) + pick(rand, ROOT_B);
    if (r !== not && r.length >= 3) return r;
  }
  return 'Varr';
}

/** A character for each realm of the start (and the islanders). */
function rollNatures(rand: Rand, start: StartKind, ids: People[]): Record<People, Nature> {
  const out = {} as Record<People, Nature>;
  for (const p of [...ids, 'islanders']) {
    const n: Nature = { war: rand() * 2 - 1, faith: rand() * 2 - 1, sea: rand() * 2 - 1, open: rand() * 2 - 1 };
    // Rivals start a little hotter, exiles and island peoples know the sea
    if (start === 'rivals') n.war = Math.min(1, n.war + 0.3);
    if (start === 'apart' || start === 'exiles' || p === 'islanders') n.sea = Math.min(1, n.sea + 0.35);
    out[p] = { war: round(n.war), faith: round(n.faith), sea: round(n.sea), open: round(n.open) };
  }
  return out;
}

/** The looks a start realm can have (the islanders' look stays theirs). */
const START_STYLES: Style[] = ['coast', 'forest', 'mountain', 'steppe'];

/** How many peoples a start begins with. */
const PEOPLE_COUNT: Record<StartKind, number> = { rivals: 2, empire: 3, apart: 2, exiles: 2, ruins: 2, scarce: 2 };

/**
 * The story seed of a world, the same for the same seed (and start, when it
 * was picked). Old saves without one get it from their seed, on the shape
 * they were made with (the great island).
 */
export function rollSaga(seed: string, opts: { start?: StartKind; shape?: IslandShape } = {}): Saga {
  const rand = randFor(seed, 'saga');
  const shape = opts.shape ?? pick(rand, SHAPES);
  const rolledStart = pick(rand, STARTS);
  const start = opts.start ?? rolledStart;
  const root = rootName(rand);
  const name = pick(rand, NAME_FORMS[shape]).replace('{R}', root).replace('{Q}', rootName(rand, root));
  // Update 5: the start realms get a name and a look (the land they live on decides nothing yet)
  const styles = [...START_STYLES].sort(() => rand() - 0.5).slice(0, PEOPLE_COUNT[start]);
  const names: string[] = [];
  const realms = [...styles, 'islanders' as const].map((style, i) => {
    const name = realmNameFor(rand, names);
    names.push(name);
    return { id: style === 'islanders' ? 'islanders' : `r${i + 1}`, name, style };
  });
  const peoples = realms.filter((r) => r.style !== 'islanders').map((r) => r.id);
  const natures = rollNatures(rand, start, peoples);
  const lost = start === 'ruins' ? pick(rand, LOST) : undefined;

  // The myth: opening, creator, deed, heirs, and one more sentence
  const c = pick(rand, CREATORS);
  const fill = (s: string) =>
    s
      .replace(/\{S\}/g, cap(c.s))
      .replace(/\{s\}/g, c.s)
      .replace(/\{o\}/g, c.o)
      .replace(/\{p\}/g, c.p)
      .replace(/\{l\}/g, lost ?? 'old ones')
      .replace(/\{C\}/g, c.name)
      .replace(/\{w\}/g, root);
  const opening = pick(rand, OPENINGS);
  const first = `${opening}the ${c.name} ${fill(pick(rand, ACTS))} and gave it to ${fill(pick(rand, HEIRS[start]))}.`;
  const myth = `${cap(first)} ${fill(pick(rand, ENDINGS))}`;
  const faith = pick(rand, FAITH_FORMS).replace('{C}', c.name);

  // The prophecy: a sign and what will happen
  const omen = pick(rand, OMENS);
  const deed = pick(rand, DEEDS);
  const form = pick(rand, PROPHECY_FORMS);
  const text = fill(form.replace('{when}', omen.when).replace('{under}', omen.under).replace('{will}', deed.will).replace('{act}', deed.act));

  return {
    name,
    root,
    shape,
    start,
    ...(opts.start && opts.start !== rolledStart ? { picked: true } : {}),
    peoples,
    natures,
    realms,
    creator: `the ${c.name}`,
    myth,
    faith,
    prophecy: { omen: omen.key, deed: deed.key, child: form.includes('child'), text },
    ...(lost ? { lost } : {}),
  };
}

/** Names for the relics of the vanished people. */
export function relicName(rand: Rand, lost: string, taken: string[]) {
  for (let k = 0; k < 20; k++) {
    const n = `${pick(rand, RELICS)} of the ${lost}`;
    if (!taken.includes(n)) return n;
  }
  return `a relic of the ${lost}`;
}

/** A realm's character (realms.ts), else the saga's, else all middle (wanderers, worlds without a saga). */
export function natureOf(saga: Saga | null | undefined, p: People): Nature {
  return natureOfRealm(p) ?? saga?.natures[p] ?? { war: 0, faith: 0, sea: 0, open: 0 };
}

/** For the tests and the panel: how many pieces each text has. */
export const PIECES = {
  myth: OPENINGS.length + CREATORS.length + ACTS.length + Object.values(HEIRS).flat().length + ENDINGS.length,
  prophecy: OMENS.length + DEEDS.length + PROPHECY_FORMS.length,
};
