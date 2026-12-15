// Changed: `everyFrame` hears every animation frame, so the client's Director keeps time while the
// picture's frames are capped.
/**
 * requestAnimationFrame with a frame-rate cap (the film targets 30 fps, and
 * the cap halves the GPU load on a 60 Hz screen) and a pause switch.
 *
 * Two listeners: `everyFrame` is called on every animation frame, capped or
 * paused or not, with the seconds since the last one; `frame` is the
 * picture's frame, called at most `fpsCap` times a second.
 */
export class FrameLoop {
  fpsCap = 30;
  paused = false;
  private last = 0;
  private acc = 0;
  private handle = 0;
  private running = false;
  private readonly frame: (dt: number) => void;
  private readonly everyFrame: (dt: number) => void;

  constructor(frame: (dt: number) => void, everyFrame: (dt: number) => void = () => {}) {
    this.frame = frame;
    this.everyFrame = everyFrame;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const tick = (now: number) => {
      this.handle = requestAnimationFrame(tick);
      const elapsed = (now - this.last) / 1000;
      this.last = now;
      // The first frame's timestamp may come from before start(): never a negative step.
      this.everyFrame(Math.min(Math.max(elapsed, 0), 0.1));
      if (this.paused) return;
      this.acc += elapsed;
      const interval = this.fpsCap > 0 ? 1 / this.fpsCap : 0;
      // Half a 60 Hz frame of slack, so vsync jitter never skips a frame we wanted.
      if (this.acc < interval - 0.008) return;
      const dt = Math.min(this.acc, 0.1);
      this.acc = 0;
      this.frame(dt);
    };
    this.handle = requestAnimationFrame(tick);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.handle);
  }
}
