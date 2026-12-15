import type { SeatId } from '@ig/core/domain';
import { Vector3, type PerspectiveCamera } from 'three';
import type { AnyEffect, Effect, Shot } from '../../director/beat.ts';
import type { CastSeat, PlaceFactory } from '../../stage/place.ts';
import type { ScreenStage, ScreenStageFactory } from '../../stage/screen-stage.ts';
import { CameraRig } from './camera/camera-rig.ts';
import { SHOTS, shotFocus } from './camera/shots.ts';
import { Hall } from './hall.ts';
import { BootLog } from './loop/boot-log.ts';
import { FrameLoop } from './loop/frame-loop.ts';
import { SceneClock } from './loop/scene-clock.ts';
import { AdaptiveScale } from './render/adaptive-scale.ts';
import { GpuTimer } from './render/gpu-timer.ts';
import { DEFAULT_POST, PostStack, type PostParams } from './render/post-stack.ts';
import { Viewport } from './render/viewport.ts';
import { compileForTargets, gpuSettled, revealAll } from './render/warm-up.ts';
import { Seating } from './seating/seating.ts';
import { ORB_HEIGHT } from './space/layout.ts';

/** The town hall's one place. */
export const HALL = 'hall';

/** The one framing: the hold shot. Labels are laid over the picture, so the camera never moves. */
const SHOT = 'gather';

/** How the stage starts. The defaults are the show's; the rest is for look development and stills. */
export interface TownHallSettings {
  /** The most device pixels per CSS pixel. */
  readonly pixelRatio?: number;
  /** Scene time to start at, in seconds. */
  readonly time?: number;
  /** Hold scene time still: the same settings then give the same picture. */
  readonly paused?: boolean;
  /** The most picture frames a second (the film is 30); 0 draws on every animation frame. */
  readonly fpsCap?: number;
  /** Lower the render scale while the GPU runs over budget. On by default: this machine's GPU also drives its displays. */
  readonly adaptive?: boolean;
}

/** What a frame cost, for scripts that measure. */
export interface FrameStats {
  fps: number;
  cpuMs: number;
  gpuMs: number | null;
  bufferWidth: number;
  bufferHeight: number;
  renderScale: number;
  contextLost: boolean;
}

/**
 * The town hall's stage (ADR 29): its own renderer, post stack and frame loop, showing the hall from
 * the hold shot with the cast in their orbs. Effects from the Director seat the orbs, turn them and
 * send the host's voice through the space; the space shifts between its states on the stage's own
 * scene clock.
 *
 * The picture is drawn when scene time moves or something changed (`invalidate`), so a paused page
 * costs the GPU nothing; the frame listeners (the client's Director) hear every animation frame.
 */
export class TownHallStage implements ScreenStage {
  /** The Director's pace: the space's ambient motion keeps its own clock (ADR 29). */
  speed = 1;
  readonly clock = new SceneClock();
  /** The steps of start-up and what each took. */
  readonly boot = new BootLog();
  readonly adaptive: AdaptiveScale;
  readonly loop: FrameLoop;
  private readonly container: HTMLElement;
  private readonly viewport: Viewport;
  /** Made first, as the approved page made its space: before the renderer, the camera and the post stack. */
  private readonly hall = new Hall();
  private readonly gpu: GpuTimer;
  private readonly rig = new CameraRig(SHOT);
  private readonly post: PostStack;
  private readonly postParams: PostParams = structuredClone(DEFAULT_POST);
  private seating: Seating | undefined;
  private readonly listeners: ((dt: number) => void)[] = [];
  private shown: string | undefined;
  /** Set once a warm-up has run: until then nothing is drawn but the warm-up's own frames. */
  private warm = false;
  private warming: Promise<void> | undefined;
  private lost = false;
  private disposed = false;
  private dirty = true;
  private frames = 0;
  private fps = 0;
  private cpuMs = 0;
  private smoothedMs = 33;
  private readonly onContextLost = (event: Event): void => {
    if (this.disposed) return;
    event.preventDefault();
    this.lost = true;
    console.error('WebGL context lost (town hall stage):', event);
    this.container.dispatchEvent(new CustomEvent('stage-context-lost', { detail: event }));
  };
  private readonly onContextRestored = (event: Event): void => {
    if (this.disposed) return;
    console.warn('WebGL context restored (town hall stage): keeping reload card; full rebuild not implemented.', event);
  };

