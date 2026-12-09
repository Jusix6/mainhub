/**
 * The Book of the World on screen (Update 4, phase H): a window with one
 * page per chapter (parchment, pixel titles, arrows to turn the pages), the
 * running chapter growing live, a list of persons, and pictures of a page
 * or the whole book to save. The text comes from pieces in ui.ts with the
 * real names, places and numbers of the chapter (book.ts keeps them).
 */
import { colorOf, REALM_COLORS, realmTag } from './realms';
import { type People } from './agents';
import { current, heroOf, mapOf, topEvent, unpackMap, type WorldBook, type BookEvent, type BookPerson, type Chapter } from './book';
import type { CastRole } from './narrator';
import { roman } from './panels';
import { jpegOf, picturesToPdf } from './pdf';
import { paintPreview } from './render';
import type { Sim } from './sim';

export interface BookStrings {
  button: string;
  hint: string;
  title: string;
  chapter: string;
  years: string;
  yearsOpen: string;
  writing: string;
  prev: string;
  next: string;
  contents: string;
  persons: string;
  back: string;
  save: string;
  saveAll: string;
  /** Tooltip of the PDF button and the line on its title page. */
  saveAllTitle: string;
  pdfCount: string;
  born: string;
  died: string;
  ruled: string;
  bornCount: string;
  bornOne: string;
  births: string;
  birthOne: string;
  deaths: string;
  deathOne: string;
  diedCount: string;
  nobody: string;
  map: string;
  mapNow: string;
  noHero: string;
  roles: Record<CastRole | 'founder', string>;
  index: { intro: string; lived: string; alive: string; unknown: string; early: string; chapters: string; none: string };
  titles: Record<string, string>;
  quiet: string[];
  open: { start: string[]; resume: string[]; time: string[]; after: string[]; act: Record<string, string>; twist: Record<string, string> };
  when: string[];
  numbers: string[];
  rulersLine: string;
  heroLine: string[];
  heroDied: string;
  pops: string;
  popItem: string;
  and: string;
  epilogue: {
    title: string;
    extinctTitle: string;
    yearTitle: string;
    extinct: string;
    year: string;
    sum: string;
    best: string;
    famous: string;
    prophecyDone: string;
    prophecyOpen: string;
    left: string;
    on: string;
  };
  cinema: string;
  chronicle: string;
}

const ICON: Record<CastRole | 'founder', string> = { ruler: '👑', hero: '⚔️', rival: '🗡️', prophet: '✨', chosen: '🌠', founder: '🏕️' };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const pick = <T>(list: T[], seed: number) => list[Math.abs(seed) % list.length];
/** Colours of the border map. */
const MAP_COLORS: Record<string, string> = { '.': '#4d65b4', '-': '#a2a947', '^': '#8b93af' };
const LETTER: Record<string, People> = { c: 'coast', f: 'forest', m: 'mountain', s: 'steppe', i: 'islanders' };

