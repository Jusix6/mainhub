/**
 * Draws the island. The map lives in an offscreen canvas (one pixel buffer of
 * 1280 × 800); only dirty tiles are redrawn into it. Every frame the visible
 * part is copied to the screen with nearest-neighbour scaling (pixel look),
 * then people, animals, graves and puffs, the brush outline and the glow of
 * windows and fires go on top (no nights since Update 3). Figures are tiny pixel sprites drawn from strings.
 */
import { FURS } from './dogs';
import { colorOf, isRealm, type Style, styleOf } from './realms';
import { brushTiles, type BrushShape } from './brush';
import { GREY_HAIR, hasPower, stage, type Agent, type Human, type Look, type People, type Power, type Thought } from './agents';
import type { Camera } from './camera';
import { COLORS, paintTile, prepareLook, treeOf } from './tiles';
import { Sky } from './sky';
import { composeFigure, FIGURE_COLORS, FIGURE_H, FIGURE_W, FOOT_ROW, type FigureSpec, type HairStyle, type Hat, type Pattern, type Tool } from './figures';
import { Water } from './water';
import { Atlas } from './atlas';
import { darker, lighter, pal } from './palette';
import type { Sim } from './sim';
import { atWar, isWarrior, wallMax } from './war';
import { kingIds } from './kingdoms';
import { CONFETTI, festiveAt } from './culture';
import { ageIndex, knows } from './inventions';
import { SHOT_TIME, UNIT, type Unit } from './armies';
import { T, TILE, type Terrain, type World } from './world';
import { tileHash } from './rng';
import { dockOf, type Ship, type ShipKind } from './ships';
import { drawWonder } from './wonder-art';
import { progressOf } from './wonders';
import { claimTiles } from './territory';
import { livingRadius } from './roads';
import { SYMBOL_ICON } from './religion';
import { BALANCE } from './balance';
import type { House, Village } from './villages';
import { HALF_SIZE, type Building } from './town';
import { buildingColors, CAPITAL_HALL, houseArt, materials, PALACE, ruinArt, SMITHY, TAVERN, TEMPLE, TOWNHALL } from './house-art';
import { DECO, DECO_COLORS, decoOf, FIELD_COLORS, FOUNTAIN, HAY, SCARECROW, SQUARE_TREE } from './town-deco';
import { Effects } from './effects';

export { COLORS };
/** Cast shadows (Update 4, phase B): small things one pixel, buildings two to the right and one down. */
const SMALL: readonly [number, number] = [1, 1];
const BIG: readonly [number, number] = [2, 1];
/** Radius of a hurricane in tiles (balance.ts), for its spiral. */
const BALANCE_HURRICANE = BALANCE.disasters.hurricaneRadius;

// People are put together from layers in figures.ts (Update 4, phase C); asleep they lie flat.
const SLEEP = ['ohsccppo', 'ohsccppd', '.oooooo.'];
/** People are drawn at half a world pixel per figure pixel; the full figure shows from this zoom on. */
const FIGURE_SCALE = 0.5;
const FINE_ZOOM = 2;
/** Far away: little figures of the same size (h hair, s skin, j the realm's colour across the shoulders, c/p clothes, d shoes). */
const FAR_MAN = ['.hh.', '.ss.', 'jjjj', '.cc.', '.dd.'];
const FAR_MAN_WALK = ['.hh.', '.ss.', 'jjjj', '.cc.', 'd..d'];
const FAR_WOMAN = ['.hh.', 'hss.', 'jjjj', 'cccc', '.dd.'];
const FAR_WOMAN_WALK = ['.hh.', 'hss.', 'jjjj', 'cccc', 'd..d'];
const FAR_CHILD = ['hh', 'cc', 'dd'];
const FAR_CHILD_WALK = ['hh', 'cc', 'd.'];
const FAR_SLEEP = ['hsjcp'];
const SHEEP = ['.wwww..', 'wwwwwkk', 'wwwwwkk', '.wwwww.', '.k...k.'];
const SHEEP_COLORS = { w: '#ffffff', k: '#313638' };
const CHICKEN = ['..r.', '.wwy', 'www.', '.y..'];
const CHICKEN_COLORS = { r: '#e83b3b', w: '#ffffff', y: '#fbb954' };
const WOLF = ['.....g.g', 'g...gggg', 'gggggggk', '.gggggg.', '.d.d.d.d'];
const WOLF_RUN = ['.....g.g', '.g..gggg', 'gggggggk', '.gggggg.', 'd.d...d.'];
const WOLF_COLORS = { g: '#9babb2', k: '#2e222f', d: '#625565' };
/** Dogs (Update 5, phase D): smaller than wolves, in many fur colours, wagging their tail. */
const DOG = ['t....f.', '.t..ffk', '.fffff.', '.d.d.d.'];
const DOG_WAG = ['.....f.', 'tt..ffk', '.fffff.', '.d.d.d.'];
const DOG_RUN = ['.....f.', 'tt..ffk', '.fffff.', 'd.d..d.'];
const DOG_COLORS = FURS.map((c) => ({ f: c.f, t: c.f, d: c.d, k: '#2e222f' }));
/** The scrap heap at the edge of a place: earth, bones and leftovers. */
const HEAP = ['..wb..', '.bwbb.', 'bbgbwb'];
const HEAP_COLORS = { b: '#966c6c', w: '#ffffff', g: '#676633' };
/** Buildings that stand outside a city wall: pens, mills and the ones by the water. */
const OUTSIDE_WALL = new Set<string>(['wall', 'pen', 'windmill', 'harbor', 'lighthouse', 'castle']);

/** Horses (phase F): wild on the grass, or carrying a rider. */
const HORSE = ['......h.', '.....hhk', 'mhhhhhh.', '.hhhhhh.', '.h.h.h.h', '.d.d.d.d'];
const HORSE_RUN = ['......h.', '.....hhk', 'mhhhhhh.', '.hhhhhh.', 'h..hh..h', 'd..dd..d'];
const HORSE_COLORS = { h: '#9e4539', m: '#313638', k: '#313638', d: '#313638' };
/** Cows (Update 3): white with black patches. */
const COW = ['.......hh', 'wwkwwwwwk', 'wkkwwkwww', 'wwwwkkww.', '.w.w..w.w', '.k.k..k.k'];
const COW_COLORS = { w: '#ffffff', k: '#313638', h: '#fdcbb0' };
/** Sheds in the pens: a coop, a shelter, a stable. */
const SHED = ['.rrrrrr.', 'rrrrrrrr', '.wwwwww.', '.wDwwyw.', '.WDWWWW.'];
/** Ships and wrecks (phase G), bow to the right. f flag and c sails in the colour of the people. */
const SHIPS: Record<ShipKind, string[]> = {
  explorer: ['....f.....', '....ms....', '....mss...', '....msss..', '....mssss.', 'hhhhhhhhhh', '.HHHHHHHH.'],
  settler: ['...f....f...', '...ms...ms..', '...mss..mss.', '...msss.msss', '.pp.pp..pp..', 'hhhhhhhhhhhh', '.HHHHHHHHHH.'],
  // Update 5, phase E: the trader wide and round, a light sail with a coin, barrels and crates, a small white flag
  trader: [
    '......w.......',
    '......mw......',
    '......mss.....',
    '......msss....',
    '......msoos...',
    '......msooss..',
    '.bCC..msssss..',
    '.bCCC.mssssss.',
    '.hhhhhhhhhhhh.',
    'hhhhhhhhhhhhhh',
    '.HHHHHHHHHHHH.',
    '...HHHHHHHH...',
  ],
  warship: [],
};
const SHIP_COLORS = { h: '#9e4539', H: '#4c3e24', m: '#4c3e24', s: '#ffffff', p: '#fca790', C: '#9e4539', k: '#2e222f' };
const TRADER_COLORS = { ...SHIP_COLORS, w: '#ffffff', o: '#f9c22b', b: '#9e4539', C: '#e6904e' };
/**
 * The warship (Update 5, phase E): long and narrow with a pointed bow, sails in
 * the colour of the realm with its arms (a golden cross), shields at the rail,
 * cannon ports once gunpowder is known (else oars), the big realm flag and in
 * a war the red war flag on the second mast.
 */
function warshipRows(war: boolean, guns: boolean): string[] {
  const rows = [
    '...mfff.....mrr.....',
    '...mffff....mrrr....',
    '...m........m.......',
    '...mccc.....mccc....',
    '...mcacc....mcacc...',
    '...maaac....maaac...',
    '...mcacc....mcacc...',
    '...mcccc....mccccc..',
    '.xyxyxyxyxyxyxyxy...',
    'hhhhhhhhhhhhhhhhhhhh',
    '.HHHHHHHHHHHHHHHHH..',
    guns ? '..HkHkHkHkHkHkHH....' : '..HHHHHHHHHHHHHH....',
    guns ? '....................' : '..o.o.o.o.o.o.o.....',
  ];
  return war ? rows : rows.map((r) => r.replace(/r/g, '.'));
}
const WARSHIPS = [warshipRows(false, false), warshipRows(false, true), warshipRows(true, false), warshipRows(true, true)];
const WAR_COLORS = { ...SHIP_COLORS, a: '#f9c22b', y: '#9babb2', r: '#e83b3b', o: '#4c3e24', h: '#7a3045', H: '#45293f' };
/** Little badges over ships (screen pixels, Update 5 phase E): a coin for traders, a sword for warships. */
const COIN_ICON = ['.ooo.', 'oyyyo', 'oyoyo', 'oyyyo', '.ooo.'];
const SWORD_ICON = ['....s', '...s.', 'g.s..', '.g...', 'h.g..'];
const ICON_COLORS: Record<string, string> = { o: '#f79617', y: '#f9c22b', s: '#ffffff', g: '#f9c22b', h: '#cd683d' };
const WRECK = ['..m.......', '...m......', 'hh.hhh.hh.', '.HH.HHH...'];
// Buildings, bottom centre on the tile (houses, town hall, temple, smithy, tavern and palace: house-art.ts).
const HOUSE_COLORS = { w: '#cd683d', W: '#9e4539', g: '#c7dcd0', G: '#9babb2', y: '#484a77', D: '#4c3e24' };
// Town buildings (Phase 8), bottom centre on their tile. r/R roof (people colours
// where it makes sense), w/W wood, g/G stone, y window, D door, o forge glow,
// k chimney, b bell, c/f goods, p columns, T marble.
const GRANARY = ['...ssss...', '..ssssss..', '.ssssssss.', 'ssssssssss', '.wwwwwwww.', '.wWwwwwWw.', '.wwwDDwww.', '.wWwDDwWw.', '.wwwDDwww.', '.WWWWWWWW.'];
const MARKET = ['rwrwrwrwrwr', 'rwrwrwrwrwr', '.b...b...b.', '.bcyfbcfyb.', '.b...b...b.'];
/** Buildings of later ages (phase E): the windmill's sails are drawn turning on top. */
const WINDMILL = ['...k...', '..www..', '..wyw..', '..www..', '.wwwww.', '.wwDww.', '.WWDWW.'];
const LIBRARY = ['....rr....', '...rrrr...', '..rrrrrr..', '.rrrrrrrr.', 'TTTTTTTTTT', '.p.p..p.p.', '.p.pccp.p.', '.p.pffp.p.', '.p.pDDp.p.', 'TTTTDDTTTT'];
/** A barracks (phase F): a long hall with a red flag. */
const BARRACKS = ['........cc', '........kc', '........k.', '.RRRRRRRk.', 'RRRRRRRRRR', '.gwwwwwwg.', '.gyw..wyg.', '.gwwDDwwg.', '.GWWDDWWG.'];
/** A harbor (phase G): a boat shed with a crane; the pier is drawn on the water next to it. */
const HARBOR = ['.......kkk', '.......k.y', '..RRRR.k..', '.RRRRRRk..', 'RRRRRRRRk.', '.wwwwwww..', '.wDwwyww..', 'WWDWWWWWW.'];
const FACTORY = ['........k.', '........k.', 'nnnnnnn.k.', 'nNnnNnnnkn', 'nnnnnnnnnn', 'nyynyynyyn', 'nnnnnnnnnn', 'nyynDDnyyn', 'NNNNDDNNNN'];
/** Update 3, phase C: buildings of every age, market stalls, yurts of the steppe. */
const TOTEM = ['.c...c.', 'cc.k.cc', '.ckkkc.', '..kfk..', '..kkk..', '..ckc..', '..kkk..', '..kfk..', '..kkk..', '..kck..', '..kkk..', '.mmmmm.'];
const SMOKEHOUSE = ['.......k.', '..hhhhhk.', '.hhhhhhhh', 'hhhhhhhhh', '.wwwwwww.', '.wWwwwWw.', '.wwwDwww.', '.wwwDwww.', '.WWWDWWW.'];
const WELL = ['.kkkkk.', '.k...k.', '.k.q.k.', '.k.q.k.', 'ggggggg', 'GuuuuuG', 'ggggggg', 'GGGGGGG'];
const ALTAR = ['...y.y...', '...oyo...', '.ggggggg.', '..g...g..', '..g...g..', '.GGGGGGG.'];
const WAREHOUSE = ['..RRRRRRRR..', '.RRRRRRRRRR.', 'RRRRRRRRRRRR', '.wwwwwwwwww.', '.wywwwwwwyw.', '.wwwWWWWwww.', '.wwwWmmWwww.', '.wwwWmmWwww.', '.WWWWmmWWWW.'];
const CATHEDRAL = [
  '..G.......G..',
  '.ggg.....ggg.',
  '.ggg.....ggg.',
  '.gyg..r..gyg.',
  '.ggg.rrr.ggg.',
  '.ggrrrrrrrgg.',
  '.grrrrrrrrrg.',
  'ggggggggggggg',
  'gGgggcfcgggGg',
  'gGggcfcfcggGg',
  'gGgggcfcgggGg',
  'ggggggggggggg',
  'gyggggDggggyg',
  'gggggDDDggggg',
  'GGGGGDDDGGGGG',
];
const UNIVERSITY = ['......b......', '.....rrr.....', '.....ryr.....', '..rrrrrrrrr..', '.rrrrrrrrrrr.', 'TTTTTTTTTTTTT', 'TyyTyyTyyTyyT', 'TTTTTTTTTTTTT', 'TyyTyyDDTyyTT', 'TTTTTTDDTTTTT'];
const THEATER = ['.....fff.....', '...rrrrrrr...', '.rrrrrrrrrrr.', 'TTTTTTTTTTTTT', 'TpcccccccccpT', 'TpcfcccccfcpT', 'TpcccccccccpT', 'TpccccDccccpT', 'TTTTTDDDTTTTT'];
const MUSEUM = ['......f......', '.....TTT.....', '...TTTTTTT...', '.TTTTTTTTTTT.', 'TTTTTTTTTTTTT', '.p.p.p.p.p.p.', '.p.p.p.p.p.p.', '.p.p.pDp.p.p.', 'TTTTTDDDTTTTT'];
const OBSERVATORY = ['.......q.', '...ggg.q.', '..ggggqq.', '.gggggqg.', '.ggggggg.', 'ggggggggg', 'gyggggyGg', 'gggDDgggg', 'GGGDDGGGG'];
const STATION = ['......f......', '.....kfk.....', '.nnnnnnnnnnn.', 'nnnnnnnnnnnnn', 'nyynyynyynyyn', 'nnnnnnnnnnnnn', 'nyynnDDDnnyyn', 'NNNNNDDDNNNNN'];
const LIGHTHOUSE = ['..qqq..', '.qfffq.', '..qqq..', '..ccc..', '..zzz..', '..ccc..', '.zzzzz.', '.ccccc.', '.zzzzz.', '.ccccc.', '.zzzzz.', '.ccccc.', 'ggggggg'];
const PARK = ['.LL.....LL.', 'LLLL...LLLL', '.LL..f..LL.', '..k.fef.k..', '..k..e..k..', '.mmm...mmm.'];
const FARM = ['....rrr....', '...rrrrr...', '..rrrrrrr..', '.rrrrrrrrr.', 'nnnnnnnnnnn', 'nNnnnnnnnNn', 'nnnnWWWnnnn', 'nnnnWzWnnnn', 'NNNNWWWNNNN'];
const STALLS = ['cfcfc.rwrwr.ufufu', 'cfcfc.rwrwr.ufufu', '.k.k...k.k...k.k.', '.kyk...kck...kfk.', '.k.k...k.k...k.k.'];
/** Buildings drawn in the peoples' materials by house-art.ts, and the important ones that stand raised. */
const DRAWN = new Set(['townhall', 'temple', 'smithy', 'tavern', 'palace']);
const RAISED = new Set(['townhall', 'temple', 'palace', 'cathedral', 'library', 'university', 'museum', 'theater']);
const BUILDING_SPRITES: Record<string, string[]> = {
  totem: TOTEM,
  smokehouse: SMOKEHOUSE,
  well: WELL,
  altar: ALTAR,
  warehouse: WAREHOUSE,
  tavern: TAVERN,
  cathedral: CATHEDRAL,
  palace: PALACE,
  university: UNIVERSITY,
  theater: THEATER,
  museum: MUSEUM,
  observatory: OBSERVATORY,
  station: STATION,
  lighthouse: LIGHTHOUSE,
  park: PARK,
  farm: FARM,
  granary: GRANARY,
  smithy: SMITHY,
  market: MARKET,
  temple: TEMPLE,
  townhall: TOWNHALL,
  windmill: WINDMILL,
  library: LIBRARY,
  factory: FACTORY,
  barracks: BARRACKS,
  harbor: HARBOR,
};
const BUILDING_COLORS = {
  s: '#9e4539',
  w: '#cd683d',
  W: '#9e4539',
  g: '#c7dcd0',
  G: '#9babb2',
  y: '#484a77',
  D: '#4c3e24',
  o: '#f79617',
  k: '#4c3e24',
  b: '#f9c22b',
  c: '#e83b3b',
  f: '#f9c22b',
  T: '#c7dcd0',
  p: '#ffffff',
  n: '#9e4539',
  N: '#6e2727',
  // Update 3
  h: '#fbb954',
  m: '#6e2727',
  q: '#3e3546',
  u: '#4d9be6',
  z: '#ffffff',
  e: '#e83b3b',
  L: '#239063',
};

