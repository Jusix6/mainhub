/**
 * The program of JXSI TV (/tv), worked out from the clock alone: every visitor
 * computes the same video at the same second, like real TV, without a server.
 *
 * A channel plays its whole playlist in a shuffled order (a "cycle"), then
 * shuffles again. Cycles are counted from EPOCH; the order of cycle n comes from
 * a seed made of the channel and n, so it is the same everywhere. A new cycle
 * never starts with the video the last one ended with.
 *
 * Plain TypeScript without imports, so `node --test` runs it as it is.
 */
export interface TvVideo {
  id: string;
  title: string;
  /** Seconds, as YouTube shows it (rounded). */
  duration: number;
}

export interface TvChannel {
  slug: string;
  name: string;
  playlist: string;
  videos: TvVideo[];
}

export interface Slot {
  video: TvVideo;
  /** Epoch ms when this video starts and ends in the program. */
  start: number;
  end: number;
}

/** 2026-01-01 00:00 UTC: cycle 0 of every channel starts here. */
export const EPOCH = Date.UTC(2026, 0, 1);

/** FNV-1a, 32 bit. */
function hash(text: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: a small seeded generator, 0 ≤ x < 1. */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(channel: TvChannel, cycle: number) {
  const order = channel.videos.map((_, i) => i);
  const next = random(hash(`${channel.slug}:${cycle}`));
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

const orders = new Map<string, number[]>();

/** The order of the videos (indices) in cycle `cycle` of a channel. */
export function cycleOrder(channel: TvChannel, cycle: number): number[] {
  const key = `${channel.slug}:${channel.videos.length}:${cycle}`;
  let order = orders.get(key);
  if (!order) {
    order = shuffled(channel, cycle);
    // no video twice in a row across two cycles (the swap leaves the last place alone, so the
    // previous cycle's last video is the one of its plain shuffle)
    if (order.length > 2 && order[0] === shuffled(channel, cycle - 1).at(-1)) [order[0], order[1]] = [order[1], order[0]];
    if (orders.size > 64) orders.clear();
    orders.set(key, order);
  }
  return order;
}

/** Length of one cycle in ms. */
export function cycleLength(channel: TvChannel) {
  return channel.videos.reduce((s, v) => s + v.duration, 0) * 1000;
}

/** What runs on a channel at `time` (epoch ms). */
export function slotAt(channel: TvChannel, time: number): Slot {
  if (!channel.videos.length) throw new Error(`channel ${channel.slug} has no videos`);
  const length = cycleLength(channel);
  const cycle = Math.floor((time - EPOCH) / length);
  let start = EPOCH + cycle * length;
  for (const i of cycleOrder(channel, cycle)) {
    const video = channel.videos[i];
    const end = start + video.duration * 1000;
    if (time < end) return { video, start, end };
    start = end;
  }
  // only reachable through rounding at the very end of a cycle
  return slotAt(channel, start);
}

/** The slot at `time` and the `count - 1` after it. */
export function program(channel: TvChannel, time: number, count: number): Slot[] {
  const out = [slotAt(channel, time)];
  while (out.length < count) out.push(slotAt(channel, out[out.length - 1].end));
  return out;
}
