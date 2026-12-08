// npm test: the JXSI TV program (src/lib/tv-schedule.ts). Node runs the .ts file itself.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { EPOCH, cycleLength, cycleOrder, program, slotAt } from '../../src/lib/tv-schedule.ts';
import { parsePlaylist, seconds } from '../tv-import.mjs';

const channel = (slug, durations) => ({ slug, name: slug, playlist: 'PL', videos: durations.map((d, i) => ({ id: `v${i}`, title: `Video ${i}`, duration: d })) });
const ch = channel('test', [60, 120, 30, 300, 90, 45, 600]);
const MIN = 60_000;

test('the same time gives the same slot, every time', () => {
  const t = Date.UTC(2026, 11, 6, 21, 13, 7);
  assert.deepEqual(slotAt(ch, t), slotAt(channel('test', [60, 120, 30, 300, 90, 45, 600]), t));
});

test('a slot contains its time and has the length of its video', () => {
  for (let t = EPOCH - 50 * MIN; t < EPOCH + 3 * 24 * 60 * MIN; t += 7 * MIN + 13_001) {
    const s = slotAt(ch, t);
    assert.ok(s.start <= t && t < s.end, `slot ${s.start}..${s.end} does not contain ${t}`);
    assert.equal(s.end - s.start, s.video.duration * 1000);
  }
});

test('the program is gapless and every cycle plays every video once', () => {
  const length = cycleLength(ch);
  const slots = program(ch, EPOCH + 5 * length, ch.videos.length * 4);
  for (let i = 1; i < slots.length; i++) assert.equal(slots[i].start, slots[i - 1].end);
  for (let c = 0; c < 4; c++) {
    const ids = slots.slice(c * 7, c * 7 + 7).map((s) => s.video.id);
    assert.equal(new Set(ids).size, 7, `cycle ${c}: ${ids}`);
  }
});

test('cycles are shuffled differently and never repeat a video across the seam', () => {
  const seen = new Set();
  for (let c = -20; c < 200; c++) {
    const prev = cycleOrder(ch, c - 1);
    const order = cycleOrder(ch, c);
    assert.notEqual(order[0], prev.at(-1), `cycle ${c} starts with the video cycle ${c - 1} ended with`);
    assert.deepEqual([...order].sort(), [0, 1, 2, 3, 4, 5, 6]);
    seen.add(order.join(','));
  }
  assert.ok(seen.size > 150, `only ${seen.size} different orders`);
});

test('channels with the same videos get different programs', () => {
  const a = channel('a', [60, 60, 60, 60, 60, 60, 60, 60]);
  const b = channel('b', [60, 60, 60, 60, 60, 60, 60, 60]);
  assert.notDeepEqual(cycleOrder(a, 3), cycleOrder(b, 3));
});

test('a single video loops', () => {
  const one = channel('one', [100]);
  const s = slotAt(one, EPOCH + 250_000);
  assert.equal(s.start, EPOCH + 200_000);
});

test('the imported data is usable', () => {
  const data = JSON.parse(readFileSync(new URL('../../src/data/tv.json', import.meta.url), 'utf8'));
  assert.equal(data.channels.length, 3);
  for (const c of data.channels) {
    assert.ok(c.videos.length > 0, c.slug);
    for (const v of c.videos) assert.ok(/^[\w-]{11}$/.test(v.id) && v.title && v.duration > 0, JSON.stringify(v));
    assert.ok(slotAt(c, Date.now()).video);
  }
});

test('durations and the playlist page are read', () => {
  assert.equal(seconds('10:48'), 648);
  assert.equal(seconds('1:02:03'), 3723);
  assert.equal(seconds('SHORTS'), null);
  assert.equal(seconds(undefined), null);
  const lockup = (id, title, badge) => ({
    lockupViewModel: {
      contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
      contentId: id,
      metadata: { lockupMetadataViewModel: { title: { content: title } } },
      contentImage: { thumbnailViewModel: { overlays: [{ thumbnailBottomOverlayViewModel: { badges: [{ thumbnailBadgeViewModel: { text: badge } }] } }] } },
    },
  });
  const data = { header: { stats: [{ runs: [{ text: '3' }, { text: ' videos' }] }] }, list: [lockup('aaaaaaaaaaa', 'One', '1:00'), lockup('bbbbbbbbbbb', 'Two', '0:30'), lockup('ccccccccccc', '[Private video]', undefined)] };
  const parsed = parsePlaylist(`<script>var ytInitialData = ${JSON.stringify(data)};</script>`);
  assert.equal(parsed.stated, 3);
  assert.deepEqual(parsed.videos, [
    { id: 'aaaaaaaaaaa', title: 'One', duration: 60 },
    { id: 'bbbbbbbbbbb', title: 'Two', duration: 30 },
  ]);
  assert.deepEqual(parsed.skipped, ['[Private video]']);
});