const SITE = ['.b......b.', '.bbbbbbbb.', '.b..b...b.', '.b..b...b.', '.bbbbbbbb.', '.b..b...b.', '.b......b.'];
const SITE_COLORS = { b: '#cd683d' };
const FIRE_A = ['..y..', '.yoy.', '.ooo.', 'lllll'];
const FIRE_B = ['.y...', '.oy..', '.ooo.', 'lllll'];
const FIRE_COLORS = { y: '#f9c22b', o: '#f79617', l: '#6e2727' };
const LOGS = ['.ll.', 'llll', 'llll'];
const STONES = ['.s.', 'sss'];
const BASKET = ['r.y', 'bbb', 'bbb'];
const STORE_COLORS = { l: '#9e4539', s: '#9babb2', r: '#e83b3b', y: '#f9c22b', b: '#ab947a' };

const THOUGHTS: Record<Thought, string[]> = {
  heart: ['.r.r.', 'rrrrr', 'rrrrr', '.rrr.', '..r..'],
  sword: ['....g', '...g.', 'b.g..', '.b...', 'b.b..'],
  tear: ['..u..', '.uu..', '.uuu.', 'uuuuu', '.uuu.'],
  food: ['..l..', '.rrr.', 'rrrrr', 'rrrrr', '.rrr.'],
  note: ['..kk.', '..k.k', '..k..', 'kkk..', 'kkk..'],
  light: ['..y..', 'y.y.y', '.yyy.', 'yyyyy', '.yyy.'],
  happy: ['.....', '.k.k.', '.....', 'k...k', '.kkk.'],
  sad: ['.....', '.k.k.', '.....', '.kkk.', 'k...k'],
};
/** A holy place (Update 3): a small shrine of stone with a light. */
const SHRINE = ['..y..', '.yfy.', '..g..', '.ggg.', 'gGgGg', 'GGGGG'];
const SHRINE_COLORS = { y: '#f9c22b', f: '#ffffff', g: '#c7dcd0', G: '#9babb2' };
const THOUGHT_COLORS: Record<string, string> = { r: '#e83b3b', g: '#9babb2', b: '#9e4539', u: '#4d9be6', l: '#1ebc73', k: '#2e222f', y: '#fbb954' };
/** Blades: a flint knife without a weapon from the smith, then bronze and iron swords. */
const BLADE = { flint: '#ab947a', bronze: '#e6904e', iron: '#c7dcd0' };
/** Units that carry something else than a sword or club (phase F). */
const GEAR = new Set<Unit>(['spear', 'archer', 'crossbow', 'musketeer', 'catapult', 'cannon']);
const BOAT = ['w......w', 'wwwwwwww', '.WWWWWW.'];
/** A statue of marble on a stone base (Phase 12). */
const STATUE = ['..m..', '.mmm.', 'm.m.m', '..m..', '.mmm.', '.m.m.', 'ppppp', '.PPP.'];
const STATUE_COLORS = { m: '#c7dcd0', p: '#9babb2', P: '#7f708a' };
const BOAT_COLORS = { w: '#cd683d', W: '#9e4539' };
const GRAVE = ['.GGG.', 'GGgGG', 'GgggG', 'GGgGG', 'GGGGG', 'ddddd'];
const GRAVE_COLORS = { G: '#9babb2', g: '#7f708a', d: '#966c6c' };

/* ---- people: sprite, looks and the editor preview (shared) ---------------------------- */

interface PersonLook {
  id?: number | string;
  female: boolean;
  hair: string;
  skin: string;
  people: People;
  look?: Look;
  powers?: Power[];
  job?: string;
}

/** What each job holds in the hand. */
const JOB_TOOL: Record<string, Tool> = {
  farmer: 'hoe',
  fisher: 'rod',
  woodcutter: 'axe',
  stonemason: 'pick',
  miner: 'pick',
  smith: 'hammer',
  builder: 'hammer',
  artist: 'brush',
  soldier: 'sword',
  shepherd: 'crook',
  priest: 'book',
  missionary: 'book',
};
/** The pattern of each style's clothes and the headwear some of them wear (Update 5: worn by the members of a realm of that style). */
const STYLE_PATTERN: Record<Style, Pattern> = { coast: 'stripes', forest: 'cloak', mountain: 'fur', steppe: 'leather', islanders: 'linen' };
const STYLE_HAT: Record<Style, [Hat, number]> = { coast: ['band', 0.35], forest: ['hood', 0.4], mountain: ['fur', 0.5], steppe: ['fur', 0.3], islanders: ['flower', 0.5] };
/** Update 5: everyone's own clothes, plain colours that never look like a realm's. */
const CLOTHES = ['#ab947a', '#966c6c', '#7f708a', '#625565', '#92a984', '#547e64', '#b2ba90', '#694f62', '#9e4539', '#cd683d', '#676633', '#374e4a'];
/** Outline of the main characters: a fine light rim instead of the dark one. */
const DARK_RIM = '#2e222f';
const LIGHT_RIM = '#fbff86';

/** A stable number per person for the looks that are not saved (build, hair style, hat). */
function looksHash(id: number) {
  let x = (id + 0x9e3779b9) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

/**
 * The layers of a person's figure: build, hair, beard, headwear and the
 * pattern of the clothes, from their people, age, rank and own looks.
 * Pose, frame and tool are filled in by the caller.
 */
function baseSpec(p: PersonLook, shown: 'child' | 'adult' | 'old', rank: { hat?: Hat; robe?: boolean; mail?: boolean } = {}): FigureSpec {
  const r = looksHash(typeof p.id === 'number' ? p.id : 0);
  const look = p.look;
  let hair: HairStyle = look
    ? look.hairStyle
    : p.female
      ? (['long', 'long', 'bun', 'braid'] as const)[r % 4]
      : shown === 'old' && r % 5 < 2
        ? 'bald'
        : (['short', 'short', 'spiky', 'bald', 'short'] as const)[r % 5];
  if (shown === 'child' && hair === 'bald') hair = 'short';
  const beard = look ? look.beard : !p.female && shown !== 'child' && (r >>> 4) % 10 < (shown === 'old' ? 6 : 3);
  let hat: Hat = 'none';
  if (rank.hat) hat = rank.hat;
  else if (look) hat = look.hat;
  else if (rank.robe) hat = 'none';
  else if (p.job === 'farmer' && (r >>> 8) % 2 === 0) hat = 'straw';
  else if (isRealm(p.people)) {
    const [kind, share] = STYLE_HAT[styleOf(p.people)];
    if (((r >>> 10) % 100) / 100 < share && (kind !== 'flower' || p.female)) hat = kind;
  }
  if (shown === 'child' && hat !== 'flower') hat = 'none';
  const build = (r >>> 14) % 6;
  return {
    age: shown,
    female: p.female,
    build: build < 4 ? 0 : build === 4 ? 1 : 2,
    hair,
    beard,
    hat,
    pattern: rank.mail ? 'mail' : rank.robe ? 'robe' : isRealm(p.people) ? STYLE_PATTERN[styleOf(p.people)] : 'plain',
    sash: isRealm(p.people) && shown !== 'child',
    tool: null,
    pose: 'stand',
    frame: 0,
  };
}

const colorCache = new Map<string, Record<string, string>>();
/** The colours of a figure: skin, hair, clothes, outline and blade on top of the fixed ones. */
function figureColors(p: PersonLook, shown: 'child' | 'adult' | 'old', rim: string, blade: string): Record<string, string> {
  // Update 5: own clothes for everyone (or the editor's colour), the realm shows in the sash
  const realm = colorOf(p.people);
  const cloth = p.look?.cloth ?? CLOTHES[(looksHash(typeof p.id === 'number' ? p.id : 0) >>> 18) % CLOTHES.length];
  const dark = darker(cloth);
  const hair = shown === 'old' ? GREY_HAIR : p.hair;
  const key = `${p.skin}${hair}${cloth}${dark}${rim}${blade}${realm.cloth}`;
  let c = colorCache.get(key);
  if (!c) {
    c = { ...FIGURE_COLORS, o: rim, s: pal(p.skin), e: '#2e222f', h: pal(hair), c: pal(cloth), p: pal(dark), d: '#4c3e24', z: blade, j: pal(realm.cloth) };
    colorCache.set(key, c);
  }
  return c;
}

/** The editor preview: the person drawn big on its own canvas (pixel look). */
export function paintPreview(canvas: HTMLCanvasElement, p: PersonLook & { age: number; king?: boolean; prophet?: boolean }) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const age = p.age < 15 ? 'child' : p.age >= 60 ? 'old' : 'adult';
  const shown = age === 'old' && hasPower(p, 'eternalYouth') ? 'adult' : age;
  // A crown for a king or queen (the Book of the World's portraits)
  const spec = baseSpec(p, shown, { hat: p.king && shown !== 'child' ? 'crown' : undefined, robe: p.job === 'priest' || p.job === 'missionary' || p.prophet });
  spec.tool = shown === 'child' ? null : shown === 'old' ? 'cane' : (JOB_TOOL[p.job ?? ''] ?? null);
  const fig = composeFigure(spec);
  const colors = figureColors(p, shown, DARK_RIM, BLADE.iron);
  // Crop to what is drawn, then scale it up to fit
  let x0 = fig.w;
  let x1 = 0;
  let y0 = fig.h;
  let y1 = 0;
  fig.rows.forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (!colors[c]) return;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }),
  );
  const scale = Math.max(1, Math.floor(Math.min(canvas.width / 12, canvas.height / 13)));
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const ox = Math.round((canvas.width - (x1 - x0 + 1) * scale) / 2);
  const oy = Math.round(canvas.height - (y1 - y0 + 2) * scale);
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const c = colors[fig.rows[y][x]];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(ox + (x - x0) * scale, oy + (y - y0) * scale, scale, scale);
    }
}

