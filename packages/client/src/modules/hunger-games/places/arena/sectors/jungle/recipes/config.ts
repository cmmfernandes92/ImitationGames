import type { AroidKind } from "../../../../../../../stage/kit/nature/recipes/broadleaf.ts";
import type { KapokResult } from "../../../../../../../stage/kit/nature/recipes/kapok.ts";
import type { JungleTiles } from "../../../../../../../stage/kit/recipes/jungle-atlas.ts";
import { merge, type Loose } from "../../../../../../../stage/kit/recipes/layout-util.ts";
import type { FrameHex, FramePointRef } from "../../../../../board/recipes/sector-frame.ts";
import type { BakedMeshData, SectorGeometryArgs } from "../../recipes/meshes.ts";
import { LIE } from "./land-types.ts";

/**
 * Default design parameters (`MAW`), material keys, and recipe I/O types for the jungle sector.
 */

/** Shared ground relief constants reused by both jungle earth and Capitol stone paving. */
export const GROUND = { tile: 1.9, relief: 0.018, breakup: 0.85, tone: 0.9, rough: 0.92, overRough: 0.95, overRelief: 1.5 } as const;

/** Material key for every mesh produced by `arena.jungle-geometry`. */
export type JungleMaterialKey = "floor" | "stone" | "bark" | "leaf" | "lantern" | "fallen" | "water" | "still" | "glowMat";

/** Material names matching `jungle/materials.ts`, used for merged plot mesh names. */
export const JUNGLE_MATERIAL_NAMES: Readonly<Record<JungleMaterialKey, string>> = {
  floor: "jungle-ground",
  stone: "jungle-rock",
  bark: "jungle-bark",
  leaf: "jungle-leaf",
  lantern: "jungle-pitcher",
  fallen: "jungle-litter",
  water: "jungle-water",
  still: "jungle-puddle",
  glowMat: "jungle-throat",
};

/** Specification for a named kapok great tree. */
export interface JungleTreeSpec {
  readonly at: FramePointRef;
  readonly height: number;
  readonly girth: number;
  readonly reach: number;
  readonly crown: number;
  readonly limbs?: number;
  readonly boughs?: readonly [number, number];
}

/** Specification for a named giant elephant-ear aroid clump. */
export interface JungleEarSpec {
  readonly at: FramePointRef;
  readonly kind: AroidKind;
  readonly leaves: number;
  readonly stalk: readonly [number, number];
  readonly blade: readonly [number, number];
  readonly hold: number;
  readonly fan?: number;
}