/** "A, B and C". */
function list(items: string[], and: string) {
  return items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} ${and} ${items[items.length - 1]}`;
}

/** Text without its tags (for pictures and the cinema). */
export function plain(html: string) {
  return html
    .replace(/<[^>]*>/g, '')
    // Numbers first (the chronicle writes ' and & as &#39; and &#38;), &amp; last
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** "The Ember Isle of Ashith" → "the Ember Isle of Ashith" (after "The Book of"). */
function worldName(sim: Sim) {
  const n = sim.saga?.name ?? 'the Island';
  return n.replace(/^The /, 'the ');
}

export function bookTitle(sim: Sim, S: BookStrings) {
  return S.title.replace('{w}', worldName(sim));
}

/** The title of a chapter, from its most important event. */
export function chapterTitle(sim: Sim, ch: Chapter, S: BookStrings, peoples: Record<string, string>): string {
  if (ch.epilogue) {
    const p = ch.epilogue.startsWith('extinct:') ? ch.epilogue.slice(8) : '';
    return p ? S.epilogue.extinctTitle.replace('{p}', peoples[p] ?? p) : S.epilogue.yearTitle;
  }
  const top = topEvent(ch);
  const quiet = pick(S.quiet, ch.n * 3 + ch.from);
  if (!top) return quiet;
  let tpl = S.titles[top.kind];
  if (top.kind === 'war' && !top.v) tpl = S.titles.warPeople;
  if (!tpl) return quiet;
  const u = top.u && !top.u.includes(':') ? top.u : '';
  const fill: Record<string, string> = {
    '{a}': top.a?.name ?? '',
    '{b}': top.b?.name ?? '',
    '{v}': top.v ?? '',
    '{w}': top.w ?? '',
    '{u}': u,
    '{p}': top.p ? (peoples[top.p] ?? top.p) : (peoples[top.a?.people] ?? ''),
    '{q}': top.q ? (peoples[top.q] ?? top.q) : '',
  };
  // A piece that is missing: a quiet title rather than a hole
  for (const [k, v] of Object.entries(fill)) if (tpl.includes(k) && !v) return quiet;
  return Object.entries(fill).reduce((t, [k, v]) => t.split(k).join(v), tpl);
}

/** The years of a chapter: "Year 31 – 64". */
export function chapterYears(ch: Chapter, S: BookStrings) {
  return ch.to === undefined ? S.yearsOpen.replace('{a}', String(ch.from)) : S.years.replace('{a}', String(ch.from)).replace('{b}', String(ch.to));
}

/**
 * The chapter told in 3–6 sentences (HTML): how it began, its biggest
 * moments, births and deaths, who ruled, its main character, who was left.
 */
export function summary(sim: Sim, ch: Chapter, S: BookStrings, peoples: Record<string, string>, text: (e: BookEvent) => string): string[] {
  const out: string[] = [];
  const seed = ch.n * 7 + ch.from;
  if (ch.epilogue) return epilogue(sim, ch, S, peoples);
  const [why, key] = ch.why.split(':');
  const open =
    why === 'act'
      ? S.open.act[key]
      : why === 'twist'
        ? S.open.twist[key]
        : why === 'start'
          ? pick(S.open.start, seed)
          : why === 'resume'
            ? pick(S.open.resume, seed)
            : why === 'after'
              ? pick(S.open.after, seed)
              : pick(S.open.time, seed);
  if (open) out.push(esc(open.replace('{w}', worldName(sim)).replace('{y}', String(ch.from))));
  // The biggest moments, in the order they happened
  const big = [...ch.events]
    .filter((e) => e.kind !== 'act' && e.kind !== 'chapter')
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .sort((a, b) => a.year - b.year || a.id - b.id);
  big.forEach((e, i) => {
    // Without the little picture some lines start with, and "The" small in the middle of the sentence
    let line = text(e)
      .replace(/^[^\p{L}<]+/u, '')
      .trim();
    if (/^(The|A|An) /.test(line)) line = line.charAt(0).toLowerCase() + line.slice(1);
    out.push(`${esc(pick(S.when, seed + i).replace('{y}', String(e.year)))}${line}.`);
  });
  if (ch.births || ch.deaths) {
    const b = ch.births === 1 ? S.birthOne : S.births.replace('{n}', String(ch.births));
    const d = ch.deaths === 1 ? S.deathOne : S.deaths.replace('{n}', String(ch.deaths));
    out.push(esc(pick(S.numbers, seed).replace('{b}', b).replace('{d}', d)));
  }
  if (ch.rulers.length)
    out.push(
      S.rulersLine.replace(
        '{list}',
        list(
          ch.rulers.slice(0, 4).map((r) => `<b>${esc(r.name)}</b> (${realmTag(r.people, peoples[r.people] ?? r.people)})`),
          S.and,
        ),
      ),
    );
  const hero = heroOf(ch);
  if (hero) {
    let line = esc(pick(S.heroLine, seed).replace('{r}', S.roles[hero.role].toLowerCase())).replace('{a}', `<b>${esc(hero.name)}</b>`);
    if (ch.dead.some((d) => d.id === hero.id)) line += ` ${esc(S.heroDied).replace('{a}', `<b>${esc(hero.name)}</b>`)}`;
    out.push(line);
  }
  if (ch.pops && ch.to !== undefined) out.push(esc(S.pops.replace('{list}', popList(ch.pops, S, peoples))));
  return out.slice(0, 6);
}

function popList(pops: Partial<Record<People, number>>, S: BookStrings, peoples: Record<string, string>) {
  const items = (Object.entries(pops) as [People, number][])
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([p, n]) => S.popItem.replace('{n}', String(n)).replace('{p}', peoples[p] ?? p));
  return list(items, S.and);
}

/** An epilogue: what became of the island so far. */
function epilogue(sim: Sim, ch: Chapter, S: BookStrings, peoples: Record<string, string>): string[] {
  const E = S.epilogue;
  const book = sim.book;
  const out: string[] = [];
  const p = ch.epilogue?.startsWith('extinct:') ? ch.epilogue.slice(8) : '';
  out.push(esc(p ? E.extinct.replace('{y}', String(ch.from)).replace('{p}', peoples[p] ?? p) : E.year));
  const before = book.chapters.filter((c) => !c.epilogue && c.n < ch.n);
  out.push(esc(E.sum.replace('{c}', String(before.length))));
  const best = before
    .map((c) => ({ c, s: topEvent(c)?.score ?? 0 }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 3)
    .sort((a, b) => a.c.n - b.c.n)
    .map(({ c }) => `«${chapterTitle(sim, c, S, peoples)}»`);
  if (best.length) out.push(esc(E.best.replace('{list}', list(best, S.and))));
  const famous = [...book.people]
    .sort((a, b) => b.chapters.length - a.chapters.length)
    .slice(0, 4)
    .map((x) => x.name);
  if (famous.length) out.push(esc(E.famous.replace('{list}', list(famous, S.and))));
  const saga = sim.saga;
  if (saga && !saga.legacy) out.push(esc(saga.prophecy.fulfilled !== undefined ? E.prophecyDone.replace('{y}', String(saga.prophecy.fulfilled)) : E.prophecyOpen));
  if (ch.pops) out.push(esc(E.left.replace('{list}', popList(ch.pops, S, peoples))));
  out.push(esc(E.on));
  return out;
}

/** Paints the border map of a chapter (or of now) into a canvas, 3 px per cell. */
export function paintMap(canvas: HTMLCanvasElement, map: string, w: number, scale = 3) {
  const cells = unpackMap(map);
  const h = Math.ceil(cells.length / w);
  // Only the land and a little sea around it
  let x0 = w;
  let x1 = 0;
  let y0 = h;
  let y1 = 0;
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] === '.') continue;
    const x = i % w;
    const y = Math.floor(i / w);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  if (x1 < x0) [x0, x1, y0, y1] = [0, w - 1, 0, h - 1];
  x0 = Math.max(0, x0 - 3);
  y0 = Math.max(0, y0 - 3);
  x1 = Math.min(w - 1, x1 + 3);
  y1 = Math.min(h - 1, y1 + 3);
  canvas.width = (x1 - x0 + 1) * scale;
  canvas.height = (y1 - y0 + 1) * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const c = cells[y * w + x] ?? '.';
      // Update 5: A–L are realm colours; c/f/m/s/i the old peoples of older books
      ctx.fillStyle = MAP_COLORS[c] ?? (c >= 'A' && c <= 'L' ? REALM_COLORS[c.charCodeAt(0) - 65].cloth : colorOf(LETTER[c] ?? 'islanders').cloth);
      ctx.fillRect((x - x0) * scale, (y - y0) * scale, scale, scale);
    }
}

export class BookView {
  /** The page shown (index into the chapters); null follows the newest. */
  private page: number | null = null;
  private mode: 'pages' | 'persons' = 'pages';
  private key = '';

  constructor(
    private readonly box: HTMLElement,
    private readonly titleEl: HTMLElement | null,
    private readonly S: BookStrings,
    private readonly peoples: Record<string, string>,
    private readonly text: (e: BookEvent) => string,
    private readonly onPerson: (p: BookPerson) => void,
    private readonly sim: () => Sim,
  ) {
    box.addEventListener('click', (e) => this.click(e));
    box.addEventListener('change', (e) => {
      const sel = (e.target as Element).closest<HTMLSelectElement>('[data-book-contents]');
      if (sel) this.go(Number(sel.value));
    });
    box.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') this.turn(-1);
      else if (e.key === 'ArrowRight') this.turn(1);
    });
  }

  /** A new world: back to the newest page. */
  reset() {
    this.page = null;
    this.mode = 'pages';
    this.key = '';
  }

  /** Arrows turn the pages (from the window's key handler too). */
  turn(d: number) {
    const book = this.sim().book;
    const at = this.page ?? book.chapters.length - 1;
    this.go(Math.max(0, Math.min(book.chapters.length - 1, at + d)));
  }

  private go(i: number) {
    const book = this.sim().book;
    this.page = i >= book.chapters.length - 1 ? null : i;
    this.mode = 'pages';
    this.key = '';
    this.render();
  }

  private click(e: Event) {
    const t = e.target as Element;
    if (t.closest('[data-book-prev]')) this.turn(-1);
    else if (t.closest('[data-book-next]')) this.turn(1);
    else if (t.closest('[data-book-persons]')) {
      this.mode = this.mode === 'persons' ? 'pages' : 'persons';
      this.key = '';
      this.render();
    } else if (t.closest('[data-book-save]')) this.savePage();
    else if (t.closest('[data-book-save-all]')) void this.saveBook(t.closest<HTMLButtonElement>('[data-book-save-all]'));
    else {
      const page = t.closest<HTMLElement>('[data-book-page]');
      if (page) return this.go(Number(page.dataset.bookPage));
      const who = t.closest<HTMLElement>('[data-book-person]');
      if (who) {
        const p = this.sim().book.people.find((x) => x.id === Number(who.dataset.bookPerson));
        if (p) this.onPerson(p);
      }
    }
  }

  /** Redrawn when something changed (called every second while the window is open). */
  render() {
    if (this.box.closest<HTMLElement>('[data-win]')?.hidden) return;
    const sim = this.sim();
    const book = sim.book;
    const i = this.page ?? book.chapters.length - 1;
    const ch = book.chapters[i];
    const live = ch.to === undefined;
    const key = `${this.mode}|${i}|${book.chapters.length}|${live ? `${ch.events.length}|${ch.dead.length}|${ch.cast.length}|${ch.rulers.length}|${sim.year}` : ''}|${book.people.length}`;
    if (key === this.key) return;
    this.key = key;
    if (this.titleEl) this.titleEl.textContent = `📖 ${bookTitle(sim, this.S)}`;
    const S = this.S;
    const contents = book.chapters
      .map(
        (c, k) =>
          `<option value="${k}"${k === i ? ' selected' : ''}>${esc(c.epilogue ? S.epilogue.title : S.chapter.replace('{r}', roman(c.n)))} · ${esc(chapterTitle(sim, c, S, this.peoples))}</option>`,
      )
      .join('');
    const nav = `<div class="ti__book-nav">
        <button type="button" class="ti__book-arrow" data-book-prev aria-label="${esc(S.prev)}" title="${esc(S.prev)}"${i === 0 || this.mode === 'persons' ? ' disabled' : ''}>◀</button>
        <select class="ti__book-contents" data-book-contents aria-label="${esc(S.contents)}"${this.mode === 'persons' ? ' disabled' : ''}>${contents}</select>
        <button type="button" class="ti__book-arrow" data-book-next aria-label="${esc(S.next)}" title="${esc(S.next)}"${i >= book.chapters.length - 1 || this.mode === 'persons' ? ' disabled' : ''}>▶</button>
        <span class="ti__book-gap"></span>
        <button type="button" class="ti__btn" data-book-persons aria-pressed="${this.mode === 'persons'}">${this.mode === 'persons' ? `📖 ${esc(S.back)}` : `👥 ${esc(S.persons)}`}</button>
        <button type="button" class="ti__btn" data-book-save title="${esc(S.save)}">🖼️ ${esc(S.save)}</button>
        <button type="button" class="ti__btn" data-book-save-all title="${esc(S.saveAllTitle)}">📚 ${esc(S.saveAll)}</button>
      </div>`;
    this.box.innerHTML = nav + (this.mode === 'persons' ? this.persons(book) : this.pageHtml(sim, ch));
    if (this.mode === 'pages') this.paint(sim, ch);
  }

  private pageHtml(sim: Sim, ch: Chapter): string {
    const S = this.S;
    const live = ch.to === undefined;
    const kicker = `${ch.epilogue ? S.epilogue.title : S.chapter.replace('{r}', roman(ch.n))} · ${chapterYears(ch, S)}`;
    const lines = summary(sim, ch, S, this.peoples, this.text);
    const hero = heroOf(ch);
    const person = (r: { id: number; name: string }) =>
      sim.book.people.some((p) => p.id === r.id) ? `<button type="button" class="ti__book-name" data-book-person="${r.id}">${esc(r.name)}</button>` : `<b>${esc(r.name)}</b>`;
    const facts = ch.epilogue
      ? ''
      : `<dl class="ti__book-facts">
        <dt>${esc(S.born)}</dt><dd>${esc(ch.births === 1 ? S.bornOne : S.bornCount.replace('{n}', String(ch.births)))}</dd>
        <dt>${esc(S.died)}</dt><dd>${esc(S.diedCount.replace('{n}', String(ch.deaths)))}${ch.dead.length ? `: ${ch.dead.map((d) => person(d)).join(', ')}` : ''}</dd>
        <dt>${esc(S.ruled)}</dt><dd>${ch.rulers.length ? ch.rulers.map((r) => `${person(r)} <small>${realmTag(r.people, this.peoples[r.people] ?? '')}</small>`).join(', ') : esc(S.nobody)}</dd>
      </dl>`;
    const portrait = hero?.looks
      ? `<figure class="ti__book-portrait"><canvas width="96" height="128" data-book-portrait></canvas><figcaption>${ICON[hero.role]} ${person(hero)}<br /><small>${esc(S.roles[hero.role])} · ${realmTag(hero.people, this.peoples[hero.people] ?? '')}</small></figcaption></figure>`
      : `<figure class="ti__book-portrait is-empty"><figcaption><small>${esc(S.noHero)}</small></figcaption></figure>`;
    return `<article class="ti__book-page${ch.epilogue ? ' is-epilogue' : ''}">
        <div class="ti__book-left">
          <p class="ti__book-kicker">${esc(kicker)}</p>
          <h3 class="ti__book-title">${esc(chapterTitle(sim, ch, S, this.peoples))}</h3>
          ${lines.map((l, k) => `<p class="ti__book-text${k === 0 ? ' is-first' : ''}">${l}</p>`).join('')}
          ${live ? `<p class="ti__book-live">✒️ ${esc(S.writing)}</p>` : ''}
          ${facts}
        </div>
        <div class="ti__book-right">
          ${ch.epilogue ? '' : portrait}
          <figure class="ti__book-map"><canvas data-book-map></canvas><figcaption><small>${esc(live ? S.mapNow : S.map)}</small></figcaption></figure>
        </div>
      </article>`;
  }

  private paint(sim: Sim, ch: Chapter) {
    const hero = heroOf(ch);
    const pc = this.box.querySelector<HTMLCanvasElement>('[data-book-portrait]');
    if (pc && hero?.looks) paintPreview(pc, { ...hero.looks, id: hero.id, prophet: hero.role === 'prophet' });
    const mc = this.box.querySelector<HTMLCanvasElement>('[data-book-map]');
    if (mc) {
      const m = ch.map && ch.mapW ? { map: ch.map, w: ch.mapW } : mapOf(sim);
      paintMap(mc, m.map, m.w);
    }
  }

  private persons(book: WorldBook): string {
    const S = this.S;
    if (!book.people.length) return `<p class="ti__note">${esc(S.index.none)}</p>`;
    const rows = [...book.people]
      .sort((a, b) => (a.born ?? a.chapters[0] * 1000) - (b.born ?? b.chapters[0] * 1000))
      .map((p) => {
        const born = p.born === undefined ? S.index.unknown : p.born < 1 ? S.index.early : String(p.born);
        const life = p.died !== undefined ? S.index.lived.replace('{a}', born).replace('{b}', String(p.died)) : S.index.alive.replace('{a}', born);
        const chapters = p.chapters.map((n) => {
          const k = book.chapters.findIndex((c) => c.n === n);
          return k >= 0 ? `<button type="button" class="ti__book-ch" data-book-page="${k}">${roman(n)}</button>` : roman(n);
        });
        return `<li class="${p.died !== undefined ? 'is-gone' : ''}"><span class="ti__book-role">${ICON[p.role]} ${esc(S.roles[p.role])}</span>
          <button type="button" class="ti__book-name" data-book-person="${p.id}">${p.died !== undefined ? '† ' : ''}${esc(p.name)}</button>
          <small>${realmTag(p.people, this.peoples[p.people] ?? '')} · ${esc(life)}</small>
          <span class="ti__book-chs">${chapters.join(' ')}</span></li>`;
      })
      .join('');
    return `<div class="ti__book-persons"><p class="ti__note">${esc(S.index.intro)}</p><ul>${rows}</ul></div>`;
  }

  /* ---- pictures ------------------------------------------------------------------------ */

  /** One page as a picture (1000 × 640, times `scale`). */
  private drawPage(sim: Sim, ch: Chapter, scale = 1): HTMLCanvasElement {
    const S = this.S;
    const W = 1000;
    const H = 640;
    const c = document.createElement('canvas');
    c.width = W * scale;
    c.height = H * scale;
    const g = c.getContext('2d')!;
    g.scale(scale, scale);
    g.imageSmoothingEnabled = false;
    parchment(g, W, H);
    const pixel = "'Pixelify Sans Variable', system-ui, sans-serif";
    const book = "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif";
    g.fillStyle = '#7a6249';
    g.font = `16px ${pixel}`;
    g.fillText(`${ch.epilogue ? S.epilogue.title : S.chapter.replace('{r}', roman(ch.n))} · ${chapterYears(ch, S)}`.toUpperCase(), 48, 70);
    g.fillStyle = '#3b2a1a';
    g.font = `34px ${pixel}`;
    let y = wrap(g, chapterTitle(sim, ch, S, this.peoples), 48, 112, 560, 40);
    g.font = `18px ${book}`;
    y += 14;
    for (const line of summary(sim, ch, S, this.peoples, this.text)) y = wrap(g, plain(line), 48, y, 560, 26) + 8;
    if (!ch.epilogue) {
      g.font = `15px ${book}`;
      g.fillStyle = '#7a6249';
      const rulers = ch.rulers.map((r) => r.name).join(', ') || S.nobody;
      y = Math.max(y + 6, H - 110);
      y = wrap(g, `${S.born}: ${S.bornCount.replace('{n}', String(ch.births))} · ${S.died}: ${S.diedCount.replace('{n}', String(ch.deaths))}`, 48, y, 560, 22);
      wrap(g, `${S.ruled}: ${rulers}`, 48, y, 560, 22);
    }
    // Portrait and map on the right
    const hero = heroOf(ch);
    if (hero?.looks && !ch.epilogue) {
      const pc = document.createElement('canvas');
      pc.width = 96;
      pc.height = 128;
      paintPreview(pc, { ...hero.looks, id: hero.id, prophet: hero.role === 'prophet' });
      g.drawImage(pc, 700, 30, 192, 256);
      g.fillStyle = '#3b2a1a';
      g.font = `18px ${pixel}`;
      g.textAlign = 'center';
      g.fillText(hero.name, 796, 300);
      g.font = `14px ${book}`;
      g.fillStyle = '#7a6249';
      g.fillText(`${S.roles[hero.role]} · ${this.peoples[hero.people] ?? ''}`, 796, 320);
      g.textAlign = 'left';
    }
    const m = ch.map && ch.mapW ? { map: ch.map, w: ch.mapW } : mapOf(sim);
    const mc = document.createElement('canvas');
    paintMap(mc, m.map, m.w, 1);
    const mw = 300;
    const mh = Math.round((mc.height / mc.width) * mw);
    const my = ch.epilogue ? 120 : 350;
    g.drawImage(mc, 646, my, mw, mh);
    g.strokeStyle = '#3b2a1a';
    g.lineWidth = 2;
    g.strokeRect(646, my, mw, mh);
    g.fillStyle = '#7a6249';
    g.font = `13px ${book}`;
    g.fillText(ch.to === undefined ? S.mapNow : S.map, 646, my + mh + 20);
    return c;
  }

  private savePage() {
    const sim = this.sim();
    const book = sim.book;
    const ch = book.chapters[this.page ?? book.chapters.length - 1];
    download(this.drawPage(sim, ch), `${slug(bookTitle(sim, this.S))}-${ch.epilogue ? 'epilogue' : `chapter-${ch.n}`}.png`);
  }

  /** The whole book as a PDF: a title page, then one page per chapter, to scroll or print. */
  private async saveBook(button?: HTMLButtonElement | null) {
    const sim = this.sim();
    const S = this.S;
    if (button) {
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
    }
    try {
      const scale = 1.5;
      const W = 1000;
      const H = 640;
      const cover = document.createElement('canvas');
      cover.width = W * scale;
      cover.height = H * scale;
      const g = cover.getContext('2d')!;
      g.scale(scale, scale);
      parchment(g, W, H);
      g.fillStyle = '#7a6249';
      g.textAlign = 'center';
      g.font = "16px 'Pixelify Sans Variable', system-ui, sans-serif";
      g.fillText(S.button.toUpperCase(), W / 2, 170);
      g.fillStyle = '#3b2a1a';
      g.font = "48px 'Pixelify Sans Variable', system-ui, sans-serif";
      wrap(g, bookTitle(sim, S), W / 2, 240, 820, 56);
      g.font = "italic 20px 'Iowan Old Style', 'Palatino Linotype', Georgia, serif";
      g.fillStyle = '#7a6249';
      if (sim.saga) wrap(g, sim.saga.myth, W / 2, 330, 720, 30);
      g.font = "16px 'Pixelify Sans Variable', system-ui, sans-serif";
      g.fillText(S.pdfCount.replace('{n}', String(sim.book.chapters.length)).replace('{y}', String(sim.year)), W / 2, 560);
      g.textAlign = 'left';
      const pages = [await jpegOf(cover)];
      for (const ch of sim.book.chapters.slice(-200)) {
        pages.push(await jpegOf(this.drawPage(sim, ch, scale)));
        // Let the page breathe between chapters
        await new Promise((r) => window.setTimeout(r, 0));
      }
      const blob = picturesToPdf(pages, bookTitle(sim, S));
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${slug(bookTitle(sim, S))}.pdf`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } finally {
      if (button) {
        button.disabled = false;
        button.removeAttribute('aria-busy');
      }
    }
  }
}

