import type { FramePointRef } from "../../../../../board/recipes/sector-frame.ts";

/**
 * Heightfield, terrace, flight, and mound specifications and default lie for the ruins sector.
 */

/** A flat paved terrace polygon in North-sector design metres. */
export interface RuinsTerraceSpec {
  readonly name: string;
  readonly level: number;
  readonly points: readonly FramePointRef[];
}

/** A stair flight connecting two terrace levels. */
export interface RuinsFlightSpec {
  readonly name: string;
  readonly from: FramePointRef;
  readonly to: FramePointRef;
  readonly width: number;
  readonly low: number;
  readonly high: number;
  readonly risers: number;
  readonly lip?: boolean;
  readonly gone?: number;
}

/** A rubble mound raised over the base hill. */
export interface RuinsMoundSpec {
  readonly at: FramePointRef;
  readonly radius: number;
  readonly height: number;
}

/** Input terrain configuration for the ruins heightfield. */
export interface RuinsLie {
  readonly sun: { readonly azimuth: number; readonly elevation: number };
  readonly bench: readonly [number, number];
  readonly levels: Readonly<Record<string, number>>;
  readonly terraces: readonly RuinsTerraceSpec[];
  readonly flights: readonly RuinsFlightSpec[];
  readonly mounds: readonly RuinsMoundSpec[];
  readonly micro: readonly [number, number];
  readonly rim: { readonly steep: number; readonly sill: number };
}

/** A terrace with resolved local-frame coordinates and bounding box. */
export interface ResolvedTerrace {
  readonly name: string;
  readonly level: number;
  readonly points: readonly [number, number][];
  readonly box: readonly [number, number, number, number];
}

/** A flight with resolved geometry vectors and step dimensions. */
export interface ResolvedFlight {
  readonly name: string;
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  readonly width: number;
  readonly low: number;
  readonly high: number;
  readonly risers: number;
  readonly lip?: boolean;
  readonly gone?: number;
  readonly run: number;
  readonly along: readonly [number, number];
  readonly across: readonly [number, number];
  readonly tread: number;
  readonly riser: number;
}

/** Pure-maths ruins terrain surface, queries, sun vector, and rule checker. */
export interface RuinsLand {
  height(x: number, z: number): number;
  raw(x: number, z: number): number;
  bank(x: number, z: number): number;
  paved(x: number, z: number): ResolvedTerrace | null;
  onFlight(x: number, z: number): ResolvedFlight | null;
  readonly terraces: readonly ResolvedTerrace[];
  readonly flights: readonly ResolvedFlight[];
  level(name: string): number;
  onBoard(x: number, z: number): boolean;
  readonly toSun: readonly [number, number, number];
  check(): string[];
  clamp01(v: number): number;
}

/** Default heightfield and terrace parameters for the ruins sector. */
export const LIE: RuinsLie = {
  sun: { azimuth: 296, elevation: 27 },
  bench: [1.3, 3.0],
  levels: {
    "A.S5": 0.45, "A.S0": 1.6, "A.S4": 1.6, "A.S6": 1.6, "A.S1": 2.7, "A.S2": 2.7, "A.S3": 2.7, "A.V0": 1.6, "A.V1": 2.7, "A.V2": 2.7, "A.V3": 1.6,
    "W.S1": 0.8, "W.S2": 1.1, "W.S3": 0.55, "W.S0": 0.3, "W.V2": 0.8,
    "E.S3": 0.8, "E.S2": 1.0, "E.S1": 0.45, "E.S0": 0.3, "E.V1": 0.7,
  },
  terraces: [
    { name: "the forecourt", level: 0.45, points: [[-1.95, -33.2], [1.95, -33.2], [1.95, -34.0], [4.63, -34.0], [5.44, -35.4], [-5.44, -35.4], [-4.63, -34.0], [-1.95, -34.0]] },
    { name: "the court", level: 1.6, points: [[-1.75, -35.4], [-5.44, -35.4], [-6.97, -38.05], [-1.9, -38.05], [-1.9, -39.92], [1.9, -39.92], [1.9, -38.05], [6.97, -38.05], [6.175, -36.67], [5.556, -37.03], [4.612, -35.4], [1.75, -35.4], [1.75, -37.72], [-1.75, -37.72]] },
    { name: "the platform", level: 2.7, points: ["A.V3", [-6.97, -38.05], [-1.9, -38.05], [-1.9, -41.9], [1.9, -41.9], [1.9, -38.05], [6.97, -38.05], "A.V0", "A.V1", "A.V2"] },
  ],
  flights: [
    { name: "the threshold", from: [0, -32.62], to: [0, -33.2], width: 3.9, low: 0, high: 0.45, risers: 3 },
    { name: "the lower flight", from: [0, -35.68], to: [0, -37.72], width: 3.5, low: 0.45, high: 1.6, risers: 6 },
    { name: "the upper flight", from: [0, -39.92], to: [0, -41.9], width: 3.8, low: 1.6, high: 2.7, risers: 6 },
    { name: "the side stair", from: [6.565, -35.18], to: [5.006, -36.08], width: 2.2, low: 0.8, high: 1.6, risers: 5 },
  ],
  mounds: [],
  micro: [0.03, 0.012],
  rim: { steep: 14, sill: 0.2 },
};