/** Default parameters for the jungle sector in North-sector design metres. */
export const MAW = {
  ...LIE,
  cells: { landmark: 116, middle: 56, inner: 56 },
  trees: [
    { at: [-1.0, -41.25], height: 14.5, girth: 0.6, reach: 1.9, crown: 4.3, limbs: 6 },
    { at: "A.Y3", height: 11.5, girth: 0.46, reach: 1.5, crown: 3.5 },
    { at: "A.X5", height: 12.6, girth: 0.5, reach: 1.6, crown: 3.7 },
    { at: "A.U1", height: 10, girth: 0.34, reach: 0.75, crown: 2.8, limbs: 7, boughs: [0.45, 0.98] },
    { at: "A.U2", height: 11, girth: 0.38, reach: 0.8, crown: 3.0, limbs: 7, boughs: [0.45, 0.98] },
    { at: "E.U1", height: 12, girth: 0.48, reach: 1.4, crown: 3.3, limbs: 7, boughs: [0.5, 0.98] },
    { at: "E.T0", height: 10.5, girth: 0.4, reach: 0.95, crown: 2.9 },
    { at: "E.T3", height: 11.2, girth: 0.42, reach: 1.0, crown: 3.1 },
    { at: "E.T5", height: 8.6, girth: 0.3, reach: 0.7, crown: 2.4 },
    { at: "W.T2", height: 12.2, girth: 0.5, reach: 1.5, crown: 3.5 },
    { at: "W.U2", height: 10, girth: 0.36, reach: 0.8, crown: 2.8, limbs: 7, boughs: [0.45, 0.98] },
    { at: "W.T3", height: 9.4, girth: 0.34, reach: 0.8, crown: 2.6 },
  ] as JungleTreeSpec[],
  rimTrees: { inset: [0.8, 1.2, 1.65, 2.05], room: 0.42, apart: 3.2, height: [8.2, 11.6] as [number, number], girth: [0.22, 0.3] as [number, number], crown: [2.5, 3.3] as [number, number], limbs: 8, boughs: [0.36, 0.97] as [number, number] },
  lianas: [
    [1, 2, 5.6, 6.0, 2.1, 1], [0, 1, 6.6, 5.0, 1.7, 0], [0, 2, 7.2, 5.3, 1.8, 1], [2, 7, 5.0, 5.4, 1.5, 0], [1, 9, 4.8, 5.6, 1.7, 1],
    [7, 6, 5.2, 4.6, 1.2, 0], [9, 11, 5.0, 4.4, 1.0, 0], [0, 3, 8, 6, 1.0, 0], [5, 6, 7, 6, 1.2, 1], [9, 10, 6.5, 5.5, 1.1, 0], [0, 4, 7.5, 6.5, 1.0, 0],
  ] as [number, number, number, number, number, number][],
  pitcher: {
    sizes: [[0.55, 0.8], [0.95, 1.3], [1.5, 1.95]] as [number, number][],
    fat: [0.145, 0.185] as [number, number],
    clear: 1.0,
    bunches: 8,
    young: 7,
    glow: [0.4, 1.35] as [number, number],
  },
  ropes: 9,
  treeFerns: [
    { at: "A.T1" as FramePointRef, height: 4.4, length: 2.0 },
    { at: "W.U3" as FramePointRef, height: 2.5, length: 1.5 },
    { at: "E.U0" as FramePointRef, height: 2.7, length: 1.5 },
    { at: "W.U4" as FramePointRef, height: 2.1, length: 1.6 },
    { at: "MW.U3" as FramePointRef, height: 2.4, length: 1.7 },
  ],
  paddles: [
    { at: "A.U5" as FramePointRef, stem: 1.4, blade: [1.7, 2.4] as [number, number] },
    { at: "W.U0" as FramePointRef, stem: 1.6, blade: [1.8, 2.5] as [number, number] },
    { at: "E.U3" as FramePointRef, stem: 1.1, blade: [1.5, 2.1] as [number, number] },
    { at: "MW.U2" as FramePointRef, stem: 0.7, blade: [1.0, 1.5] as [number, number] },
  ],
  ears: [
    { at: "A.U4", kind: "ear", leaves: 6, stalk: [1.9, 2.9], blade: [1.3, 1.9], hold: 0.45, fan: 2.6 },
    { at: "W.U5", kind: "caladium", leaves: 6, stalk: [1.4, 2.3], blade: [1.1, 1.6], hold: 0.4, fan: 2.8 },
    { at: [1.6, -41.6], kind: "ear", leaves: 5, stalk: [3.2, 4.6], blade: [2.1, 2.9], hold: 0.3, fan: 1.9 },
    { at: [9.4, -35.9], kind: "caladium", leaves: 4, stalk: [2.2, 3.2], blade: [1.5, 2.0], hold: 0.35, fan: 2.0 },
    { at: [-2.5, -30.1], kind: "monstera", leaves: 5, stalk: [0.5, 0.9], blade: [0.5, 0.8], hold: 0.5 },
  ] as JungleEarSpec[],
  bromeliads: [
    { at: "E.U4" as FramePointRef, size: 1.5 },
    { at: "E.U5" as FramePointRef, size: 1.25 },
    { at: [-6.6, -29.0] as FramePointRef, size: 1.15 },
    { at: [-12.6, -27.0] as FramePointRef, size: 0.9 },
    { at: [6.0, -33.4] as FramePointRef, size: 1.0 },
    { at: [-13.3, -29.0] as FramePointRef, size: 1.0 },
    { at: [10.0, -38.2] as FramePointRef, size: 0.9 },
    { at: "M.T4" as FramePointRef, size: 0.8 },
    { at: "MW.T4" as FramePointRef, size: 0.7 },
  ],
  flowers: [
    { at: "W.T4" as FramePointRef, radius: 1.45, tilt: 0.56, glow: 1 },
    { at: "E.T4" as FramePointRef, radius: 0.8, tilt: 0.5, glow: 0.6 },
  ],
  boulders: [
    { at: [13.2, -35.6] as [number, number], size: 1.4 }, { at: [12.4, -35.6] as [number, number], size: 0.85 },
    { at: [11.4, -34.1] as [number, number], size: 0.7 }, { at: [7.6, -36.5] as [number, number], size: 1.0 },
    { at: [5.7, -38.3] as [number, number], size: 0.75 }, { at: [2.2, -37.75] as [number, number], size: 0.9 },
    { at: [-0.1, -36.3] as [number, number], size: 0.6 }, { at: [-1.9, -37.5] as [number, number], size: 0.7 },
    { at: [-3.6, -39.4] as [number, number], size: 1.05 }, { at: [-6.9, -37.6] as [number, number], size: 0.9 },
    { at: [-10.9, -34.0] as [number, number], size: 0.8 }, { at: [-8.3, -32.0] as [number, number], size: 1.0 },
    { at: [-11.0, -30.9] as [number, number], size: 0.7 }, { at: [-8.9, -29.3] as [number, number], size: 0.6 },
    { at: [1.6, -44.2] as [number, number], size: 1.0 }, { at: [-5.9, -43.2] as [number, number], size: 1.2 },
    { at: [13.0, -38.1] as [number, number], size: 1.1 }, { at: [-12.6, -38.1] as [number, number], size: 1.0 },
    { at: [7.2, -40.6] as [number, number], size: 0.9 },
  ],
  wall: { every: 1.35, inset: [1.15, 1.9] as [number, number], brush: 0.8 },
  midstorey: 9,
  understorey: 13,
  landmark: { ferns: 190, clumps: 26, aroids: 46, bushes: 44, bromeliads: 12, stones: 34, litter: 26, climbers: 5, epiphytes: 2, fireflies: 0, emptySpots: 40, shafts: 13 },
  slot: { ferns: [2, 4] as [number, number], aroids: [0, 2] as [number, number], bushes: [0, 1] as [number, number], stones: [0, 2] as [number, number], litter: 2 },
  middle: {
    ferns: 52, clumps: 8, aroids: 16, bushes: 9, bromeliads: 3, stones: 7, litter: 80, fireflies: 0,
    pitchers: [{ at: "M.T1" as FramePointRef, pitchers: 3 }, { at: "MW.T5" as FramePointRef, pitchers: 2 }],
    rocks: [["M.U2", 0.55], ["MW.U5", 0.5], ["M.T5", 0.34]] as [FramePointRef, number][],
  },
  inner: {
    ferns: 2, litter: 16, stones: 2, fireflies: 0,
    creep: [2.6, 8.5] as [number, number],
    cushions: 3,
    creepers: [
      [[2.2, -19.45], [2.5, -18.4], [2.2, -17.3], [1.6, -16.3]],
      [[-4.69, -17.87], [-3.6, -17.6], [-2.6, -17.0], [-1.9, -16.1]],
    ] as [number, number][][],
    stone: { skyline: [0.08, 0.5] as [number, number], land: [0.24, 0.32, 0.22] as [number, number, number] },
  },
  shade: { lift: 3.4, cover: 0.24, patch: 3.6, side: 40 },
  light: 0.17,
  mist: {
    every: 2.2,
    creek: { size: [1.2, 3.0] as [number, number], opacity: 0.05, count: 5, life: 11 },
    hours: { day: 1, dusk: 1.6, night: 1.0 },
    haze: { size: [3.8, 9] as [number, number], opacity: 0.085, count: 7, life: 19, lift: [1.2, 7] as [number, number], spots: 9, gold: [1.0, 0.84, 0.5] as [number, number, number], hours: { day: 1, dusk: 1.15, night: 0.4 } },
  },
  wind: [0.22, 0, 0.05] as [number, number, number],
  glow: { flower: 2.2, pitcher: 1.1, color: "#ff8a2a" },
  water: { shallow: "#8f9c52", deep: "#1d4a30", froth: "#f0f2e6", fall: 2.6, edge: 0.03, clear: 0.3, cloud: 0, scale: 1.3, strength: 0.6, speed: 1.5, shoreFroth: 0, shoreWidth: 0.02, rough: 0.07, mirror: 2.2, glint: 1 },
  puddle: { shallow: "#6a583a", deep: "#40331f", fall: 9, clear: 0.86, strength: 0.16, speed: 0.4, mirror: 2.6, glint: 0.6, rough: 0.04 },
  colors: {
    humus: [0.04, 0.027, 0.016] as [number, number, number],
    earth: [0.14, 0.088, 0.048] as [number, number, number],
    mud: [0.062, 0.044, 0.028] as [number, number, number],
    litter: [0.21, 0.115, 0.042] as [number, number, number],
    bed: [0.21, 0.175, 0.11] as [number, number, number],
    moss: [0.026, 0.1, 0.012] as [number, number, number],
    mossLit: [0.11, 0.26, 0.028] as [number, number, number],
    mossDry: [0.13, 0.125, 0.03] as [number, number, number],
    rock: [0.115, 0.11, 0.095] as [number, number, number],
    bark: [0.15, 0.12, 0.09] as [number, number, number],
    dark: [0.07, 0.05, 0.034] as [number, number, number],
    firefly: "#d8ff6e",
  },
};

