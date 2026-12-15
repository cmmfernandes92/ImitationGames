import type * as THREE from "three";
import type { FrameHex, FramePointRef } from "../../../../../board/recipes/sector-frame.ts";
import type { SlotIndex } from "../../../../../board/recipes/slots.ts";
import type { BakedAttributeData, BakedMeshData, BakedTypedArray, SectorGeometryArgs, SectorMeshLayer, SectorRecipeHex } from "../../recipes/meshes.ts";

/**
 * Shared types for the sulphur lagoon sector heightfield, hydrology, meshes, and bake recipe.
 */

/** Deep throat depression in the lagoon bed. */
export interface LagoonThroatSpec {
  readonly at: FramePointRef;
  readonly to?: FramePointRef;
  readonly radius: number;
  readonly depth: number;
  readonly boil?: number;
}

/** Sinter shelf height and wetness spec for a landmark slot. */
export interface LagoonShelfSpec {
  readonly step?: number;
  readonly wet?: number;
}

/** Control pin anchoring sinter terrace elevation. */
export interface LagoonPinSpec {
  readonly at: FramePointRef;
  readonly step: number;
  readonly radius?: number;
  readonly wet?: number;
}

/** Steaming volcanic vent cone specification. */
export interface LagoonConeSpec {
  readonly name: string;
  readonly at: FramePointRef;
  readonly height: number;
  readonly radius: number;
  readonly foot?: number;
  readonly lean?: readonly [number, number];
  readonly ribs?: number;
  readonly swell?: number;
  readonly steam?: number;
}

/** Terraced hot spring specification. */
export interface LagoonSpringSpec {
  readonly name: string;
  readonly at: FramePointRef;
  readonly radius: number;
  readonly step: number;
  readonly depth: number;
}

/** Pure-maths heightfield and hydrology parameters for the lagoon sector. */
export interface LagoonLie {
  readonly level: number;
  readonly step: number;
  readonly pool: {
    readonly rounds: readonly (readonly [FramePointRef, number] | readonly [FramePointRef, number, number])[];
    readonly blend: number;
    readonly wobble: readonly [number, number];
    readonly keep: { readonly open: number; readonly foreign: number; readonly rim: number };
    readonly shelf: number;
    readonly deep: number;
    readonly beach: readonly [number, number];
    readonly crust: number;
  };
  readonly throats: readonly LagoonThroatSpec[];
  readonly sinter: {
    readonly shelves: Readonly<Record<string, LagoonShelfSpec>>;
    readonly pins: readonly LagoonPinSpec[];
    readonly bank: { readonly west: number; readonly axis: number; readonly east: number; readonly inset: number; readonly every: number };
    readonly lagoon: number;
    readonly power: number;
    readonly scallop: readonly [number, number];
    readonly tread: { readonly dish: number; readonly lip: number; readonly wide: number; readonly riser: number };
    readonly foot: number;
  };
  readonly wall: { readonly steep: number; readonly ragged: number; readonly sill: number };
  readonly cones: readonly LagoonConeSpec[];
  readonly springs: readonly LagoonSpringSpec[];
  readonly micro: readonly [number, number];
}

/** Mutable point-sample record produced by the lagoon terrain sampler. */
export interface LagoonSample {
  y: number;
  pool: number;
  level: number;
  depth: number;
  shore: number;
  step: number;
  tread: number;
  lip: number;
  riser: number;
  built: number;
  flow: number;
  cone: number;
  mouth: number;
  spring: number;
  ring: number;
  boil: number;
  rim: number;
  rise: number;
}

/** Evaluated lagoon heightfield, water/sinter sampler, and rule checker. */
export interface LagoonLand {
  height(x: number, z: number): number;
  standing(x: number, z: number): number;
  sample(x: number, z: number): LagoonSample;
  readonly vents: readonly { readonly name: string; readonly x: number; readonly z: number; readonly y: number; readonly top: number; readonly steam: number; readonly radius: number; readonly height: number }[];
  readonly springs: readonly { readonly name: string; readonly x: number; readonly z: number; readonly radius: number; readonly level: number }[];
  readonly boils: readonly { readonly x: number; readonly z: number; readonly radius: number; readonly strength: number }[];
  readonly shelves: readonly { readonly hex: FrameHex; readonly slot: SlotIndex; readonly x: number; readonly z: number; readonly step: number }[];
  check(): string[];
}

/** Per-hex scene-graph layer containers for the lagoon sector. */
export interface LagoonHexLayers {
  readonly ground: THREE.Group;
  readonly major: THREE.Group;
  readonly minor: THREE.Group;
  readonly fx: THREE.Group;
}

/** Material key for every mesh produced by the lagoon geometry recipe. */
export type LagoonMaterialKey = "ground" | "stone" | "water" | "cascade" | "cracked";

/** Target hex layer for every mesh produced by the lagoon geometry recipe. */
export type LagoonMeshLayer = SectorMeshLayer;

/** Numeric typed arrays carried in buffer geometry attributes and indices. */
export type LagoonTypedArray = BakedTypedArray;

/** Serialised `THREE.BufferAttribute` payload: typed array view, item size, and normalized flag. */
export type LagoonAttributeData = BakedAttributeData;

/** One baked mesh returned by `arena.lagoon-geometry`. */
export type LagoonMeshData = BakedMeshData<LagoonMaterialKey>;

/** Plain-data steam emission point returned by `arena.lagoon-geometry`. */
export interface LagoonBreathData {
  readonly hexKey: string | null;
  readonly kind: "plume" | "wisp" | "thread" | "haze";
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly strength: number;
}

/** Plain-data hex descriptor passed into `arena.lagoon-geometry`. */
export type LagoonGeometryHex = SectorRecipeHex;

/** Plain-data arguments for `arena.lagoon-geometry`. */
export type LagoonGeometryArgs = SectorGeometryArgs;

/** Result of `arena.lagoon-geometry`: every mesh as typed arrays plus steam breath locations. */
export interface LagoonGeometryResult {
  readonly meshes: readonly LagoonMeshData[];
  readonly breaths: readonly LagoonBreathData[];
}
