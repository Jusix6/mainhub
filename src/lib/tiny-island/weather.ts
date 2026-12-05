/**
 * Weather (Update 4, phase B): a wind that slowly turns and freshens, and
 * weather fronts that drift with it over the island: rain (snow over the
 * mountains), fog that gathers over swamps and low wet land, and the storm
 * that comes with a thunderstorm. It touches the simulation only lightly:
 * rain puts out fires and helps fields grow, a storm slows ships down.
 * The weather is not saved: a loaded island simply starts with clear skies.
 */
import type { Sim } from './sim';
import { T } from './world';
import { biomeAt, SWAMP } from './tiles';

export type FrontKind = 'rain' | 'fog' | 'storm';

export interface Front {
  kind: FrontKind;
  /** Middle and radius in tiles. */
  x: number;
  y: number;
  r: number;
  born: number;
  until: number;
}

export interface Weather {
  /** Where the wind blows to (radians, 0 = east) and how hard (0 calm … 1 storm). */
  angle: number;
  strength: number;
  /** What the wind is turning towards. */
  goalAngle: number;
  goalStrength: number;
  fronts: Front[];
}

/** Seconds a front takes to come and to go. */
const FADE = 6;

export function newWeather(): Weather {
  return { angle: 0.3, strength: 0.3, goalAngle: 0.3, goalStrength: 0.3, fronts: [] };
}

/** How strong a front is right now (0 … 1): it fades in when it forms and out when it ends. */
export function frontPower(f: Front, time: number) {
  return Math.max(0, Math.min(1, (time - f.born) / FADE, (f.until - time) / FADE));
}

/** How hard it rains (or snows) on tile (x, y): 0 … 1, a storm counts double. */
export function rainAt(sim: Sim, x: number, y: number) {
  let wet = 0;
  for (const f of sim.weather.fronts) {
    if (f.kind === 'fog') continue;
    const d = Math.hypot(x - f.x, y - f.y);
    if (d >= f.r) continue;
    wet = Math.max(wet, frontPower(f, sim.time) * (f.kind === 'storm' ? 1 : 0.6) * Math.min(1, (f.r - d) / 3));
  }
  return wet;
}

/** How much a ship is slowed down at (x, y): 1 = not at all, less inside a storm. */
export function sailFactor(sim: Sim, x: number, y: number) {
  let f = 1;
  for (const w of sim.weather.fronts) if (w.kind === 'storm' && Math.hypot(x - w.x, y - w.y) < w.r) f = Math.min(f, 1 - 0.45 * frontPower(w, sim.time));
  return f;
}

/** Every tick: the wind turns a little and the fronts drift with it. */
export function moveWeather(sim: Sim, dt: number) {
  const w = sim.weather;
  // The wind turns the short way round
  let da = w.goalAngle - w.angle;
  da = Math.atan2(Math.sin(da), Math.cos(da));
  w.angle += da * Math.min(1, dt * 0.05);
  w.strength += (w.goalStrength - w.strength) * Math.min(1, dt * 0.08);
  const speed = 0.15 + w.strength * 0.6;
  const vx = Math.cos(w.angle) * speed;
  const vy = Math.sin(w.angle) * speed;
  for (const f of w.fronts) {
    const k = f.kind === 'fog' ? 0.15 : 1;
    f.x += vx * k * dt;
    f.y += vy * k * dt;
  }
}

/** Once a second: new fronts, old ones end, and what the rain does. */
export function weatherSecond(sim: Sim) {
  const w = sim.weather;
  const world = sim.world;
  const t = sim.time;
  w.fronts = w.fronts.filter((f) => t < f.until && f.x > -f.r * 2 && f.y > -f.r * 2 && f.x < world.w + f.r * 2 && f.y < world.h + f.r * 2);

  // A thunderstorm (disasters.ts) brings a storm front and strong wind with it
  const storm = sim.storm;
  if (storm && !w.fronts.some((f) => f.kind === 'storm')) w.fronts.push({ kind: 'storm', x: storm.x, y: storm.y, r: 20, born: t, until: storm.until + FADE });
  const stormy = !!storm || !!sim.hurricane;

  // The wind: now and then it turns and freshens, mostly from the west
  if (sim.rand() < 1 / 25) {
    w.goalAngle = (sim.rand() - 0.5) * 2.4 + (sim.rand() < 0.2 ? Math.PI : 0);
    w.goalStrength = 0.12 + sim.rand() * sim.rand() * 0.6;
  }
  if (stormy) w.goalStrength = Math.max(w.goalStrength, 0.95);
  else if (w.goalStrength > 0.75) w.goalStrength = 0.5;

  // New rain somewhere over the island, more of it on big worlds
  const area = world.w * world.h;
  const most = Math.max(2, Math.round(area / 6000));
  const rains = w.fronts.filter((f) => f.kind === 'rain').length;
  if (rains < most && sim.rand() < 1 / 30) {
    const r = 7 + sim.rand() * 10;
    w.fronts.push({ kind: 'rain', x: sim.rand() * world.w, y: sim.rand() * world.h, r, born: t, until: t + 50 + sim.rand() * 90 });
  }
  // Fog gathers over swamps and low wet land by the water
  const fogs = w.fronts.filter((f) => f.kind === 'fog').length;
  if (fogs < 2 && sim.rand() < 1 / 40) {
    for (let k = 0; k < 20; k++) {
      const x = Math.floor(sim.rand() * world.w);
      const y = Math.floor(sim.rand() * world.h);
      const i = y * world.w + x;
      const g = world.get(x, y);
      if (!world.isLand(g) || g === T.MOUNTAIN) continue;
      if (biomeAt(world, i) !== SWAMP && !(world.touches(x, y, T.SHALLOW) && sim.rand() < 0.15)) continue;
      w.fronts.push({ kind: 'fog', x: x + 0.5, y: y + 0.5, r: 5 + sim.rand() * 6, born: t, until: t + 40 + sim.rand() * 50 });
      break;
    }
  }

  // Rain puts out fires and helps the fields under it
  for (const f of w.fronts) {
    if (f.kind === 'fog') continue;
    const power = frontPower(f, t);
    if (power < 0.5) continue;
    if (sim.fires.size) {
      for (const i of [...sim.fires.keys()]) {
        if (Math.hypot((i % world.w) + 0.5 - f.x, Math.floor(i / world.w) + 0.5 - f.y) < f.r && sim.rand() < (f.kind === 'storm' ? 0.2 : 0.3)) sim.fires.delete(i);
      }
    }
    const x0 = Math.max(0, Math.floor(f.x - f.r));
    const x1 = Math.min(world.w - 1, Math.ceil(f.x + f.r));
    const y0 = Math.max(0, Math.floor(f.y - f.r));
    const y1 = Math.min(world.h - 1, Math.ceil(f.y + f.r));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = y * world.w + x;
        if (world.tiles[i] !== T.FIELD) continue;
        const c = world.crop[i];
        if (c >= 1 && c < 4 && Math.hypot(x + 0.5 - f.x, y + 0.5 - f.y) < f.r && sim.rand() < 0.02) {
          world.crop[i] = c + 1;
          world.touch(i);
        }
      }
  }
}
