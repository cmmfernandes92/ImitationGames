import type { SeatId } from "@ig/core/domain";
import type { DirectorStage } from "../director/interfaces.ts";
import type { AnyEffect, Effect } from "../director/beat.ts";
import type { Ambience, CastSeat, PlaceFactory } from "./place.ts";

/** A plain 3D point or direction vector (no renderer dependency in the stage contract). */
export interface StageVec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Snapshot of a stage's camera: position, look direction, vertical fov in degrees, and viewport aspect ratio. */
export interface StageCameraView {
  readonly position: StageVec3;
  readonly direction: StageVec3;
  /** Vertical field of view in degrees. */
  readonly fov: number;
  /** Viewport aspect ratio (width / height). */
  readonly aspect: number;
}

/**
 * What draws the picture for one episode (ADR 24, ADR 29): the Director's stage, plus what the client's
 * composition root needs to run it. The games play on the shared stage (`createStage`); a social
 * episode's presentation may bring a stage of its own, with its own renderer and post stack. An episode
 * plays on one stage, never both, and the composition root builds only the one it needs.
 */
export interface ScreenStage extends DirectorStage {
  /** The places this episode's module offers, and the seats to cast in them. Drops any places already built. */
  cast(places: Readonly<Record<string, PlaceFactory<AnyEffect>>>, seats: readonly CastSeat[]): void;
  /** What the place being shown wants heard, if anything. */
  readonly ambience: Ambience | undefined;
  /** Called once a frame, before the place is drawn, with the seconds since the last frame. */
  onFrame(listener: (dt: number) => void): void;
  /** Builds what the episode will show and compiles its shaders, so nothing stalls later. `progress(done, total)` as it goes. */
  prepare(progress?: (done: number, total: number) => void): Promise<void>;
  /** How fast the Director's clock runs (1: watching pace): a place's own motion follows it. */
  speed: number;
  /** How long a frame takes, in milliseconds, smoothed. */
  readonly frameMs: number;
  /** The pixel ratio the stage draws at just now. */
  readonly pixelRatio: number;
  /**
   * Where each seat's orb stands on screen, in CSS pixels from the top left of the stage's element, for
   * labels laid over the picture. Absent on a stage that has nothing to label.
   */
  anchors?(): ReadonlyMap<SeatId, { readonly x: number; readonly y: number }>;
  /** Each seat's orb photographed once, as a PNG data URL, for cards in the overlay. Absent on a stage with none. */
  portraits?(seats: readonly CastSeat[]): Readonly<Record<SeatId, string>>;
  /** Where the camera is, which way it looks, and its lens (fov, aspect). Absent on a stage that doesn't report it. */
  readonly view?: StageCameraView;
  dispose(): void;
}

/** Builds a stage inside the given element. A social module's presentation may offer one (ADR 29). */
export type ScreenStageFactory = (container: HTMLElement, options: { readonly pixelRatio?: number }) => ScreenStage;

export type { Effect };
