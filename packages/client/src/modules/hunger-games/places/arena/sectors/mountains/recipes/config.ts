import { merge, type Loose } from "../../../../../../../stage/kit/recipes/layout-util.ts";
import type { FramePointRef } from "../../../../../board/recipes/sector-frame.ts";
import { MOUNTAINS } from "../../../biomes/recipes/mountains-defaults.ts";
import type { BakedMeshData, SectorGeometryArgs } from "../../recipes/meshes.ts";
import type { MountainsLie } from "./types.ts";

/**
 * Default heightfield, snow, scree-spill, prop, atmospheric air, colour, material keys, and recipe I/O types for mountains.
 */

/** Material key for every mesh produced by `arena.mountains-geometry`. */
export type MountainsMaterialKey = "rock" | "plain" | "grass";

/** Material names matching `mountains/index.ts`, used for merged plot mesh names. */
export const MOUNTAINS_MATERIAL_NAMES: Readonly<Record<MountainsMaterialKey, string>> = {
  rock: "mountains-rock",
  plain: "mountains-foot",
  grass: "mountains-tuft",
};

/** Default heightfield parameters for the mountains sector. */
export const LIE: MountainsLie = {
  sun: { azimuth: 296, elevation: 27 },
  warp: 0.24,
  scree: 0.28,
  crease: [0.5, 0.12],
  beds: [2.2, 0.42],
  dip: { toward: 230, fall: 0.17, rolling: 0.55 },
  talus: [0.11, 0.045],
  facets: [[0.8, 0.24, 0.045], [0.33, 0.18, 0.018]],
  apron: { open: [1.0, 0.14], foreign: [0.5, 0.2] },
  wall: { steep: 8, ragged: 0.18, sill: 0.12 },
  ledge: { flat: 0.08, sides: [5, 7], long: [1.0, 1.3], reach: 1.45, ragged: 0.07, lip: 0.2, fill: 1.3, lean: 0.07 },
  perch: { flat: 0.36, sides: [5, 6], long: [1, 1.2], reach: 1.9, ragged: 0, lip: 0.5, fill: 1.5, lean: 0 },
  micro: [0.03, 0.012],
  peaks: [
    { name: "the horn", at: "A.U1", height: 12, planes: [[210, 1.9], [300, 2.3], [110, 2.0], [20, 3.2]] },
    { name: "the horn's shoulder", at: "A.U2", height: 9.0, planes: [[150, 1.7], [270, 2.0], [30, 3.2], [330, 3.0]] },
    { name: "the east horn", at: "A.U0", height: 6.8, planes: [[270, 2.0], [150, 2.0], [30, 3.0]] },
    { name: "the second summit", at: "A.X3", height: 8.8, planes: [[150, 2.1], [270, 2.0], [30, 2.6]] },
    { name: "the east tooth", at: "E.U1", height: 7.6, planes: [[210, 1.7], [330, 2.6], [90, 2.2]] },
    { name: "the corrie", at: "A.S0", height: 6.85, radius: 4.57, faces: 7, flat: 3.4 },
    { name: "the butte", at: "W.U4", height: 2.8, radius: 1.5, faces: 6, flat: 1.8 },
    { at: "A.U4", height: 2.6, radius: 1.8, faces: 5 },
    { at: "A.U5", height: 2.2, radius: 1.7, faces: 5 },
    { name: "the gate's fan", at: [0, -36.6], height: 2.4, radius: 4.2, faces: 9, scree: true },
    { name: "the tooth's scree", at: "E.T1", height: 3.5, radius: 6.6, faces: 9, scree: true },
  ],
  aretes: [
    { name: "the west ridge", path: [["A.X3", 7.6], ["W.U1", 6.4], ["W.U2", 4.8]], flanks: [0.85, 3.0], ends: [2.5, 1.6] },
    { name: "the west end", path: [["W.U2", 4.8], ["W.U3", 2.4]], flanks: [1.1, 3.0], ends: [2.5, 1.3] },
    { name: "the corrie's west arm", path: [["A.T2", 6.4], ["A.T3", 5.4], ["A.T4", 4.2]], flanks: [1.8, 1.8], ends: [2.4, 1.7] },
    { name: "the east ridge", path: [["A.U0", 6.4], ["A.Y5", 5.4], ["E.U2", 5.0]], flanks: [3.0, 1.1], ends: [2.5, 1.8] },
    { name: "the east bench", path: [["A.S6", 4.4], ["E.S3", 4.4]], flanks: [1.5, 1.5], ends: [1.5, 1.5], flat: 2.7 },
    { name: "the east end", path: [["E.U1", 7.0], ["E.U0", 2.6]], flanks: [3.0, 1.2], ends: [2.5, 1.3] },
  ],
  ledges: {},
};

