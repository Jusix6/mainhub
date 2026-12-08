/**
 * Reads Jusi's three YouTube playlists for /tv (JXSI TV) into src/data/tv.json.
 *
 *   npm run tv
 *
 * One playlist is one channel. No API key: the public playlist page carries
 * every video (up to 100 per page) with title and length in ytInitialData.
 * Each video is checked with YouTube's oEmbed endpoint; one that may not be
 * embedded (401/403) or is gone (404) is left out with a warning.
 *
 * Never half-writes: if a playlist cannot be read completely, nothing is written
 * and the last tv.json stays. Commit tv.json along.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'src/data/tv.json');

/** The channels in the order of the channel buttons. */
const CHANNELS = [
  { slug: 'gravitygamer', name: 'GravityGamer', playlist: 'PLZrWvwlweFaM' },
  { slug: 'jusix', name: 'Jusix', playlist: 'PLDCxpkXxM60g' },
  { slug: 'jusidroppop', name: 'JusiDroppop', playlist: 'PLemuG15sknbU' },
];

const HEADERS = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36',
  'accept-language': 'en-US,en;q=0.8',
  // skips the EU cookie consent page, which has no playlist data
  cookie: 'CONSENT=YES+cb; SOCS=CAI',
};

/** "1:02:03" → 3723; anything else (live, "SHORTS", missing) → null. */
export function seconds(text) {
  if (!/^\d+(:\d{2}){1,2}$/.test(text ?? '')) return null;
  return text.split(':').reduce((s, p) => s * 60 + Number(p), 0);
}

/** Every video of a playlist page: [{ id, title, duration }], plus the count YouTube states. */
export function parsePlaylist(html) {
  const json = html.match(/var ytInitialData = (\{.*?\});<\/script>/s)?.[1];
  if (!json) throw new Error('no ytInitialData on the page (consent page or new markup?)');
  const data = JSON.parse(json);
  const videos = [];
  const skipped = [];
  let stated = null;
  (function walk(o) {
    if (!o || typeof o !== 'object') return;
    if (o.lockupViewModel?.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO') {
      const l = o.lockupViewModel;
      const title = l.metadata?.lockupMetadataViewModel?.title?.content;
      let badge;
      (function find(x) {
        if (!x || typeof x !== 'object' || badge) return;
        if (x.thumbnailBadgeViewModel) badge = x.thumbnailBadgeViewModel.text;
        for (const k in x) find(x[k]);
      })(l.contentImage);
      const duration = seconds(badge);
      if (l.contentId && title && duration) videos.push({ id: l.contentId, title, duration });
      else skipped.push(title ?? l.contentId);
      return;
    }
    // the header: "100 videos"
    if (Array.isArray(o.stats) && stated === null) {
      const runs = o.stats[0]?.runs?.map((r) => r.text).join('') ?? o.stats[0]?.simpleText ?? '';
      const m = runs.match(/^([\d,.]+) videos?$/);
      if (m) stated = Number(m[1].replace(/[,.]/g, ''));
    }
    for (const k in o) walk(o[k]);
  })(data);
  return { videos, skipped, stated };
}

async function embeddable(id) {
  const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`;
  const res = await fetch(url, { headers: HEADERS });
  if (res.ok) return true;
  if ([401, 403, 404].includes(res.status)) return false;
  throw new Error(`oEmbed ${id}: HTTP ${res.status}`);
}

/** Runs fn over items, `n` at a time. */
async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

async function main() {
  const channels = [];
  for (const ch of CHANNELS) {
    const res = await fetch(`https://www.youtube.com/playlist?list=${ch.playlist}`, { headers: HEADERS });
    if (!res.ok) throw new Error(`${ch.name}: HTTP ${res.status}`);
    const { videos, skipped, stated } = parsePlaylist(await res.text());
    if (!videos.length) throw new Error(`${ch.name}: no videos found`);
    // the page holds the first 100; more would need YouTube's continuation requests
    if (stated !== null && stated > videos.length + skipped.length)
      throw new Error(`${ch.name}: the playlist has ${stated} videos, the page only ${videos.length + skipped.length} (more than 100: continuation is not built yet)`);
    for (const s of skipped) console.warn(`  ${ch.name}: skipped "${s}" (private, deleted, live or no length)`);
    const ok = await pool(videos, 6, (v) => embeddable(v.id));
    const kept = videos.filter((v, i) => {
      if (!ok[i]) console.warn(`  ${ch.name}: skipped "${v.title}" (embedding not allowed or gone)`);
      return ok[i];
    });
    const hours = kept.reduce((s, v) => s + v.duration, 0) / 3600;
    console.log(`${ch.name}: ${kept.length} videos, ${hours.toFixed(1)} h`);
    channels.push({ ...ch, videos: kept });
  }
  // one video per line: readable diffs when a playlist changes
  const body = channels
    .map(({ videos, ...ch }) => `  {${JSON.stringify(ch).slice(1, -1)},"videos":[\n${videos.map((v) => `   ${JSON.stringify(v)}`).join(',\n')}\n  ]}`)
    .join(',\n');
  const updated = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(OUT, `{"updated":"${updated}","channels":[\n${body}\n]}\n`);
  JSON.parse(fs.readFileSync(OUT, 'utf8'));
  console.log(`wrote ${path.relative(ROOT, OUT)}`);
}

if (import.meta.main) await main();
