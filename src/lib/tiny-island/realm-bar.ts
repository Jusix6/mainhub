/**
 * The realm bar (Update 6): every living realm in its colour under the top
 * bar, with its people and places, a crown for kingdoms, and the wars right
 * now in red («Varria ⚔️ Osmund»). A click on a realm flies to its capital
 * (or its biggest place) and opens it.
 */

import { enemiesOf } from './war';
import { isRealm, realmName, realmTag, type People } from './realms';
import type { Sim } from './sim';

export interface RealmBarStrings {
  /** Label of the bar for screen readers. */
  label: string;
  /** Tooltip of a realm: "{p}: {n} people in {v} places". */
  realm: string;
  /** Tooltip addition: "at war with {l}". */
  atWar: string;
  /** A war: "{a} and {b} are at war". */
  war: string;
  /** A feud between two places: "{a} and {b} are feuding". */
  feud: string;
  /** No realm yet (only wanderers). */
  none: string;
  /** Behind the realms when nobody fights. */
  peace: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export class RealmBar {
  private sig = '';

  constructor(
    private readonly el: HTMLElement,
    private readonly sim: () => Sim,
    private readonly S: RealmBarStrings,
    private readonly open: (villageId: number) => void,
  ) {
    el.setAttribute('aria-label', S.label);
    el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-rb-village]');
      if (b) this.open(Number(b.dataset.rbVillage));
    });
  }

  /** Cheap when nothing changed (call it a few times a second at most). */
  update() {
    const sim = this.sim();
    const people = new Map<People, number>();
    for (const h of sim.humans) if (isRealm(h.people)) people.set(h.people, (people.get(h.people) ?? 0) + 1);
    const places = new Map<People, { n: number; best: number; size: number }>();
    for (const v of sim.villages) {
      if (v.ruin || v.merged || v.trek || !isRealm(v.people)) continue;
      const o = places.get(v.people) ?? { n: 0, best: v.id, size: -1 };
      o.n++;
      if (v.members > o.size) {
        o.best = v.id;
        o.size = v.members;
      }
      places.set(v.people, o);
    }
    const list = [...places.keys()].sort((a, b) => (people.get(b) ?? 0) - (people.get(a) ?? 0));
    const wars: [People, People][] = [];
    for (const p of list) for (const q of enemiesOf(sim, p)) if (p < q && places.has(q)) wars.push([p, q]);
    // Feuds between two places (also inside one realm)
    const feuds: { a: { id: number; name: string; people: People }; b: { id: number; name: string; people: People } }[] = [];
    for (const w of sim.wars.values()) {
      if (w.va === undefined) continue;
      const a = sim.villages.find((v) => v.id === w.va && !v.ruin);
      const b = sim.villages.find((v) => v.id === w.vb && !v.ruin);
      if (a && b) feuds.push({ a, b });
    }
    const sig = list.map((p) => `${p}:${realmName(p)}:${people.get(p) ?? 0}:${places.get(p)!.n}:${sim.kingdoms.has(p) ? 1 : 0}`).join(',') + '|' + wars.join(';') + '|' + feuds.map((f) => `${f.a.name}:${f.a.people}/${f.b.name}:${f.b.people}`).join(';');
    if (sig === this.sig) return;
    this.sig = sig;
    if (!list.length) {
      this.el.innerHTML = `<span class="ti-rb__none">${esc(this.S.none)}</span>`;
      return;
    }
    const fighting = new Set<People>([...wars.flat(), ...feuds.flatMap((f) => [f.a.people, f.b.people])]);
    const chips = list.map((p) => {
      const k = sim.kingdoms.get(p);
      const at = places.get(p)!;
      const foes = enemiesOf(sim, p).filter((q) => places.has(q));
      const title = this.S.realm.replace('{p}', realmName(p)).replace('{n}', String(people.get(p) ?? 0)).replace('{v}', String(at.n)) + (foes.length ? ` · ${this.S.atWar.replace('{l}', foes.map(realmName).join(', '))}` : '');
      const war = fighting.has(p);
      return `<li><button type="button" class="ti-rb__chip${war ? ' is-war' : ''}" data-rb-village="${k?.capital ?? at.best}" title="${esc(title)}">${realmTag(p, realmName(p), k ? '👑 ' : '')}<small>👤 ${people.get(p) ?? 0}</small>${war ? '<span class="ti-rb__swords" aria-hidden="true">⚔️</span>' : ''}</button></li>`;
    });
    const feudList = feuds.map(
      (f) =>
        `<li class="ti-rb__war is-feud" title="${esc(this.S.feud.replace('{a}', f.a.name).replace('{b}', f.b.name))}"><button type="button" class="ti-rb__place" data-rb-village="${f.a.id}">${realmTag(f.a.people, f.a.name)}</button><span aria-hidden="true">⚔️</span><span class="ti-sr"> ${esc(this.S.atWar.replace('{l}', '').trim())} </span><button type="button" class="ti-rb__place" data-rb-village="${f.b.id}">${realmTag(f.b.people, f.b.name)}</button></li>`,
    );
    const warList = wars.length || feuds.length
      ? wars.map(([a, b]) => `<li class="ti-rb__war" title="${esc(this.S.war.replace('{a}', realmName(a)).replace('{b}', realmName(b)))}">${realmTag(a)}<span aria-hidden="true">⚔️</span><span class="ti-sr"> ${esc(this.S.atWar.replace('{l}', '').trim())} </span>${realmTag(b)}</li>`).join('') + feudList.join('')
      : `<li class="ti-rb__peace">🕊️ ${esc(this.S.peace)}</li>`;
    this.el.innerHTML = `<ul class="ti-rb__list">${chips.join('')}</ul><ul class="ti-rb__wars">${warList}</ul>`;
  }
}
