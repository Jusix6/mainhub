/**
 * One YouTube player (youtube-nocookie) for /tv, driven over postMessage, the
 * protocol YouTube's iframe_api script uses underneath. So the page needs no
 * script from YouTube and the CSP stays as it is (frame-src youtube-nocookie).
 *
 * The iframe is made once, inside the click that switches the TV on: with
 * allow="autoplay" the click lets it play with sound. Later videos are loaded
 * into the same iframe (loadVideoById), so that permission is kept.
 *
 * Events: 'ready', 'state' (detail: PlayerState), 'error' (detail: YouTube's code).
 */
export const PlayerState = { unstarted: -1, ended: 0, playing: 1, paused: 2, buffering: 3, cued: 5 } as const;
export type PlayerState = (typeof PlayerState)[keyof typeof PlayerState];

const ORIGIN = 'https://www.youtube-nocookie.com';

export class TvPlayer extends EventTarget {
  readonly iframe: HTMLIFrameElement;
  ready = false;
  state: PlayerState = PlayerState.unstarted;
  /** Position in the video as last reported (about 4 times a second while playing). */
  time = 0;
  /** When `time` was reported (performance.now()). */
  timeAt = 0;
  muted = false;
  volume = 100;
  videoId: string;
  private listenTimer = 0;
  private readonly onMessage = (e: MessageEvent) => this.receive(e);

  constructor(parent: HTMLElement, videoId: string, start: number, title: string) {
    super();
    this.videoId = videoId;
    const params = new URLSearchParams({
      enablejsapi: '1',
      autoplay: '1',
      start: String(Math.floor(start)),
      playsinline: '1',
      rel: '0',
      origin: location.origin,
    });
    const f = document.createElement('iframe');
    f.src = `${ORIGIN}/embed/${videoId}?${params}`;
    f.title = title;
    f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    f.allowFullscreen = true;
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    this.iframe = f;
    window.addEventListener('message', this.onMessage);
    // the player only reports once it was asked to: ask until it answers
    f.addEventListener('load', () => {
      this.listen();
      clearInterval(this.listenTimer);
      this.listenTimer = window.setInterval(() => (this.ready ? clearInterval(this.listenTimer) : this.listen()), 250);
    });
    parent.append(f);
  }

  /** Where the video is now, estimated between two reports. */
  get position() {
    return this.state === PlayerState.playing ? this.time + (performance.now() - this.timeAt) / 1000 : this.time;
  }

  load(videoId: string, start: number) {
    this.videoId = videoId;
    this.time = start;
    this.timeAt = performance.now();
    this.command('loadVideoById', [videoId, start]);
  }

  seek(seconds: number) {
    this.time = seconds;
    this.timeAt = performance.now();
    this.command('seekTo', [seconds, true]);
  }

  play() {
    this.command('playVideo');
  }

  mute(on: boolean) {
    this.command(on ? 'mute' : 'unMute');
    this.muted = on;
  }

  setVolume(v: number) {
    this.command('setVolume', [Math.round(v)]);
    this.volume = v;
  }

  destroy() {
    clearInterval(this.listenTimer);
    window.removeEventListener('message', this.onMessage);
    this.iframe.remove();
  }

  private post(message: object) {
    this.iframe.contentWindow?.postMessage(JSON.stringify(message), ORIGIN);
  }

  private listen() {
    this.post({ event: 'listening', id: 1, channel: 'widget' });
  }

  private command(func: string, args: unknown[] = []) {
    this.post({ event: 'command', func, args, id: 1, channel: 'widget' });
  }

  private receive(e: MessageEvent) {
    if (e.origin !== ORIGIN || e.source !== this.iframe.contentWindow || typeof e.data !== 'string') return;
    let msg: { event?: string; info?: unknown };
    try {
      msg = JSON.parse(e.data);
    } catch {
      return;
    }
    if (msg.event === 'onReady' || (msg.event === 'initialDelivery' && !this.ready)) {
      if (!this.ready) {
        this.ready = true;
        this.dispatchEvent(new Event('ready'));
      }
    }
    if (msg.event === 'onError') {
      this.dispatchEvent(new CustomEvent('error', { detail: msg.info }));
      return;
    }
    if (msg.event === 'onStateChange' && typeof msg.info === 'number') this.setState(msg.info as PlayerState);
    if ((msg.event === 'infoDelivery' || msg.event === 'initialDelivery') && msg.info && typeof msg.info === 'object') {
      const info = msg.info as { currentTime?: number; playerState?: number; muted?: boolean; volume?: number; videoData?: { video_id?: string } };
      if (typeof info.currentTime === 'number') {
        this.time = info.currentTime;
        this.timeAt = performance.now();
      }
      if (typeof info.muted === 'boolean') this.muted = info.muted;
      if (typeof info.volume === 'number') this.volume = info.volume;
      if (typeof info.playerState === 'number') this.setState(info.playerState as PlayerState);
    }
  }

  private setState(s: PlayerState) {
    if (s === this.state) return;
    this.state = s;
    this.dispatchEvent(new CustomEvent('state', { detail: s }));
  }
}
