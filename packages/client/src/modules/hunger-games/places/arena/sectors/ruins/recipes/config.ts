import type { TileRect } from "../../../../../../../stage/kit/nature/recipes/foliage.ts";
import type { WallOpening } from "../../../../../../../stage/kit/nature/recipes/masonry.ts";
import { merge, type Loose } from "../../../../../../../stage/kit/recipes/layout-util.ts";
import type { PlotLayer } from "../../../../../board/recipes/plots.ts";
import type { FramePointRef } from "../../../../../board/recipes/sector-frame.ts";
import type { BakedMeshData, SectorGeometryArgs } from "../../recipes/meshes.ts";
import { LIE } from "./land-spec.ts";

/**
 * Default layout, masonry, vegetation, air, palette, material keys, and recipe I/O types for the ruins sector.
 */

/** Ground material tiling and roughness settings shared between terrain meshes and Capitol stone. */
export const GROUND_SURFACE = { tile: 2.1, relief: 0.02, breakup: 0.85, tone: 0.9, rough: 0.95, overRough: 0.97, overRelief: 1.3 } as const;

/** Material key for every mesh produced by `arena.ruins-geometry`. */
export type RuinsMaterialKey = "ground" | "stone" | "grass" | "leaf";

/** Material names matching `ruins/materials.ts`, used for merged plot mesh names. */
export const RUINS_MATERIAL_NAMES: Readonly<Record<RuinsMaterialKey, string>> = {
  ground: "ruins-ground",
  stone: "ruins-stone",
  grass: "ruins-grass",
  leaf: "ruins-ivy",
};

/** Specification for one standing ruin wall run. */
export interface RuinsWallSpec {
  readonly name: string;
  readonly from: FramePointRef;
  readonly to: FramePointRef;
  readonly thick?: number;
  readonly bonded?: boolean | readonly [boolean, boolean];
  readonly top: readonly (readonly [number, number])[];
  readonly ragged?: number;
  readonly bites?: number;
  readonly openings?: readonly WallOpening[];
  readonly strings?: readonly number[];
  readonly course?: readonly [number, number];
  readonly long?: readonly [number, number];
  readonly layer?: "ground" | PlotLayer;
}

/** Specification for one face of a square ruin tower. */
export interface RuinsTowerFaceSpec {
  readonly top: readonly (readonly [number, number])[];
  readonly openings?: readonly WallOpening[];
  readonly strings?: readonly number[];
}

/** Specification for one standing pillar or column stub. */
export interface RuinsPillarSpec {
  readonly at: FramePointRef;
  readonly height: number;
  readonly side?: number;
  readonly base?: number;
  readonly turn?: number;
  readonly whole?: boolean;
}

/** Specification for a flagged paving area. */
export interface RuinsPavingSpec {
  readonly name: string;
  readonly at: FramePointRef;
  readonly turn: number;
  readonly length: number;
  readonly width: number;
  readonly keep: number;
  readonly on?: string;
  readonly off?: boolean;
}

/** Specification for one segment of the outer curtain wall. */
export interface RuinsCurtainRunSpec {
  readonly hex: string;
  readonly edge: number;
  readonly span?: readonly [number, number];
  readonly top: readonly (readonly [number, number])[];
}

/** Specification for one climbing ivy or creeper patch on standing stone. */
export interface RuinsIvySpec {
  readonly at: FramePointRef;
  readonly reach: number;
  readonly climb: number;
  readonly kind: "ivy" | "creeper" | "gold";
  readonly base?: number;
  readonly density?: number;
}

