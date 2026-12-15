import { Vector3, type PerspectiveCamera, type Texture, type WebGLRenderer } from 'three';
import { SpaceDirector } from './director/space-director.ts';
import type { SpaceState } from './director/space-state.ts';
import { HallSpace } from './space/hall-space.ts';
import { ORB_HEIGHT } from './space/layout.ts';
import { HostVoice } from './voice/host-voice.ts';

/** What the picture's finish needs to know about one moment of the hall. */
export interface HallFrame {
  /** Scene time in seconds. */
  time: number;
  /** 0..1: how hard the space is glitching. */
  glitch: number;
  /** The whole picture's light: 0 is a black frame. */
  exposure: number;
}

/**
 * The town hall's one place: its space, shifted between its states by the space's director on the
 * stage's scene clock, and the host's voice running through it. It poses the space for a moment of
 * scene time; the stage draws it.
 */
export class Hall {
  readonly space = new HallSpace();
  private readonly director = new SpaceDirector();
  private readonly voice = new HostVoice();
  private captured: Record<SpaceState, Texture> | undefined;

  /**
   * Captures what the space looks like round its middle, in each state, for the stones to mirror: three
   * cube renders, so once. Call it with the renderer set up as it will draw (its post stack made: that
   * turns the renderer's auto clear off, and the capture is drawn as it was approved, after that).
   */
  capture(renderer: WebGLRenderer): void {
    const opening = new SpaceDirector().frame(0);
    this.captured = this.space.captureSurroundings(renderer, new Vector3(0, ORB_HEIGHT, 0), opening);
  }

  /** What the space looks like around its middle, per state: an environment for glossy things. */
  get surroundings(): Record<SpaceState, Texture> {
    if (!this.captured) throw new Error('the hall has not been captured yet');
    return this.captured;
  }

  /** Jump to a scene time: the directors anchor what they are told next in the time they last saw. */
  seek(time: number): void {
    this.director.frame(time);
    this.voice.seek(time);
  }

  /** The host says something of this many words: a wave of light runs out through the space. */
  hostSpoke(words: number): void {
    this.voice.spoke(words);
  }

  /** Puts the space where it is at this scene time. */
  pose(time: number): HallFrame {
    const frame = this.director.frame(time);
    this.space.apply(frame);
    const voice = this.voice.frame(frame.time);
    // The town hall has no cue for the host's silence: no hush.
    this.space.setVoice(voice.voiceAge, voice.voice, 0);
    return { time: frame.time, glitch: frame.glitch, exposure: frame.light.master };
  }

  /** Draws what the picture reads before it is drawn: the light behind the matter, the floor's reflection. */
  drawPrepasses(renderer: WebGLRenderer, camera: PerspectiveCamera): void {
    this.space.prepare(renderer, camera);
  }

  dispose(): void {
    this.space.dispose();
    for (const texture of Object.values(this.captured ?? {})) texture.dispose();
  }
}
