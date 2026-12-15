import { merge, type Loose } from "../../../../../../../stage/kit/recipes/layout-util.ts";
import type { PondTiles } from "../../../../../../../stage/kit/recipes/pond-atlas.ts";
import type { FramePointRef } from "../../../../../board/recipes/sector-frame.ts";
import type { BakedMeshData, SectorGeometryArgs } from "../../recipes/meshes.ts";
import { LIE } from "./land-spec.ts";

/**
 * Default biome configuration, material keys, and recipe I/O types for the pond sector.
 */

/** Deciduous tree species placed in the pond sector. */
export type TreeKind = "alder" | "birch" | "willow";

/** Explicit tree placement specification in the pond sector. */
export interface PondTreeSpec {
  readonly kind: TreeKind;
  readonly at: FramePointRef;
  readonly height?: number;
  readonly girth?: number;
  readonly crown?: number;
  readonly strands?: number;
  readonly lean?: readonly [number, number];
}

/** Ground material tiling and roughness constants shared with the Capitol stone transition. */
export const GROUND = { tile: 1.9, relief: 0.018, breakup: 0.85, tone: 0.9, rough: 0.93, overRough: 0.96, overRelief: 1.5 };

/** Material key for every mesh produced by `arena.pond-geometry`. */
export type PondMaterialKey = "ground" | "stone" | "bark" | "leaf" | "pad" | "fallen" | "water" | "still";

/** Material names matching `pond/materials.ts`, used for merged plot mesh names and audit logs. */
export const POND_MATERIAL_NAMES: Readonly<Record<PondMaterialKey, string>> = {
  ground: "pond-ground",
  stone: "pond-rock",
  bark: "pond-bark",
  leaf: "pond-leaf",
  pad: "pond-lily",
  fallen: "pond-litter",
  water: "pond-water",
  still: "pond-puddle",
};