/** Default parameters for the ruins sector in North-sector design metres. */
export const RUIN = {
  ...LIE,
  mounds: [
    { at: [-8.9, -35.9] as FramePointRef, radius: 1.5, height: 0.4 },
    { at: [10.9, -34.6] as FramePointRef, radius: 1.3, height: 0.3 },
    { at: [-13.2, -36.9] as FramePointRef, radius: 1.4, height: 0.35 },
  ],
  cells: { landmark: 110, middle: 60, inner: 56 },
  stonework: { course: [0.4, 0.5] as [number, number], long: [0.7, 1.3] as [number, number], wear: 0.036, cell: 0.17 },
  arches: [
    { name: "the gate", at: [0, -36.8] as FramePointRef, turn: 0, base: 1.6, span: 3.5, pier: 1.0, thick: 1.0, spring: 4.3, ring: 0.62, voussoirs: 15, attic: 1.05, top: [[-2.75, 6.7], [-1.9, 7.6], [-0.6, 7.8], [0.4, 7.0], [1.3, 7.4], [2.1, 6.3], [2.75, 5.2]] as [number, number][], ragged: 0.3, bites: undefined as number | undefined },
    { name: "the far arch", at: [0, -44.88] as FramePointRef, turn: 0, base: 2.7, span: 2.2, pier: 0.75, thick: 0.75, spring: 2.8, ring: 0.45, voussoirs: 11, attic: 0.7, top: [[-1.85, 3.6], [-1.1, 4.9], [0.7, 4.9], [1.3, 4.5], [1.85, 4.7]] as [number, number][], ragged: 0.2, bites: undefined as number | undefined },
  ],
  walls: [
    { name: "the window wall", from: [-8.07, -33.65], to: [-10.68, -29.12], thick: 0.7, top: [[0, 4.0], [0.45, 5.9], [1.4, 6.2], [1.8, 5.2], [4.25, 5.5], [4.4, 3.4], [4.9, 3.2], [5.0, 2.0], [5.23, 2.2]], ragged: 0.18, bites: 0.55, openings: [{ s: [2.15, 3.5], y: [1.4, 3.6], lintel: 0.45, sill: true }], layer: "major" },
    { name: "the gable", from: [-10.75, -29.3], to: [-12.6, -30.37], thick: 0.65, bonded: [true, false], top: [[0, 2.2], [0.8, 3.4], [1.5, 2.3], [2.14, 0.9]], ragged: 0.2, layer: "major" },
    { name: "a footing", from: "MW.T0", to: "MW.T1", thick: 0.6, top: [[0, 0.5], [1.2, 0.9], [2.5, 0.35]], ragged: 0.2, layer: "major" },
    { name: "a footing", from: "MW.T2", to: "MW.U2", thick: 0.6, top: [[0, 0.3], [1.0, 0.7], [2.5, 0.25]], ragged: 0.15, layer: "major" },
    { name: "a footing", from: [2.6, -25.98], to: [4.9, -25.98], thick: 0.6, top: [[0, 0.75], [1.2, 0.4], [2.3, 0.55]], ragged: 0.15, layer: "major" },
    { name: "a footing", from: [-12.75, -30.5], to: [-13.55, -32.3], thick: 0.6, top: [[0, 0.6], [1, 0.35], [1.97, 0.5]], ragged: 0.15, layer: "major" },
  ] as RuinsWallSpec[],
  towers: [{
    name: "the tower", at: [-6.55, -37.32] as FramePointRef, turn: 30, side: 2.2, thick: 0.55,
    east: { top: [[0, 5.6], [0.6, 7.4], [1.1, 9.8], [2.2, 10.6]], openings: [{ s: [0.85, 1.4], y: [6.3, 7.7], lintel: 0.4 }], strings: [4.4, 8.6] } as RuinsTowerFaceSpec,
    south: { top: [[0, 10.6], [0.5, 9.2], [1.1, 7.2]], strings: [4.4, 8.6] } as RuinsTowerFaceSpec,
    west: { top: [[0, 6.6], [0.9, 3.6], [2.2, 2.3]], strings: [4.4] } as RuinsTowerFaceSpec,
    north: { top: [[0, 1.5], [0.6, 2.8], [1.1, 4.4]] } as RuinsTowerFaceSpec,
  }],
  curtain: {
    thick: 0.55,
    inset: 0.12,
    course: [0.42, 0.54] as [number, number],
    long: [0.8, 1.5] as [number, number],
    runs: [
      { hex: "E", edge: 0, span: [0.6, 7.5], top: [[0.6, 0], [1.4, 0.3], [2.4, 0.8], [4, 0.5], [5.5, 1.3], [7.5, 0.9]] },
      { hex: "E", edge: 1, top: [[0, 0.9], [1.5, 1.9], [2.6, 0.7], [5, 1.0], [6.4, 0.4], [7.5, 0.8]] },
      { hex: "A", edge: 0, top: [[0, 0.8], [2, 0.35], [4, 1.1], [6, 0.6], [7.5, 1.3]] },
      { hex: "A", edge: 1, top: [[0, 1.3], [0.9, 2.1], [1.86, 2.6], [1.9, 0], [5.6, 0], [5.64, 2.3], [6.6, 1.6], [7.5, 1.0]] },
      { hex: "A", edge: 2, top: [[0, 1.0], [2, 0.5], [3.5, 1.3], [5, 0.7], [7.5, 0.9]] },
      { hex: "W", edge: 1, top: [[0, 0.9], [1.2, 2.9], [2.2, 2.4], [2.8, 1.1], [4.5, 1.6], [6, 0.7], [7.5, 1.1]] },
      { hex: "W", edge: 2, span: [0, 6.9], top: [[0, 1.1], [2, 1.5], [4, 0.7], [5.6, 0.4], [6.9, 0]] },
    ] as RuinsCurtainRunSpec[],
  },
  pillars: [
    { at: [-1.875, -23.82], height: 1.0 }, { at: [1.875, -23.82], height: 0.3 }, { at: [-1.875, -28.15], height: 0.45 }, { at: [1.875, -28.15], height: 1.9 },
    { at: [-2.4, -32.9], height: 2.9, side: 0.7 }, { at: [2.4, -32.9], height: 3.6, side: 0.7 },
    { at: [-2.5, -38.78], height: 2.4, base: 2.7 }, { at: [2.5, -38.78], height: 1.2, base: 2.7 },
    { at: [9.375, -30.31], height: 1.3 }, { at: [9.375, -32.48], height: 3.3 }, { at: [9.375, -34.64], height: 4.3, whole: true }, { at: [9.375, -36.81], height: 2.3 },
    { at: [13.125, -30.31], height: 0.6 }, { at: [13.125, -32.48], height: 2.5 }, { at: [13.125, -34.64], height: 4.3, whole: true }, { at: [13.125, -36.81], height: 1.5 },
    { at: [-13.1, -27.2], height: 1.4 }, { at: "MW.T4", height: 1.2 },
  ] as RuinsPillarSpec[],
  beams: [{ from: [9.375, -34.64] as FramePointRef, to: [13.125, -34.64] as FramePointRef, y: 4.6, size: [0.55, 0.78] as [number, number], over: 0.42 }],
  paving: [
    { name: "the way, in the middle hex", at: [0, -19.62], turn: 180, length: 12.8, width: 3.0, keep: 0.82 },
    { name: "the way, on the stone", at: [0, -18.2], turn: 180, length: 1.4, width: 2.4, keep: 0.3 },
    { name: "the way", at: [0, -32.56], turn: 180, length: 12.3, width: 3.6, keep: 0.95, off: true },
    { name: "the forecourt", at: [0, -33.22], turn: 180, length: 2.2, width: 10.6, keep: 0.75, on: "the forecourt" },
    { name: "the court", at: [0, -35.42], turn: 180, length: 4.7, width: 14, keep: 0.72, on: "the court" },
    { name: "the platform", at: [0, -38.07], turn: 180, length: 7.4, width: 15, keep: 0.8, on: "the platform" },
    { name: "the stoa", at: [11.25, -29.4], turn: 180, length: 8.6, width: 5.4, keep: 0.42 },
    { name: "the house", at: [-10.9, -31.2], turn: 210, length: 3.2, width: 3.4, keep: 0.5 },
  ] as RuinsPavingSpec[],
  fallen: {
    blocks: [
      { at: [-7.0, -31.6] as FramePointRef, size: [1.0, 0.48, 0.7] as [number, number, number] }, { at: [-9.4, -34.9] as FramePointRef, size: [0.9, 0.45, 0.7] as [number, number, number] },
      { at: [-4.3, -34.75] as FramePointRef, size: [0.8, 0.45, 0.6] as [number, number, number] }, { at: [3.9, -34.75] as FramePointRef, size: [1.1, 0.5, 0.8] as [number, number, number] },
      { at: [2.3, -30.2] as FramePointRef, size: [0.9, 0.45, 0.7] as [number, number, number] }, { at: [-2.4, -26.0] as FramePointRef, size: [0.85, 0.42, 0.65] as [number, number, number] },
      { at: [5.9, -27.3] as FramePointRef, size: [1.0, 0.5, 0.7] as [number, number, number] }, { at: [-9.2, -23.4] as FramePointRef, size: [0.8, 0.45, 0.6] as [number, number, number] },
      { at: [11.2, -30.3] as FramePointRef, size: [0.8, 0.8, 0.8] as [number, number, number] }, { at: [11.6, -29.6] as FramePointRef, size: [2.6, 0.55, 0.78] as [number, number, number] },
      { at: [7.6, -36.6] as FramePointRef, size: [0.9, 0.45, 0.7] as [number, number, number] }, { at: [-12.9, -33.6] as FramePointRef, size: [0.9, 0.45, 0.6] as [number, number, number] },
      { at: [-10.4, -37.4] as FramePointRef, size: [1.0, 0.5, 0.7] as [number, number, number] }, { at: [5.4, -39.6] as FramePointRef, size: [0.8, 0.42, 0.6] as [number, number, number] },
      { at: [-4.9, -40.1] as FramePointRef, size: [0.9, 0.45, 0.7] as [number, number, number] }, { at: [14.2, -28.6] as FramePointRef, size: [0.9, 0.45, 0.6] as [number, number, number] },
      { at: [-14.6, -27.9] as FramePointRef, size: [0.8, 0.4, 0.6] as [number, number, number] }, { at: [-10.4, -17.2] as FramePointRef, size: [0.7, 0.4, 0.55] as [number, number, number] },
      { at: [3.3, -22.0] as FramePointRef, size: [0.7, 0.4, 0.5] as [number, number, number] },
    ],
    near: 0.3,
    heaps: 16,
    slot: [0, 2] as [number, number],
  },
  boulders: [
    { at: [-5.6, -30.9] as FramePointRef, size: 0.9 }, { at: [-5.9, -29.6] as FramePointRef, size: 0.55 }, { at: [4.6, -30.7] as FramePointRef, size: 0.75 },
    { at: [-13.6, -29.2] as FramePointRef, size: 0.8 }, { at: [7.2, -32.3] as FramePointRef, size: 0.6 }, { at: [16.2, -32.6] as FramePointRef, size: 0.7 },
    { at: [-3.1, -22.4] as FramePointRef, size: 0.6 }, { at: [3.9, -21.6] as FramePointRef, size: 0.7 }, { at: [-13.3, -23.3] as FramePointRef, size: 0.65 },
    { at: [-16.4, -33.0] as FramePointRef, size: 0.8 }, { at: [12.4, -37.6] as FramePointRef, size: 0.7 }, { at: [-13.2, -37.4] as FramePointRef, size: 0.75 },
  ],
  ivy: [
    { at: [-8.0, -33.6], reach: 1.2, climb: 6, kind: "ivy" }, { at: [-10.7, -29.2], reach: 1.2, climb: 2.4, kind: "creeper" }, { at: [-12.4, -30.3], reach: 1.0, climb: 2.4, kind: "creeper" },
    { at: [-2.3, -36.3], reach: 1.2, climb: 6.2, kind: "gold", base: 1.6 }, { at: [2.6, -37.3], reach: 0.9, climb: 2.6, kind: "ivy", base: 1.6 },
    { at: [-7.3, -36.5], reach: 1.6, climb: 7.5, kind: "ivy" }, { at: [-5.6, -37.9], reach: 1.2, climb: 3.5, kind: "creeper" },
    { at: [1.8, -44.6], reach: 1.3, climb: 4.2, kind: "creeper", base: 2.7 }, { at: [-3.2, -45.0], reach: 1.8, climb: 4, kind: "ivy", base: 2.7 },
    { at: [-11.5, -38.5], reach: 2.6, climb: 4.5, kind: "ivy" }, { at: [6.0, -42.2], reach: 2.0, climb: 3.6, kind: "ivy" }, { at: [11.5, -38.4], reach: 2.2, climb: 3.2, kind: "creeper" },
    { at: [9.375, -34.64], reach: 0.9, climb: 3.4, kind: "creeper" }, { at: [13.125, -32.48], reach: 0.9, climb: 2.6, kind: "ivy" }, { at: [9.375, -36.81], reach: 0.8, climb: 2, kind: "gold" },
    { at: [-3.6, -35.6], reach: 1.6, climb: 1.6, kind: "ivy", base: 0.45 }, { at: [3.9, -38.3], reach: 1.6, climb: 1.5, kind: "creeper", base: 1.6 }, { at: [-15.6, -36.2], reach: 1.8, climb: 2.5, kind: "creeper" },
    { at: [-9.6, -20.9], reach: 1.3, climb: 1.2, kind: "creeper" }, { at: [1.875, -28.15], reach: 0.8, climb: 1.8, kind: "ivy" }, { at: [3.8, -25.98], reach: 1.2, climb: 1, kind: "ivy" }, { at: [-2.4, -32.9], reach: 0.7, climb: 2.4, kind: "creeper" },
  ] as RuinsIvySpec[],
  creepers: [
    { path: [[-2.0, -19.9], [-1.8, -18.9], [-2.3, -17.9], [-1.9, -17.0], [-2.2, -16.2]] as [number, number][], kind: "creeper" as const },
    { path: [[2.9, -25.7], [2.2, -25.1], [1.8, -24.5], [2.0, -23.8]] as [number, number][], kind: "ivy" as const },
    { path: [[-9.0, -28.2], [-8.2, -27.4], [-8.5, -26.5]] as [number, number][], kind: "creeper" as const },
  ],
  growth: { landmark: 400, middle: 400, inner: 9, joints: 0.3, bench: [4, 7] as [number, number], stones: { landmark: 70, middle: 46, inner: 4 }, creep: [1.4, 6.0] as [number, number] },
  inner: { stone: { skyline: [0.05, 0.4] as [number, number], land: [0.36, 0.33, 0.27] as [number, number, number] } },
  air: {
    light: 0.035,
    shafts: [
      { at: [0, -36.8] as FramePointRef, y: [4.6, 7.2] as [number, number], wide: 1.2, count: 3, length: 11 },
      { at: [0, -44.88] as FramePointRef, y: [4.6, 6.2] as [number, number], wide: 0.8, count: 2, length: 9 },
      { at: [11.25, -34.64] as FramePointRef, y: [2.6, 4.4] as [number, number], wide: 1.2, count: 2, length: 9 },
    ],
    emptySpots: { landmark: 46, middle: 10, inner: 0 } as Record<string, number>,
    haze: {
      spots: [[0, -39.2], [-3, -42.3], [3.4, -41.6], [-8.8, -33.4], [8.8, -34.6], [0, -35], [-4.6, -37.4], [5, -38.6]] as [number, number][],
      lift: 0.8, size: [3.4, 8] as [number, number], opacity: 0.075, count: 6, life: 17,
      gold: [1.0, 0.8, 0.5] as [number, number, number],
      hours: { day: 1, dusk: 1.7, night: 0.35 },
    },
    worms: { landmark: 12, middle: 3, inner: 0 } as Record<string, number>,
  },
  wind: [0.12, 0, 0.03] as [number, number, number],
  colors: {
    stone: [0.47, 0.38, 0.25] as [number, number, number], pale: [0.64, 0.55, 0.4] as [number, number, number],
    warm: [0.52, 0.31, 0.14] as [number, number, number], grey: [0.31, 0.3, 0.27] as [number, number, number],
    rust: [0.46, 0.22, 0.12] as [number, number, number], stain: [0.13, 0.1, 0.07] as [number, number, number],
    joint: [0.08, 0.06, 0.04] as [number, number, number],
    lichen: [0.38, 0.38, 0.23] as [number, number, number], ochre: [0.56, 0.4, 0.11] as [number, number, number],
    moss: [0.1, 0.15, 0.045] as [number, number, number],
    earth: [0.16, 0.115, 0.07] as [number, number, number], dust: [0.29, 0.24, 0.17] as [number, number, number],
    turf: [0.3, 0.235, 0.085] as [number, number, number], green: [0.14, 0.17, 0.05] as [number, number, number],
    straw: [0.7, 0.53, 0.2] as [number, number, number], root: [0.3, 0.21, 0.075] as [number, number, number],
    blade: [0.4, 0.42, 0.13] as [number, number, number],
    ivy: [[0.16, 0.3, 0.06], [0.36, 0.5, 0.1]] as [[number, number, number], [number, number, number]],
    creeper: [[0.6, 0.085, 0.035], [0.78, 0.27, 0.045]] as [[number, number, number], [number, number, number]],
    gold: [[0.55, 0.46, 0.07], [0.32, 0.42, 0.08]] as [[number, number, number], [number, number, number]],
    worm: "#c8ff70",
  },
};

