/**
 * Sounds made on the spot with the Web Audio API (Update 4, phase E), like
 * the music: no files. Two parts:
 *
 * - Around: the sea (soft noise that swells and ebbs), birds chirping,
 *   hammering at building sites, the murmur of a market, swords in a battle.
 *   How loud each one is comes from the screen (effects.ts listens to it
 *   every few tenths of a second): more sea far out, more town close up.
 * - Short sounds for the events the eye sees: a chime at a birth, bells at a
 *   wedding, a thud when a house is done, a fanfare at a crowning, a clang of
 *   swords, a horn when a battle begins, a falling tone for a ghost, a ding
 *   for an invention and a swelling chord for a new age. Each kind waits a
 *   moment before it may sound again, so a battle is not a wall of noise.
 *
 * Off until the player turns it on (browsers allow audio only after a click).
 */
export interface Ambience {
  waves: number;
  birds: number;
  hammer: number;
  market: number;
  battle: number;
}

export type Sfx = 'birth' | 'wedding' | 'built' | 'crown' | 'clash' | 'battle' | 'ghost' | 'invention' | 'newAge';

/** Seconds a sound waits before it may play again. */
const GAP: Record<Sfx, number> = { birth: 0.5, wedding: 2.5, built: 0.35, crown: 2.5, clash: 0.12, battle: 4, ghost: 1.2, invention: 1, newAge: 6 };

const QUIET: Ambience = { waves: 0, birds: 0, hammer: 0, market: 0, battle: 0 };

export class Sounds {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private white: AudioBuffer | null = null;
  private brown: AudioBuffer | null = null;
  private waves: GainNode | null = null;
  private market: GainNode | null = null;
  private level: Ambience = { ...QUIET };
  private readonly last = new Map<Sfx, number>();
  private timer = 0;
  private volume = 0.5;
  on = false;

