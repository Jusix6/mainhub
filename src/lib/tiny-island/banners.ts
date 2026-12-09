/**
 * Update 5, phase E: invention banners. New inventions come in as a banner
 * top centre («🛞 THE WHEEL – invented by Mira of Nebelbucht, Year 212»), five
 * seconds long and stacked; a click flies the camera to the inventor. An
 * invention spreading to a realm gets a smaller one, a new age a big card in
 * the middle of the screen. The player picks all / only ages / off (saved in
 * this browser).
 */
import type { Sim } from './sim';
import type { ChronicleEntry } from './chronicle';
import type { People } from './agents';

export type BannerMode = 'all' | 'ages' | 'off';
export const BANNER_KEY = 'jxsi_tiny_island_banners';

export interface BannerStrings {
  invented: string;
  inventedPeople: string;
  gifted: string;
  spread: string;
  age: string;
  ageSmall: string;
  jump: string;
}

/** How long a banner stays (ms) and how many show at once. */
const STAY = 5000;
const AGE_STAY = 4200;
const MAX = 3;

export class Banners {
  mode: BannerMode = 'all';
  private seen = -1;
  private stack: HTMLElement;
  private card: HTMLElement;
  private cardUntil = 0;

  constructor(
    root: HTMLElement,
    private sim: Sim,
    private S: BannerStrings,
    private inventions: Record<string, { name: string; icon: string }>,
    private peoples: Record<string, string>,
    private ages: Record<string, string>,
    private jump: (entryId: number) => void,
    private hidden: () => boolean,
  ) {
    this.stack = root.querySelector<HTMLElement>('[data-banners-stack]')!;
    this.card = root.querySelector<HTMLElement>('[data-age-card]')!;
    this.stack.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-banner]');
      if (!b) return;
      this.jump(Number(b.dataset.banner));
      b.remove();
    });
  }

  /** A new island or a loaded one: what is already in the chronicle is old news. */
  reset() {
    this.seen = this.sim.chronicle.nextIdValue - 1;
    this.stack.textContent = '';
    this.card.hidden = true;
  }

  /** Every frame: new entries become banners, old banners go. */
  update(now: number) {
    const last = this.sim.chronicle.nextIdValue - 1;
    // A new or loaded island (a big jump): old news
    if (this.seen < 0 || last < this.seen || last - this.seen > 40) this.seen = last;
    else if (last > this.seen) {
      const fresh: ChronicleEntry[] = [];
      for (const e of this.sim.chronicle.entries) {
        if (e.id <= this.seen) break;
        fresh.unshift(e);
      }
      this.seen = last;
      if (this.mode !== 'off' && !this.hidden()) for (const e of fresh) this.show(e, now);
    }
    for (const b of [...this.stack.children] as HTMLElement[]) if (Number(b.dataset.until) < now) this.drop(b);
    if (!this.card.hidden && now > this.cardUntil) this.card.hidden = true;
  }

  private show(e: ChronicleEntry, now: number) {
    if (e.kind === 'newAge') return this.ageCard(e, now);
    if (this.mode !== 'all') return;
    if (e.kind !== 'invention' && e.kind !== 'inventionSpread') return;
    const inv = this.inventions[e.w ?? ''];
    if (!inv) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `ti-banner${e.kind === 'inventionSpread' ? ' ti-banner--small' : ''}`;
    b.dataset.banner = String(e.id);
    b.dataset.until = String(now + (e.kind === 'inventionSpread' ? STAY * 0.7 : STAY));
    b.title = this.S.jump;
    const icon = document.createElement('span');
    icon.className = 'ti-banner__icon';
    icon.textContent = inv.icon;
    icon.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.className = 'ti-banner__text';
    if (e.kind === 'inventionSpread') {
      text.textContent = this.S.spread.replace('{i}', cap(inv.name)).replace('{v}', e.v || this.people(e.p)).replace('{q}', this.people(e.q));
    } else {
      const name = document.createElement('strong');
      name.textContent = inv.name.toUpperCase();
      const by = e.a.id ? this.S.invented.replace('{a}', e.a.name).replace('{v}', this.placeOf(e)) : (this.sim.tech.get(e.p as People)?.by?.[e.w as never] as { g?: 1 } | undefined)?.g ? this.S.gifted : this.S.inventedPeople.replace('{p}', this.people(e.p));
      text.append(name, ` – ${by.replace('{y}', String(e.year))}`);
    }
    b.append(icon, text);
    this.stack.append(b);
    // Only the newest few
    while (this.stack.children.length > MAX) this.stack.firstElementChild?.remove();
  }

  private drop(b: HTMLElement) {
    if (b.classList.contains('is-going')) return;
    b.classList.add('is-going');
    setTimeout(() => b.remove(), 300);
  }

  /** A new age: a big card in the middle of the screen. */
  private ageCard(e: ChronicleEntry, now: number) {
    this.card.textContent = '';
    const small = document.createElement('small');
    small.textContent = this.S.ageSmall.replace('{p}', this.people(e.p)).replace('{y}', String(e.year));
    const big = document.createElement('strong');
    big.textContent = this.S.age.replace('{g}', this.ages[e.w ?? ''] ?? e.w ?? '');
    this.card.append(small, big);
    this.card.hidden = false;
    // Restart the animation
    this.card.classList.remove('is-in');
    void this.card.offsetWidth;
    this.card.classList.add('is-in');
    this.cardUntil = now + AGE_STAY;
  }

  private people(p?: string) {
    return p !== undefined ? (this.peoples[p] ?? p) : '';
  }

  /** Where the inventor lives (or lived), else the capital of the realm. */
  private placeOf(e: ChronicleEntry) {
    const f = this.sim.tech.get(e.p as People)?.by?.[e.w as never] as { v?: number } | undefined;
    const v = f?.v !== undefined ? this.sim.villages.find((x) => x.id === f.v) : undefined;
    return v?.name ?? this.people(e.p);
  }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