/** Default parameters for the mountains sector in North-sector design metres. */
export const RANGE = {
  ...LIE,
  cells: { landmark: 140, middle: 70, inner: 56 },
  snow: { line: 5.2, band: [0.9, 1.5] as [number, number], turned: 3.0, shadow: 2.8, hollow: 2.4, gully: 2.6, ridge: 1.6, level: 1.6, patchy: 1.3, scoured: 2.6, least: 1.5 },
  spill: {
    reach: 4.6,
    fans: [
      { from: "A.S5" as FramePointRef, to: [0.8, -26.2] as FramePointRef, width: [1.3, 3.6] as [number, number] },
      { from: "W.S6" as FramePointRef, to: [-6.2, -25.2] as FramePointRef, width: [1.0, 2.4] as [number, number] },
      { from: "E.S4" as FramePointRef, to: [6.9, -27.3] as FramePointRef, width: [1.0, 2.2] as [number, number] },
    ],
  },
  crags: [
    { at: "M.T1" as FramePointRef, radius: 0.95, height: 1.1, stones: 7 },
    { at: "M.X0" as FramePointRef, radius: 1.1, height: 1.45, stones: 8 },
    { at: "M.T5" as FramePointRef, radius: 0.62, height: 0.55, stones: 4 },
    { at: "MW.T1" as FramePointRef, radius: 1.0, height: 1.2, stones: 7 },
    { at: "MW.U3" as FramePointRef, radius: 0.7, height: 0.8, stones: 5 },
    { at: "MW.T4" as FramePointRef, radius: 0.6, height: 0.5, stones: 3 },
    { at: "E.T5" as FramePointRef, radius: 1.0, height: 1.35, stones: 8 },
    { at: "E.U3" as FramePointRef, radius: 0.72, height: 0.9, stones: 5 },
    { at: "W.T5" as FramePointRef, radius: 0.9, height: 1.1, stones: 6 },
  ],
  boulders: [
    { at: "E.T4" as FramePointRef, size: 1.5 },
    { at: "E.U5" as FramePointRef, size: 1.0 },
    { at: "E.T0" as FramePointRef, size: 1.2 },
    { at: "W.U5" as FramePointRef, size: 1.05 },
    { at: "M.U1" as FramePointRef, size: 0.9 },
    { at: "MW.T2" as FramePointRef, size: 0.8 },
  ],
  landmark: { stones: 300, tufts: 24, ledge: { stones: [2, 5] as [number, number], tufts: [0, 2] as [number, number] } },
  middle: { stones: 190, tufts: 60 },
  inner: {
    stones: 3, pebbles: 16, tufts: 4,
    creep: [1.5, 6.5] as [number, number],
    stone: { skyline: [0.07, 0.46] as [number, number], land: [0.36, 0.33, 0.3] as [number, number, number] },
  },
  air: {
    spindrift: [
      { at: "A.U1" as FramePointRef, count: 110, size: 1.5 },
      { at: "A.X3" as FramePointRef, count: 50, size: 1.1 },
      { at: "E.U1" as FramePointRef, count: 44, size: 1.0 },
    ],
    cloud: [
      { at: "A.S0" as FramePointRef, lift: 1.2, spread: 1.6, count: 30 },
      { at: "A.S2" as FramePointRef, lift: 0.8, spread: 1.3, count: 26 },
      { at: "A.S1" as FramePointRef, lift: 0.9, spread: 1.2, count: 24 },
      { at: "A.S3" as FramePointRef, lift: 0.7, spread: 1.5, count: 24 },
      { at: "W.S2" as FramePointRef, lift: 0.8, spread: 1.6, count: 28 },
      { at: "W.S1" as FramePointRef, lift: 1.0, spread: 1.3, count: 20 },
      { at: "E.S2" as FramePointRef, lift: 0.7, spread: 1.5, count: 26 },
      { at: "E.S1" as FramePointRef, lift: 0.8, spread: 1.2, count: 18 },
    ],
    hours: { day: 0.9, dusk: 1.2, night: 0.5 },
  },
  wind: [0.9, 0.05, 0.15] as [number, number, number],
  colors: {
    ...MOUNTAINS.colors,
    high: [0.185, 0.17, 0.155] as [number, number, number],
    scree: [0.235, 0.21, 0.185] as [number, number, number],
    grit: [0.17, 0.135, 0.1] as [number, number, number],
    lichen: [0.19, 0.25, 0.2] as [number, number, number],
  },
};

/** Full configuration type for the mountains sector. */
export type RangeConfig = typeof RANGE;

/** Merges biome overrides onto a fresh copy of `RANGE` without mutating `biome`. */
export function resolveRange(biome: Readonly<Record<string, unknown>> | undefined): RangeConfig {
  return merge<RangeConfig>(structuredClone(RANGE), biome as Loose<RangeConfig> | undefined);
}

/** Shared surface material tiling and relief settings for mountains ground and inner stone. */
export const GROUND_LOOK = { tile: 2.3, relief: 0.032, breakup: -0.75, tone: 0.9, rough: 0.95 } as const;

/** Plain-data arguments for `arena.mountains-geometry`. */
export type MountainsGeometryArgs = SectorGeometryArgs;

/** Result of `arena.mountains-geometry`: every static mesh as typed arrays. */
export interface MountainsGeometryResult {
  readonly meshes: readonly BakedMeshData<MountainsMaterialKey>[];
}