/** Old paper: a warm ground, darker edges, a wooden frame. */
function parchment(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = '#f3e6c4';
  g.fillRect(0, 0, w, h);
  const grad = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.7);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(122,98,73,0.35)');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#8a5a2e';
  g.lineWidth = 8;
  g.strokeRect(4, 4, w - 8, h - 8);
}

/** Text wrapped into `width`; returns the y below it. */
function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, lh: number) {
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (g.measureText(next).width > width && line) {
      g.fillText(line, x, y);
      y += lh;
      line = word;
    } else line = next;
  }
  if (line) {
    g.fillText(line, x, y);
    y += lh;
  }
  return y;
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

function download(c: HTMLCanvasElement, name: string) {
  c.toBlob((b) => {
    if (!b) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, 'image/png');
}

/** For the cinema card and the chronicle line: title and years of a chapter by number. */
export function chapterLabel(sim: Sim, n: number, S: BookStrings, peoples: Record<string, string>) {
  const ch = sim.book.chapters.find((c) => c.n === n) ?? current(sim.book);
  return { title: chapterTitle(sim, ch, S, peoples), years: ch.to === undefined ? '' : S.cinema.replace('{r}', roman(ch.n)).replace('{a}', String(ch.from)).replace('{b}', String(ch.to)) };
}
