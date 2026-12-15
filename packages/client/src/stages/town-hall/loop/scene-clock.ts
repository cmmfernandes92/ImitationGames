/**
 * Scene time: the one clock the picture reads. It can be paused, slowed and
 * set, so any frame can be shot again.
 */
export class SceneClock {
  /** Seconds of scene time. */
  time = 0;
  /** Scene seconds per real second. */
  scale = 1;
  paused = false;

  advance(realSeconds: number): void {
    if (!this.paused) this.time += realSeconds * this.scale;
  }

  seek(time: number): void {
    this.time = time;
  }
}
