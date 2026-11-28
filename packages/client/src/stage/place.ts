import type { Seat, SeatId } from "@ig/core/domain";
import type { Camera, Scene, Texture, Vector3 } from "three";
import type { Effect, Shot } from "../director/beat.ts";
import type { Look } from "../cast/looks.ts";
import type { AirGlow, AirOptions } from "./kit/air.ts";
import type { RaysOptions } from "./kit/rays.ts";

/** Where the camera stands and what it looks at. */
export interface Framing {
  readonly position: Vector3;
  readonly target: Vector3;
  /** Seconds the move takes; absent: the stage's usual glide. */
  readonly time?: number;
  /**
   * The camera travels there in a straight line, easing in and out, instead of swinging round what it
   * looks at. For a long move through a built place, where the swing would carry it through a wall.
   */
  readonly straight?: boolean;
}

/** What a place may ask of the stage: the things that need the renderer. A place never holds the renderer itself. */
export interface PlaceContext {
  /** Bakes a small scene into an environment map for reflections. `replaces`: an earlier bake this one takes the place of, which is freed. */
  bakeEnvironment(scene: Scene, options?: { sigma?: number; near?: number; far?: number; replaces?: Texture | null }): Texture;
  /** The place's shadows have changed and must be drawn again (shadows are drawn once, not every frame). */
  invalidateShadows(): void;
  /** Something heavy has landed at this point of the world: the camera feels it, more the nearer it stands. */
  impact(point: Vector3): void;
  /** The sharpest a texture seen at a slant may be made on this machine. */
  readonly maxAnisotropy: number;
}

/** A seat as a place casts it: who sits there and what its orb looks like. */
export interface CastSeat {
  readonly seat: Seat;
  readonly look: Look;
}

/** The loop a place plays while it is shown: `loop` seconds of music, then a tail that rings out under the next repeat. */
export interface Ambience {
  readonly url: string;
  readonly loop: number;
  readonly volume?: number;
}

/** How the stage finishes a place's picture. */
export interface PlacePost {
  readonly exposure: number;
  readonly bloom: { readonly strength: number; readonly radius: number; readonly threshold: number };
  /** The film finish: a darkened edge and grain, cold shadows and warm lights. None: the picture as rendered. */
  readonly grade?: { readonly vignette: number; readonly grain: number };
  /** The air: a glow round each light and, indoors, the moonbeam through a window. `glows` are live: the place keeps them up to date. */
  readonly air?: Omit<AirOptions, "glows"> & { readonly glows: readonly AirGlow[] };
  /** Shafts of light from one bright source, broken by whatever stands before it. */
  readonly rays?: RaysOptions;
}

/**
 * A place (glossary; ADR 24): a built 3D location. It owns its scene graph and nothing else; the
 * renderer, the camera, post-processing and time belong to the stage.
 */
export interface Place {
  readonly scene: Scene;
  /** Where the camera starts. `clip`: the nearest and farthest it must see, for a place much bigger or smaller than a room. */
  readonly home: Framing & { readonly fov: number; readonly clip?: readonly [number, number] };
  /** Read every frame: a place may change its finish as it goes (a turn from day to night). */
  readonly post: PlacePost;
  /** What is heard while the place is shown, if anything. */
  readonly ambience?: Ambience;
  /** The camera framing for a shot, or nothing if the place has no such shot (the camera then stays). */
  frame(shot: Shot): Framing | undefined;
  /** Applies an effect. Returns how long it takes to play, in seconds (0: at once). */
  play(effect: Effect): number;
  /** Puts the place in the state the given effects lead to, at once, with nothing animated. */
  set(effects: readonly Effect[]): void;
  update(frame: { readonly dt: number; readonly time: number; readonly camera: Camera }): void;
  /**
   * A place that carries the camera itself along a move of its own (an opening): where the camera is
   * now. While it answers, the camera is there, whatever shot was last asked for.
   */
  direct?(): (Framing & { readonly fov: number }) | undefined;
  dispose(): void;
}

/** Builds a place for the seats of the episode being shown. `label` is what a stand-in place calls itself. */
export type PlaceFactory = (ctx: PlaceContext, cast: readonly CastSeat[]) => Place;

export type { SeatId };