/** Full configuration type for the jungle sector. */
export type MawConfig = typeof MAW;

/** Merges biome overrides onto a fresh copy of `MAW` without mutating `biome`. */
export function resolveMaw(biome: Readonly<Record<string, unknown>> | undefined): MawConfig {
  return merge<MawConfig>(structuredClone(MAW), biome as Loose<MawConfig> | undefined);
}

/** Mutable state for a planned or constructed kapok great tree. */
export interface JungleTreeState {
  readonly x: number;
  readonly z: number;
  readonly height: number;
  readonly girth: number;
  readonly reach: number;
  readonly crown: number;
  readonly limbs?: number;
  readonly boughs?: readonly [number, number];
  readonly rim?: boolean;
  readonly seed: number;
  foot: number;
  rise: number;
  gone?: boolean;
  made?: KapokResult;
  trunkAt: (up: number) => [number, number, number];
}

/** Precomputed arena-rim boundary segment with inward normal and sampling helper. */
export interface JungleRimEdge {
  readonly len: number;
  readonly tx: number;
  readonly tz: number;
  readonly nx: number;
  readonly nz: number;
  at(s: number, inset: number): [number, number];
  readonly hex: FrameHex | null;
}

/** Plain-data paving alignment passed into `arena.jungle-geometry` for inner moss cushion placement. */
export interface JunglePavingGrid {
  readonly origin?: readonly [number, number];
  readonly tile?: number;
}

