import * as THREE from "three";
import { merge, type Loose } from "../../../../../../../stage/kit/recipes/layout-util.ts";
import { FOREST } from "../../../biomes/forest/recipes/config.ts";
import type { BakedMeshData, SectorGeometryArgs } from "../../recipes/meshes.ts";

/** Design-frame constants, default parameters, material keys, and recipe I/O types for the six-hex forest sector. */

/** Design circumradius (metres) used by the six-hex forest sector. */
export const DESIGN = 7.5;
/** Square root of 3, used for flat-top hex spacing. */
export const ROOT3 = Math.sqrt(3);
/** Converts degrees to radians. */
export const rad = THREE.MathUtils.degToRad;

/** Converts polar coordinates `(deg, d)` into local `(x, z)` metres. */
export const polar = (deg: number, d: number): [number, number] => [d * Math.cos(rad(deg)), -d * Math.sin(rad(deg))];

/** Shared ground-detail shading defaults for the forest floor and inner paving transition. */
export const GROUND = { tile: 1.9, relief: 0.016, breakup: 0.85, tone: 0.9, rough: 0.95, overRough: 0.95, overRelief: 1.4 };

/** Material key for every mesh produced by `arena.forest-geometry`. */
export type ForestMaterialKey = "floor" | "stone" | "bark" | "deadwood" | "needles" | "fernLeaf" | "grass" | "fallen" | "water";

/** Material names matching `forest/materials.ts`, used for merged plot mesh names. */
export const FOREST_MATERIAL_NAMES: Readonly<Record<ForestMaterialKey, string>> = {
  floor: "forest-ground",
  stone: "forest-rock",
  bark: "forest-bark",
  deadwood: "forest-deadwood",
  needles: "forest-needles",
  fernLeaf: "forest-fern",
  grass: "forest-tuft",
  fallen: "forest-litter",
  water: "forest-water",
};

