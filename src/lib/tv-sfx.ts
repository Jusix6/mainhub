/**
 * The set's own sounds on /tv (phase 5 of JXSI TV), made with Web Audio, no
 * files: the power switch (a clunk, then the tube's degauss hum on, a pop off),
 * the channel knob's detent click, and the hiss of the static while no video
 * shows. The videos keep their own sound in the YouTube player.
 *
 * Browsers only start audio after a tap: unlock() belongs inside a click.
 */
export class TvSound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private hiss: AudioBufferSourceNode | null = null;
  private hissGain: GainNode | null = null;
  /** 0..1, the set's volume (the same slider as the videos'). */
  private volume = 0.8;
  private muted = false;

  setVolume(v: number, muted: boolean) {
    this.volume = Math.min(1, Math.max(0, v));
    this.muted = muted;
    if (this.out && this.ctx) this.out.gain.setTargetAtTime(this.gain, this.ctx.currentTime, 0.05);
  }

  /** Quieter than the videos: the set should not shout over them. */
  private get gain() {
    return this.muted ? 0 : this.volume * this.volume * 0.6;
  }

  /** Call inside a click or key press: creates (or wakes) the audio context. */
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

  /** The power switch: a mechanical clunk; on, the degauss coil's short hum follows. */
  power(on: boolean) {
    const ctx = this.ctx;
    if (!ctx || !this.out) return;
    const t = ctx.currentTime;
    this.burst(t, 0.03, 0.5, 1800, 1.2);
    this.thump(t, 70, 0.35, 0.12);
    if (on) {
      // degauss: a 50 Hz buzz with its overtones that swells and dies in about a second
      for (const [f, l] of [
        [50, 0.22],
        [100, 0.12],
        [150, 0.05],
      ]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = f;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 420;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t + 0.05);
        g.gain.linearRampToValueAtTime(l, t + 0.12);
        g.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
        osc.connect(lp).connect(g).connect(this.out);
        osc.start(t + 0.05);
        osc.stop(t + 1.2);
      }
    } else {
      // the picture collapsing: a short falling zap
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2400, t + 0.02);
      osc.frequency.exponentialRampToValueAtTime(180, t + 0.25);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t + 0.02);
      g.gain.linearRampToValueAtTime(0.06, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g).connect(this.out);
      osc.start(t + 0.02);
      osc.stop(t + 0.3);
    }
  }

  /** One detent of the channel knob. */
  click() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    this.burst(t, 0.018, 0.45, 3200, 2);
    this.burst(t + 0.035, 0.012, 0.2, 2200, 2);
  }

  /** The static's hiss: on while no video shows. */
  static(on: boolean) {
    const ctx = this.ctx;
    if (!ctx || !this.out) return;
    const t = ctx.currentTime;
    if (on && !this.hiss) {
      const src = ctx.createBufferSource();
      src.buffer = hissBuffer(ctx);
      src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 3800;
      bp.Q.value = 0.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.04);
      src.connect(bp).connect(g).connect(this.out);
      src.start(t, Math.random() * 1.5);
      this.hiss = src;
      this.hissGain = g;
    } else if (!on && this.hiss && this.hissGain) {
      this.hissGain.gain.setTargetAtTime(0, t, 0.04);
      this.hiss.stop(t + 0.3);
      this.hiss = null;
      this.hissGain = null;
    }
  }

  private burst(t: number, len: number, level: number, freq: number, q: number) {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 4;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = freq;
    bp.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = level;
    src.connect(bp).connect(g).connect(this.out!);
    src.start(t);
  }

  private thump(t: number, freq: number, level: number, len: number) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 1.6, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.6, t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    osc.connect(g).connect(this.out!);
    osc.start(t);
    osc.stop(t + len + 0.02);
  }

  dispose() {
    this.static(false);
    void this.ctx?.close();
    this.ctx = null;
    this.out = null;
  }
}

/** Two seconds of white noise for the static. */
let cached: AudioBuffer | null = null;
function hissBuffer(ctx: AudioContext) {
  if (cached && cached.sampleRate === ctx.sampleRate) return cached;
  const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  cached = buf;
  return buf;
}
