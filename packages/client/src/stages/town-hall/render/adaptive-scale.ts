import type { Viewport } from './viewport.ts';

export interface AdaptiveScaleOptions {
  /** GPU milliseconds per frame the picture should stay under. */
  budgetMs: number;
  /** The render scale never drops below this. */
  floor: number;
}

/** Seconds between two decisions: long enough for the smoothed GPU time to settle after a change. */
const INTERVAL = 1.5;

/**
 * Keeps the GPU inside its budget by lowering the render scale when frames
 * cost too much, and raising it back (never above 1) when there is room.
 * This machine's GPU also drives the displays: a picture that saturates it can
 * starve the window server, so the cap is not optional.
 */
export class AdaptiveScale {
  enabled = true;
  private sinceDecision = 0;
  private readonly viewport: Viewport;
  private readonly options: AdaptiveScaleOptions;

  constructor(viewport: Viewport, options: AdaptiveScaleOptions = { budgetMs: 24, floor: 0.55 }) {
    this.viewport = viewport;
    this.options = options;
  }

  /** Back to full scale, forgetting what was measured: after start-up, whose stalls are not the picture's cost. */
  reset(): void {
    this.sinceDecision = 0;
    if (this.viewport.scale !== 1) this.viewport.setRenderScale(1);
  }

  /** Call once per frame with the measured GPU time (null if it cannot be measured). */
  update(realSeconds: number, gpuMs: number | null): void {
    if (!this.enabled || gpuMs === null) return;
    this.sinceDecision += realSeconds;
    if (this.sinceDecision < INTERVAL) return;
    this.sinceDecision = 0;
    const scale = this.viewport.scale;
    const { budgetMs, floor } = this.options;
    if (gpuMs > budgetMs * 1.1 && scale > floor) {
      this.viewport.setRenderScale(Math.max(floor, scale * 0.9));
    } else if (gpuMs < budgetMs * 0.65 && scale < 1) {
      this.viewport.setRenderScale(Math.min(1, scale * 1.06));
    }
  }
}