/** Default parameters for the forest sector in North-sector design metres. */
export const WOOD = {
  cells: { landmark: 104, middle: 52, inner: 56 },
  rise: { height: 2.25, over: 10, west: 0.62, east: 0.92, sill: 0.2, scarp: [0.45, 0.8] as [number, number] },
  knolls: [
    { at: [-9.4, -34.4] as [number, number], height: -0.42, spread: 2.5 },
    { at: [-7.5, -34.64] as [number, number], height: 0.34, spread: 1.1 },
    { at: [12.6, -35.6] as [number, number], height: 0.3, spread: 2.2 },
  ],
  brook: {
    path: [
      [-1.75, -44.05, 2.12], [-2.45, -43.2, 2.04], [-1.32, -41.15, 1.7], [-2.5, -39.0, 1.38], [-4.9, -38.85, 1.1],
      [-6.25, -36.85, 0.62], [-8.7, -36.75, 0.52], [-10.0, -34.7, 0.42], [-8.75, -32.48, 0.3], [-8.2, -31.52, 0.3],
    ] as [number, number, number][],
    width: 0.6,
    pool: 1.12,
    cut: 0.08,
    dell: [0.7, 3.2] as [number, number],
  },
  giant: { butt: [12.02, -34.19] as [number, number], top: [2.67, -39.59] as [number, number], girth: 0.44 },
  boulders: [
    { at: [1.25, -36.8] as [number, number], size: 1.7 },
    { at: [-6.6, -32.48] as [number, number], size: 1.1 },
    { at: [12.5, -30.31] as [number, number], size: 1.15 },
    { at: [-13.75, -36.7] as [number, number], size: 0.95 },
  ],
  crags: [
    { at: [13.75, -32.48] as [number, number], radius: 1.0, height: 1.7 },
    { at: [13.6, -36.45] as [number, number], radius: 0.74, height: 1.25 },
    { at: [8.9, -30.2] as [number, number], radius: 0.6, height: 0.7 },
  ],
  pines: {
    thick: 0.95,
    from: [1.4, 5] as [number, number],
    west: 0.8,
    girth: [0.27, 0.62] as [number, number],
    height: [10, 11] as [number, number],
    crown: [0.58, 0.72] as [number, number],
    reach: [1.2, 1.7] as [number, number],
    make: { boughs: [5, 7] as [number, number], ragged: 0.55, whorl: 0.42 },
  },
  saplings: [
    [0.25, -39.2, 2.6], [0.3, -43.0, 4.6], [-3.5, -41.4, 3.6], [3.9, -41.3, 5.2],
    [11.0, -36.6, 4.2], [15.2, -34.4, 3.4], [-11.4, -37.0, 4.8], [-15.2, -34.9, 3.8],
  ] as [number, number, number][],
  landmark: { ferns: 220, clumps: 28, stones: 60, tufts: 170, litter: 16, fireflies: 0, emptySpots: 50, shafts: 8 },
  middle: {
    ferns: 30, clumps: 5, stones: 9, tufts: 70, litter: 34, fireflies: 0,
    pines: [[3.75, -25.98, 3.7], [-12.5, -21.65, 4.6], [-7.5, -19.49, 5.2]] as [number, number, number][],
    rocks: [[-1.25, -23.82, 0.5], [-12.5, -17.32, 0.62]] as [number, number, number][],
    stump: { at: [-10.0, -17.32] as [number, number], girth: 0.3, height: 0.7 },
    log: { from: [-1.98, -24.96] as [number, number], to: [0.1, -23.76] as [number, number], girth: 0.17 },
  },
  inner: {
    ferns: 3, tufts: 10, litter: 30, stones: 2, fireflies: 0,
    creep: [3.3, 9] as [number, number],
    cushions: 3,
    stone: { skyline: [0.08, 0.5] as [number, number], land: [0.3, 0.32, 0.26] as [number, number, number] },
  },
  shade: { lift: 3.2, cover: 0.3, patch: 4.2, side: 40 },
  light: 0.05,
  wind: [0.12, 0, 0.06] as [number, number, number],
  water: { ...FOREST.water, mirror: 0.45 },
  colors: {
    ...FOREST.colors,
    duff: [0.15, 0.085, 0.042] as [number, number, number],
    straw: [0.46, 0.4, 0.15] as [number, number, number],
    scarp: [0.1, 0.088, 0.075] as [number, number, number],
  },
};

/** Configuration object type for the six-hex forest sector. */
export type WoodConfig = typeof WOOD;

/** Merges biome overrides onto a fresh copy of `WOOD` without mutating `biome`. */
export function resolveWood(biome: Readonly<Record<string, unknown>> | undefined): WoodConfig {
  return merge<WoodConfig>(structuredClone(WOOD), biome as Loose<WoodConfig> | undefined);
}

/** Plain-data paving alignment passed into `arena.forest-geometry` for inner moss cushion placement. */
export interface ForestPavingGrid {
  readonly origin?: readonly [number, number];
  readonly tile?: number;
}

/** Plain-data arguments for `arena.forest-geometry`. */
export interface ForestGeometryArgs extends SectorGeometryArgs {
  readonly paving?: ForestPavingGrid;
}

/** Minimal pine root-mound/duff footprint returned for load-time `buildForestTerrain`. */
export interface ForestPineRoot {
  readonly x: number;
  readonly z: number;
  readonly girth: number;
}

/** Per-hex local-frame shaft or firefly spawn spots computed inside `arena.forest-geometry`. */
export interface ForestHexSpots {
  readonly hex: string;
  readonly spots: readonly (readonly [number, number, number])[];
}

/** Result of `arena.forest-geometry`: baked meshes, pine root mounds, inner cushions, and atmospheric spots. */
export interface ForestGeometryResult {
  readonly meshes: readonly BakedMeshData<ForestMaterialKey>[];
  readonly pineRoots: readonly ForestPineRoot[];
  readonly cushions: readonly (readonly [number, number, number])[];
  readonly shafts: readonly ForestHexSpots[];
  readonly fireflies: readonly ForestHexSpots[];
}
