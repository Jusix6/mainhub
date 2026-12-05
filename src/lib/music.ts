/**
 * Records for /music: the hand-written record files joined with the generated
 * track data (src/data/music.json, from `npm run music`) and the hashed URLs of
 * the MP3s in src/assets/music/ (served from /_astro/, so they skip the worker).
 */
import { getCollection, type CollectionEntry } from 'astro:content';
import generated from '@/data/music.json';

const AUDIO = import.meta.glob<string>('/src/assets/music/**/*.mp3', { query: '?url', import: 'default', eager: true });

interface Generated {
  duration: number;
  peaks: number[];
  bpm: number;
  key: string;
}

export type Side = 'A' | 'B';

export interface Track {
  title: string;
  /** Side of the vinyl; a single has only side A. */
  side: Side;
  url: string;
  duration: number;
  peaks: number[];
  bpm?: number;
  key?: string;
}

export interface Record {
  slug: string;
  entry: CollectionEntry<'records'>;
  tracks: Track[];
  duration: number;
}

/** All visible records, newest first (drafts in dev only). */
export async function getRecords(): Promise<Record[]> {
  const entries = await getCollection('records', ({ data }) => import.meta.env.DEV || !data.draft);
  const gen = generated as { [audio: string]: Generated };
  return entries
    .map((entry) => {
      const tracks = entry.data.tracks.map((t) => {
        const url = AUDIO[`/src/assets/music/${t.audio}`];
        const g = gen[t.audio];
        if (!url || !g) throw new Error(`records/${entry.id}: ${t.audio} is missing, run "npm run music"`);
        return { title: t.title, side: t.side ?? 'A', url, duration: g.duration, peaks: g.peaks, bpm: t.bpm, key: t.key };
      });
      if (!entry.data.tracks.some((t) => t.side)) splitSides(tracks);
      return { slug: entry.id, entry, tracks, duration: tracks.reduce((s, t) => s + t.duration, 0) };
    })
    .sort((a, b) => b.entry.data.date.valueOf() - a.entry.data.date.valueOf());
}

/**
 * Two sides of about the same length, as a pressing plant would cut them: side A
 * gets the first tracks up to the split that leaves the smallest difference.
 */
function splitSides(tracks: Track[]) {
  if (tracks.length < 2) return;
  const total = tracks.reduce((s, t) => s + t.duration, 0);
  let best = 1;
  let bestDiff = Infinity;
  let a = 0;
  for (let k = 1; k < tracks.length; k++) {
    a += tracks[k - 1].duration;
    const diff = Math.abs(total - 2 * a);
    if (diff < bestDiff) [best, bestDiff] = [k, diff];
  }
  tracks.forEach((t, i) => (t.side = i < best ? 'A' : 'B'));
}

/** 46.07 → "0:46" */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** 46.07 → "PT46S" (schema.org duration) */
export function isoDuration(seconds: number): string {
  const s = Math.round(seconds);
  return `PT${Math.floor(s / 60) ? `${Math.floor(s / 60)}M` : ''}${s % 60}S`;
}
