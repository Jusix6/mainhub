/**
 * Imports records from music-inbox/ (not in git) into the site.
 *
 *   npm run music            all folders in music-inbox/
 *   npm run music -- beat01  only this folder
 *
 * One folder per record: a cover (png/jpg/webp) and one or more audio files
 * (wav/flac/aif/mp3/m4a). Albums: number the files ("01 Name.wav", ...).
 *
 * Writes
 *   src/assets/music/<slug>/cover.png        the cover, square, lossless
 *   src/assets/music/<slug>/<nn>.mp3         each track, MP3 256 kbit/s CBR (exact seeking)
 *   src/data/music.json                      per track: duration, waveform peaks, estimated BPM and key
 *   src/content/records/<slug>.md            only if it does not exist yet (with the estimates,
 *                                            marked TODO); an existing file is never touched
 *
 * Needs ffmpeg (winget install Gyan.FFmpeg). Set FFMPEG to its path if it is not on PATH.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '..');
const INBOX = path.join(ROOT, 'music-inbox');
const ASSETS = path.join(ROOT, 'src/assets/music');
const RECORDS = path.join(ROOT, 'src/content/records');
const DATA = path.join(ROOT, 'src/data/music.json');
const AUDIO = /\.(wav|flac|aiff?|mp3|m4a|ogg)$/i;
const IMAGE = /\.(png|jpe?g|webp)$/i;
const PEAKS = 400;
const RATE = 22050;

function findFfmpeg() {
  if (process.env.FFMPEG) return process.env.FFMPEG;
  if (spawnSync('ffmpeg', ['-version']).status === 0) return 'ffmpeg';
  // winget puts it here and only adds it to PATH for new shells
  const base = path.join(process.env.LOCALAPPDATA ?? '', 'Microsoft/WinGet/Packages');
  for (const dir of fs.existsSync(base) ? fs.readdirSync(base) : []) {
    if (!dir.startsWith('Gyan.FFmpeg')) continue;
    for (const sub of fs.readdirSync(path.join(base, dir))) {
      const exe = path.join(base, dir, sub, 'bin/ffmpeg.exe');
      if (fs.existsSync(exe)) return exe;
    }
  }
  throw new Error('ffmpeg not found. Install it with "winget install Gyan.FFmpeg" or set FFMPEG.');
}
const FFMPEG = findFfmpeg();

function ff(args, opts = {}) {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', ...args], { maxBuffer: 1 << 30, ...opts });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr?.toString()}`);
  return r.stdout;
}

/** Mono float samples at RATE for the analysis. */
function decode(file) {
  const buf = ff(['-i', file, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-']);
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
}

/** Loudness over time, 0–100, for the waveform (and later the grooves). */
function peaks(x) {
  const out = [];
  const step = x.length / PEAKS;
  let max = 1e-9;
  for (let i = 0; i < PEAKS; i++) {
    let s = 0;
    const a = Math.floor(i * step);
    const b = Math.max(a + 1, Math.floor((i + 1) * step));
    for (let j = a; j < b; j++) s += x[j] * x[j];
    out.push(Math.sqrt(s / (b - a)));
    max = Math.max(max, out[i]);
  }
  return out.map((v) => Math.round((v / max) * 100));
}

/** Tempo by autocorrelation of the onset envelope. An estimate: half or double time is possible. */
function bpm(x) {
  const hop = 256;
  const win = 512;
  const env = [];
  let prev = 0;
  for (let i = 0; i + win < x.length; i += hop) {
    let e = 0;
    for (let j = 0; j < win; j++) e += x[i + j] * x[i + j];
    e = Math.log(1e-9 + e);
    env.push(Math.max(0, e - prev));
    prev = e;
  }
  const fps = RATE / hop;
  let best = 0;
  let bestScore = -1;
  for (let b = 60; b <= 200; b += 0.5) {
    const lag = (60 / b) * fps;
    let s = 0;
    let n = 0;
    for (let i = Math.ceil(lag * 4); i < env.length; i++) {
      const l = i - lag;
      const a = Math.floor(l);
      const f = l - a;
      s += env[i] * (env[a] * (1 - f) + env[a + 1] * f);
      n++;
    }
    if (s / n > bestScore) {
      bestScore = s / n;
      best = b;
    }
  }
  return Math.round(best);
}

/** Key by chroma (Goertzel per semitone) and the Krumhansl profiles. An estimate. */
function key(x) {
  const r = RATE / 2;
  const y = new Float32Array(Math.floor(x.length / 2));
  for (let i = 0; i < y.length; i++) y[i] = x[i * 2];
  const N = 4096;
  const chroma = new Array(12).fill(0);
  for (let s = 0; s + N < y.length; s += N) {
    for (let m = 36; m < 96; m++) {
      const w = 2 * Math.cos((2 * Math.PI * 440 * 2 ** ((m - 69) / 12)) / r);
      let a = 0;
      let b = 0;
      for (let i = 0; i < N; i++) {
        const v = y[s + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)) + w * a - b;
        b = a;
        a = v;
      }
      chroma[m % 12] += Math.sqrt(Math.max(0, a * a + b * b - w * a * b));
    }
  }
  const major = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const minor = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const mean = (v) => v.reduce((p, q) => p + q, 0) / v.length;
  const corr = (p, k) => {
    const mc = mean(chroma);
    const mp = mean(p);
    let n = 0;
    let da = 0;
    let db = 0;
    for (let i = 0; i < 12; i++) {
      const a = chroma[(i + k) % 12] - mc;
      const b = p[i] - mp;
      n += a * b;
      da += a * a;
      db += b * b;
    }
    return n / Math.sqrt(da * db);
  };
  let best = '';
  let bestScore = -2;
  for (let k = 0; k < 12; k++) {
    for (const [profile, mode] of [
      [major, 'major'],
      [minor, 'minor'],
    ]) {
      const c = corr(profile, k);
      if (c > bestScore) {
        bestScore = c;
        best = `${names[k]} ${mode}`;
      }
    }
  }
  return best;
}

const slugOf = (name) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** "01 Name.wav" → "Name", "beat01.wav" → "Beat 01". */
function titleOf(file) {
  const base = path.parse(file).name.replace(/^\d+[\s._-]+/, '');
  return base.replace(/^([a-z]+)[\s_-]*(\d+)$/i, (_, w, n) => `${w[0].toUpperCase()}${w.slice(1)} ${n.padStart(2, '0')}`).replace(/[_]+/g, ' ');
}

const yaml = (s) => JSON.stringify(s);

const data = fs.existsSync(DATA) ? JSON.parse(fs.readFileSync(DATA, 'utf8')) : {};
const only = process.argv[2];
const folders = fs
  .readdirSync(INBOX, { withFileTypes: true })
  .filter((d) => d.isDirectory() && (!only || d.name === only))
  .map((d) => d.name)
  .sort();
if (!folders.length) throw new Error(`No record folders in ${INBOX}${only ? ` named ${only}` : ''}.`);

for (const folder of folders) {
  const dir = path.join(INBOX, folder);
  const files = fs.readdirSync(dir).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const audio = files.filter((f) => AUDIO.test(f));
  const cover = files.find((f) => IMAGE.test(f));
  if (!audio.length) {
    console.warn(`skip ${folder}: no audio`);
    continue;
  }
  if (!cover) throw new Error(`${folder}: no cover image`);
  const slug = slugOf(folder);
  const out = path.join(ASSETS, slug);
  fs.mkdirSync(out, { recursive: true });

  // Cover: square crop, lossless; Astro makes the web sizes
  const meta = await sharp(path.join(dir, cover)).metadata();
  const side = Math.min(meta.width, meta.height);
  await sharp(path.join(dir, cover))
    .extract({ left: Math.floor((meta.width - side) / 2), top: Math.floor((meta.height - side) / 2), width: side, height: side })
    .png()
    .toFile(path.join(out, 'cover.png'));
  if (side < 1000) console.warn(`  ${folder}: cover is only ${side}px; 1000px or more looks sharper on the turntable`);

  const tracks = [];
  for (const [i, file] of audio.entries()) {
    const src = path.join(dir, file);
    const name = `${String(i + 1).padStart(2, '0')}.mp3`;
    const rel = `${slug}/${name}`;
    process.stdout.write(`${folder}/${file} → ${rel} `);
    ff(['-y', '-i', src, '-map', '0:a', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '256k', '-ar', '44100', path.join(out, name)]);
    const x = decode(src);
    const duration = Math.round((x.length / RATE) * 100) / 100;
    const entry = { duration, peaks: peaks(x), bpm: bpm(x), key: key(x) };
    data[rel] = entry;
    tracks.push({ title: titleOf(file), audio: rel, ...entry });
    console.log(`${duration}s ~${entry.bpm} BPM ~${entry.key}`);
  }

  // The record file is written once; after that it belongs to Jusi
  const md = path.join(RECORDS, `${slug}.md`);
  if (fs.existsSync(md)) {
    console.log(`  ${slug}.md exists, kept as it is`);
    continue;
  }
  fs.mkdirSync(RECORDS, { recursive: true });
  const date = fs.statSync(path.join(dir, audio[0])).mtime.toISOString().slice(0, 10);
  const single = tracks.length === 1;
  const lines = [
    '---',
    `title: ${yaml(single ? tracks[0].title : titleOf(folder))} # TODO: real title`,
    `kind: ${single ? 'single' : 'album'}`,
    `date: ${date} # from the audio file`,
    `cover: ../../assets/music/${slug}/cover.png`,
    'tracks:',
    ...tracks.flatMap((t) => [`  - title: ${yaml(t.title)}${single ? '' : ' # TODO: real title'}`, `    audio: ${t.audio}`, `    bpm: ${t.bpm} # estimated`, `    key: ${yaml(t.key)} # estimated`]),
    '---',
    '',
  ];
  fs.writeFileSync(md, lines.join('\n'));
  console.log(`  wrote ${path.relative(ROOT, md)}`);
}

const sorted = Object.fromEntries(Object.entries(data).sort(([a], [b]) => a.localeCompare(b)));
fs.writeFileSync(DATA, JSON.stringify(sorted) + '\n');
console.log(`wrote ${path.relative(ROOT, DATA)} (${Object.keys(sorted).length} tracks)`);