/** Default parameters for the pond sector in North-sector design metres. */
export const MERE = {
  ...LIE,
  cells: { landmark: 100, middle: 52, inner: 56 },
  trees: [
    { kind: "willow", at: "A.U2", height: 9.6, girth: 0.42, crown: 4.6, strands: 230, lean: [0.06, 0.12] },
    { kind: "willow", at: "E.U1", height: 8.0, crown: 3.6 },
    { kind: "willow", at: "W.U2", height: 8.4, girth: 0.34, crown: 3.8 },
    { kind: "alder", at: "A.U1", height: 9.5, crown: 2.9 },
    { kind: "alder", at: [-9.7, -37.2], height: 8.6 },
    { kind: "alder", at: "E.U2", height: 9 },
    { kind: "birch", at: "E.U0", height: 8, crown: 1.5 },
    { kind: "birch", at: "W.U3", height: 7.6, crown: 1.4 },
    { kind: "birch", at: "A.U3", height: 9.8 },
    { kind: "birch", at: "A.U0", height: 8.8 },
    { kind: "birch", at: "W.U5", height: 9.4 },
    { kind: "birch", at: "E.U3", height: 8.8 },
    { kind: "birch", at: "MW.U2", height: 4.2, girth: 0.05, crown: 0.9 },
  ] as PondTreeSpec[],
  rimTrees: { inset: [1.0, 1.4, 1.8], room: 0.45, apart: 2.7, kinds: ["birch", "alder", "birch", "alder", "alder"] as TreeKind[], height: [6.2, 8.6] as [number, number], crown: [0.72, 0.95] as [number, number] },
  scrub: {
    inset: [0.7, 1.1, 1.5, 1.9, 2.3, 2.7], room: 0.25, apart: 1.15, size: [1.8, 3.9] as [number, number],
    make: { stems: 3, splay: 0.6, girth: 0.03, fork: 0.2, limbs: 4, twigs: 0, crown: { radius: 0.85, bunches: 2, leaves: 6, size: [0.42, 0.66] as [number, number], tile: "spray", wide: 0.95 }, weep: 0.15, flare: 0.3 },
  },
  boulders: [
    ["A.T4", 0.5], ["A.T5", 0.58], [[-0.05, -36.35], 0.42], [[-4.9, -34.0], 0.95], [[4.95, -34.1], 1.25], [[5.9, -33.4], 0.55], [[-1.4, -42.25], 0.85], [[1.35, -42.3], 1.05], [[2.6, -40.2], 0.6], [[-2.3, -39.85], 0.55],
    ["W.T3", 1.45], ["W.U0", 0.8], ["W.T4", 0.62], [[-9.5, -36.25], 1.0], [[-12.9, -28.9], 0.95], [[-13.0, -36.1], 0.8], [[-6.0, -33.3], 0.5],
    ["E.T5", 1.0], ["E.T0", 1.55], [[9.9, -36.05], 0.9], [[12.9, -28.9], 0.85], [[13.6, -35.9], 0.75], [[6.6, -33.2], 0.55], [[9.6, -31.2], 0.5],
    [[-5.4, -28.9], 0.62], ["MW.T0", 0.5], [[4.6, -29.6], 0.45],
  ] as [FramePointRef, number][],
  log: { butt: [-7.0, -37.72] as [number, number], top: [-4.95, -34.3] as [number, number], girth: 0.3, roots: 8 },
  smallLog: { from: [-13.5, -19.4] as [number, number], to: [-15.4, -19.75] as [number, number], girth: 0.13 },
  reeds: [
    ["W.T2", 1.25, 11], ["W.T3", 1.2, 7], [[-13.2, -35.7], 0.8, 5], [[-10.3, -35.6], 0.8, 4], [[-2.4, -40.0], 0.7, 4], [[2.5, -40.1], 0.7, 4],
    ["E.T1", 1.2, 10], ["E.T0", 1.2, 6], [[10.4, -35.7], 0.8, 5], [[13.8, -34.0], 0.7, 4], [[-14.6, -33.2], 0.7, 4], [[5.9, -37.4], 0.6, 3], [[-5.6, -37.9], 0.6, 3],
  ] as [FramePointRef, number, number][],
  lilies: {
    place: { radius: 0.82, pads: [8, 12] as [number, number], flowers: [1, 3] as [number, number] },
    rafts: [
      ["A.T0", 1.0, 11, 2], ["A.T3", 0.9, 9, 2], [[-1.6, -36.2], 0.7, 7, 1], [[1.9, -36.0], 0.8, 8, 2], [[5.6, -35.9], 1.0, 12, 3], [[-5.2, -37.4], 0.8, 8, 1],
      ["W.T0", 1.0, 12, 3], ["W.T5", 0.8, 8, 2], [[-12.4, -31.9], 0.7, 7, 1], ["E.T3", 0.9, 10, 2], ["E.T2", 1.0, 11, 3], [[10.1, -30.6], 0.7, 7, 1],
    ] as [FramePointRef, number, number, number][],
  },
  fish: [
    [[0, -41.1], [1.0, 0.5], 3], ["A.T0", [0.8, 0.7], 2], ["A.T3", [0.8, 0.7], 2], [[5.6, -35.8], [0.5, 0.9], 2],
    ["W.T0", [0.8, 0.8], 2], ["W.T1", [0.6, 0.6], 1], ["E.T2", [0.8, 0.7], 2], ["E.T3", [0.7, 0.7], 1],
  ] as [FramePointRef, [number, number], number][],
  landmark: { ferns: 90, heather: 150, tufts: 170, rushes: 70, stones: 60, bed: 110, cushions: 30, shrubs: 3, fireflies: 0 },
  slot: { ferns: [0, 2] as [number, number], heather: [0, 3] as [number, number], tufts: [3, 7] as [number, number], stones: [1, 3] as [number, number] },
  middle: { ferns: 16, heather: 95, tufts: 250, rushes: 26, stones: 12, cushions: 46, fireflies: 0, ring: 9, litter: 10 },
  inner: {
    ferns: 1, tufts: 10, litter: 9, stones: 3, creep: [1.5, 6.5] as [number, number], cushions: 3,
    films: [{ at: "I.U2" as FramePointRef, radius: 0.62 }, { at: "I.T1" as FramePointRef, radius: 0.45 }],
    stone: { skyline: [0.06, 0.42] as [number, number], land: [0.3, 0.34, 0.27] as [number, number, number] },
  },
  shafts: {
    spots: [[0.4, -37.2], [-1.2, -35.0], [2.8, -38.6], [-7.4, -36.2], [-12.4, -33.6], [7.2, -34.0], [10.6, -32.0], [-3.4, -38.6], [4.6, -36.4]] as [number, number][],
    length: 10, width: [0.7, 1.7] as [number, number], light: 0.03,
  },
  mist: { lift: 0.22, opacity: 0.05, count: 7, size: [1.3, 3.4] as [number, number], life: 12, hours: { morning: 2.4, day: 0.1, dusk: 1.7, night: 1.1 } },
  wind: [0.07, 0, 0.012] as [number, number, number],
  glow: { lily: 0.5, color: "#dfe6ff" },
  water: { shallow: "#8fbf9f", deep: "#1c6456", fall: 0.95, edge: 0.02, scale: 0.55, strength: 0.045, speed: 0.45, rough: 0.1, glint: 0.45, mirror: 1.0, body: 0.9, ruffle: [0.5, 0.76, 0.42] as [number, number, number] },
  puddle: { shallow: "#1d1610", deep: "#0c0906", fall: 7, edge: 0.012, strength: 0.03, rough: 0.05, body: 0.8, ruffle: [2, 3, 0] as [number, number, number] },
  mirror: { reach: 26, steps: 14, show: 0.86, size: 400, top: 16, far: [19, 31] as [number, number], sheen: 0.3 },
  light: { deep: 0.55, mirror: { shade: 0.38, front: 0.2, through: 0.2, sky: 1.35 } },
  views: { to: [[-3.3, -36.6], [3.4, -36.5], [-8.2, -31.0], [8.7, -32.9], [-11.2, -31.6], [11.3, -30.6]] as [number, number][], wide: 0.03, keep: 0.22 },
  colors: {
    earth: [0.09, 0.062, 0.036] as [number, number, number], mud: [0.05, 0.039, 0.025] as [number, number, number],
    gravel: [0.235, 0.21, 0.145] as [number, number, number], silt: [0.06, 0.07, 0.04] as [number, number, number],
    scarp: [0.1, 0.072, 0.045] as [number, number, number], litter: [0.2, 0.12, 0.04] as [number, number, number],
    moss: [0.034, 0.105, 0.014] as [number, number, number], mossLit: [0.115, 0.26, 0.03] as [number, number, number],
    mossDry: [0.17, 0.165, 0.04] as [number, number, number], grass: [0.1, 0.2, 0.035] as [number, number, number],
    algae: [0.06, 0.13, 0.035] as [number, number, number],
    rock: [0.21, 0.2, 0.185] as [number, number, number], rockDark: [0.085, 0.08, 0.075] as [number, number, number],
    lichen: [0.4, 0.4, 0.3] as [number, number, number],
    alder: [0.075, 0.058, 0.042] as [number, number, number], willow: [0.14, 0.105, 0.07] as [number, number, number],
    birch: [0.66, 0.64, 0.58] as [number, number, number], birchDark: [0.045, 0.04, 0.036] as [number, number, number],
    dead: [0.16, 0.12, 0.085] as [number, number, number],
    firefly: "#d8ff7a",
    far: {
      crown: [0.085, 0.16, 0.04] as [number, number, number], birch: [0.16, 0.23, 0.06] as [number, number, number],
      willow: [0.13, 0.2, 0.06] as [number, number, number], reed: [0.14, 0.19, 0.06] as [number, number, number],
      rock: [0.13, 0.13, 0.11] as [number, number, number], bank: [0.05, 0.1, 0.022] as [number, number, number],
      wood: [0.07, 0.055, 0.04] as [number, number, number], scrub: [0.07, 0.14, 0.035] as [number, number, number],
    },
  },
};

