/**
 * The audio side of /music, without any UI: a queue of tracks on one <audio>
 * element. The 2D player on the page uses it now, the turntable later (phase E),
 * so it only speaks in events:
 *   'track'  a new track is loaded (index, queue)
 *   'state'  playing or paused
 *   'time'   the position changed (timeupdate or seek)
 *   'end'    the last track of the queue ended
 *   'side'   a side ended: the next track is loaded but waits (see holdAt)
 *   'error'  the current track could not be played
 * An <audio> element (not decoded buffers) so long tracks stream with range
 * requests and play while they load.
 */
export interface PlayerTrack {
  title: string;
  url: string;
  duration: number;
  peaks: number[];
  bpm?: number;
  key?: string;
  /** Side of the vinyl ('A' or 'B'). */
  side: 'A' | 'B';
  /** The record it belongs to. */
  record: string;
  recordTitle: string;
  cover: string;
}

const VOLUME_KEY = 'jxsi_music_volume';

export class MusicPlayer extends EventTarget {
  readonly audio: HTMLAudioElement;
  queue: PlayerTrack[] = [];
  index = -1;
  /**
   * Asked when a track ends and another follows: true = load it but do not play
   * (the turntable has to turn the record over first; 'side' tells when).
   */
  holdAt?: (from: number, to: number) => boolean;
  private unlocked = false;
  private rampId = 0;

  constructor() {
    super();
    this.audio = new Audio();
    this.audio.preload = 'metadata';
    // a turntable spinning up or down changes the pitch, not just the speed
    this.audio.preservesPitch = false;
    try {
      const saved = Number(localStorage.getItem(VOLUME_KEY) ?? 1);
      if (Number.isFinite(saved)) this.audio.volume = Math.min(1, Math.max(0, saved)) ** 2;
    } catch {
      // storage blocked: full volume
    }
    this.audio.addEventListener('play', () => this.emit('state'));
    this.audio.addEventListener('pause', () => this.emit('state'));
    this.audio.addEventListener('timeupdate', () => this.emit('time'));
    this.audio.addEventListener('ended', () => {
      const next = this.index + 1;
      if (next < this.queue.length) {
        const hold = this.holdAt?.(this.index, next) ?? false;
        this.go(next, !hold);
        if (hold) this.emit('side');
      } else {
        this.audio.currentTime = 0;
        this.emit('time');
        this.emit('end');
      }
    });
    this.audio.addEventListener('error', () => this.emit('error'));
  }

  get current(): PlayerTrack | undefined {
    return this.queue[this.index];
  }

  get playing() {
    return !this.audio.paused && !this.audio.ended;
  }

  get time() {
    return this.audio.currentTime;
  }

  /** The known length; the metadata of the file wins once it is loaded. */
  get duration() {
    return Number.isFinite(this.audio.duration) && this.audio.duration > 0 ? this.audio.duration : (this.current?.duration ?? 0);
  }

  /** Puts a record (or any list of tracks) on and starts at `index`. */
  load(queue: PlayerTrack[], index = 0, autoplay = true) {
    this.queue = queue;
    this.go(index, autoplay);
  }

  go(index: number, autoplay = this.playing) {
    if (!this.queue[index]) return;
    this.index = index;
    this.audio.src = this.queue[index].url;
    this.emit('track');
    this.emit('time');
    if (autoplay) void this.play();
    else this.emit('state');
  }

  async play() {
    if (!this.current) return;
    try {
      await this.audio.play();
    } catch (e) {
      // AbortError: a newer load() interrupted this play(). NotAllowedError: the browser
      // wants a tap first (autoplay rules); the play button is there for that. Neither is broken.
      const name = (e as DOMException).name;
      if (name === 'NotAllowedError') this.emit('state');
      else if (name !== 'AbortError') this.emit('error');
    }
  }

  pause() {
    this.audio.pause();
  }

  /**
   * Call inside a click when play() will only come later (after the turntable has
   * put the record on): iOS lets an element play from code once it has played in
   * a gesture. Plays the loaded track muted for an instant.
   */
  unlock() {
    if (this.unlocked || !this.audio.src) return;
    this.unlocked = true;
    const a = this.audio;
    a.muted = true;
    a.play()
      .then(() => a.pause())
      .catch(() => {})
      .finally(() => (a.muted = false));
  }

  /**
   * The volume as the slider shows it, 0..1. The element gets its square: the ear
   * hears loudness roughly logarithmically, so the lower half of the slider is not
   * all "almost silent". Remembered across visits.
   */
  get volume() {
    return Math.sqrt(this.audio.volume);
  }

  set volume(v: number) {
    v = Math.min(1, Math.max(0, v));
    this.audio.volume = v * v;
    try {
      localStorage.setItem(VOLUME_KEY, String(Math.round(v * 100) / 100));
    } catch {
      // not remembered, still works for this visit
    }
  }

  /** iOS ignores audio.volume (only the hardware buttons count): no slider there. */
  get volumeWorks() {
    const a = this.audio;
    const was = a.volume;
    a.volume = was > 0.5 ? 0.25 : 0.75;
    const ok = a.volume !== was;
    a.volume = was;
    return ok;
  }

  /** Glides the playback rate (and with it the pitch) to `to` over `ms`. */
  ramp(to: number, ms: number) {
    const id = ++this.rampId;
    const a = this.audio;
    const from = a.playbackRate;
    if (ms <= 0) {
      a.playbackRate = to;
      return Promise.resolve();
    }
    const t0 = performance.now();
    return new Promise<void>((resolve) => {
      const step = (now: number) => {
        if (id !== this.rampId) return resolve(); // a newer ramp took over
        const k = Math.min(1, (now - t0) / ms);
        const e = to > from ? 1 - (1 - k) ** 3 : k * k; // spin-up eases in fast, run-down drags
        a.playbackRate = Math.max(0.0625, from + (to - from) * e);
        if (k < 1) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
  }

  toggle() {
    if (this.playing) this.pause();
    else void this.play();
  }

  seek(seconds: number) {
    if (!this.current) return;
    this.audio.currentTime = Math.min(Math.max(0, seconds), Math.max(0, this.duration - 0.05));
    this.emit('time');
  }

  next() {
    this.go(this.index + 1);
  }

  /** Back to the start of the track, or the track before if it just started. */
  prev() {
    if (this.time > 3 || this.index === 0) this.seek(0);
    else this.go(this.index - 1);
  }

  /** Stops and forgets the queue (e.g. when the page is left). */
  stop() {
    this.rampId++;
    this.audio.pause();
    this.audio.playbackRate = 1;
    this.audio.removeAttribute('src');
    this.audio.load();
    this.queue = [];
    this.index = -1;
    this.emit('track');
    this.emit('state');
  }

  private emit(type: string) {
    this.dispatchEvent(new Event(type));
  }
}
