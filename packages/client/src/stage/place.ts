import type { Seat, SeatId } from "@ig/core/domain";
import type { Camera, Scene, Texture, Vector3 } from "three";
import type { AnyEffect, Effect, Shot } from "../director/beat.ts";
import type { Look } from "../cast/looks.ts";
import type { AirGlow, AirOptions } from "./kit/air.ts";
import type { HexFog } from "./kit/hex-fog/hex-fog.ts";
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
  /**
   * A moving shot: where the camera is `seconds` after the framing begins, for as long as `time` says. The rig plays
   * it frame by frame and stays at its end; the next move starts from wherever the camera really is.
   */
  readonly follow?: (seconds: number) => { readonly position: Vector3; readonly target: Vector3 };
}

/** Options for baking a scene into an environment reflection map. */
export interface BakeEnvironmentOptions {
  readonly sigma?: number;
  readonly near?: number;
  readonly far?: number;
  /** Where the cube camera stands in `scene` (default: the origin). */
  readonly position?: Vector3;
  /** Resolution of one face of the baked cube map in pixels (default: three's own). */
  readonly size?: number;
  /** Earlier bake this one takes the place of, which is freed. */
  readonly replaces?: Texture | null;
}

/** What a place may ask of the stage: the things that need the renderer. A place never holds the renderer itself. */
export interface PlaceContext {
  /** Bakes a small scene into an environment map for reflections. */
  bakeEnvironment(scene: Scene, options?: BakeEnvironmentOptions): Texture;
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
  /** Volumetric fog over chosen hexes; owned, updated and disposed of by the place. */
  readonly hexFog?: HexFog;
  /** The air: a glow round each light and, indoors, the moonbeam through a window. `glows` are live: the place keeps them up to date. */
  readonly air?: Omit<AirOptions, "glows"> & { readonly glows: readonly AirGlow[] };
  /** Shafts of light from one bright source, broken by whatever stands before it. */
  readonly rays?: RaysOptions;
}

/** Camera and focus style owned by a place: applied by the stage and rig on entry. */
export interface PlaceCamera {
  /** Rough radius (m) of a subject kept sharp by focus (the blur grows outward from here). */
  readonly subjectRadius: number;
  /** Seconds focus takes to close in. */
  readonly focusIn: number;
  /** Seconds focus takes to ease back out. */
  readonly focusOut: number;
  /** Share of a plain glide (0–1) after which focus begins closing in. */
  readonly arrived: number;
  /** Delay (s) before named focus begins closing in on a moving take (`Framing.follow`). */
  readonly movingFocusAfter: number;
  /** Camera shake on an impact: displacement (m) right beside the camera and distance (m) over which it falls off. */
  readonly jolt: { readonly strength: number; readonly falloff: number };
  /** Default glide duration (s) when a framing omits `time`. */
  readonly glide: number;
  /** Slow idle sway on a held shot: peak angle (rad) either way and full cycle period (s). */
  readonly sway: { readonly angle: number; readonly seconds: number };
  /** Style for the named-subject focus pass (up to two subjects, with beat dials). */
  readonly namedFocus: {
    /** A subject's radius (m): the picture stays sharp that far round its point. */
    readonly subject: number;
    /** Maximum share of frame height a subject keeps sharp round it. */
    readonly reach: number;
    /** Distance beyond a subject (in frame heights) where the blur reaches full strength. */
    readonly outer: number;
    /** Seconds named focus takes to close in. */
    readonly easeIn: number;
    /** Seconds named focus takes to ease back out. */
    readonly easeOut: number;
  };
}

/** What a place is told each frame. */
export interface PlaceFrame {
  /** Seconds since the last frame, at the Director's pace. */
  readonly dt: number;
  readonly time: number;
  readonly camera: Camera;
  /** The picture's height in CSS pixels, for anything sized on screen. */
  readonly height: number;
}

/**
 * A place (glossary; ADR 24): a built 3D location. It owns its scene graph and nothing else; the
 * renderer, the camera, post-processing and time belong to the stage. A module's place may take effects and
 * shots of its own (`E`, `S`).
 */
export interface Place<E extends AnyEffect = Effect, S extends Shot = Shot> {
  readonly scene: Scene;
  /** Where the camera starts. `clip`: the nearest and farthest it must see, for a place much bigger or smaller than a room. */
  readonly home: Framing & { readonly fov: number; readonly clip?: readonly [number, number] };
  /** Read every frame: a place may change its finish as it goes (a turn from day to night). */
  readonly post: PlacePost;
  /** Camera and focus style for this place, applied by the stage and rig on entry. */
  readonly camera: PlaceCamera;
  /** What is heard while the place is shown, if anything. */
  readonly ambience?: Ambience;
  /**
   * The camera framing for a shot, or nothing if the place has no such shot (the camera then stays). `beat`: the
   * least the beat lasts, and the camera as it stands, for a shot that moves.
   */
  frame(shot: S, beat?: { readonly seconds: number; readonly camera: Camera }): Framing | undefined;
  /** Applies an effect. Returns how long it takes to play, in seconds (0: at once). */
  play(effect: E): number;
  /** Puts the place in the state the given effects lead to, at once, with nothing animated. */
  set(effects: readonly E[]): void;
  update(frame: PlaceFrame): void;
  /**
   * Puts the place, in turn, in each state that would otherwise build something the first time it is drawn (an
   * hour's sky, a swarm, a pass), calling `draw()` in each, and then puts it back. The stage calls it once, while
   * preparing, so that no cut later waits on a shader. It draws from the place's home, or from `from` (a reflection that
   * only shows from near by). The shaders stay even if what needed them is disposed of.
   */
  warm?(draw: (from?: { readonly position: Vector3; readonly target: Vector3 }) => Promise<void>): Promise<void>;
  /** The world points a named focus closes in on: these seats' orbs, and things the place knows by name (`at`). */
  focusOn?(focus: { readonly seats: readonly SeatId[]; readonly at?: readonly string[] }): readonly Vector3[];
  /**
   * A place that carries the camera itself along a move of its own (an opening): where the camera is
   * now. While it answers, the camera is there, whatever shot was last asked for.
   */
  direct?(): (Framing & { readonly fov: number }) | undefined;
  dispose(): void;
}

/** Builds a place for the seats of the episode being shown. */
export type PlaceFactory<E extends AnyEffect = Effect, S extends Shot = Shot> = (ctx: PlaceContext, cast: readonly CastSeat[]) => Place<E, S>;

export type { SeatId };
