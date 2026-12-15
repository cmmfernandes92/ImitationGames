import type * as THREE from "three";
import type { FramePod, FramePointRef, FrameSpot } from "../../../../../board/recipes/sector-frame.ts";

/**
 * Shared types for the mountains sector heightfield, massif cuts, and meshes.
 */

/** Faceted summit or scree cone specification. */
export interface MountainsPeakSpec {
  readonly name?: string;
  readonly at: FramePointRef;
  readonly height: number;
  readonly radius?: number;
  readonly faces?: number;
  readonly planes?: readonly (readonly [number, number])[];
  readonly flat?: number;
  readonly scree?: boolean;
  readonly seed?: number;
}

/** Ridge polyline specification between massif points. */
export interface MountainsAreteSpec {
  readonly name?: string;
  readonly path: readonly (readonly [FramePointRef, number])[];
  readonly flanks: readonly [number, number];
  readonly ends: readonly [number, number];
  readonly flat?: number;
  readonly scree?: boolean;
}

/** Flat bench cut parameters for slot ledges and corner pod perches. */
export interface MountainsBenchSpec {
  readonly flat: number;
  readonly sides: readonly [number, number];
  readonly long: readonly [number, number];
  readonly reach: number;
  readonly ragged: number;
  readonly lip: number;
  readonly fill: number;
  readonly lean: number;
}

/** Pure-maths heightfield and massif parameters for the mountains sector. */
export interface MountainsLie {
  readonly sun: { readonly azimuth: number; readonly elevation: number };
  readonly warp: number;
  readonly scree: number;
  readonly crease: readonly [number, number];
  readonly beds: readonly [number, number];
  readonly dip: { readonly toward: number; readonly fall: number; readonly rolling: number };
  readonly talus: readonly [number, number];
  readonly facets: readonly [readonly [number, number, number], readonly [number, number, number]];
  readonly apron: { readonly open: readonly [number, number]; readonly foreign: readonly [number, number] };
  readonly wall: { readonly steep: number; readonly ragged: number; readonly sill: number };
  readonly ledge: MountainsBenchSpec;
  readonly perch: MountainsBenchSpec;
  readonly micro: readonly [number, number];
  readonly peaks: readonly MountainsPeakSpec[];
  readonly aretes: readonly MountainsAreteSpec[];
  readonly ledges: Readonly<Record<string, number>>;
}

/** Mutable point-sample record produced by the mountains terrain sampler. */
export interface MountainsSample {
  y: number;
  rise: number;
  ridge: number;
  hollow: number;
  gully: number;
  rock: number;
  scree: number;
  wall: number;
  ledge: number;
}

/** Cut bench polygon carved into the massif for a slot ledge or pod perch. */
export interface MountainsCut<T> {
  readonly level: number;
  readonly down: readonly [number, number];
  readonly sides: readonly (readonly [number, number])[];
  readonly reach: number;
  readonly ragged: number;
  readonly fill: number;
  readonly far: number;
  readonly hex: T extends { readonly hex: infer H } ? H : never;
  readonly x: number;
  readonly z: number;
}

/** Evaluated mountains heightfield, snow shadow field, and rule checker. */
export interface MountainsLand {
  height(x: number, z: number): number;
  sample(x: number, z: number): MountainsSample;
  massif(x: number, z: number): MountainsSample;
  level(x: number, z: number): number;
  readonly ledges: readonly (FrameSpot & { readonly level: number })[];
  readonly perches: readonly (FramePod & { readonly level: number })[];
  readonly summits: readonly { readonly name: string; readonly x: number; readonly z: number; readonly y: number }[];
  shade(x: number, z: number, y?: number | null): number;
  readonly toSun: readonly [number, number, number];
  check(): string[];
}

/** Per-hex scene-graph layer containers for the mountains sector. */
export interface MountainsHexLayers {
  readonly ground: THREE.Group;
  readonly major: THREE.Group;
  readonly minor: THREE.Group;
  readonly fx: THREE.Group;
}
