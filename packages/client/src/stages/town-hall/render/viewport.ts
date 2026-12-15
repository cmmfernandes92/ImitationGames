// Changed: named for what it is, the pixel ratio can be capped, and it can be disposed.
import { NoToneMapping, WebGLRenderer } from 'three';

export interface ViewportSize {
  /** CSS pixels. */
  width: number;
  height: number;
  /** Device pixels per CSS pixel actually used (after render scale and the cap). */
  pixelRatio: number;
  /** Drawing buffer pixels. */
  bufferWidth: number;
  bufferHeight: number;
}

/**
 * Owns the WebGL renderer, its canvas and its size. The drawing buffer is capped at
 * `maxPixels` (1080p by default) so a Retina screen can't quadruple the GPU load.
 */
export class Viewport {
  readonly renderer: WebGLRenderer;
  private readonly listeners: ((size: ViewportSize) => void)[] = [];
  private readonly host: HTMLElement;
  private readonly observer: ResizeObserver;
  /** The most device pixels per CSS pixel, whatever the screen offers. */
  private readonly maxPixelRatio: number;
  private readonly maxPixels: number;
  private renderScale = 1;
  private size: ViewportSize = { width: 1, height: 1, pixelRatio: 1, bufferWidth: 1, bufferHeight: 1 };

  constructor(host: HTMLElement, options: { readonly maxPixelRatio?: number; readonly maxPixels?: number } = {}) {
    this.host = host;
    this.maxPixelRatio = options.maxPixelRatio ?? Infinity;
    this.maxPixels = options.maxPixels ?? 1920 * 1080;
    this.renderer = new WebGLRenderer({ antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', alpha: false });
    this.renderer.toneMapping = NoToneMapping; // done by the post stack
    this.renderer.setClearColor(0x000000, 1);
    host.appendChild(this.renderer.domElement);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  get current(): ViewportSize {
    return this.size;
  }

  onResize(listener: (size: ViewportSize) => void): void {
    this.listeners.push(listener);
    listener(this.size);
  }

  get scale(): number {
    return this.renderScale;
  }

  setRenderScale(scale: number): void {
    this.renderScale = scale;
    this.resize();
  }

  /** Stops following the host's size, hands the GPU back and takes the canvas away. */
  dispose(): void {
    this.observer.disconnect();
    this.listeners.length = 0;
    // Let go of the WebGL context at once, so a switch of stage never holds two (ADR 29).
    this.renderer.forceContextLoss();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private resize(): void {
    const width = Math.max(1, this.host.clientWidth);
    const height = Math.max(1, this.host.clientHeight);
    let pixelRatio = Math.min(window.devicePixelRatio, this.maxPixelRatio) * this.renderScale;
    const pixels = width * height * pixelRatio * pixelRatio;
    if (pixels > this.maxPixels) pixelRatio *= Math.sqrt(this.maxPixels / pixels);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height);
    this.size = {
      width,
      height,
      pixelRatio,
      bufferWidth: Math.floor(width * pixelRatio),
      bufferHeight: Math.floor(height * pixelRatio),
    };
    for (const l of this.listeners) l(this.size);
  }
}
