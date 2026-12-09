/**
 * The Story tab of the Rules window (Update 4, phase G): what the narrator
 * is doing. The current act and its tension (with the curve of the last 100
 * years and what the act aims at), the main characters (a click selects
 * them), the open threads of the story and the turning points so far.
 */
import { ageOf, YEAR } from './agents';
import { TARGET, type CastRole } from './narrator';
import { roman } from './panels';
import { realmTag } from './realms';
import type { Sim } from './sim';

export interface StoryStrings {
  act: string;
  since: string;
  actInfo: Record<string, string>;
  tension: string;
  wants: string;
  curve: string;
  cast: string;
  roles: Record<CastRole, string>;
  age: string;
  died: string;
  noCast: string;
  threads: string;
  none: string;
  prophecyWaits: string;
  prophecySign: string;
  prophecyChosen: string;
  prophecyDone: string;
  prophecyLost: string;
  war: string;
  feuds: string;
  bloodFeuds: string;
  heir: string;
  ship: string;
  relics: string;
  twists: string;
  twistNames: Record<string, string>;
  noTwists: string;
  year: string;
}

const ICON: Record<CastRole, string> = { ruler: '👑', hero: '⚔️', rival: '🗡️', prophet: '✨', chosen: '🌠' };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Redrawn only when this changes. */
export function storyKey(sim: Sim) {
  const s = sim.story;
  return `${s.acts}|${s.curve.length ? s.curve[s.curve.length - 1].join(':') : ''}|${s.cast.map((c) => `${c.id}:${c.gone ?? ''}`).join(',')}|${s.used.length}|${sim.wars.size}`;
}

export function storyPanel(sim: Sim, S: StoryStrings, peoples: Record<string, string>, actNames: Record<string, string>): string {
  const s = sim.story;
  const y = (n: number) => S.year.replace('{y}', String(n));
  // The act, its tension and the curve
  const want = TARGET[s.act];
  const curve = s.curve.slice(-100);
  const W = 300;
  const H = 54;
  const x0 = curve[0]?.[0] ?? sim.year;
  const span = Math.max(1, (curve[curve.length - 1]?.[0] ?? x0) - x0);
  const pts = curve.map(([yr, t]) => `${(((yr - x0) / span) * W).toFixed(1)},${(H - (t / 100) * H).toFixed(1)}`).join(' ');
  const svg = `<svg class="ti__story-curve" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(S.curve)}">
      <line x1="0" x2="${W}" y1="${H - (want / 100) * H}" y2="${H - (want / 100) * H}" class="ti__story-want"/>
      ${curve.length > 1 ? `<polyline points="${pts}" class="ti__story-line"/>` : ''}
    </svg>`;
  const act = `
    <div class="ti__story-act">
      <b>${esc(S.act.replace('{r}', roman(s.acts)))}</b> · ${esc(actNames[s.act] ?? s.act)} <small>${esc(S.since.replace('{y}', String(s.actSince)))}</small>
    </div>
    <p class="ti__note">${esc(S.actInfo[s.act] ?? '')}</p>
    <div class="ti__story-meter" title="${esc(S.wants.replace('{t}', String(want)))}"><i style="width:${s.tension}%"></i><span style="left:${want}%"></span></div>
    <p class="ti__story-tension">${esc(S.tension.replace('{t}', String(s.tension)))} · <small>${esc(S.wants.replace('{t}', String(want)))}</small></p>
    ${svg}`;
  // The cast
  const cast = s.cast.length
    ? `<ul class="ti__story-cast">${s.cast
        .map((c) => {
          const h = sim.byId(c.id);
          const alive = c.gone === undefined && h && !h.dead;
          const life = alive ? S.age.replace('{n}', String(Math.floor(ageOf(h!, sim.time)))) : S.died.replace('{y}', String(c.gone ?? sim.year));
          return `<li class="${alive ? '' : 'is-gone'}"><span class="ti__story-role">${ICON[c.role]} ${esc(S.roles[c.role])}</span>
            <button type="button" class="ti__story-who" data-story-person="${c.id}"${alive ? '' : ' disabled'}>${esc(c.name)}</button>
            <small>${realmTag(c.people, peoples[c.people] ?? '')} · ${esc(life)}</small></li>`;
        })
        .join('')}</ul>`
    : `<p class="ti__note">${esc(S.noCast)}</p>`;
  // Open threads
  const threads: string[] = [];
  const saga = sim.saga;
  if (saga && !saga.legacy) {
    const p = saga.prophecy;
    const chosen = s.chosen !== undefined ? sim.registry.get(s.chosen) : undefined;
    threads.push(
      p.fulfilled !== undefined
        ? S.prophecyDone.replace('{y}', String(p.fulfilled))
        : s.chosenDied !== undefined
          ? S.prophecyLost.replace('{y}', String(s.chosenDied))
          : s.omenYear !== undefined
            ? chosen
              ? S.prophecyChosen.replace('{y}', String(s.omenYear)).replace('{a}', chosen.name)
              : S.prophecySign.replace('{y}', String(s.omenYear))
            : S.prophecyWaits,
    );
  }
  let feuds = 0;
  for (const w of sim.wars.values()) {
    if (w.va !== undefined) feuds++;
    else
      threads.push(
        S.war
          .replace('{p}', peoples[w.a] ?? w.a)
          .replace('{q}', peoples[w.b] ?? w.b)
          .replace('{y}', String(Math.floor(w.started / YEAR) + 1)),
      );
  }
  if (feuds) threads.push(S.feuds.replace('{n}', String(feuds)));
  if (sim.bloodFeuds.size) threads.push(S.bloodFeuds.replace('{n}', String(sim.bloodFeuds.size)));
  if (s.heir) {
    const h = sim.registry.get(s.heir.id);
    if (h?.alive) threads.push(S.heir.replace('{a}', h.name).replace('{p}', peoples[s.heir.people] ?? ''));
  }
  if (saga?.arrival && !saga.arrival.done) threads.push(S.ship);
  const hidden = saga?.relics?.filter((r) => r.found === undefined).length ?? 0;
  if (hidden) threads.push(S.relics.replace('{n}', String(hidden)));
  const open = threads.length ? `<ul class="ti__story-threads">${threads.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : `<p class="ti__note">${esc(S.none)}</p>`;
  // Turning points so far
  const twists = s.used.length
    ? `<ul class="ti__story-threads">${s.used.map(([k, yr]) => `<li>${esc(S.twistNames[k] ?? k)} <small>(${esc(y(yr))})</small></li>`).join('')}</ul>`
    : `<p class="ti__note">${esc(S.noTwists)}</p>`;
  return `${act}
    <h4 class="ti__story-h">🎭 ${esc(S.cast)}</h4>${cast}
    <h4 class="ti__story-h">🧵 ${esc(S.threads)}</h4>${open}
    <h4 class="ti__story-h">🔀 ${esc(S.twists)}</h4>${twists}`;
}
