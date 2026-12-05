/**
 * The sound of the vinyl itself on /music (phase G), made with Web Audio, no
 * files: the crackle while the needle is in the groove (it runs with the
 * platter, so it slows down with it), the soft thump when the needle lands and
 * the tick when it comes up. The music stays on its own <audio> element.
 *
 * Browsers only start audio after a tap: unlock() belongs inside a click.
 */
const KEY = 'jxsi_music_vinyl';

export class VinylSound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private crackle: AudioBufferSourceNode | null = null;
  private crackleGain: GainNode | null = null;
  private rate = 0;
  enabled: boolean;
  /** The music's volume (0..1, as the slider shows it): the crackle sits in the same mix. */
  private volume = 1;

  constructor() {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {
      // storage blocked: the default it is
    }
    this.enabled = saved !== 'off';
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    try {
      localStorage.setItem(KEY, on ? 'on' : 'off');
    } catch {
      // not remembered, still works for this visit
    }
    this.level();
  }

  setVolume(v: number) {
    this.volume = Math.min(1, Math.max(0, v));
    this.level();
  }

  private get gain() {
    return this.enabled ? this.volume * this.volume : 0;
  }

  private level() {
    if (this.out && this.ctx) this.out.gain.setTargetAtTime(this.gain, this.ctx.currentTime, 0.05);
  }

  /** Call inside a click: creates (or wakes) the audio context. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.out = this.ctx.createGain();
      this.out.gain.value = this.gain;
      this.out.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** The needle in the groove at `rate` of full speed (0 = lifted or standing still). */
  groove(rate: number) {
    const ctx = this.ctx;
    if (!ctx || !this.out) return;
    rate = Math.max(0, Math.min(1, rate));
    if (Math.abs(rate - this.rate) < 0.01 && (rate > 0) === !!this.crackle) return;
    this.rate = rate;
    if (rate > 0 && !this.crackle) {
      const src = ctx.createBufferSource();
      src.buffer = crackleBuffer(ctx);
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 180;
      src.connect(hp).connect(gain).connect(this.out);
      src.start(0, Math.random() * 4);
      this.crackle = src;
      this.crackleGain = gain;
    }
    if (!this.crackle || !this.crackleGain) return;
    const t = ctx.currentTime;
    // slower platter: slower and lower crackle, and quieter
    this.crackle.playbackRate.setTargetAtTime(Math.max(0.1, rate), t, 0.05);
    this.crackleGain.gain.setTargetAtTime(rate * 0.4, t, rate > 0 ? 0.08 : 0.02);
    if (rate === 0) {
      const src = this.crackle;
      this.crackle = null;
      this.crackleGain = null;
      src.stop(t + 0.2);
    }
  }

  /** The stylus lands: a soft low thump and a short scratch. */
  drop() {
    const ctx = this.ctx;
    if (!ctx || !this.out) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(95, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.5, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + 0.2);
    this.noise(t, 0.05, 0.18, 2500);
  }

  /** The stylus comes up: a small tick. */
  lift() {
    const ctx = this.ctx;
    if (!ctx) return;
    this.noise(ctx.currentTime, 0.02, 0.1, 4000);
  }

  private noise(t: number, len: number, level: number, freq: number) {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = freq;
    bp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.value = level;
    src.connect(bp).connect(g).connect(this.out!);
    src.start(t);
  }

  dispose() {
    this.groove(0);
    void this.ctx?.close();
    this.ctx = null;
    this.out = null;
  }
}

/** Four seconds of record noise: faint hiss, many tiny ticks, now and then a pop. */
let cached: AudioBuffer | null = null;
function crackleBuffer(ctx: AudioContext) {
  if (cached && cached.sampleRate === ctx.sampleRate) return cached;
  const sr = ctx.sampleRate;
  const buf = ctx.createBuffer(1, sr * 4, sr);
  const d = buf.getChannelData(0);
  // hiss: white noise, smoothed a little (surface noise is not bright)
  let s = 0;
  for (let i = 0; i < d.length; i++) {
    s += ((Math.random() * 2 - 1) - s) * 0.35;
    d[i] = s * 0.012;
  }
  // ticks: short decaying clicks; ~40 small ones a second, a louder pop about once a second
  const click = (at: number, amp: number, len: number) => {
    const n = Math.floor(len * sr);
    const sign = Math.random() < 0.5 ? -1 : 1;
    for (let k = 0; k < n && at + k < d.length; k++) d[at + k] += sign * amp * Math.exp(-k / (n / 5)) * (k % 2 ? -0.6 : 1);
  };
  for (let i = 0; i < 160; i++) click(Math.floor(Math.random() * d.length), 0.03 + Math.random() ** 3 * 0.12, 0.0008 + Math.random() * 0.0012);
  for (let i = 0; i < 4; i++) click(Math.floor(Math.random() * d.length), 0.22 + Math.random() * 0.18, 0.002 + Math.random() * 0.002);
  cached = buf;
  return buf;
}