/** Resolved configuration shape for the pond sector. */
export type MereConfig = typeof MERE;

/** Merges biome overrides onto a fresh copy of `MERE` without mutating `biome`. */
export function resolveMere(biome: Readonly<Record<string, unknown>> | undefined): MereConfig {
  return merge<MereConfig>(structuredClone(MERE), biome as Loose<MereConfig> | undefined);
}

/** Plain-data paving alignment passed into `arena.pond-geometry` for inner moss cushion placement. */
export interface PondPavingGrid {
  readonly origin?: readonly [number, number];
  readonly tile?: number;
}

/** Plain-data arguments for `arena.pond-geometry`. */
export interface PondGeometryArgs extends SectorGeometryArgs {
  readonly tiles: PondTiles;
  readonly paving?: PondPavingGrid;
}

/** Baked RGBA surround reflection map returned by `arena.pond-geometry`. */
export interface PondSurroundData {
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly box: readonly [number, number, number, number];
  readonly top: number;
}

/** Plain-data swimming fish specification computed inside `arena.pond-geometry`. */
export interface PondSwimmerData {
  readonly hex: string | null;
  readonly at: readonly [number, number, number];
  readonly radius: readonly [number, number];
  readonly size: number;
  readonly tint: readonly [number, number, number];
}

/** Plain-data firefly spawn spots per hex computed inside `arena.pond-geometry`. */
export interface PondFireflyHexData {
  readonly hex: string;
  readonly spots: readonly (readonly [number, number, number])[];
}

/** Result of `arena.pond-geometry`: baked meshes, inner moss cushions, surround mirror bytes, swimmers, and firefly spots. */
export interface PondGeometryResult {
  readonly meshes: readonly BakedMeshData<PondMaterialKey>[];
  readonly cushions: readonly (readonly [number, number, number])[];
  readonly surround: PondSurroundData;
  readonly swimmers: readonly PondSwimmerData[];
  readonly fireflies: readonly PondFireflyHexData[];
}