export class Renderer {
  private readonly ctx: CanvasRenderingContext2D;
  /** Every letter sprite, painted once (Update 4). */
  private readonly atlas = new Atlas();
  /** Particles, life around, effects of events and their sounds (Update 4, phase E). */
  readonly effects = new Effects(this.atlas);
  /** The moving water over the map (Update 4). */
  private readonly water: Water;
  private map: HTMLCanvasElement;
  private mapCtx: CanvasRenderingContext2D;
  private image: ImageData;
  private px: Uint32Array;
  private dpr = 1;
  private selected: number | null = null;
  /** Names over the main characters (Update 4, phase C), from zoom 3: [x, y, name] in world px. */
  private heroNames: [number, number, string][] = [];
  /** Update 5, phase E: badges over ships [x, y in world px, kind, attacking], refreshed every frame. */
  private shipIcons: [number, number, 'coin' | 'sword', boolean][] = [];
  /** «First cart!» signs on the map, for five seconds (real time). */
  private firstSigns: { x: number; y: number; text: string; until: number }[] = [];
  /** Icons of the inventions (the newest one on every village sign) and the text of a «First …!» sign. */
  inventionIcons: Record<string, string> = {};
  firstLabel: (w: string) => string | null = () => null;
  /** Update 3: the house or building whose profile is open (a golden frame). */
  selectedBuilding: { kind: string; village: number; x: number; y: number; id?: number } | null = null;
  /** Update 3, phase D: the places tinted in the colour of their faith (Religions tab). */
  faithView = false;
  /** Update 3, phase B: how the land is shown (key G): tinted with borders, stronger, or not at all. */
  borders: 'normal' | 'strong' | 'off' = 'normal';
  /** Tiles a city wall must not cover, per place (see wallBusy). */
  private busyCache = new Map<number, { key: string; set: Set<number> }>();
  /** Where the blocks and towers of each city wall stand (i < 0: towers). */
  private wallCache = new Map<number, { key: string; list: { i: number; x: number; y: number }[] }>();
  /** The tint of the land, one pixel per tile, and the borders, stones and hatching, rebuilt when land changes hands. */
  private readonly landCanvas: HTMLCanvasElement;
  private landKey = '';
  private landLines: { thin: Map<People, Path2D>; thick: Path2D; hatch: { people: People; path: Path2D }[]; stones: [number, number][] } | null = null;
  /** Window and fire spots (world px) that glow softly, with their size (0 window, 1 forge or shrine, 2 fire or lava). */
  private readonly lights: [number, number, number][] = [];
  /** Clouds, weather, halos and the mood of the age (Update 4, phase B). */
  private readonly sky = new Sky();
  /** The zoom of the frame being drawn: details close up, calm far away (Update 4, phase B). */
  private zoom = 1;
  /** The wind of the frame: −1 … 1 across the screen, and which way flags fly. */
  private windX = 0;
  private flagSide = 1;
  private flap = 4;
  /** Text after a village name when it lies in ruins. */
  ruinsLabel = 'ruins';
  /** Generals of the armies on the move (they carry a banner), refreshed every frame. */
  private generals = new Set<number>();
  /** The place whose profile is open: its sign is golden. */
  selectedVillage: number | null = null;
  /** Where the signs were drawn last frame (CSS px), for clicks. */
  private signs: { id: number; x: number; y: number; w: number; h: number }[] = [];
  /** Ruling kings and queens (a big crown), refreshed every frame. */
  private kings = new Set<number>();
  /** Names of the tiers for the signs ("town", "city"). */
  tierLabels: Record<string, string> = { town: 'town', city: 'city' };

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly world: World,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.map = document.createElement('canvas');
    this.mapCtx = this.map.getContext('2d')!;
    this.image = this.mapCtx.createImageData(1, 1);
    this.px = new Uint32Array(this.image.data.buffer);
    this.landCanvas = document.createElement('canvas');
    this.water = new Water(world);
    this.sizeMap();
  }

  /** The offscreen map as big as the world (old islands 1280 × 800, new worlds 2560 × 1600). */
  private sizeMap() {
    const w = this.world.w * TILE;
    const h = this.world.h * TILE;
    if (this.map.width === w && this.map.height === h && this.image.width === w) return;
    this.map.width = w;
    this.map.height = h;
    this.mapCtx = this.map.getContext('2d')!;
    this.image = this.mapCtx.createImageData(w, h);
    this.px = new Uint32Array(this.image.data.buffer);
    this.world.all = true;
  }

  /**
   * Land and borders (Update 3, phase B): the land of each people tinted in
   * its colour, a thin line where it meets free land, a thicker dark one
   * between two peoples, little border stones along them, and claimed land
   * hatched in the colour of whoever claims it. Rebuilt only when land
   * changes hands, a place changes people or the claims change.
   */
  private drawLand(cam: Camera, sim: Sim) {
    const world = this.world;
    const strong = this.borders === 'strong';
    const key = `${world.uid}|${world.ownerVersion}|${sim.claimsVersion}|${this.borders}|${sim.villages.map((v) => v.people).join(',')}`;
    if (key !== this.landKey || !this.landLines) {
      this.landKey = key;
      this.buildLand(sim, strong);
    }
    const { ctx } = this;
    const lines = this.landLines!;
    ctx.drawImage(this.landCanvas, 0, 0, world.w, world.h, 0, 0, world.w * TILE, world.h * TILE);
    ctx.lineCap = 'square';
    ctx.globalAlpha = strong ? 0.75 : 0.5;
    ctx.lineWidth = 1;
    for (const h of lines.hatch) {
      ctx.strokeStyle = colorOf(h.people).dark;
      ctx.stroke(h.path);
    }
    // The border in the people's colour on a dark edge, so it shows on grass and forest alike
    ctx.globalAlpha = strong ? 1 : 0.85;
    for (const [p, path] of lines.thin) {
      ctx.lineWidth = strong ? 2.2 : 1.6;
      ctx.strokeStyle = colorOf(p).dark;
      ctx.stroke(path);
      ctx.lineWidth = strong ? 1.1 : 0.7;
      ctx.strokeStyle = colorOf(p).cloth;
      ctx.stroke(path);
    }
    ctx.lineWidth = strong ? 3 : 2;
    ctx.strokeStyle = '#2e222f';
    ctx.stroke(lines.thick);
    ctx.globalAlpha = 1;
    ctx.lineCap = 'butt';
    // Border stones, once there is room to see them
    if (cam.zoom >= 1.6) {
      for (const [x, y] of lines.stones) {
        ctx.fillStyle = '#625565';
        ctx.fillRect(x - 1, y - 0.5, 2, 2);
        ctx.fillStyle = '#c7dcd0';
        ctx.fillRect(x - 1, y - 1, 2, 1.5);
      }
    }
  }

  private buildLand(sim: Sim, strong: boolean) {
    const world = this.world;
    const { w, h } = world;
    if (this.landCanvas.width !== w || this.landCanvas.height !== h) {
      this.landCanvas.width = w;
      this.landCanvas.height = h;
    }
    const peopleOf = new Map(sim.villages.map((v) => [v.id, v.people]));
    const at = (i: number) => (world.owner[i] >= 0 ? (peopleOf.get(world.owner[i]) ?? null) : null);
    const lctx = this.landCanvas.getContext('2d')!;
    const img = lctx.createImageData(w, h);
    const d = img.data;
    const rgb = new Map<People, [number, number, number]>();
    const alpha = strong ? 110 : 56;
    const thin = new Map<People, Path2D>();
    const thick = new Path2D();
    const stones: [number, number][] = [];
    const edge = (x0: number, y0: number, x1: number, y1: number, a: People | null, b: People | null, tx: number, ty: number) => {
      if (a && b) {
        thick.moveTo(x0, y0);
        thick.lineTo(x1, y1);
        if (tileHash(tx, ty, 91) < 0.16) stones.push([(x0 + x1) / 2, (y0 + y1) / 2]);
        return;
      }
      const p = (a ?? b)!;
      let path = thin.get(p);
      if (!path) thin.set(p, (path = new Path2D()));
      path.moveTo(x0, y0);
      path.lineTo(x1, y1);
      if (tileHash(tx, ty, 92) < 0.07) stones.push([(x0 + x1) / 2, (y0 + y1) / 2]);
    };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const p = at(i);
        if (p) {
          let c = rgb.get(p);
          if (!c) {
            const hex = colorOf(p).cloth;
            c = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
            rgb.set(p, c);
          }
          d[i * 4] = c[0];
          d[i * 4 + 1] = c[1];
          d[i * 4 + 2] = c[2];
          d[i * 4 + 3] = alpha;
        }
        // Edges to the right and below; none along the coast
        if (x + 1 < w) {
          const q = at(i + 1);
          if (p !== q && (p ? q || world.landTile(i + 1) : world.landTile(i))) edge((x + 1) * TILE, y * TILE, (x + 1) * TILE, (y + 1) * TILE, p, q, x, y);
        }
        if (y + 1 < h) {
          const q = at(i + w);
          if (p !== q && (p ? q || world.landTile(i + w) : world.landTile(i))) edge(x * TILE, (y + 1) * TILE, (x + 1) * TILE, (y + 1) * TILE, p, q, x + 1000, y);
        }
      }
    }
    lctx.putImageData(img, 0, 0);
    // Claimed land: stripes in the colour of the claimant
    const hatch = sim.claims.map((c) => {
      const path = new Path2D();
      for (const i of claimTiles(sim, c)) {
        const x = (i % w) * TILE;
        const y = ((i / w) | 0) * TILE;
        path.moveTo(x, y + TILE);
        path.lineTo(x + TILE, y);
        path.moveTo(x, y + TILE / 2);
        path.lineTo(x + TILE / 2, y);
        path.moveTo(x + TILE / 2, y + TILE);
        path.lineTo(x + TILE, y + TILE / 2);
      }
      return { people: c.by, path };
    });
    this.landLines = { thin, thick, hatch, stones };
  }

  resize(cssW: number, cssH: number) {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
  }

  /* ---- map buffer ---------------------------------------------------------- */

  /** Writes changed tiles into the offscreen map (and the water mask and foam of the moving sea). */
  flush() {
    const world = this.world;
    this.sizeMap();
    const W = world.w;
    const H = world.h;
    // Coasts or mountains changed: depth, height and relief around them look different now
    const changed = world.all ? null : prepareLook(world);
    if (changed === null || world.all) {
      prepareLook(world, true);
      this.water.size(this.map.width, this.map.height);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) this.paint(x, y);
      this.mapCtx.putImageData(this.image, 0, 0);
      this.water.putMask(0, 0, this.map.width, this.map.height);
      world.all = false;
      world.dirty.clear();
      return;
    }
    for (const i of changed) {
      const x = i % W;
      const y = (i / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (world.inside(x + dx, y + dy)) world.dirty.add(i + dy * W + dx);
    }
    if (!world.dirty.size) return;
    let x0 = W;
    let y0 = H;
    let x1 = 0;
    let y1 = 0;
    for (const i of world.dirty) {
      const x = i % W;
      const y = (i / W) | 0;
      this.paint(x, y);
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    world.dirty.clear();
    this.mapCtx.putImageData(this.image, 0, 0, x0 * TILE, y0 * TILE, (x1 - x0 + 1) * TILE, (y1 - y0 + 1) * TILE);
    this.water.putMask(x0 * TILE, y0 * TILE, (x1 - x0 + 1) * TILE, (y1 - y0 + 1) * TILE);
  }

  /** One tile into the map buffer, its open water into the mask, its foam into the foam atlas. */
  private paint(x: number, y: number) {
    const water = this.water;
    const foam = paintTile(this.world, this.px, x, y, { mask: water.bytes, foam: water.foamOut });
    water.tile(y * this.world.w + x, x, y, foam);
  }

  /* ---- screen ---------------------------------------------------------------- */

  /**
   * The brush (Update 5): exactly the tiles it hits, lightly filled, with one
   * outline around the whole shape (not a box per tile).
   */
  private drawBrush(brush: { x: number; y: number; size: number; shape: BrushShape }, cam: Camera) {
    const ctx = this.ctx;
    const tiles = brushTiles(brush.x, brush.y, brush.size, brush.shape);
    const lo = -Math.floor((brush.size - 1) / 2);
    const n = brush.size;
    const inside = new Uint8Array(n * n);
    for (const [x, y] of tiles) inside[(y - brush.y - lo) * n + (x - brush.x - lo)] = 1;
    const at = (x: number, y: number) => x >= 0 && y >= 0 && x < n && y < n && inside[y * n + x] === 1;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    for (const [x, y] of tiles) ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
    ctx.beginPath();
    const ox = (brush.x + lo) * TILE;
    const oy = (brush.y + lo) * TILE;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        if (!at(x, y)) continue;
        const px = ox + x * TILE;
        const py = oy + y * TILE;
        if (!at(x, y - 1)) (ctx.moveTo(px, py), ctx.lineTo(px + TILE, py));
        if (!at(x, y + 1)) (ctx.moveTo(px, py + TILE), ctx.lineTo(px + TILE, py + TILE));
        if (!at(x - 1, y)) (ctx.moveTo(px, py), ctx.lineTo(px, py + TILE));
        if (!at(x + 1, y)) (ctx.moveTo(px + TILE, py), ctx.lineTo(px + TILE, py + TILE));
      }
    ctx.strokeStyle = 'rgba(30, 20, 10, 0.55)';
    ctx.lineWidth = 3 / cam.zoom;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.lineWidth = 1.2 / cam.zoom;
    ctx.stroke();
  }

  /** One frame: map, life, brush outline, glow. */
  draw(cam: Camera, sim: Sim, brush: { x: number; y: number; size: number; shape: BrushShape } | null, selected: number | null = null) {
    this.selected = selected;
    const { ctx, dpr } = this;
    const s = cam.zoom * dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = COLORS.deep;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.imageSmoothingEnabled = false;
    // A battle close up shakes the picture a little (phase E)
    const [shx, shy] = this.effects.shake();
    const ox = (cam.vw / 2 - cam.x * cam.zoom + shx) * dpr;
    const oy = (cam.vh / 2 - cam.y * cam.zoom + shy) * dpr;
    ctx.setTransform(s, 0, 0, s, ox, oy);
    // Only the part of the map on screen (a big world is 2560 × 1600 pixels)
    const vx0 = Math.max(0, Math.floor(cam.x - cam.vw / 2 / cam.zoom) - 1);
    const vy0 = Math.max(0, Math.floor(cam.y - cam.vh / 2 / cam.zoom) - 1);
    const vx1 = Math.min(this.map.width, Math.ceil(cam.x + cam.vw / 2 / cam.zoom) + 1);
    const vy1 = Math.min(this.map.height, Math.ceil(cam.y + cam.vh / 2 / cam.zoom) + 1);
    if (vx1 > vx0 && vy1 > vy0) ctx.drawImage(this.map, vx0, vy0, vx1 - vx0, vy1 - vy0, vx0, vy0, vx1 - vx0, vy1 - vy0);
    // The moving sea: waves, glints, foam, fish (Update 4)
    this.water.draw(ctx, vx0, vy0, vx1, vy1);
    // Wind and weather of this frame (Update 4, phase B)
    this.zoom = cam.zoom;
    this.sky.update(sim);
    const wind = sim.weather;
    this.windX = Math.cos(wind.angle) * wind.strength;
    this.flagSide = Math.cos(wind.angle) >= 0 ? 1 : -1;
    this.flap = 2 + wind.strength * 7;
    this.effects.update(sim, { x0: vx0, y0: vy0, x1: vx1, y1: vy1, zoom: cam.zoom }, this.windX, this.sky.dark);
    if (cam.zoom >= 1.5) this.drawTreesInWind(sim, vx0, vy0, vx1, vy1);
    if (cam.zoom >= 1.5) this.drawFields(vx0, vy0, vx1, vy1);
    if (this.borders !== 'off') this.drawLand(cam, sim);
    this.drawScars(sim);
    this.drawLife(cam, sim);
    this.drawDisasters(sim);
    // Clouds drift over everything, the weather on top, then the glow of the lights
    this.sky.drawClouds(ctx, vx0, vy0, vx1, vy1);
    this.sky.drawWeather(ctx, sim, vx0, vy0, vx1, vy1, cam.zoom);
    this.sky.drawHalos(ctx, this.lights, sim.time);
    this.effects.drawRings(ctx);
    this.drawSelectedBuilding(sim, cam);
    // No fog on the screen any more (Update 3): the player always sees the whole world;
    // what the peoples know (world.fog) only steers explorers and discoveries

    if (brush) this.drawBrush(brush, cam);

    // Lit windows and fires: a small warm flicker, each at its own pace (always day since Update 3)
    ctx.fillStyle = '#f9c22b';
    for (const [lx, ly] of this.lights) {
      ctx.globalAlpha = 0.2 + 0.35 * (0.5 + 0.5 * Math.sin(sim.time * 3 + lx * 0.7 + ly * 1.3));
      ctx.fillRect(lx, ly, 1, 1);
    }
    ctx.globalAlpha = 1;
    // The colour of the age over the world, a flash when lightning strikes; the signs stay as they are
    this.sky.drawMood(ctx, this.canvas.width, this.canvas.height);
    this.sky.drawFlash(ctx, sim, this.canvas.width, this.canvas.height);
    this.drawLabels(cam, sim, this.ruinsLabel);
  }

  /* ---- villages ---------------------------------------------------------------- */

  /** Squares, storage, houses and building sites; window spots are kept for the night lights. */
  private drawVillages(sim: Sim, visible: (a: { x: number; y: number }) => boolean) {
    const ctx = this.ctx;
    this.lights.length = 0;
    this.trains(sim);
    this.holyPlaces(sim, visible);
    const capitals = new Set<number>();
    for (const k of sim.kingdoms.values()) capitals.add(k.capital);
    for (const v of sim.villages) {
      // Merged places are gone; a place settlers are still walking to is not there yet
      if (v.merged || v.trek) continue;
      if (!visible({ x: v.x + 0.5, y: v.y + 0.5 }) && !v.houses.some((h) => visible({ x: h.x + 0.5, y: h.y + 0.5 }))) continue;
      const cloth = colorOf(v.people);
      const roof = { r: cloth.cloth, R: cloth.dark };
      const cx = v.x * TILE + 4;
      const cy = v.y * TILE + 4;
      const tier = v.tier ?? 'village';
      const paved = tier !== 'village' && !v.ruin;

      // The square: a patch of trodden earth in a village, paving in towns and cities (Update 4, phase D)
      if (paved) this.square(cx, cy, tier === 'city');
      else {
        ctx.fillStyle = v.ruin ? 'rgba(155, 171, 178, 0.45)' : 'rgba(171, 148, 122, 0.75)';
        ctx.fillRect(cx - 9, cy - 5, 18, 11);
        ctx.fillRect(cx - 7, cy - 7, 14, 15);
      }

      // The wall around the houses: a palisade, stone with towers, a castle wall (Update 3)
      // The scrap heap where wolves come to eat (Update 5, phase D)
      if (v.dump && !v.ruin && this.zoom >= 1) this.figure(HEAP, HEAP_COLORS, v.dump.x * TILE + 4, v.dump.y * TILE + 6, false, undefined, true);

      if (!v.ruin && v.buildings.some((b) => b.kind === 'wall')) {
        const full = wallMax(sim, v);
        this.wall(sim, v, cx, cy, 1 - (v.wallHp ?? full) / full);
      }

      // Gardens, laundry, barrels, carts, lanterns and benches, close enough to see them
      if (this.zoom >= 1.5 && !v.ruin)
        for (const d of decoOf(v, sim)) {
          this.figure(DECO[d.kind][d.v], DECO_COLORS, d.x, d.y, false, SMALL, true);
          if (d.kind === 'lantern') this.lights.push([d.x, d.y - 5, 0]);
        }

      // Buildings and houses from back to front, so the ones in front overlap the ones behind them
      const order = this.order;
      order.length = 0;
      for (const b of v.buildings) order.push({ y: b.kind === 'pen' ? b.y - 3 : b.y, b });
      for (const h of v.houses) order.push({ y: h.y, h });
      order.sort((a, b) => a.y - b.y);
      const capital = capitals.has(v.id) && !v.ruin;
      for (const o of order) {
        if (o.b) this.building(sim, v, o.b, capital);
        else if (o.h) this.house(sim, v, o.h);
      }
      if (v.ruin) continue;

      // Statues next to the square, murals (a few bright pixels) on house walls
      for (const p of v.art ?? []) {
        const px = p.x * TILE + 4;
        const py = p.y * TILE + 8;
        if (p.kind === 'statue') {
          this.figure(STATUE, STATUE_COLORS, px, py, false, SMALL);
          continue;
        }
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = CONFETTI[(p.work + i) % 5];
          ctx.fillRect(px + 1 + (i % 3), py - 3 + Math.floor(i / 3), 1, 1);
        }
      }
      // Festival: bunting in all colours around the square
      if (festiveAt(v, sim)) {
        const n = 30;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          ctx.fillStyle = CONFETTI[i % 5];
          ctx.fillRect(Math.round(cx + Math.cos(a) * 18) - 1, Math.round(cy + Math.sin(a) * 12) - 1, 2, 2);
        }
      }

      const s = v.site;
      if (s) this.figure(SITE, SITE_COLORS, s.x * TILE + 4, s.y * TILE + 8, false, SMALL);

      // In the middle: the fire of a village, a tree or statue in a town, a fountain in a city
      if (!paved) {
        const flicker = Math.floor(sim.time * 8) % 2;
        this.figure(flicker ? FIRE_A : FIRE_B, FIRE_COLORS, cx, cy + 3, false);
        this.lights.push([cx, cy, 2]);
      } else if (tier === 'city') {
        this.figure(FOUNTAIN, DECO_COLORS, cx, cy + 4, false, SMALL);
        // The water sparkles
        const k = Math.floor(sim.time * 4) % 3;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(cx - 2 + k * 2, cy + 1, 1, 1);
        ctx.fillRect(cx, cy - 2 - (k % 2), 1, 1);
      } else if (v.id % 2) this.figure(SQUARE_TREE, DECO_COLORS, cx, cy + 4, false, SMALL);
      else this.figure(STATUE, STATUE_COLORS, cx, cy + 4, false, SMALL);

      // Storage next to the middle
      if (v.wood > 0) this.figure(LOGS, STORE_COLORS, cx + 7, cy + 4, false);
      if (v.stone > 0) this.figure(STONES, STORE_COLORS, cx + 7, cy - 1, false);
      if (v.food > 0) this.figure(BASKET, STORE_COLORS, cx - 7, cy + 4, false);

      // Banner in the colours of the people; it flies the way the wind blows (Update 4, phase B)
      const side = this.flagSide;
      const flap = Math.floor(sim.time * this.flap + v.id) % 2;
      ctx.fillStyle = '#6e2727';
      ctx.fillRect(cx - 7, cy - 12, 1, 9);
      ctx.fillStyle = cloth.cloth;
      ctx.fillRect(side > 0 ? cx - 6 : cx - 11, cy - 12, 4, 3);
      ctx.fillRect(side > 0 ? cx - 2 : cx - 12, cy - 12 + flap, 1, 2);
      // A league member: a pennant in the league's colour under it
      const league = sim.leagues.find((l) => l.members.includes(v.id));
      if (league) {
        ctx.fillStyle = pal(league.color);
        ctx.fillRect(side > 0 ? cx - 6 : cx - 10, cy - 9, 3, 2);
        ctx.fillRect(side > 0 ? cx - 6 : cx - 9, cy - 7, 2, 1);
      }
      // At war: a red war flag with crossed swords flies next to it
      if (atWar(sim, { people: v.people, village: v.id })) {
        const wave = Math.floor(sim.time * this.flap) % 2;
        // The flag flies to the side the wind blows to
        const fx = side > 0 ? cx + 7 : cx + 1;
        ctx.fillStyle = '#6e2727';
        ctx.fillRect(cx + 6, cy - 14, 1, 11);
        ctx.fillStyle = '#b33831';
        ctx.fillRect(fx, cy - 14, 5, 4);
        ctx.fillRect(side > 0 ? fx + 5 : fx - 1, cy - 14 + wave, 1, 3);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(fx + 1, cy - 13, 1, 1);
        ctx.fillRect(fx + 3, cy - 13, 1, 1);
        ctx.fillRect(fx + 2, cy - 12, 1, 1);
        ctx.fillRect(fx + 1, cy - 11, 1, 1);
        ctx.fillRect(fx + 3, cy - 11, 1, 1);
      }
    }
  }

  /** Buildings and houses of one place, sorted back to front (reused every frame). */
  private readonly order: { y: number; b?: Building; h?: House }[] = [];
  /** Building colours per people (and for ruins). */
  private readonly buildingPalettes = new Map<string, Record<string, string>>();

  private paletteOf(people: People, drawn: boolean, ruin: boolean) {
    const key = `${people}|${drawn ? 1 : 0}|${ruin ? 1 : 0}`;
    let out = this.buildingPalettes.get(key);
    if (out) return out;
    const cloth = colorOf(people);
    const { wood, stone } = materials(people);
    // The new buildings (house-art.ts) use their own letters; the older ones get the people's wood and stone
    out = drawn ? buildingColors(people) : { ...BUILDING_COLORS, w: wood.w, W: wood.W, g: stone.w, G: stone.W, r: cloth.cloth, R: cloth.dark };
    if (ruin) out = { ...out, r: '#9babb2', R: '#7f708a', l: '#c7dcd0', c: '#9babb2', s: '#9babb2', a: '#9babb2', o: '#3e3546' };
    this.buildingPalettes.set(key, out);
    return out;
  }

  /** One building of a place, with its lights, smoke, sparks and flags. */
  private building(sim: Sim, v: Village, b: Building, capital: boolean) {
    const ctx = this.ctx;
    const cloth = colorOf(v.people);
    const px = b.x * TILE + 4;
    let py = b.y * TILE + 8 - this.effects.hop(b.x, b.y);
    // Castles and pens are drawn in their own way (Update 3)
    if (b.kind === 'castle') {
      this.castle(px, b.y * TILE + 4, cloth, v.ruin, sim.time, capital);
      return;
    }
    if (b.kind === 'pen') {
      this.pen(b, { r: cloth.cloth, R: cloth.dark }, v.ruin);
      return;
    }
    // Middle Ages: the market gets stalls in all colours
    // The town hall of a capital without a castle or palace gets a higher tower
    const seat = capital && b.kind === 'townhall' && !v.buildings.some((o) => o.kind === 'castle' || o.kind === 'palace');
    const rows = seat ? CAPITAL_HALL : b.kind === 'market' && ageIndex(sim, v.people) >= 3 ? STALLS : BUILDING_SPRITES[b.kind];
    if (!rows) return;
    const colors = this.paletteOf(v.people, DRAWN.has(b.kind), v.ruin);
    // The important buildings stand raised on a base of stone with steps (Update 4, phase D)
    if (RAISED.has(b.kind) && !v.ruin) {
      this.podium(px, py, rows[0].length);
      py -= 2;
    }
    this.figure(rows, colors, px, py, false, BIG, true);
    if (v.ruin) return;
    const left = Math.round(px - rows[0].length / 2);
    const top = Math.round(py - rows.length);
    const time = sim.time;
    switch (b.kind) {
      case 'townhall':
        this.lights.push([left + 2, top + rows.length - 3, 0], [left + 9, top + rows.length - 3, 0]);
        this.flag(left + 6, top, seat ? '#f9c22b' : cloth.cloth, time, b.x, seat);
        break;
      case 'temple':
        this.lights.push([left + 2, top + 8, 1]);
        break;
      case 'smithy':
        this.lights.push([left + 10, top + 8, 1]);
        this.sparks(left + 10, top + 7, time, b.x * 3 + b.y);
        this.smoke(left + 10, top - 1, time, b.x * 5 + b.y, '#7f708a');
        break;
      case 'tavern':
        this.lights.push([left + 3, top + 6, 0], [left + 9, top + 6, 0], [left + 3, top + 10, 0]);
        break;
      case 'palace':
        this.lights.push([left + 4, top + 10, 0], [left + 13, top + 10, 0]);
        this.flag(left + 1, top + 2, cloth.cloth, time, b.x, false);
        this.flag(left + 17, top + 2, cloth.cloth, time, b.x + 1, false);
        if (capital) this.flag(left + 9, top, '#f9c22b', time, b.x + 2, true);
        break;
      case 'university':
      case 'station':
        this.lights.push([px - 2, py - 4, 0]);
        break;
      case 'altar':
        this.lights.push([px, py - 5, 1]);
        break;
      case 'lighthouse':
        this.lights.push([px, py - 12, 2]);
        break;
      case 'smokehouse':
        this.smoke(px + 3, py - 9, time, b.x * 5 + b.y, '#c7dcd0');
        break;
      case 'windmill':
        this.sails(px, py - 6, time);
        break;
      case 'factory':
        this.smoke(px + 3, py - 9, time, b.x * 7 + b.y, '#7f708a');
        break;
      case 'library':
        this.lights.push([px - 2, py - 4, 0]);
        break;
      case 'harbor':
        this.pier(b, px, py);
        break;
      case 'market':
        // Banks: gold coins at the market
        if (knows(sim, v.people, 'banking')) {
          ctx.fillStyle = '#f9c22b';
          ctx.fillRect(px - 3, py - 2, 2, 1);
          ctx.fillRect(px + 2, py - 2, 2, 1);
          ctx.fillRect(px - 2, py - 3, 1, 1);
        }
        break;
    }
  }

  /**
   * One house (Update 4, phase D): its people's style, one of three variants,
   * a pixel off the line here and there; smoke from the chimney, lit windows.
   */
  private house(sim: Sim, v: Village, h: House) {
    const ctx = this.ctx;
    const px = h.x * TILE + 4 + Math.floor(tileHash(h.x, h.y, 6) * 3) - 1;
    const py = h.y * TILE + 8 - this.effects.hop(h.x, h.y);
    const variant = Math.floor(tileHash(h.x, h.y, 5) * 3);
    if (v.ruin) {
      const art = ruinArt(variant);
      this.figure(art.rows, art.colors, px, py, false, SMALL, true);
      return;
    }
    const p = v.people;
    const st = styleOf(p);
    const stilts = h.level >= 1 && st !== 'steppe' && ((st === 'islanders' && h.level === 1) || ((st === 'coast' || st === 'islanders') && this.byWater(sim, h.x, h.y)));
    const art = houseArt(p, h.level, variant, stilts);
    this.figure(art.rows, art.colors, px, py, false, BIG, true);
    const left = Math.round(px - art.rows[0].length / 2);
    const top = Math.round(py - art.rows.length);
    for (let i = 0; i < art.windows.length && i < 2; i++) this.lights.push([left + art.windows[i][0], top + art.windows[i][1], 0]);
    // A thin wisp of smoke from the chimney, bent by the wind (none far away: a calm view)
    if (art.chimney && this.zoom >= 0.8) {
      const sx = left + art.chimney[0];
      const sy = top + art.chimney[1];
      const seed = ((h.x * 7 + h.y * 13) % 10) / 10;
      ctx.fillStyle = '#c7dcd0';
      for (let k = 0; k < 3; k++) {
        const t = (sim.time * 0.35 + k / 3 + seed) % 1;
        ctx.globalAlpha = 0.7 * (1 - t);
        ctx.fillRect(Math.round(sx + Math.sin((t + seed) * 6) * 1.5 + this.windX * t * 12), Math.round(sy - 1 - t * 10 * (1 - Math.abs(this.windX) * 0.5)), 2, 2);
      }
      ctx.globalAlpha = 1;
    }
  }

  /** The paved square of a town or city: cobbles in courses, a kerb around (painted once into the atlas). */
  private square(cx: number, cy: number, city: boolean) {
    const w = city ? 30 : 24;
    const h = city ? 22 : 18;
    const slot = this.atlas.custom(`square${w}`, w, h, (c, x0, y0) => {
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const ex = Math.min(x, w - 1 - x);
          const ey = Math.min(y, h - 1 - y);
          if (ex + ey < 2) continue;
          const kerb = ex === 0 || ey === 0 || ex + ey === 2;
          const course = Math.floor(y / 3);
          const joint = y % 3 === 2 || (x + (course % 2) * 2) % 4 === 3;
          c.fillStyle = kerb ? '#7f708a' : joint ? '#9babb2' : tileHash(x, y, 9) < 0.2 ? '#ab947a' : '#c7dcd0';
          c.fillRect(x0 + x, y0 + y, 1, 1);
        }
    });
    this.ctx.drawImage(this.atlas.canvas, slot.x, slot.y, w, h, cx - w / 2, cy - h / 2 + 1, w, h);
  }

  /** A base of stone with steps in front, under an important building of width w. */
  private podium(px: number, py: number, w: number) {
    const ctx = this.ctx;
    const x = Math.round(px - w / 2) - 1;
    const mid = Math.round(px);
    ctx.fillStyle = '#c7dcd0';
    ctx.fillRect(x, py - 3, w + 2, 1);
    ctx.fillStyle = '#9babb2';
    ctx.fillRect(x, py - 2, w + 2, 2);
    ctx.fillStyle = '#7f708a';
    ctx.fillRect(x, py - 1, w + 2, 1);
    // Steps up to the door
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(mid - 2, py - 2, 4, 1);
    ctx.fillStyle = '#c7dcd0';
    ctx.fillRect(mid - 3, py - 1, 6, 1);
  }

  /** A flag on a pole standing on (x, y), flying the way the wind blows; `big` for a capital. */
  private flag(x: number, y: number, color: string, time: number, seed: number, big: boolean) {
    const ctx = this.ctx;
    const h = big ? 8 : 5;
    const fw = big ? 5 : 3;
    const fh = big ? 3 : 2;
    ctx.fillStyle = '#4c3e24';
    ctx.fillRect(x, y - h, 1, h);
    const wave = Math.floor(time * this.flap + seed) % 2;
    const right = this.flagSide > 0;
    ctx.fillStyle = color;
    ctx.fillRect(right ? x + 1 : x - fw, y - h, fw, fh);
    ctx.fillRect(right ? x + 1 + fw : x - fw - 1, y - h + wave, 1, fh - 1);
  }

  /** Sparks flying out of the forge of a smithy. */
  private sparks(x: number, y: number, time: number, seed: number) {
    const ctx = this.ctx;
    for (let k = 0; k < 3; k++) {
      const t = (time * 1.6 + k / 3 + (seed % 7) / 7) % 1;
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = t < 0.4 ? '#fbff86' : '#f79617';
      ctx.fillRect(Math.round(x + Math.sin(k * 2.1 + seed) * 3 * t), Math.round(y - t * 5), 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  /** Scarecrows in the growing fields, hay bales on the harvested ones (Update 4, phase D). */
  private drawFields(vx0: number, vy0: number, vx1: number, vy1: number) {
    const world = this.world;
    const tx0 = Math.max(0, Math.floor(vx0 / TILE));
    const ty0 = Math.max(0, Math.floor(vy0 / TILE));
    const tx1 = Math.min(world.w - 1, Math.floor(vx1 / TILE));
    const ty1 = Math.min(world.h - 1, Math.floor(vy1 / TILE));
    for (let ty = ty0; ty <= ty1; ty++)
      for (let tx = tx0; tx <= tx1; tx++) {
        const i = ty * world.w + tx;
        if (world.tiles[i] !== T.FIELD) continue;
        const c = world.crop[i];
        if (c === 0) {
          if (tileHash(tx, ty, 31) < 0.2) this.figure(HAY[tileHash(tx, ty, 32) < 0.5 ? 0 : 1], FIELD_COLORS, tx * TILE + 4, ty * TILE + 6, false, SMALL, true);
        } else if (c >= 2 && tileHash(tx, ty, 33) < 0.06) this.figure(SCARECROW, FIELD_COLORS, tx * TILE + 4, ty * TILE + 7, false, SMALL, true);
      }
  }

  /**
   * Trees in the wind (Update 4, phase B): gusts run over the forest in the
   * direction of the wind; where one passes, the top of a tree leans a pixel
   * with it (an overlay from the atlas over the tree painted in the map).
   */
  private drawTreesInWind(sim: Sim, vx0: number, vy0: number, vx1: number, vy1: number) {
    const w = sim.weather;
    if (w.strength < 0.08) return;
    const world = this.world;
    const ca = Math.cos(w.angle);
    const sa = Math.sin(w.angle);
    const dir = ca >= 0 ? 1 : -1;
    const now = performance.now() / 1000;
    const edge = 1 - w.strength * 1.3;
    const tx0 = Math.max(0, Math.floor(vx0 / TILE));
    const ty0 = Math.max(0, Math.floor(vy0 / TILE));
    const tx1 = Math.min(world.w - 1, Math.floor(vx1 / TILE));
    const ty1 = Math.min(world.h - 1, Math.floor(vy1 / TILE));
    for (let ty = ty0; ty <= ty1; ty++)
      for (let tx = tx0; tx <= tx1; tx++) {
        if (world.tiles[ty * world.w + tx] !== T.FOREST) continue;
        const gust = Math.sin(now * (1.6 + w.strength * 2.5) - (tx * ca + ty * sa) * 0.45 + tileHash(tx, ty, 12) * 0.9);
        if (gust < edge) continue;
        const tree = treeOf(world, tx, ty);
        const rows = this.leaning(tree.rows, tree.flip, dir);
        const slot = this.atlas.sprite(rows, { ...tree.colors, F: tree.floor }, false);
        this.ctx.drawImage(this.atlas.canvas, slot.x, slot.y, slot.w, slot.h, tx * TILE, ty * TILE, slot.w, slot.h);
      }
  }

  private readonly leanCache = new Map<string, string[]>();

  /** The pixels that change when a tree's top three rows lean one pixel to `dir` (F = forest floor behind). */
  private leaning(rows: readonly string[], flip: boolean, dir: number) {
    const key = `${rows.join('')}|${flip}|${dir}`;
    let out = this.leanCache.get(key);
    if (out) return out;
    const shown = rows.map((r) => (flip ? [...r].reverse().join('') : r));
    out = shown.map((row, y) => {
      if (y > 2) return '.'.repeat(row.length);
      let line = '';
      for (let x = 0; x < row.length; x++) {
        const now = row[x];
        const from = row[x - dir] ?? '.';
        line += from !== now ? (from === '.' ? 'F' : from) : '.';
      }
      return line;
    });
    this.leanCache.set(key, out);
    return out;
  }

  /** Windmill sails, slowly turning around their hub. */
  private sails(x: number, y: number, time: number) {
    const ctx = this.ctx;
    for (let i = 0; i < 4; i++) {
      const a = time * 1.5 + (i * Math.PI) / 2;
      for (let j = 1; j <= 4; j++) {
        ctx.fillStyle = j === 4 ? '#9e4539' : '#ffffff';
        ctx.fillRect(Math.round(x + Math.cos(a) * j), Math.round(y + Math.sin(a) * j * 0.9), 1, 1);
      }
    }
    ctx.fillStyle = '#4c3e24';
    ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
  }

  /** A rising wisp of smoke. */
  private smoke(x: number, y: number, time: number, seed: number, colour: string) {
    const ctx = this.ctx;
    for (let k = 0; k < 4; k++) {
      const t = (time * 0.4 + k / 4 + (seed % 10) / 10) % 1;
      ctx.globalAlpha = 0.75 * (1 - t);
      ctx.fillStyle = colour;
      // The wind bends the smoke over
      ctx.fillRect(Math.round(x + Math.sin(t * 6) * 2 + this.windX * t * 14), Math.round(y - t * 12 * (1 - Math.abs(this.windX) * 0.5)), 3, 3);
    }
    ctx.globalAlpha = 1;
  }

  /** Holy places of the living faiths (Update 3): shrines with a light; the faith map tints whole places. */
  private holyPlaces(sim: Sim, visible: (a: { x: number; y: number }) => boolean) {
    const ctx = this.ctx;
    for (const r of sim.religions) {
      if (r.gone) continue;
      for (const p of r.holy) {
        if (!visible({ x: p.x + 0.5, y: p.y + 0.5 })) continue;
        const px = p.x * TILE + 4;
        const py = p.y * TILE + 7;
        ctx.fillStyle = pal(r.color);
        ctx.fillRect(px - 3, py, 7, 1);
        this.figure(SHRINE, SHRINE_COLORS, px, py, false, SMALL);
        this.lights.push([px, py - 5, 1]);
      }
    }
    if (!this.faithView) return;
    for (const v of sim.villages) {
      if (v.ruin || v.merged || v.faith === undefined) continue;
      const r = sim.religions.find((x) => x.id === v.faith);
      if (!r) continue;
      const rad = (livingRadius(v) + 2) * TILE;
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = pal(r.color);
      ctx.beginPath();
      ctx.arc(v.x * TILE + 4, v.y * TILE + 4, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.8;
      ctx.strokeStyle = pal(r.color);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  /** A golden frame around the house or building whose profile is open. */
  private drawSelectedBuilding(sim: Sim, cam: Camera) {
    const b = this.selectedBuilding;
    if (!b) return;
    const v = sim.villages.find((x) => x.id === b.village);
    const kind = b.kind === 'building' ? v?.buildings.find((o) => o.x === b.x && o.y === b.y)?.kind : undefined;
    const half = b.kind === 'wonder' ? 0 : kind === 'castle' || kind === 'pen' ? 2 : 0;
    const size = b.kind === 'wonder' ? 4 : 1 + half * 2;
    const x0 = (b.x - half) * TILE - 1;
    const y0 = (b.y - half - (b.kind === 'wonder' ? 0 : half ? 0 : 1)) * TILE - 1;
    const ctx = this.ctx;
    ctx.strokeStyle = '#f9c22b';
    ctx.lineWidth = Math.max(1, 2 / cam.zoom);
    ctx.strokeRect(x0, y0, size * TILE + 2, (size + (half || b.kind === 'wonder' ? 0 : 1)) * TILE + 2);
  }

  /** Burn scars (Update 3): dark patches where a fire was, for a few years. */
  private drawScars(sim: Sim) {
    if (!sim.scorched.size) return;
    const ctx = this.ctx;
    const w = sim.world;
    for (const i of sim.scorched.keys()) {
      const x = (i % w.w) * TILE;
      const y = Math.floor(i / w.w) * TILE;
      ctx.fillStyle = 'rgba(46, 34, 47, 0.35)';
      ctx.fillRect(x, y, TILE, TILE);
      ctx.fillStyle = 'rgba(46, 34, 47, 0.5)';
      ctx.fillRect(x + ((i * 3) % 5), y + ((i * 7) % 5), 2, 2);
    }
  }

  /**
   * Disasters on top of everything (Update 3): flames and smoke, lava, the
   * smoking mountain, the hurricane's spiral, lightning, rain, the glare of a
   * heatwave.
   */
  private drawDisasters(sim: Sim) {
    const ctx = this.ctx;
    const w = sim.world;
    const t = sim.time;
    // Lava: glowing orange, darker as it cools
    for (const [i, until] of sim.lava) {
      const x = (i % w.w) * TILE;
      const y = Math.floor(i / w.w) * TILE;
      const cool = until - t < 8;
      ctx.fillStyle = cool ? '#6e2727' : '#fb6b1d';
      ctx.fillRect(x, y, TILE, TILE);
      ctx.fillStyle = cool ? '#6e2727' : (i + Math.floor(t * 4)) % 3 ? '#fbb954' : '#f9c22b';
      ctx.fillRect(x + ((i * 5) % 6), y + ((i * 3) % 6), 2, 2);
      // A halo on every few tiles only: a big flow glows, it does not turn white
      if (!cool && tileHash(i, 0, 93) < 0.25) this.lights.push([x + 4, y + 4, 2]);
    }
    // Fires: three flickering flames per tile and a wisp of smoke
    for (const i of sim.fires.keys()) {
      const x = (i % w.w) * TILE;
      const y = Math.floor(i / w.w) * TILE;
      for (let k = 0; k < 3; k++) {
        const fl = (Math.floor(t * 8) + k + i) % 3;
        const fx = x + 1 + k * 2.5;
        ctx.fillStyle = '#fb6b1d';
        ctx.fillRect(fx, y + 3 + fl, 2, 5 - fl);
        ctx.fillStyle = '#f9c22b';
        ctx.fillRect(fx, y + 5 + fl, 1, 2);
      }
      const s = (t * 0.7 + (i % 7) / 7) % 1;
      ctx.globalAlpha = 0.6 * (1 - s);
      ctx.fillStyle = '#625565';
      ctx.fillRect(x + 3 + Math.sin(s * 6) * 2 + this.windX * s * 16, y - s * 14, 3, 3);
      ctx.globalAlpha = 1;
      if (tileHash(i, 0, 94) < 0.3) this.lights.push([x + 4, y + 4, 2]);
    }
    // Volcanoes: smoke rising from the crater (red glow and sparks when it erupts)
    for (const v of sim.volcanoes) {
      const cx = v.x * TILE + 4;
      const cy = v.y * TILE + 2;
      const erupting = t >= v.erupts;
      for (let k = 0; k < 6; k++) {
        const s = (t * 0.25 + k / 6) % 1;
        ctx.globalAlpha = 0.65 * (1 - s);
        ctx.fillStyle = erupting && k % 2 ? '#313638' : '#7f708a';
        const r = 2 + s * 6;
        ctx.fillRect(cx - r / 2 + Math.sin(s * 5 + k) * 3 + this.windX * s * 30, cy - s * 40 - r / 2, r, r);
      }
      ctx.globalAlpha = 1;
      if (erupting) {
        ctx.fillStyle = '#fb6b1d';
        ctx.fillRect(cx - 3, cy - 1, 6, 3);
        for (let k = 0; k < 5; k++) {
          const s = (t * 1.3 + k / 5) % 1;
          ctx.fillStyle = k % 2 ? '#f9c22b' : '#f79617';
          ctx.fillRect(cx + Math.cos(k * 1.7) * s * 10, cy - Math.sin(s * Math.PI) * 14, 1, 1);
        }
      }
    }
    // The hurricane: a dark disc and three turning arms of cloud and rain
    const hu = sim.hurricane;
    if (hu) {
      const cx = hu.x * TILE;
      const cy = hu.y * TILE;
      const R = BALANCE_HURRICANE * TILE;
      ctx.globalAlpha = 0.32;
      ctx.fillStyle = '#313638';
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.15, 0, Math.PI * 2);
      ctx.fill();
      // Rain under the clouds
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = '#8fd3ff';
      for (let k = 0; k < 50; k++) {
        const a = (k * 2.39996) % (Math.PI * 2);
        const d = ((k * 37) % 100) / 100;
        ctx.fillRect(cx + Math.cos(a) * d * R, cy + Math.sin(a) * d * R + ((t * 90 + k * 7) % 10) - 5, 1, 4);
      }
      ctx.globalAlpha = 0.85;
      for (let arm = 0; arm < 4; arm++) {
        for (let k = 0; k < 40; k++) {
          const f = k / 40;
          const a = t * 2.2 + arm * (Math.PI / 2) + f * 4.5;
          ctx.fillStyle = k % 3 ? '#ffffff' : '#9babb2';
          const s = 4 - f * 2.5;
          ctx.fillRect(cx + Math.cos(a) * f * R * 1.15, cy + Math.sin(a) * f * R, s, s * 0.7);
        }
      }
      // The calm eye
      ctx.fillStyle = '#313638';
      ctx.fillRect(cx - 2, cy - 2, 4, 4);
      ctx.globalAlpha = 1;
    }
    // Rain from the gods
    for (const r of sim.rains) {
      ctx.fillStyle = 'rgba(77, 155, 230, 0.7)';
      for (let k = 0; k < 60; k++) {
        const px = r.x * TILE + (((k * 37) % 160) - 80);
        const py = r.y * TILE + ((((k * 53) % 120) + t * 160) % 120) - 60;
        ctx.fillRect(px, py, 1, 4);
      }
    }
    // Lightning: a white zigzag for a moment
    for (const b of sim.bolts) {
      const age = t - b.t;
      if (age > 0.4) continue;
      ctx.globalAlpha = 1 - age / 0.4;
      ctx.fillStyle = '#ffffff';
      let x = b.x * TILE + 4;
      for (let y = b.y * TILE - 60; y < b.y * TILE + 4; y += 4) {
        x += ((y * 13) % 5) - 2;
        ctx.fillRect(x, y, 2, 5);
      }
      ctx.globalAlpha = 1;
    }
    // A heatwave: the land glares
    if (sim.heat) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = 'rgba(251, 185, 84, 0.08)';
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.restore();
    }
  }

  /** Is there water right next to this tile (houses on stilts)? */
  private byWater(sim: Sim, x: number, y: number) {
    const w = sim.world;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const t = w.get(x + dx, y + dy);
      if (t === T.SHALLOW || t === T.DEEP) return true;
    }
    return false;
  }

  /** Trains (Update 3): an engine in the colour of its people and two wagons, with a puff of smoke. */
  private trains(sim: Sim) {
    const ctx = this.ctx;
    const w = sim.world;
    for (const t of sim.trains) {
      const at = (pos: number) => {
        const p = Math.max(0, Math.min(t.route.length - 1, pos));
        const k = Math.floor(p);
        const f = p - k;
        const a = t.route[k];
        const b = t.route[Math.min(t.route.length - 1, k + 1)];
        const ax = (a % w.w) * TILE + 4;
        const ay = Math.floor(a / w.w) * TILE + 4;
        const bx = (b % w.w) * TILE + 4;
        const by = Math.floor(b / w.w) * TILE + 4;
        return { x: ax + (bx - ax) * f, y: ay + (by - ay) * f };
      };
      const c = colorOf(t.people);
      for (let k = 2; k >= 0; k--) {
        const p = at(t.pos - t.dir * k * 1.1);
        const x = Math.round(p.x);
        const y = Math.round(p.y);
        if (k === 0) {
          ctx.fillStyle = '#2e222f';
          ctx.fillRect(x - 3, y - 3, 6, 4);
          ctx.fillStyle = c.cloth;
          ctx.fillRect(x - 3, y - 2, 6, 1);
          ctx.fillStyle = '#2e222f';
          ctx.fillRect(x + (t.dir > 0 ? 1 : -2), y - 5, 1, 2);
          if (t.wait <= 0) {
            const puff = (sim.time * 3) % 1;
            ctx.globalAlpha = 0.7 * (1 - puff);
            ctx.fillStyle = '#c7dcd0';
            ctx.fillRect(x + (t.dir > 0 ? 1 : -2) - Math.round(puff * 3 * t.dir), y - 7 - Math.round(puff * 3), 2, 2);
            ctx.globalAlpha = 1;
          }
        } else {
          ctx.fillStyle = '#9e4539';
          ctx.fillRect(x - 3, y - 3, 5, 4);
          ctx.fillStyle = '#4c3e24';
          ctx.fillRect(x - 3, y, 5, 1);
        }
      }
    }
  }

  /**
   * The wall around the houses of a place, just outside the living ring, with
   * gates where the four main streets leave: a wooden palisade (the steppe
   * keeps those), from the iron age stone with four towers, once castles are
   * known a castle wall with battlements and gatehouses. Damage (0…1) knocks
   * out pieces; only on land.
   */
  /** Tiles with something built on them (houses also cover the tile above, they are drawn tall), cached per place. */
  private wallBusy(sim: Sim, v: Village): Set<number> {
    const key = `${v.houses.length}|${v.buildings.length}|${v.houses.reduce((n, h) => n + h.level, 0)}|${Math.floor(sim.time / 5)}`;
    const hit = this.busyCache.get(v.id);
    if (hit && hit.key === key) return hit.set;
    const w = sim.world;
    const set = new Set<number>();
    const mark = (x: number, y: number, r: number, up = 0) => {
      for (let dy = -r - up; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (w.inside(x + dx, y + dy)) set.add((y + dy) * w.w + x + dx);
    };
    for (const h of v.houses) mark(h.x, h.y, 0, 1);
    for (const b of v.buildings) if (b.kind !== 'wall') mark(b.x, b.y, HALF_SIZE[b.kind] ?? 0, 1);
    if (v.site) mark(v.site.x, v.site.y, v.site.kind ? (HALF_SIZE[v.site.kind] ?? 0) : 0, 1);
    for (const p of v.plots ?? []) for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 4; dx++) set.add((p.y + dy) * w.w + p.x + dx);
    this.busyCache.set(v.id, { key, set });
    return set;
  }

  private wall(sim: Sim, v: Village, cx: number, cy: number, damage = 0) {
    const ctx = this.ctx;
    const r = (livingRadius(v) + 1) * TILE;
    const castle = knows(sim, v.people, 'castle');
    const style = castle ? 'castle' : styleOf(v.people) === 'steppe' || ageIndex(sim, v.people) < 2 ? 'palisade' : 'stone';
    // Only on the place's own (or free) land, never on mountains or in the water: no walls
    // through a neighbour's town or up a mountain (Update 3)
    const w = sim.world;
    const free = (x: number, y: number) => {
      const tx = Math.floor(x / TILE);
      const ty = Math.floor(y / TILE);
      const t = w.get(tx, ty);
      if (!w.isLand(t) || t === T.MOUNTAIN) return false;
      const o = w.owner[ty * w.w + tx];
      return o < 0 || o === v.id;
    };
    // Other places close by: where their ring begins, this wall stops (two walls never cross)
    const others = sim.villages
      .filter((u) => u !== v && !u.merged && !u.ruin && Math.hypot(u.x - v.x, u.y - v.y) * TILE < r + (livingRadius(u) + 2) * TILE)
      .map((u) => ({ x: u.x * TILE + 4, y: u.y * TILE + 4, r: (livingRadius(u) + 1.5) * TILE }));
    // Nothing under the wall: no house, building, pen, field or road (a road through it is a gate)
    const busy = this.wallBusy(sim, v);
    const clear = (x: number, y: number) => {
      const tx = Math.floor(x / TILE);
      const ty = Math.floor(y / TILE);
      const i = ty * w.w + tx;
      return !busy.has(i) && w.get(tx, ty) !== T.FIELD && !w.road[i];
    };
    const land = (x: number, y: number) => {
      // The whole block (and a mountain drawn up from the tile below) must be clear
      if (!free(x - 3, y - 4) || !free(x + 3, y - 4) || !free(x - 3, y + 3) || !free(x + 3, y + 3)) return false;
      if (!clear(x - 3, y - 4) || !clear(x + 3, y - 4) || !clear(x - 3, y + 3) || !clear(x + 3, y + 3)) return false;
      if (w.get(Math.floor(x / TILE), Math.floor(y / TILE) + 1) === T.MOUNTAIN) return false;
      return !others.some((o) => Math.hypot(x - o.x, y - o.y) < o.r);
    };
    // Where something is in the way the wall steps a little out or in (Update 6), else it leaves a gap
    // …and it runs just outside the outermost house in every direction, so the whole town is inside
    const inner: { a: number; d: number }[] = [];
    for (const h of v.houses) inner.push({ a: Math.atan2((h.y + 0.5) * TILE - cy, (h.x + 0.5) * TILE - cx), d: Math.hypot((h.x + 0.5) * TILE - cx, (h.y + 0.5) * TILE - cy) });
    for (const b of v.buildings)
      if (!OUTSIDE_WALL.has(b.kind)) inner.push({ a: Math.atan2((b.y + 0.5) * TILE - cy, (b.x + 0.5) * TILE - cx), d: Math.hypot((b.x + 0.5) * TILE - cx, (b.y + 0.5) * TILE - cy) + (HALF_SIZE[b.kind] ?? 0) * TILE });
    const SLOTS = 48;
    const reach = new Array<number>(SLOTS).fill(r);
    for (const o of inner) {
      const k = (Math.round((o.a / (Math.PI * 2)) * SLOTS) + SLOTS) % SLOTS;
      for (const dk of [-1, 0, 1]) {
        const j = (k + dk + SLOTS) % SLOTS;
        reach[j] = Math.max(reach[j], Math.min(o.d + 1.5 * TILE, r + 8 * TILE));
      }
    }
    const radius = (a: number) => {
      const f = (((a / (Math.PI * 2)) * SLOTS) % SLOTS + SLOTS) % SLOTS;
      const k = Math.floor(f);
      return reach[k] + (reach[(k + 1) % SLOTS] - reach[k]) * (f - k);
    };
    const STEPS = [0, 0.5, -0.5, 1, 1.5, -1, 2, 2.5, 3];
    const at = (a: number) => {
      const ra = radius(a);
      for (const st of STEPS) {
        const x = Math.round(cx + Math.cos(a) * (ra + st * TILE));
        const y = Math.round(cy + Math.sin(a) * (ra + st * TILE));
        if (land(x, y)) return { x, y };
      }
      return null;
    };
    const n = Math.round((2 * Math.PI * (reach.reduce((x, y) => x + y, 0) / SLOTS)) / (style === 'palisade' ? 3 : 4));
    const key = `${this.busyCache.get(v.id)?.key}|${r}|${style}`;
    let pts = this.wallCache.get(v.id);
    if (!pts || pts.key !== key) {
      pts = { key, list: [] };
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        if (Math.abs(((a + Math.PI / 4) % (Math.PI / 2)) - Math.PI / 4) < 0.1) continue;
        const p = at(a);
        if (p) pts.list.push({ i, x: p.x, y: p.y });
      }
      for (let k = 0; k < 4; k++) {
        const p = at(Math.PI / 4 + (k * Math.PI) / 2);
        if (p) pts.list.push({ i: -1 - k, x: p.x, y: p.y });
      }
      this.wallCache.set(v.id, pts);
    }
    for (const { i, x, y } of pts.list) {
      if (i < 0 || ((i * 37) % 100) / 100 < damage) continue;
      if (style === 'palisade') {
        ctx.fillStyle = '#6e2727';
        ctx.fillRect(x - 1, y - 4, 2, 5);
        ctx.fillStyle = '#cd683d';
        ctx.fillRect(x - 1, y - 5, 1, 1);
        continue;
      }
      // A thick wall: a dark foot, grey stone, a light crown (so it does not look like a street)
      ctx.fillStyle = '#7f708a';
      ctx.fillRect(x - 3, y + 1, 6, 2);
      ctx.fillStyle = '#9babb2';
      ctx.fillRect(x - 3, y - 3, 6, 4);
      ctx.fillStyle = '#c7dcd0';
      ctx.fillRect(x - 3, y - 4, 6, 1);
      if (style === 'castle' && i % 2 === 0) {
        ctx.fillStyle = '#c7dcd0';
        ctx.fillRect(x - 2, y - 6, 2, 2);
      }
    }
    if (style === 'palisade') return;
    // Four towers between the gates
    for (const { i, x, y } of pts.list) {
      if (i >= 0) continue;
      ctx.fillStyle = '#9babb2';
      ctx.fillRect(x - 3, y - 7, 6, 9);
      ctx.fillStyle = '#c7dcd0';
      ctx.fillRect(x - 3, y - 8, 2, 1);
      ctx.fillRect(x + 1, y - 8, 2, 1);
      ctx.fillStyle = '#484a77';
      ctx.fillRect(x, y - 4, 1, 2);
    }
    if (style !== 'castle') return;
    // Gatehouses: a tower on each side of every gate
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      for (const side of [-0.13, 0.13]) {
        const p = at(a + side);
        if (!p) continue;
        const { x, y } = p;
        ctx.fillStyle = '#9babb2';
        ctx.fillRect(x - 2, y - 8, 4, 10);
        ctx.fillStyle = '#c7dcd0';
        ctx.fillRect(x - 2, y - 9, 1, 1);
        ctx.fillRect(x + 1, y - 9, 1, 1);
      }
    }
  }

  /**
   * A castle of 5 × 5 tiles (Update 3): curtain walls, four corner towers, a keep with the people's flag.
   * In a capital a high tower rises out of the keep, over the whole city (Update 4, phase D).
   */
  private castle(cx: number, cy: number, cloth: { cloth: string; dark: string }, ruin: boolean, time: number, capital = false) {
    const ctx = this.ctx;
    const stone = ruin ? '#9babb2' : '#c7dcd0';
    const dark = ruin ? '#7f708a' : '#9babb2';
    const roofC = ruin ? '#7f708a' : cloth.cloth;
    // Courtyard and curtain walls
    ctx.fillStyle = '#ab947a';
    ctx.fillRect(cx - 15, cy - 12, 30, 24);
    ctx.fillStyle = stone;
    ctx.fillRect(cx - 16, cy - 15, 32, 4);
    ctx.fillRect(cx - 16, cy - 15, 3, 30);
    ctx.fillRect(cx + 13, cy - 15, 3, 30);
    ctx.fillStyle = dark;
    ctx.fillRect(cx - 16, cy + 10, 32, 6);
    for (let x = cx - 16; x < cx + 16; x += 3) ctx.fillRect(x, cy - 16, 2, 1);
    // Gate
    ctx.fillStyle = '#313638';
    ctx.fillRect(cx - 3, cy + 11, 6, 5);
    // Corner towers with roofs
    for (const [tx, ty] of [
      [cx - 18, cy - 18],
      [cx + 12, cy - 18],
      [cx - 18, cy + 6],
      [cx + 12, cy + 6],
    ]) {
      ctx.fillStyle = stone;
      ctx.fillRect(tx, ty + 3, 7, 11);
      ctx.fillStyle = dark;
      ctx.fillRect(tx, ty + 12, 7, 2);
      ctx.fillStyle = roofC;
      ctx.fillRect(tx + 1, ty + 1, 5, 2);
      ctx.fillRect(tx + 2, ty, 3, 1);
      ctx.fillStyle = '#484a77';
      ctx.fillRect(tx + 3, ty + 6, 1, 2);
    }
    // The keep
    ctx.fillStyle = '#c7dcd0';
    ctx.fillRect(cx - 5, cy - 14, 10, 18);
    ctx.fillStyle = dark;
    ctx.fillRect(cx - 5, cy + 2, 10, 2);
    ctx.fillStyle = '#484a77';
    ctx.fillRect(cx - 3, cy - 10, 2, 3);
    ctx.fillRect(cx + 1, cy - 10, 2, 3);
    ctx.fillStyle = roofC;
    ctx.fillRect(cx - 6, cy - 17, 12, 3);
    ctx.fillRect(cx - 4, cy - 19, 8, 2);
    if (ruin) return;
    this.lights.push([cx - 2, cy - 9, 0]);
    let top = cy - 19;
    if (capital) {
      ctx.fillStyle = '#c7dcd0';
      ctx.fillRect(cx - 3, cy - 31, 6, 13);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx - 3, cy - 31, 1, 13);
      ctx.fillStyle = dark;
      ctx.fillRect(cx + 2, cy - 31, 1, 13);
      ctx.fillStyle = '#484a77';
      ctx.fillRect(cx - 1, cy - 27, 2, 3);
      ctx.fillStyle = roofC;
      ctx.fillRect(cx - 4, cy - 34, 8, 3);
      ctx.fillRect(cx - 3, cy - 36, 6, 2);
      ctx.fillRect(cx - 1, cy - 37, 2, 1);
      this.lights.push([cx - 1, cy - 26, 0]);
      top = cy - 37;
      // Flags on the corner towers too
      this.flag(cx - 15, cy - 18, cloth.cloth, time, 1, false);
      this.flag(cx + 15, cy - 18, cloth.cloth, time, 2, false);
    }
    // The flag on top
    this.flag(cx, top, cloth.cloth, time, 0, true);
  }

  /** A pen of 5 × 5 tiles (Update 3): a fence (or a stone wall) with a gate and a shed in one corner. */
  private pen(b: { x: number; y: number; stone?: boolean; animal?: string }, roof: { r: string; R: string }, ruin: boolean) {
    const ctx = this.ctx;
    const x0 = (b.x - 2) * TILE + 1;
    const y0 = (b.y - 2) * TILE + 2;
    const size = 5 * TILE - 2;
    const gate = (x: number) => Math.abs(x - (x0 + size / 2)) < 4;
    if (b.stone) {
      for (let k = 0; k <= size; k += 3) {
        for (const [x, y] of [
          [x0 + k, y0],
          [x0 + k, y0 + size],
          [x0, y0 + k],
          [x0 + size, y0 + k],
        ]) {
          if (y === y0 + size && gate(x)) continue;
          ctx.fillStyle = '#9babb2';
          ctx.fillRect(x - 1, y - 1, 3, 2);
          ctx.fillStyle = '#c7dcd0';
          ctx.fillRect(x - 1, y - 2, 3, 1);
        }
      }
    } else {
      ctx.fillStyle = ruin ? '#9babb2' : '#cd683d';
      ctx.fillRect(x0, y0 - 1, size, 1);
      ctx.fillRect(x0, y0 + size - 1, size / 2 - 4, 1);
      ctx.fillRect(x0 + size / 2 + 4, y0 + size - 1, size / 2 - 4, 1);
      ctx.fillRect(x0, y0, 1, size);
      ctx.fillRect(x0 + size - 1, y0, 1, size);
      ctx.fillStyle = ruin ? '#7f708a' : '#6e2727';
      for (let k = 0; k <= size; k += 4) {
        ctx.fillRect(x0 + k, y0 - 2, 1, 3);
        if (!gate(x0 + k)) ctx.fillRect(x0 + k, y0 + size - 2, 1, 3);
        ctx.fillRect(x0 - 1, y0 + k, 3, 1);
        ctx.fillRect(x0 + size - 2, y0 + k, 3, 1);
      }
    }
    if (!ruin) this.figure(SHED, { ...HOUSE_COLORS, ...roof }, x0 + 6, y0 + 9, false, SMALL);
  }

  /** Village names over the squares, in screen pixels so they stay readable. */
  private drawLabels(cam: Camera, sim: Sim, ruinsLabel: string) {
    this.signs = [];
    if (cam.zoom < 0.5) return;
    const ctx = this.ctx;
    const dpr = this.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const v of sim.villages) {
      // Ruins pile up over the centuries: their signs only show up close; merged places are gone
      if (v.merged || v.trek || (v.ruin && cam.zoom < 3)) continue;
      const sx = ((v.x + 0.5) * TILE - cam.x) * cam.zoom * dpr + (cam.vw / 2) * dpr;
      const sy = ((v.y + 0.5) * TILE - 14 - cam.y) * cam.zoom * dpr + (cam.vh / 2) * dpr - 10 * dpr;
      if (sx < -100 || sy < -30 || sx > this.canvas.width + 100 || sy > this.canvas.height + 30) continue;
      const tier = v.tier ?? 'village';
      // Capitals get a crown sign in front of the name
      const name = !v.ruin && [...sim.kingdoms.values()].some((k) => k.capital === v.id) ? `♛ ${v.name}` : v.name;
      // The symbol of its faith after the name (Update 3)
      const faith = !v.ruin && v.faith !== undefined ? sim.religions.find((r) => r.id === v.faith) : undefined;
      // …and stars for its culture (Update 3, from the second level on)
      const stars = !v.ruin && (v.culture ?? 0) >= 1 ? ` ${'★'.repeat((v.culture ?? 0) + 1)}` : '';
      // …and the icon of the newest invention of its realm (Update 5, phase E)
      const known = v.ruin ? undefined : sim.tech.get(v.people)?.known;
      const newest = known?.length ? this.inventionIcons[known[known.length - 1]] : undefined;
      const mark = `${faith ? ` ${SYMBOL_ICON[faith.symbol]}` : ''}${stars}${newest ? ` ${newest}` : ''}`;
      // Update 6: a place at war shows crossed swords and a red frame
      const war = !v.ruin && atWar(sim, { people: v.people, village: v.id });
      const base = v.ruin ? `${v.name} · ${ruinsLabel}` : tier === 'village' ? `${name}${mark}` : `${name} · ${this.tierLabels[tier] ?? tier}${mark}`;
      const text = war ? `⚔ ${base}` : base;
      // A little wooden sign with a parchment plate and a dot in the colour of the people
      ctx.font = `600 ${Math.round((tier === 'city' ? 14 : tier === 'town' ? 13 : 12) * dpr)}px "Pixelify Sans Variable", system-ui, sans-serif`;
      const dot = 9 * dpr;
      const w = ctx.measureText(text).width + 14 * dpr + dot;
      const h = 19 * dpr;
      const x0 = sx - w / 2;
      const y0 = sy - h / 2;
      const selected = v.id === this.selectedVillage;
      ctx.globalAlpha = v.ruin ? 0.65 : 1;
      ctx.fillStyle = 'rgba(46, 34, 47, 0.45)';
      ctx.fillRect(x0 + 2 * dpr, y0 + 2 * dpr, w, h);
      const realm = colorOf(v.people);
      ctx.fillStyle = war ? '#b33831' : '#4c3e24';
      ctx.fillRect(x0, y0, w, h);
      ctx.fillStyle = selected ? '#f9c22b' : v.ruin ? '#c7dcd0' : '#fdcbb0';
      ctx.fillRect(x0 + 2 * dpr, y0 + 2 * dpr, w - 4 * dpr, h - 4 * dpr);
      // The bottom edge of the plate in the realm's colour
      ctx.fillStyle = v.ruin ? 'rgba(158, 69, 57, 0.25)' : realm.cloth;
      ctx.fillRect(x0 + 2 * dpr, y0 + h - 5 * dpr, w - 4 * dpr, 3 * dpr);
      ctx.fillStyle = '#4c3e24';
      ctx.fillRect(x0 + 6 * dpr - dpr, sy - dot / 2 + 1.5 * dpr - dpr, dot - 3 * dpr + 2 * dpr, dot - 3 * dpr + 2 * dpr);
      ctx.fillStyle = v.ruin ? '#9babb2' : realm.cloth;
      ctx.fillRect(x0 + 6 * dpr, sy - dot / 2 + 1.5 * dpr, dot - 3 * dpr, dot - 3 * dpr);
      ctx.fillStyle = '#313638';
      ctx.fillText(text, sx + dot / 2 + 1 * dpr, sy + dpr);
      this.signs.push({ id: v.id, x: x0 / dpr, y: y0 / dpr, w: w / dpr, h: h / dpr });
    }
    ctx.globalAlpha = 1;
    // The names of the main characters close up (Update 4, phase C): small, light, with a dark rim
    if (cam.zoom >= 3 && this.heroNames.length) {
      ctx.font = `600 ${Math.round(11 * dpr)}px "Pixelify Sans Variable", system-ui, sans-serif`;
      ctx.lineWidth = 3 * dpr;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(46, 34, 47, 0.85)';
      ctx.fillStyle = '#fbff86';
      for (const [x, y, name] of this.heroNames) {
        const sx = (x - cam.x) * cam.zoom * dpr + (cam.vw / 2) * dpr;
        const sy = (y - cam.y) * cam.zoom * dpr + (cam.vh / 2) * dpr - 4 * dpr;
        if (sx < -80 || sy < -20 || sx > this.canvas.width + 80 || sy > this.canvas.height + 20) continue;
        ctx.strokeText(name, sx, sy);
        ctx.fillText(name, sx, sy);
      }
    }
    this.drawShipIcons(cam);
    this.drawFirstSigns(cam);
  }

  /** world px → screen px of the canvas */
  private screen(cam: Camera, x: number, y: number) {
    const dpr = this.dpr;
    return { sx: (x - cam.x) * cam.zoom * dpr + (cam.vw / 2) * dpr, sy: (y - cam.y) * cam.zoom * dpr + (cam.vh / 2) * dpr };
  }

  /** From afar (zoom up to 2) a coin over every trader and a sword over every warship; attacking warships always. */
  private drawShipIcons(cam: Camera) {
    const ctx = this.ctx;
    const s = Math.max(1, Math.round(2 * this.dpr));
    for (const [x, y, kind, attacking] of this.shipIcons) {
      if (cam.zoom > 2 && !attacking) continue;
      const { sx, sy } = this.screen(cam, x, y);
      const icon = kind === 'coin' ? COIN_ICON : SWORD_ICON;
      const x0 = Math.round(sx - 2.5 * s);
      const y0 = Math.round(sy - 5 * s - 4 * this.dpr);
      ctx.fillStyle = attacking ? 'rgba(174, 35, 52, 0.85)' : 'rgba(46, 34, 47, 0.7)';
      ctx.fillRect(x0 - s, y0 - s, 7 * s, 7 * s);
      for (let r = 0; r < 5; r++)
        for (let c = 0; c < 5; c++) {
          const ch = icon[r][c];
          if (ch === '.') continue;
          ctx.fillStyle = ICON_COLORS[ch];
          ctx.fillRect(x0 + c * s, y0 + r * s, s, s);
        }
    }
  }

  /** «First cart!»: a little golden sign over the spot, fading out. */
  private drawFirstSigns(cam: Camera) {
    if (!this.firstSigns.length) return;
    const ctx = this.ctx;
    const dpr = this.dpr;
    const now = performance.now();
    ctx.font = `700 ${Math.round(12 * dpr)}px "Pixelify Sans Variable", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const f of this.firstSigns) {
      const { sx, sy: base } = this.screen(cam, f.x, f.y);
      const left = f.until - now;
      const rise = Math.min(1, (5000 - left) / 400);
      const sy = base - (22 + 8 * rise) * dpr;
      if (sx < -80 || sy < -20 || sx > this.canvas.width + 80 || sy > this.canvas.height + 20) continue;
      ctx.globalAlpha = Math.max(0, Math.min(1, left / 600));
      const w = ctx.measureText(f.text).width + 14 * dpr;
      const h = 18 * dpr;
      ctx.fillStyle = '#4c3e24';
      ctx.fillRect(sx - 1 * dpr, sy + h / 2, 2 * dpr, 8 * dpr);
      ctx.fillRect(sx - w / 2, sy - h / 2, w, h);
      ctx.fillStyle = '#f9c22b';
      ctx.fillRect(sx - w / 2 + 2 * dpr, sy - h / 2 + 2 * dpr, w - 4 * dpr, h - 4 * dpr);
      ctx.fillStyle = '#2e222f';
      ctx.fillText(f.text, sx, sy + dpr);
    }
    ctx.globalAlpha = 1;
  }

  /** The place whose sign is under (x, y) in CSS px, or null. */
  villageAt(x: number, y: number): number | null {
    for (let i = this.signs.length - 1; i >= 0; i--) {
      const s = this.signs[i];
      if (x >= s.x - 4 && x <= s.x + s.w + 4 && y >= s.y - 4 && y <= s.y + s.h + 4) return s.id;
    }
    return null;
  }

  /* ---- people and animals ------------------------------------------------------ */

  /**
   * A letter sprite centred on px, standing on py; painted once into the atlas,
   * then copied. `shadow` adds a cast shadow to the bottom right (Update 4, phase B).
   */
  private figure(rows: readonly string[], colors: Record<string, string>, px: number, py: number, flip: boolean, shadow?: readonly [number, number], stable = false) {
    const slot = this.atlas.sprite(rows, colors, flip, shadow, stable);
    this.ctx.drawImage(this.atlas.canvas, slot.x, slot.y, slot.w, slot.h, Math.round(px - slot.sw / 2), Math.round(py - slot.sh), slot.w, slot.h);
  }

  private drawLife(cam: Camera, sim: Sim) {
    const ctx = this.ctx;
    // Only what is on screen (in tiles, with a margin)
    const x0 = cam.x / TILE - cam.vw / 2 / cam.zoom / TILE - 2;
    const x1 = cam.x / TILE + cam.vw / 2 / cam.zoom / TILE + 2;
    const y0 = cam.y / TILE - cam.vh / 2 / cam.zoom / TILE - 2;
    const y1 = cam.y / TILE + cam.vh / 2 / cam.zoom / TILE + 2;
    const visible = (a: { x: number; y: number }) => a.x > x0 && a.x < x1 && a.y > y0 && a.y < y1;

    // Footprints in the sand, fading (only close enough to see them)
    ctx.fillStyle = '#a2a947';
    if (cam.zoom >= 1)
      for (const f of sim.footprints) {
        if (!visible(f)) continue;
        ctx.globalAlpha = Math.max(0, 1 - (sim.time - f.t) / 8) * 0.8;
        ctx.fillRect(Math.round(f.x * TILE) - 1, Math.round(f.y * TILE), 1, 1);
        ctx.fillRect(Math.round(f.x * TILE) + 1, Math.round(f.y * TILE) - 1, 1, 1);
      }
    ctx.globalAlpha = 1;
    this.drawVillages(sim, visible);
    for (const g of sim.graves) if (visible(g)) this.figure(GRAVE, GRAVE_COLORS, g.x * TILE, g.y * TILE + 3, false, SMALL);
    // Wrecks fade over their three years; ships bob on the waves (phase G)
    for (const wr of sim.wrecks) {
      if (!visible(wr)) continue;
      ctx.globalAlpha = Math.max(0.25, Math.min(1, (wr.until - sim.time) / 30));
      this.figure(WRECK, SHIP_COLORS, wr.x * TILE, wr.y * TILE + 3, false);
    }
    ctx.globalAlpha = 1;
    this.shipIcons = [];
    for (const ship of sim.ships) if (visible(ship)) this.ship(ship, sim);
    // «First …!» signs (Update 5, phase E)
    const now = performance.now();
    for (const f of sim.firsts) {
      const text = this.firstLabel(f.w);
      if (text) this.firstSigns.push({ x: f.x * TILE, y: f.y * TILE, text, until: now + 5000 });
    }
    sim.firsts.length = 0;
    if (this.firstSigns.length) this.firstSigns = this.firstSigns.filter((f) => f.until > now).slice(-8);
    // The exiles' ship on its way to the beach (Update 4, phase F)
    const arr = sim.saga?.arrival;
    if (arr && !arr.done && sim.time >= arr.t0) {
      const k = Math.min(1, (sim.time - arr.t0) / (arr.t1 - arr.t0));
      const at = { x: arr.x0 + (arr.x1 - arr.x0) * k, y: arr.y0 + (arr.y1 - arr.y0) * k };
      if (visible(at))
        this.ship(
          {
            id: 0,
            kind: 'settler',
            name: '',
            people: arr.people,
            home: 0,
            ...at,
            facing: arr.x1 >= arr.x0 ? 1 : -1,
            path: null,
            state: 'out',
            hp: 1,
            maxHp: 1,
            aboard: [],
            until: 0,
            shotAt: 0,
            moving: k < 1,
          },
          sim,
        );
    }
    // World wonders (phase H), finished, rising or left in ruins
    for (const w of sim.wonders) {
      if (!visible({ x: w.x + 2, y: w.y + 2 })) continue;
      const c = colorOf(w.people);
      drawWonder(ctx, w.kind, w.x * TILE, w.y * TILE, { t: sim.time, cloth: c.cloth, dark: c.dark, progress: progressOf(w), ruin: !!w.ruin, beam: Math.sin(sim.time * 0.8 + w.x) > 0.6, hero: w.hero });
      if (w.finished !== undefined && !w.ruin && (w.kind === 'lighthouse' || w.kind === 'cathedral' || w.kind === 'library')) {
        this.lights.push([w.x * TILE + 16, w.y * TILE + (w.kind === 'lighthouse' ? -7 : 18), w.kind === 'lighthouse' ? 2 : 1]);
      }
    }

    this.heroNames = [];
    this.generals = new Set(sim.armies.map((a) => a.general));
    this.kings = kingIds(sim);
    const all: Agent[] = [];
    for (const h of sim.humans) if (h.aboard === undefined && visible(h)) all.push(h);
    for (const a of sim.animals) if (visible(a)) all.push(a);
    all.sort((a, b) => a.y - b.y);
    const step = Math.floor(sim.time * 6) % 2 === 0;
    for (const a of all) {
      const px = a.x * TILE;
      const py = a.y * TILE + 3;
      const flip = a.facing < 0;
      if (a.kind === 'human') this.human(a, sim, px, py, flip);
      else if (a.kind === 'sheep') this.figure(SHEEP, SHEEP_COLORS, px, py, flip, SMALL);
      else if (a.kind === 'chicken') this.figure(CHICKEN, CHICKEN_COLORS, px, py, flip, SMALL);
      else if (a.kind === 'horse') this.figure(a.moving && step ? HORSE_RUN : HORSE, HORSE_COLORS, px, py, flip, SMALL);
      else if (a.kind === 'cow') this.figure(COW, COW_COLORS, px, py, flip, SMALL);
      else if (a.kind === 'dog') this.figure(a.moving ? (step ? DOG_RUN : DOG) : Math.floor(sim.time * 4 + a.id) % 2 ? DOG_WAG : DOG, DOG_COLORS[a.fur ?? 0] ?? DOG_COLORS[0], px, py, flip, SMALL);
      else this.figure(a.moving && step ? WOLF_RUN : WOLF, WOLF_COLORS, px, py, flip, SMALL);
    }

    // Sword swings: a short white stroke that fades
    for (const sl of sim.slashes) {
      const t = (sim.time - sl.born) / 0.25;
      ctx.globalAlpha = Math.max(0, 1 - t);
      ctx.fillStyle = '#ffffff';
      const sx = Math.round(sl.x * TILE);
      const sy = Math.round(sl.y * TILE);
      for (let k = -2; k <= 2; k++) ctx.fillRect(sx + k * sl.dir, sy + k, 1, 1);
    }
    ctx.globalAlpha = 1;

    // Shots in the air (phase F): arrows and bolts, stones in a high arc, cannon balls, musket fire
    for (const sh of sim.shots) {
      const t = (sim.time - sh.born) / SHOT_TIME;
      if (t > 1) continue;
      const arc = sh.kind === 'stone' ? 3 : sh.kind === 'arrow' ? 1 : sh.kind === 'ball' ? 0.6 : 0;
      const x = Math.round((sh.x0 + (sh.x1 - sh.x0) * t) * TILE);
      const y = Math.round((sh.y0 + (sh.y1 - sh.y0) * t - Math.sin(Math.PI * t) * arc) * TILE);
      const dir = sh.x1 >= sh.x0 ? 1 : -1;
      if (sh.kind === 'arrow' || sh.kind === 'bolt') {
        ctx.fillStyle = sh.kind === 'arrow' ? '#ffffff' : '#c7dcd0';
        ctx.fillRect(x - dir, y, 1, 1);
        ctx.fillRect(x, y, 1, 1);
        ctx.fillStyle = '#4c3e24';
        ctx.fillRect(x - 2 * dir, y, 1, 1);
      } else if (sh.kind === 'bullet') {
        ctx.fillStyle = '#f9c22b';
        ctx.fillRect(x, y, 1, 1);
      } else {
        ctx.fillStyle = sh.kind === 'stone' ? '#9babb2' : '#313638';
        ctx.fillRect(x - 1, y - 1, 2, 2);
      }
    }

    // Puffs, life around and the effects of events, all from one pool (phase E)
    this.effects.draw(ctx);
  }

  /** What a unit carries: spear, bow, crossbow or musket in the hand, or the engine it works. */
  private gear(unit: Unit, px: number, py: number, top: number, flip: boolean, sx: number) {
    const ctx = this.ctx;
    const d = flip ? -1 : 1;
    const px1 = (x: number, y: number, c: string) => {
      ctx.fillStyle = c;
      ctx.fillRect(x, y, 1, 1);
    };
    switch (unit) {
      case 'spear':
        ctx.fillStyle = '#9e4539';
        ctx.fillRect(sx, top - 3, 1, 9);
        px1(sx, top - 4, '#c7dcd0');
        break;
      case 'archer':
        for (const [x, y] of [
          [0, 0],
          [1, 1],
          [1, 2],
          [1, 3],
          [0, 4],
        ])
          px1(sx + x * d, top + y, '#9e4539');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(sx, top + 1, 1, 3);
        break;
      case 'crossbow':
        ctx.fillStyle = '#9e4539';
        ctx.fillRect(flip ? sx - 3 : sx, top + 3, 4, 1);
        ctx.fillStyle = '#9babb2';
        ctx.fillRect(sx + 3 * d, top + 2, 1, 3);
        break;
      case 'musketeer':
        ctx.fillStyle = '#313638';
        ctx.fillRect(sx, top - 2, 1, 6);
        ctx.fillStyle = '#9e4539';
        ctx.fillRect(sx, top + 4, 1, 2);
        break;
      case 'catapult': {
        // A wooden frame on wheels, the arm leaning back with a stone in its cup
        const ex = Math.round(px) + (flip ? -10 : 4);
        const ey = Math.round(py);
        ctx.fillStyle = '#9e4539';
        ctx.fillRect(ex, ey - 2, 6, 1);
        ctx.fillRect(ex + 3, ey - 4, 1, 2);
        for (let k = 0; k < 4; k++) px1(ex + (flip ? 4 - k : 1 + k), ey - 3 - k, '#6e2727');
        px1(ex + (flip ? 0 : 5), ey - 7, '#9babb2');
        ctx.fillStyle = '#313638';
        ctx.fillRect(ex, ey - 1, 2, 1);
        ctx.fillRect(ex + 4, ey - 1, 2, 1);
        break;
      }
      case 'cannon': {
        // A dark barrel on a wooden carriage
        const ex = Math.round(px) + (flip ? -9 : 4);
        const ey = Math.round(py);
        ctx.fillStyle = '#313638';
        ctx.fillRect(ex, ey - 4, 5, 2);
        px1(flip ? ex - 1 : ex + 5, ey - 4, '#313638');
        ctx.fillStyle = '#9e4539';
        ctx.fillRect(ex + 1, ey - 2, 3, 1);
        ctx.fillStyle = '#4c3e24';
        ctx.fillRect(ex + 1, ey - 1, 2, 1);
        break;
      }
    }
  }

  /** A wooden pier from the harbor out onto its dock tile. */
  private pier(b: { x: number; y: number }, px: number, py: number) {
    const dock = dockOf(this.world, b);
    if (!dock) return;
    const ctx = this.ctx;
    const tx = dock.x * TILE + 4;
    const ty = dock.y * TILE + 5;
    const steps = Math.max(1, Math.round(Math.hypot(tx - px, ty - (py - 2)) / 2));
    for (let i = 0; i <= steps; i++) {
      const x = Math.round(px + ((tx - px) * i) / steps);
      const y = Math.round(py - 2 + ((ty - py + 2) * i) / steps);
      ctx.fillStyle = i % 2 ? '#9e4539' : '#cd683d';
      ctx.fillRect(x - 2, y, 4, 2);
    }
    ctx.fillStyle = '#4c3e24';
    ctx.fillRect(tx - 3, ty + 2, 1, 2);
    ctx.fillRect(tx + 2, ty + 2, 1, 2);
  }

  /** A ship: hull, sails in the colours of its people, a wake when it moves, damage as a little bar. */
  private ship(ship: Ship, sim: Sim) {
    const ctx = this.ctx;
    const cloth = colorOf(ship.people);
    const bob = Math.round(Math.sin(sim.time * 2.2 + ship.id) * 0.6);
    // Warships of one army sail in formation: behind and beside the first (Update 5, phase E)
    let ox = 0;
    let oy = 0;
    if (ship.army !== undefined) {
      const k = sim.ships.filter((s) => s.army === ship.army).indexOf(ship);
      if (k > 0) {
        ox = -ship.facing * Math.ceil(k / 2) * 14;
        oy = k % 2 ? 8 : -8;
      }
    }
    const px = ship.x * TILE + ox;
    const py = ship.y * TILE + 3 + bob + oy;
    const war = ship.kind === 'warship' && atWar(sim, { people: ship.people, village: ship.home });
    const rows = ship.kind === 'warship' ? WARSHIPS[(war ? 2 : 0) + (knows(sim, ship.people, 'gunpowder') ? 1 : 0)] : SHIPS[ship.kind];
    if (ship.moving) {
      ctx.fillStyle = '#c7dcd0';
      const back = Math.round(px - ship.facing * (rows[0].length / 2 + 2));
      ctx.fillRect(back, Math.round(py) - 1, 2, 1);
      ctx.fillRect(back - ship.facing * 3, Math.round(py), 2, 1);
    }
    const colors =
      ship.kind === 'trader' ? TRADER_COLORS : ship.kind === 'warship' ? { ...WAR_COLORS, f: cloth.cloth, c: cloth.cloth, x: cloth.dark } : { ...SHIP_COLORS, f: cloth.cloth, c: cloth.cloth };
    this.figure(rows, colors, px, py, ship.facing < 0, SMALL);
    if (ship.kind === 'trader' || ship.kind === 'warship') this.shipIcons.push([px, py - rows.length - 3, ship.kind === 'trader' ? 'coin' : 'sword', ship.kind === 'warship' && ship.state === 'out']);
    if (ship.hp < ship.maxHp) {
      const w = 10;
      const x = Math.round(px - w / 2);
      const y = Math.round(py - rows.length - 3);
      ctx.fillStyle = '#2e222f';
      ctx.fillRect(x, y, w, 2);
      ctx.fillStyle = ship.hp / ship.maxHp > 0.4 ? '#91db69' : '#e83b3b';
      ctx.fillRect(x, y, Math.max(1, Math.round((w * ship.hp) / ship.maxHp)), 2);
    }
  }

  /** A fisher who knows boats sits in one on the water next to the fishing spot. */
  private boatTile(h: Human, sim: Sim): { x: number; y: number } | null {
    const t = h.task;
    if (h.job !== 'fisher' || t?.kind !== 'work' || t.source !== 'fish' || t.phase !== 'gather' || !knows(sim, h.people, 'boats')) return null;
    const w = sim.world;
    for (const [dx, dy] of [
      [0, 1],
      [1, 0],
      [-1, 0],
      [0, -1],
    ]) {
      const k = w.get(t.tx + dx, t.ty + dy);
      if (k === T.SHALLOW || k === T.DEEP) return { x: t.tx + dx, y: t.ty + dy };
    }
    return null;
  }

  /**
   * What a person is doing, as a figure: the tool in the hand (the job's, or
   * what the task needs), and the pose: walking, working, dancing, preaching,
   * striking, or standing with a small bob.
   */
  private activity(h: Human, sim: Sim, shown: 'child' | 'adult' | 'old', warrior: boolean, busy: boolean): { tool: Tool | null; pose: FigureSpec['pose']; rate: number } {
    const t = h.task;
    const still = !h.moving;
    if (t?.kind === 'festival' && t.arrived && still) return { tool: null, pose: 'dance', rate: 4 };
    if (shown === 'child') return { tool: null, pose: h.moving ? 'walk' : 'stand', rate: 9 };
    // Warriors hold their weapon, and swing it when they fight
    const weapon: Tool | null =
      this.generals.has(h.id) || (h.unit && GEAR.has(h.unit))
        ? null
        : warrior || (h.job === 'soldier' && h.weapon)
          ? h.weapon === 'club'
            ? 'club'
            : h.weapon === 'musket'
              ? 'musket'
              : 'sword'
          : null;
    if ((t?.kind === 'fight' || t?.kind === 'brawl' || t?.kind === 'raid') && still) return weapon ? { tool: weapon, pose: 'work', rate: 3.5 } : { tool: null, pose: 'dance', rate: 5 };
    if (weapon) return { tool: weapon, pose: h.moving ? 'walk' : 'stand', rate: 8 };
    if (busy) return { tool: null, pose: h.moving ? 'walk' : 'stand', rate: 8 };
    if (still && t) {
      if (t.kind === 'work' && t.phase === 'gather') {
        const tool: Tool = t.source === 'fish' ? 'rod' : t.res === 'wood' ? 'axe' : t.res === 'stone' || t.res === 'ore' ? 'pick' : t.farm ? 'hoe' : (JOB_TOOL[h.job ?? ''] ?? 'hoe');
        return { tool, pose: 'work', rate: tool === 'rod' ? 0.8 : 2.5 };
      }
      if ((t.kind === 'build' || t.kind === 'craft') && t.arrived) return { tool: 'hammer', pose: 'work', rate: 3 };
      if (t.kind === 'art' && t.arrived) return { tool: 'brush', pose: 'work', rate: 1.5 };
      if (t.kind === 'perform' && t.arrived) return h.role === 'musician' ? { tool: 'lute', pose: 'work', rate: 4 } : { tool: null, pose: 'dance', rate: 3 };
      if (t.kind === 'preach' && t.arrived) return h.job === 'priest' || h.job === 'missionary' ? { tool: 'book', pose: 'work', rate: 1 } : { tool: null, pose: 'raise', rate: 1 };
    }
    // A load on the back: both hands are needed for it
    if (h.carry) return { tool: null, pose: h.moving ? 'walk' : 'stand', rate: 8 };
    const tool = shown === 'old' ? 'cane' : h.role === 'musician' ? 'lute' : (JOB_TOOL[h.job ?? ''] ?? null);
    return { tool, pose: h.moving ? 'walk' : 'stand', rate: shown === 'old' ? 5 : 8 };
  }

  /** A gold ring on the ground under the selected person. */
  private ring(px: number, feet: number, time: number) {
    const ctx = this.ctx;
    const x = Math.round(px);
    const y = feet + 1;
    ctx.globalAlpha = 0.65 + 0.35 * Math.sin(time * 5);
    ctx.fillStyle = '#f9c22b';
    ctx.fillRect(x - 3, y - 2, 7, 1);
    ctx.fillRect(x - 3, y + 2, 7, 1);
    ctx.fillRect(x - 5, y - 1, 2, 1);
    ctx.fillRect(x + 4, y - 1, 2, 1);
    ctx.fillRect(x - 5, y + 1, 2, 1);
    ctx.fillRect(x + 4, y + 1, 2, 1);
    ctx.fillRect(x - 6, y, 1, 1);
    ctx.fillRect(x + 6, y, 1, 1);
    ctx.globalAlpha = 1;
  }

  /**
   * A person. Figures are drawn at half the size of the world's pixels with
   * twice the detail (about half as tall as a house); from zoom 2 on the full
   * figure shows, further out a simple little one of the same size.
   */
  private human(h: Human, sim: Sim, px: number, py: number, flip: boolean) {
    const boat = this.boatTile(h, sim);
    if (boat) {
      px = boat.x * TILE + 4;
      py = boat.y * TILE + 5;
    }
    // Dancing at a festival: a little hop
    if (h.task?.kind === 'festival' && h.task.arrived && Math.floor(sim.time * 4 + h.id) % 2 === 0) py -= 0.5;
    // Riders and knights (phase F) sit on a horse
    const mounted = !h.asleep && !!h.unit && !!UNIT[h.unit].mounted;
    if (mounted) {
      this.figure(h.moving && Math.floor(sim.time * 6) % 2 === 0 ? HORSE_RUN : HORSE, HORSE_COLORS, px, py, flip, SMALL);
      py -= 3;
    }
    if (this.zoom < FINE_ZOOM) {
      this.farHuman(h, sim, px, py, flip);
      return;
    }
    const ctx = this.ctx;
    const ax = Math.round(px);
    const ay = Math.round(py);
    ctx.save();
    ctx.translate(ax, ay);
    ctx.scale(FIGURE_SCALE, FIGURE_SCALE);
    ctx.translate(-ax, -ay);
    this.fineHuman(h, sim, ax + (px - ax) / FIGURE_SCALE, ay + (py - ay) / FIGURE_SCALE, flip, boat, mounted, ax, ay);
    ctx.restore();
  }

  /** Far away: a little figure of 4 × 5 pixels (children smaller) with a crown for kings. */
  private farHuman(h: Human, sim: Sim, px: number, py: number, flip: boolean) {
    const age = stage(h, sim.time);
    const shown = age === 'old' && hasPower(h, 'eternalYouth') ? 'adult' : age;
    const colors = figureColors(h, shown, DARK_RIM, BLADE.flint);
    const walk = h.moving && Math.floor(sim.time * 6 + h.id) % 2 === 0;
    const rows = h.asleep ? FAR_SLEEP : shown === 'child' ? (walk ? FAR_CHILD_WALK : FAR_CHILD) : h.female ? (walk ? FAR_WOMAN_WALK : FAR_WOMAN) : walk ? FAR_MAN_WALK : FAR_MAN;
    this.figure(rows, colors, px, py, flip, SMALL);
    const ctx = this.ctx;
    const x = Math.round(px);
    const top = Math.round(py) - rows.length;
    if (this.kings.has(h.id)) {
      ctx.fillStyle = '#f9c22b';
      ctx.fillRect(x - 2, top - 1, 4, 1);
    }
    if (h.id === this.selected) {
      ctx.fillStyle = '#f9c22b';
      const bob = Math.floor(sim.time * 3) % 2;
      ctx.fillRect(x - 2, top - 5 - bob, 5, 1);
      ctx.fillRect(x - 1, top - 4 - bob, 3, 1);
      ctx.fillRect(x, top - 3 - bob, 1, 1);
    }
    if (h.asleep || this.zoom < 1) return;
    if (h.bubbleUntil > sim.time && h.bubble) this.thought(h.bubble, px, top + 2);
  }

  private fineHuman(h: Human, sim: Sim, px: number, py: number, flip: boolean, boat: { x: number; y: number } | null, mounted: boolean, ax: number, ay: number) {
    const age = stage(h, sim.time);
    const shown = age === 'old' && hasPower(h, 'eternalYouth') ? 'adult' : age;
    const cloth = colorOf(h.people);
    const ctx = this.ctx;
    const king = this.kings.has(h.id);
    const hero = king || h.custom || h.prophet !== undefined || sim.favorites.has(h.id) || this.generals.has(h.id) || (h.kills ?? 0) >= 6 || (h.saves ?? 0) >= BALANCE.disasters.heroSaves;
    const warrior = isWarrior(h, sim);
    const colors = figureColors(h, shown, hero ? LIGHT_RIM : DARK_RIM, h.weapon && h.weapon !== 'club' && h.weapon !== 'musket' ? BLADE[h.weapon] : BLADE.flint);
    if (h.asleep) {
      this.figure(SLEEP, colors, px, py + 1, flip, SMALL);
      // A little "z" floating up
      const t = (sim.time * 0.8) % 1;
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = '#ffffff';
      const zx = Math.round(px + 2);
      const zy = Math.round(py - 5 - t * 4);
      ctx.fillRect(zx, zy, 3, 1);
      ctx.fillRect(zx + 1, zy + 1, 1, 1);
      ctx.fillRect(zx, zy + 2, 3, 1);
      ctx.globalAlpha = 1;
      return;
    }
    const leader = !king && sim.villages.some((v) => v.leader === h.id && !v.ruin);
    const spec = baseSpec(h, shown, {
      hat: king ? 'crown' : h.armor && shown !== 'child' ? 'helmet' : h.role === 'fool' ? 'fool' : leader ? 'circlet' : undefined,
      robe: h.job === 'priest' || h.job === 'missionary' || h.prophet !== undefined,
      mail: h.armor && knows(sim, h.people, 'chainmail'),
    });
    const carrying = !!boat || (h.task?.kind === 'build' && h.task.wonder !== undefined && !h.task.arrived);
    const act = this.activity(h, sim, shown, warrior, carrying);
    spec.tool = act.tool;
    spec.pose = mounted || boat ? 'stand' : act.pose;
    const phase = sim.time * act.rate + (h.id % 97) * 0.37;
    spec.frame = spec.pose === 'walk' ? Math.floor(phase) % 4 : spec.pose === 'stand' ? ((phase * 0.12) % 1 < 0.3 ? 1 : 0) : Math.floor(phase) % 2;
    const fig = composeFigure(spec);
    const feet = Math.round(py) - 1;
    if (h.id === this.selected && !boat && !mounted) this.ring(px, feet, sim.time);
    this.figure(fig.rows, colors, px, feet + 1 + (FIGURE_H - 1 - FOOT_ROW), flip, boat || mounted ? undefined : SMALL);
    // Head top and the row of the front hand, on the screen
    const top = feet - fig.head + 1;
    const arm = feet - fig.hand;
    const handX = Math.round(px) - FIGURE_W / 2 + (flip ? FIGURE_W - 1 - 9 : 9);
    // In the boat: the hull hides the legs, a line goes into the water
    if (boat) {
      this.figure(BOAT, BOAT_COLORS, px, py + 1, flip);
      ctx.fillStyle = '#ffffff';
      const lx = Math.round(px) + (flip ? -5 : 5);
      ctx.fillRect(lx, top + 2, 1, 6);
      // Navigation: a mast with a sail
      if (knows(sim, h.people, 'navigation')) {
        const mx = Math.round(px) + (flip ? 3 : -3);
        ctx.fillStyle = '#4c3e24';
        ctx.fillRect(mx, top - 3, 1, 11);
        ctx.fillStyle = '#ffffff';
        for (let r = 0; r < 5; r++) ctx.fillRect(flip ? mx + 1 : mx - 1 - Math.floor(r / 2), top - 2 + r, 1 + Math.floor(r / 2), 1);
      }
    }
    // Carrying a load for the village: on the back, or on a cart once they know the wheel
    if (h.carry) {
      const load = h.carry.res === 'wood' ? '#9e4539' : h.carry.res === 'stone' ? '#9babb2' : h.carry.res === 'ore' ? '#7f708a' : '#e83b3b';
      if (h.carry.res !== 'food' && knows(sim, h.people, 'wheel')) {
        const cx = Math.round(px) + (flip ? 4 : -8);
        const fy = feet + 1;
        ctx.fillStyle = load;
        ctx.fillRect(cx, fy - 4, 4, 2);
        ctx.fillStyle = '#9e4539';
        ctx.fillRect(cx, fy - 2, 4, 1);
        ctx.fillRect(flip ? cx - 1 : cx + 4, fy - 3, 1, 1);
        ctx.fillStyle = '#313638';
        ctx.fillRect(cx, fy - 1, 1, 1);
        ctx.fillRect(cx + 3, fy - 1, 1, 1);
      } else {
        // A sack or bundle on the back, with a dark edge
        const bx = Math.round(px) + (flip ? 2 : -4);
        ctx.fillStyle = '#2e222f';
        ctx.fillRect(bx - 1, top + 2, 4, 4);
        ctx.fillStyle = load;
        ctx.fillRect(bx, top + 3, 2, 2);
      }
    }
    // On the way to a world wonder: a block of stone or a log on the shoulder
    if (h.task?.kind === 'build' && h.task.wonder !== undefined && !h.task.arrived) {
      ctx.fillStyle = '#2e222f';
      ctx.fillRect(Math.round(px) - (flip ? -1 : 5), top + 1, 5, 4);
      ctx.fillStyle = h.id % 2 ? '#c7dcd0' : '#9e4539';
      ctx.fillRect(Math.round(px) - (flip ? -2 : 4), top + 2, 3, 2);
    }
    // Units with gear of their own (phase F): spears, bows, crossbows, muskets, siege engines
    if (warrior && h.unit && GEAR.has(h.unit)) this.gear(h.unit, px, py, arm - 3, flip, handX);
    // An army's general carries its banner
    if (this.generals.has(h.id)) {
      const hx = handX;
      const wave = Math.floor(sim.time * 4) % 2;
      const fx = flip ? hx - 5 : hx + 1;
      ctx.fillStyle = '#6e2727';
      ctx.fillRect(hx, top - 7, 1, 13);
      // Dark edge so it stands out on any ground, people colour inside, a white sign in the middle
      ctx.fillStyle = '#2e222f';
      ctx.fillRect(fx, top - 7, 5, 5);
      ctx.fillRect(flip ? fx - 1 : fx + 5, top - 6 + wave, 1, 3);
      ctx.fillStyle = cloth.cloth;
      ctx.fillRect(fx + 1, top - 6, 3, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(fx + 2, top - 5, 1, 1);
      ctx.fillStyle = '#f9c22b';
      ctx.fillRect(hx, top - 8, 1, 1);
    }
    // Badges over the head: what is selected, own characters, prophets, favourites
    const lift = spec.hat === 'crown' || spec.hat === 'fool' ? 3 : spec.hat !== 'none' && spec.hat !== 'flower' ? 1 : 0;
    if (h.id === this.selected) {
      ctx.fillStyle = '#f9c22b';
      const bob = Math.floor(sim.time * 3) % 2;
      const y = top - 5 - lift - bob;
      ctx.fillRect(Math.round(px) - 2, y, 5, 1);
      ctx.fillRect(Math.round(px) - 1, y + 1, 3, 1);
      ctx.fillRect(Math.round(px), y + 2, 1, 1);
    } else if (h.custom) {
      // Own characters: a light blue ✦ with a white heart
      const x = Math.round(px);
      const y = top - 4 - lift;
      ctx.fillStyle = '#8fd3ff';
      ctx.fillRect(x, y - 1, 1, 3);
      ctx.fillRect(x - 1, y, 3, 1);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x, y, 1, 1);
    } else if (h.prophet !== undefined) {
      // A prophet: a golden halo (Update 3)
      const x = Math.round(px);
      const y = top - 2 - lift;
      ctx.fillStyle = '#f9c22b';
      ctx.fillRect(x - 2, y, 5, 1);
      ctx.fillRect(x - 2, y - 2, 1, 2);
      ctx.fillRect(x + 2, y - 2, 1, 2);
      ctx.fillRect(x - 1, y - 2, 3, 1);
    } else if (sim.favorites.has(h.id)) {
      const y = top - 4 - lift;
      ctx.fillStyle = '#f9c22b';
      ctx.fillRect(Math.round(px), y - 1, 1, 3);
      ctx.fillRect(Math.round(px) - 1, y, 3, 1);
    }
    // Far away the view stays calm: no bubbles over the heads
    if (this.zoom < 1) return;
    let bubble = false;
    if (h.chatUntil <= sim.time) {
      // A face over the head when the mood is very good or very bad (Update 3)
      const mood = h.mood ?? 60;
      const face = mood >= 90 && (sim.time + h.id * 7) % 20 < 1.2 ? 'happy' : mood <= 25 && (sim.time + h.id * 7) % 8 < 1.4 ? 'sad' : null;
      const icon = h.bubbleUntil > sim.time ? h.bubble : h.grief > sim.time && sim.time % 3 < 1.6 ? 'tear' : h.hunger < 25 && sim.time % 2 < 1.2 ? 'food' : face;
      if (icon) this.thought(icon, px, top - lift);
      bubble = !!icon;
    }
    if (h.chatUntil > sim.time) {
      bubble = true;
      // Speech bubble with dots
      const bx = Math.round(px - 2);
      const by = top - 5 - lift;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(bx, by, 5, 3);
      ctx.fillStyle = '#2e222f';
      const n = 1 + (Math.floor(sim.time * 4) % 3);
      for (let k = 0; k < n; k++) ctx.fillRect(bx + 1 + k, by + 1, 1, 1);
    }
    // Main characters close up: their name above them (and above a bubble)
    if (hero && this.zoom >= 3 && !boat) this.heroNames.push([ax + (px - ax) * FIGURE_SCALE, ay + (top - lift - (bubble ? 10 : 2) - ay) * FIGURE_SCALE, h.name]);
  }

  /** A thought bubble: white bubble with a tiny icon, above the head. */
  private thought(icon: Thought, px: number, top: number) {
    const ctx = this.ctx;
    const x0 = Math.round(px) - 3;
    const y0 = top - 9;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x0 + 1, y0, 5, 7);
    ctx.fillRect(x0, y0 + 1, 7, 5);
    ctx.fillRect(x0 + 2, y0 + 7, 2, 1);
    this.figure(THOUGHTS[icon], THOUGHT_COLORS, x0 + 3.5, y0 + 6, false);
  }

  /** Colour of a terrain for the toolbar swatches. */
  static swatch(t: Terrain): string {
    return [COLORS.deep, COLORS.shallow, COLORS.sand, COLORS.grass, COLORS.leaf, COLORS.rock][t];
  }
}