  /** Turns the sounds on (creates the audio on the first click). */
  start() {
    this.on = true;
    if (this.ctx) {
      void this.ctx.resume();
      this.applyVolume();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = (this.ctx = new Ctx());
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);
    // Two seconds of noise: white for hiss and market, brown (deep, soft) for the sea
    const len = ctx.sampleRate * 2;
    this.white = ctx.createBuffer(1, len, ctx.sampleRate);
    this.brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const w = this.white.getChannelData(0);
    const b = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      w[i] = Math.random() * 2 - 1;
      last = (last + 0.02 * w[i]) / 1.02;
      b[i] = last * 3.5;
    }
    this.waves = this.bed(this.brown, 'lowpass', 520, 0.7, 0.09);
    this.market = this.bed(this.white, 'bandpass', 900, 0.8, 0.6);
    this.applyVolume();
    this.timer = window.setInterval(() => this.tick(), 100);
  }

  /** Mute: fades out, then the audio sleeps. */
  stop() {
    this.on = false;
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
    window.setTimeout(() => {
      if (!this.on) void ctx.suspend();
    }, 500);
  }

  setVolume(v: number) {
    this.volume = v;
    this.applyVolume();
  }

  /** For leaving the page. */
  dispose() {
    window.clearInterval(this.timer);
    void this.ctx?.close();
    this.ctx = null;
  }

  private applyVolume() {
    if (!this.ctx || !this.master) return;
    this.master.gain.setTargetAtTime(this.on ? this.volume * 0.9 : 0, this.ctx.currentTime, 0.1);
  }

  /** A looping noise through a filter, its loudness slowly swelling and ebbing (`swell` Hz); returns the gain to set the level with. */
  private bed(buffer: AudioBuffer, type: BiquadFilterType, freq: number, q: number, swell: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const wave = ctx.createGain();
    wave.gain.value = 0.65;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = swell;
    const depth = ctx.createGain();
    depth.gain.value = 0.35;
    lfo.connect(depth).connect(wave.gain);
    const level = ctx.createGain();
    level.gain.value = 0;
    src.connect(filter).connect(wave).connect(level).connect(this.master!);
    src.start();
    lfo.start();
    return level;
  }

  /** How loud each sound around should be now (0 … 1 each). */
  ambience(a: Ambience) {
    this.level = a;
    const ctx = this.ctx;
    if (!ctx || !this.on) return;
    this.waves?.gain.setTargetAtTime(a.waves * 0.5, ctx.currentTime, 0.8);
    this.market?.gain.setTargetAtTime(a.market * 0.07, ctx.currentTime, 0.8);
  }

  /** Birds, hammers and swords: little sounds now and then, as often as their level says. */
  private tick() {
    const ctx = this.ctx;
    if (!ctx || !this.on || ctx.state !== 'running') return;
    const t = ctx.currentTime + 0.02;
    const l = this.level;
    if (Math.random() < l.birds * 0.1) {
      const f = 2600 + Math.random() * 1600;
      const n = 2 + Math.floor(Math.random() * 3);
      for (let k = 0; k < n; k++) this.tone('sine', f, f * 1.35, t + k * 0.09, 0.06, 0.025);
    }
    if (Math.random() < l.hammer * 0.22) {
      this.tone('triangle', 230, 150, t, 0.07, 0.07);
      this.hiss(t, 0.03, 0.05, 'bandpass', 2600, 3);
      if (Math.random() < 0.5) {
        this.tone('triangle', 230, 150, t + 0.22, 0.07, 0.06);
        this.hiss(t + 0.22, 0.03, 0.04, 'bandpass', 2600, 3);
      }
    }
    if (Math.random() < l.battle * 0.3) this.clang(t, 0.6);
  }

  /** A short sound for an event (if it has not just played). */
  play(kind: Sfx) {
    const ctx = this.ctx;
    if (!ctx || !this.on || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (now - (this.last.get(kind) ?? -99) < GAP[kind]) return;
    this.last.set(kind, now);
    const t = now + 0.02;
    switch (kind) {
      case 'birth':
        this.tone('sine', 1047, 1047, t, 0.35, 0.06);
        this.tone('sine', 1319, 1319, t + 0.1, 0.45, 0.05);
        break;
      case 'wedding':
        for (const [k, f] of [784, 659, 523, 659].entries()) this.bell(f, t + k * 0.32);
        break;
      case 'built':
        this.tone('sine', 140, 55, t, 0.22, 0.18);
        this.hiss(t, 0.18, 0.08, 'lowpass', 700, 0.7);
        break;
      case 'crown':
        for (const [k, f] of [523, 659, 784].entries()) this.tone('triangle', f, f, t + k * 0.14, 0.18, 0.07, 0.01);
        this.tone('triangle', 1047, 1047, t + 0.42, 0.9, 0.08, 0.02);
        this.tone('square', 523, 523, t + 0.42, 0.9, 0.015, 0.02);
        break;
      case 'clash':
        this.clang(t, 1);
        break;
      case 'battle':
        this.tone('sawtooth', 147, 147, t, 1.1, 0.05, 0.25);
        this.tone('sawtooth', 220, 220, t + 0.05, 1.0, 0.035, 0.25);
        this.hiss(t, 0.3, 0.12, 'lowpass', 180, 0.7);
        this.hiss(t + 0.45, 0.3, 0.1, 'lowpass', 180, 0.7);
        break;
      case 'ghost':
        this.tone('sine', 880, 330, t, 1.4, 0.05, 0.2);
        this.tone('sine', 885, 333, t, 1.4, 0.03, 0.2);
        break;
      case 'invention':
        this.tone('sine', 1760, 1760, t, 0.6, 0.06);
        this.tone('sine', 2637, 2637, t + 0.08, 0.7, 0.04);
        break;
      case 'newAge':
        for (const f of [262, 392, 523, 659]) this.tone('sine', f, f, t, 3.2, 0.05, 1.2);
        this.tone('triangle', 1047, 1047, t + 1, 2, 0.02, 0.6);
        break;
    }
  }

  /* ---- building blocks ------------------------------------------------------------------ */

  /** One note: a wave sliding from f0 to f1, rising in `attack` and dying away over `dur`. */
  private tone(type: OscillatorType, f0: number, f1: number, start: number, dur: number, gain: number, attack = 0.005) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, start);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, start + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(gain, start + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(dur, attack + 0.01));
    o.connect(g).connect(this.master!);
    o.start(start);
    o.stop(start + dur + 0.05);
  }

  /** A burst of filtered noise. */
  private hiss(start: number, dur: number, gain: number, type: BiquadFilterType, freq: number, q: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.white;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(f).connect(g).connect(this.master!);
    src.start(start, Math.random() * 1.5, dur + 0.05);
  }

  /** A church bell: a low hum with the uneven overtones of metal. */
  private bell(f: number, start: number) {
    this.tone('sine', f, f, start, 1.6, 0.07);
    this.tone('sine', f * 2.76, f * 2.76, start, 0.8, 0.025);
    this.tone('sine', f * 5.4, f * 5.4, start, 0.4, 0.012);
  }

  /** Swords meeting: two bright, slightly mistuned tones and a hiss. */
  private clang(start: number, loud: number) {
    const f = 1300 + Math.random() * 600;
    this.tone('square', f, f * 0.97, start, 0.14, 0.018 * loud);
    this.tone('triangle', f * 1.49, f * 1.45, start, 0.12, 0.025 * loud);
    this.hiss(start, 0.05, 0.05 * loud, 'highpass', 3000, 0.7);
  }
}