  constructor(container: HTMLElement, settings: TownHallSettings = {}) {
    this.container = container;
    this.viewport = new Viewport(container, settings.pixelRatio === undefined ? {} : { maxPixelRatio: settings.pixelRatio });
    const renderer = this.viewport.renderer;
    this.gpu = new GpuTimer(renderer.getContext() as WebGL2RenderingContext);
    this.adaptive = new AdaptiveScale(this.viewport);
    this.adaptive.enabled = settings.adaptive ?? true;
    this.post = new PostStack(renderer, this.hall.space.scene, this.rig.camera);
    this.post.setFocusTarget(new Vector3(0, ORB_HEIGHT, 0));
    // After the post stack: the stones mirror the space as it is captured with the renderer set up to draw.
    this.boot.step('capture the space', () => this.hall.capture(renderer));
    this.loop = new FrameLoop(
      (dt) => this.drawFrame(dt),
      (dt) => {
        for (const listener of this.listeners) listener(dt);
      },
    );
    this.loop.fpsCap = settings.fpsCap ?? 30;

    this.viewport.onResize((size) => {
      this.rig.setAspect(size.width / size.height);
      this.post.setSize(size.width, size.height);
      this.hall.space.setSize(size.bufferWidth, size.bufferHeight);
      this.invalidate();
    });
    renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);

