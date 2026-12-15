import type { AnyEffect, Effect, Focus, Line, Shot } from "./beat.ts";

// The Director's two seams, apart from the Director itself so stages can implement them without importing it.

/** What the Director needs of the stage. The stage owns the renderer; the Director only tells it what to show. */
export interface DirectorStage {
  /** The id of the place being shown, if any. */
  readonly place: string | undefined;
  /**
   * Gets a place ready out of sight while the one on screen stays: puts it in the state the effects lead to,
   * compiles what it will draw and draws it once, unseen. A new call replaces one under way (ADR 34).
   */
  arrange(place: string, effects: readonly (Effect | AnyEffect)[]): void;
  /** True once the last `arrange` is done. The Director shows no place before this, however long it takes (ADR 34). */
  readonly arranged: boolean;
  /** Shows a place, building it if this is its first use. The Director has it arranged first (ADR 34). */
  show(place: string): void;
  /**
   * Moves the camera to a shot of the current place. `beat.seconds`: the least the beat lasts, which a moving shot
   * may fill. Returns the seconds the move takes (0: no such shot).
   */
  frame(shot: Shot, beat?: { readonly seconds: number }): number;
  /** Applies an effect to the current place. Returns the seconds it takes. */
  play(effect: Effect | AnyEffect): number;
  /** Closes the picture in (see `Focus`), or eases it back to normal (false). */
  focus?(focus: Focus): void;
  /**
   * Puts the current place in the state the given effects lead to, at once, with nothing animated (a catch-up). A set
   * is the whole truth: it may undo what playing never would, such as a seat coming back on a seek back (ADR 34).
   */
  set(effects: readonly (Effect | AnyEffect)[]): void;
}

/** What the Director needs of the overlay. */
export interface DirectorScreen {
  line(line: Line | null): void;
  /** Covers (true) or uncovers the stage, for a change of place. */
  veil(covered: boolean): void;
}

/** One caption of a voiced line: its text, and when it goes up, in seconds from the start of the clip. */
export interface Caption {
  readonly at: number;
  readonly text: string;
}

/**
 * What the Director needs of the voices (a test, 6 Dec; no ADR yet). A voiced line is heard instead of read: it
 * lasts as long as its clip, and its captions go up as the voice reaches them. The Director asks for a line's clip
 * as soon as it knows the line (asking is loading, not showing: nothing plays before its beat).
 */
export interface DirectorVoice {
  /** Whether this line is voiced at all: its kind and its speaker have a voice. */
  voices(line: Line): boolean;
  /** Starts making the line's clip. Asking again does nothing. */
  prepare(line: Line): void;
  /** `ready`: the clip can play. `waiting`: it is still being made. `none`: it never will be (failed, refused): show text. */
  status(line: Line): "ready" | "waiting" | "none";
  /** Plays the line's clip from now: how long the speech lasts, and when each caption goes up. */
  play(line: Line): { readonly seconds: number; readonly captions: readonly Caption[] };
  /** Seconds the playing clip has been heard, on the audio's own clock, which the captions follow. */
  position(): number | undefined;
  /** Silences whatever is playing. */
  stop(): void;
}