/** Resolved configuration shape for the ruins sector. */
export type RuinConfig = typeof RUIN;

/** Merges biome overrides onto a fresh copy of `RUIN` without mutating `biome`. */
export function resolveRuin(biome: Readonly<Record<string, unknown>> | undefined): RuinConfig {
  return merge<RuinConfig>(structuredClone(RUIN), biome as Loose<RuinConfig> | undefined);
}

/** Plain-data arguments for `arena.ruins-geometry`. */
export interface RuinsGeometryArgs extends SectorGeometryArgs {
  readonly ivyTiles: readonly TileRect[];
}

/** Sub-grid of the ruins stonework footprint covering the inner Capitol-stone hex for load-time ground painting. */
export interface RuinsInnerFootprintData {
  readonly grid: number;
  readonly gx0: number;
  readonly gz0: number;
  readonly i0: number;
  readonly j0: number;
  readonly w: number;
  readonly h: number;
  readonly flagged: Uint8Array;
  readonly dusty: Float32Array;
}

/** Per-hex sun shaft anchor spots and average length computed inside `arena.ruins-geometry`. */
export interface RuinsShaftHexData {
  readonly hex: string;
  readonly spots: readonly (readonly [number, number, number])[];
  readonly length: number;
}

/** Per-hex world-space glow-worm spawn spots computed inside `arena.ruins-geometry`. */
export interface RuinsWormHexData {
  readonly hex: string;
  readonly spots: readonly (readonly [number, number, number])[];
}

/** Result of `arena.ruins-geometry`: baked meshes, inner footprint slice for Capitol stone painting, shafts, and glow-worms. */
export interface RuinsGeometryResult {
  readonly meshes: readonly BakedMeshData<RuinsMaterialKey>[];
  readonly innerFootprint: RuinsInnerFootprintData;
  readonly shafts: readonly RuinsShaftHexData[];
  readonly worms: readonly RuinsWormHexData[];
}