    this.clock.seek(settings.time ?? 0);
    this.clock.paused = settings.paused ?? false;
    this.hall.seek(this.clock.time);
    // The camera is where the shot puts it from the start, so the anchors are right before the first frame.
    this.rig.update(this.clock.time);
    this.post.apply(this.postParams);
    this.loop.start();
  }

  // ---- ScreenStage ----

  get place(): string | undefined {
    return this.shown;
  }

  get ambience(): undefined {
    return undefined;
  }

  get frameMs(): number {
    return this.smoothedMs;
  }

  get pixelRatio(): number {
    return this.viewport.current.pixelRatio;
  }

  /** The town hall has one place of its own: the places offered are not used. The seats take their orbs. */
  cast(_places: Readonly<Record<string, PlaceFactory>>, seats: readonly CastSeat[]): void {
    this.seating?.dispose();
    // A new cast is a new episode (or a reconnect): nothing is shown until the Director shows the hall again,
    // as the shared stage does, so its veil is lifted by the same beat.
    this.shown = undefined;
    this.seating = new Seating(seats, new Vector3(...SHOTS[SHOT].at().position), this.hall.surroundings.A);
    this.hall.space.add(this.seating.object);
    this.invalidate();
  }

  arrange(place: string, effects: readonly AnyEffect[]): void {
    if (place !== HALL) throw new Error(`no place called "${place}" in the town hall`);
    this.set(effects);
    if (!this.warm && !this.warming) this.prepare().catch((error: unknown) => console.warn('town hall warm-up:', error));
  }

  get arranged(): boolean {
    return !this.disposed && this.warm && !this.warming;
  }

  show(place: string): void {
    if (place !== HALL) throw new Error(`no place called "${place}" in the town hall`);
    this.shown = place;
    // Shown before anyone prepared it: warm up now (the picture starts once that is done).
    if (!this.warm && !this.warming) this.prepare().catch((error: unknown) => console.warn('town hall warm-up:', error));
    this.invalidate();
  }

  /** Every shot is the hold shot. */
  frame(_shot: Shot): number {
    return 0;
  }

  play(effect: AnyEffect): number {
    this.apply(effect as Effect, true);
    return 0;
  }

  set(effects: readonly AnyEffect[]): void {
    for (const effect of effects) this.apply(effect as Effect, false);
  }

  onFrame(listener: (dt: number) => void): void {
    this.listeners.push(listener);
  }

  /**
   * The warm-up, behind whatever covers the stage. Nothing may be new to the GPU once the picture plays: a
   * shader compiled or a buffer uploaded at its first use stalls that frame. Run it again after a new cast.
   */
  prepare(progress?: (done: number, total: number) => void): Promise<void> {
    // After the one already running, if any, whether or not it worked.
    const run = (this.warming ?? Promise.resolve()).catch(() => undefined).then(() => this.warmUp(progress));
    const mine = run.finally(() => {
      if (this.warming === mine) this.warming = undefined;
    });
    this.warming = mine;
    return mine;
  }

  /** Where each seated orb stands on screen, in CSS pixels from the top left of the stage's element. */
  anchors(): ReadonlyMap<SeatId, { readonly x: number; readonly y: number }> {
    const out = new Map<SeatId, { x: number; y: number }>();
    if (!this.seating) return out;
    const canvas = this.viewport.canvas.getBoundingClientRect();
    const host = this.container.getBoundingClientRect();
    const camera = this.rig.camera;
    camera.updateMatrixWorld();
    for (const [id, at] of this.seating.anchors()) {
      const p = at.project(camera);
      out.set(id, { x: canvas.left - host.left + ((p.x + 1) / 2) * canvas.width, y: canvas.top - host.top + ((1 - p.y) / 2) * canvas.height });
    }
    return out;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.loop.stop();
    this.listeners.length = 0;
    this.viewport.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.viewport.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.seating?.dispose();
    this.seating = undefined;
    this.hall.dispose();
    this.post.dispose();
    this.viewport.dispose();
  }

  // ---- for look development and stills (`__hall` on hall.html) ----

  get camera(): PerspectiveCamera {
    return this.rig.camera;
  }

  get canvas(): HTMLCanvasElement {
    return this.viewport.canvas;
  }

  /** Ask for a frame even though scene time is not moving. An arrow function, so it can be passed as a callback. */
  readonly invalidate = (): void => {
    this.dirty = true;
  };

  /** Jump to a scene time. With the clock paused, this is how a still is chosen. */
  seek(time: number): void {
    this.clock.seek(time);
    this.hall.seek(time);
    this.invalidate();
  }

  pause(): void {
    this.clock.paused = true;
  }

  resume(): void {
    this.clock.paused = false;
  }

  /** Resolves once `count` more frames have been drawn: what a script waits for before a screenshot. */
  async rendered(count = 2): Promise<void> {
    while (!this.warm || this.warming) await (this.warming ?? nextFrame());
    const until = this.frames + count;
    while (this.frames < until && !this.disposed) {
      this.invalidate();
      await nextFrame();
    }
  }

  stats(): FrameStats {
    const size = this.viewport.current;
    return {
      fps: this.fps,
      cpuMs: this.cpuMs,
      gpuMs: this.gpu.ms,
      bufferWidth: size.bufferWidth,
      bufferHeight: size.bufferHeight,
      renderScale: this.viewport.scale,
      contextLost: this.viewport.renderer.getContext().isContextLost(),
    };
  }

  // ---- the frame ----

  /** An effect from the Director. `live`: played as it happens; otherwise part of a catch-up, where a wave is long over. */
  private apply(effect: Effect, live: boolean): void {
    switch (effect.type) {
      case 'present':
        this.seating?.present(effect.seats);
        break;
      case 'speak':
        this.seating?.setFocus(effect.seat);
        break;
      case 'look':
        this.seating?.look(effect.seat, effect.at);
        break;
      case 'host':
        if (live) this.hall.hostSpoke(effect.words);
        break;
      case 'light':
      case 'wake':
      case 'out':
      case 'title':
        return;
    }
    this.invalidate();
  }

  private async warmUp(progress?: (done: number, total: number) => void): Promise<void> {
    if (this.disposed) return;
    const renderer = this.viewport.renderer;
    const scene = this.hall.space.scene;
    const camera = this.rig.camera;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    // Yield once, so the page is on screen before the work starts.
    await nextFrame();
    if (this.disposed) return;
    let conceal = revealAll(scene);
    await this.boot.stepAsync('compile shaders', () => compileForTargets(renderer, scene, camera));
    conceal();
    progress?.(1, 3);
    if (this.disposed) return;
    await this.boot.stepAsync('draw everything once', async () => {
      // Through the real pipeline (reflection, then the post stack), at the real size: the passes compile,
      // and every buffer, texture and render target is made.
      this.pose();
      conceal = revealAll(scene);
      this.draw(0);
      conceal();
      await gpuSettled(gl);
    });
    progress?.(2, 3);
    if (this.disposed) return;
    await this.boot.stepAsync('settle', async () => {
      // A frame of the picture as it opens, so the first frame shown is not the first of its kind.
      this.pose();
      this.draw(0);
      await gpuSettled(gl);
    });
    progress?.(3, 3);
    // The stalls of start-up are not the picture's cost.
    this.gpu.reset();
    this.adaptive.reset();
    this.warm = true;
    this.dirty = true;
  }

  /**
   * The picture's frame, at most `fpsCap` a second. Nothing is drawn before the hall is shown and warmed up,
   * nor while a warm-up runs; scene time waits too.
   */
  private drawFrame(dt: number): void {
    if (this.shown === undefined || !this.warm || this.warming || this.lost || this.disposed) return;
    this.clock.advance(dt);
    if (this.clock.paused && !this.dirty) return;
    this.dirty = false;
    const started = performance.now();
    this.pose();
    this.seating?.update(dt);
    this.gpu.poll();
    this.gpu.begin();
    this.draw(dt);
    this.gpu.end();

    this.frames++;
    this.fps = this.fps * 0.9 + (1 / Math.max(dt, 1e-3)) * 0.1;
    this.smoothedMs = this.smoothedMs * 0.9 + dt * 1000 * 0.1;
    this.cpuMs = this.cpuMs * 0.9 + (performance.now() - started) * 0.1;
    this.adaptive.update(dt, this.gpu.ms);
  }

  /** Put everything where it is at this scene time. */
  private pose(): void {
    const frame = this.hall.pose(this.clock.time);
    this.rig.update(frame.time);
    // The hold shot has no depth of field of its own: the post stack's setting holds.
    this.post.setFocus(shotFocus(this.rig.shot), this.postParams.dof);
    this.post.setFrame(frame.time, frame.glitch, frame.exposure);
  }

  /** Draw the picture as posed: the floor's reflection, then the scene through the post stack. */
  private draw(dt: number): void {
    this.hall.drawPrepasses(this.viewport.renderer, this.rig.camera);
    this.post.render(dt);
  }
}

const nextFrame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()));

/** The town hall's stage, for the client's composition root (ADR 29). */
export const createTownHallStage: ScreenStageFactory = (container, options) =>
  new TownHallStage(container, options.pixelRatio === undefined ? {} : { pixelRatio: options.pixelRatio });
