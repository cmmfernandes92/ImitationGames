import type * as THREE from "three";

/** Colour palette overrides for the Cornucopia horn's marble, gold ridges, and interior lamp. */
export interface HornColors {
  readonly white?: readonly [number, number, number];
  readonly dark?: readonly [number, number, number];
  readonly gold?: THREE.ColorRepresentation;
  readonly leaf?: readonly [number, number, number];
  readonly vein?: readonly [number, number, number];
  readonly lamp?: THREE.ColorRepresentation;
}

/** Configuration accepted by `makeHorn`. */
export interface HornOptions {
  /** Overall ground length in metres. */
  readonly size?: number;
  readonly seed?: number;
  /** Interior glow intensity (0 = unlit gold reflections only). */
  readonly glow?: number;
  /** Add an interior spotlight when `glow > 0`. */
  readonly light?: boolean;
  /** Axial twist from mouth to tip in whole turns. */
  readonly twist?: number;
  readonly colors?: HornColors;
}

/** Public handle for the Cornucopia horn. */
export interface Horn {
  readonly group: THREE.Group;
  readonly mount: "table";
  readonly size: THREE.Vector3;
  readonly reach: { along: number; across: number };
  readonly mouth: THREE.Vector3;
  readonly tip: THREE.Vector3;
  /** Convex 2D ground footprint `[[x, z], …]` in group coordinates. */
  footprint: [number, number][];
  setSize(metres: number): Horn;
  setGlow(g: number): void;
  dispose(): void;
}

/** Vertex record accumulated while tessellating horn geometry. */
export interface HornVertex {
  readonly p: THREE.Vector3;
  readonly n?: THREE.Vector3;
  readonly uv?: readonly [number, number];
  readonly c?: readonly [number, number, number];
}

/** Mutable attribute arrays for one horn material part. */
export interface HornBuffer {
  readonly pos: number[];
  readonly nor: number[];
  readonly uv: number[];
  readonly col: number[];
}

/** Named material parts that make up the horn mesh. */
export type HornPartName = "white" | "dark" | "gold" | "lining";
