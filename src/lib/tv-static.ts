/**
 * The CRT effects on /tv (phase 5 of JXSI TV), only while no video shows (the
 * player is hidden then, nothing is drawn over it): snow while tuning in or when
 * a video will not play, and the picture collapsing into a dot when the set is
 * switched off. A small canvas in the screen element, so it sits on the tube in
 * 3D and on the plain screen alike.
 *
 * Reduced motion: the snow stands still, and switching off skips the collapse.
 */
const W = 240;
const H = 180;

export class TvStatic {
  private readonly g: CanvasRenderingContext2D;
  private readonly img: ImageData;
  private readonly px: Uint32Array;
  private raf = 0;
  private last = 0;
  private roll = Math.random() * H;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly reducedMotion: boolean,
  ) {
    canvas.width = W;
    canvas.height = H;
    this.g = canvas.getContext('2d')!;
    this.img = this.g.createImageData(W, H);
    this.px = new Uint32Array(this.img.data.buffer);
  }

  /** Snow on (animated) or off. */
  snow(on: boolean) {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (!on) return;
    this.drawSnow();
    if (this.reducedMotion) return;
    const step = (t: number) => {
      // about 30 pictures a second is plenty for snow
      if (t - this.last > 33) {
        this.last = t;
        this.drawSnow();
      }
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  private drawSnow() {
    const px = this.px;
    // a darker band rolls slowly down the picture, as when the vertical hold slips
    this.roll = (this.roll + 1.6) % (H + 60);
    for (let y = 0; y < H; y++) {
      const band = Math.abs(y - this.roll + 30) < 30 ? 0.62 : 1;
      for (let x = 0; x < W; x++) {
        const v = (Math.random() ** 1.4 * 235 * band) | 0;
        px[y * W + x] = 0xff000000 | (v << 16) | (v << 8) | v;
      }
    }
    this.g.putImageData(this.img, 0, 0);
  }

  /** Switched off: the picture shrinks to a line, the line to a dot, the dot fades. */
  collapse(): Promise<void> {
    this.snow(false);
    const g = this.g;
    if (this.reducedMotion) {
      g.fillStyle = '#000';
      g.fillRect(0, 0, W, H);
      return Promise.resolve();
    }
    return new Promise((done) => {
      const t0 = performance.now();
      const frame = (t: number) => {
        const k = (t - t0) / 1000;
        g.fillStyle = '#000';
        g.fillRect(0, 0, W, H);
        g.fillStyle = '#f4f8ff';
        g.shadowColor = '#cfe3ff';
        g.shadowBlur = 12;
        if (k < 0.12) {
          const h = H * (1 - k / 0.12) + 2;
          g.fillRect(0, (H - h) / 2, W, h);
        } else if (k < 0.26) {
          const w = W * (1 - (k - 0.12) / 0.14) + 3;
          g.fillRect((W - w) / 2, H / 2 - 1, w, 2);
        } else if (k < 0.6) {
          g.globalAlpha = 1 - (k - 0.26) / 0.34;
          g.beginPath();
          g.arc(W / 2, H / 2, 2.2, 0, Math.PI * 2);
          g.fill();
          g.globalAlpha = 1;
        } else {
          g.shadowBlur = 0;
          return done();
        }
        g.shadowBlur = 0;
        this.raf = requestAnimationFrame(frame);
      };
      this.raf = requestAnimationFrame(frame);
    });
  }

  dispose() {
    cancelAnimationFrame(this.raf);
  }
}