/** Plain-data arguments for `arena.jungle-geometry`. */
export interface JungleGeometryArgs extends SectorGeometryArgs {
  readonly tiles: JungleTiles;
  readonly paving?: JunglePavingGrid;
}

/** Root-heave point applied to the load-time `JungleLand` heightfield. */
export interface JungleHeavePoint {
  readonly x: number;
  readonly z: number;
  readonly girth: number;
}

/** Plain-data creek mist or canopy haze emission point returned by `arena.jungle-geometry`. */
export interface JungleBreathData {
  readonly hex: string | null;
  readonly kind: "creek" | "haze";
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly wide: number;
}

/** Per-hex local-frame particle/shaft spawn spots computed inside `arena.jungle-geometry`. */
export interface JungleHexSpots {
  readonly hex: string;
  readonly spots: readonly (readonly [number, number, number])[];
}

/** Result of `arena.jungle-geometry`: baked meshes plus heave points, inner cushions, and atmospheric anchors. */
export interface JungleGeometryResult {
  readonly meshes: readonly BakedMeshData<JungleMaterialKey>[];
  readonly heave: readonly JungleHeavePoint[];
  readonly cushions: readonly (readonly [number, number, number])[];
  readonly throats: readonly (readonly [number, number, number])[];
  readonly breaths: readonly JungleBreathData[];
  readonly shafts: readonly JungleHexSpots[];
  readonly fireflies: readonly JungleHexSpots[];
}
