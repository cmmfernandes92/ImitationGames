import type { FramePod, FramePointRef, FrameSpot } from "../../../../../board/recipes/sector-frame.ts";

/**
 * Shared types and default hydrology/heightfield parameters for the jungle sector land model.
 */

/** A Gaussian terrain mound or depression specification. */
export interface JungleRiseSpec {
  readonly at: readonly [number, number];
  readonly height: number;
  readonly spread: number;
}

/** A middle-hex puddle specification. */
export interface JunglePuddleSpec {
  readonly at: FramePointRef;
  readonly radius: number;
  readonly depth: number;
}

/** Configuration for the jungle heightfield, creek, rim bank, puddles, and micro-relief. */
export interface JungleLie {
  readonly rake: { readonly height: number; readonly over: number; readonly east: number; readonly west: number; readonly rough: number };
  readonly rises: readonly JungleRiseSpec[];
  readonly creek: {
    readonly path: readonly (readonly [FramePointRef, number])[];
    readonly nudge: number;
    readonly width: number;
    readonly pool: number;
    readonly spring: number;
    readonly cut: number;
    readonly dell: readonly [number, number];
    readonly deep: readonly [number, number];
    readonly keep: { readonly foreign: number; readonly rim: number; readonly open: number };
  };
  readonly rim: { readonly sill: number; readonly bank: readonly [number, number] };
  readonly puddles: readonly JunglePuddleSpec[];
  readonly heave: number;
  readonly micro: readonly [number, number];
}

/** Tree root-heave entry influencing nearby terrain height. */
export interface JungleHeave {
  readonly x: number;
  readonly z: number;
  readonly girth: number;
}

/** Sampled creek centreline, water surface, width, flow, froth, depth, and endpoints. */
export interface JungleCreekData {
  readonly count: number;
  readonly stride: number;
  readonly x: Float32Array;
  readonly z: Float32Array;
  readonly floor: Float32Array;
  readonly surf: Float32Array;
  readonly wide: Float32Array;
  readonly speed: Float32Array;
  readonly froth: Float32Array;
  readonly deep: Float32Array;
  readonly falls: readonly number[];
  readonly drops: readonly number[];
  readonly lip: number;
  readonly pool: { readonly x: number; readonly z: number; readonly radius: number; readonly level: number };
  readonly spring: { readonly x: number; readonly z: number; readonly level: number };
}

/** Resolved middle-hex puddle state with world-local coordinates and surface level. */
export interface JunglePuddleState {
  readonly at: FramePointRef;
  readonly radius: number;
  readonly depth: number;
  readonly x: number;
  readonly z: number;
  readonly level: number;
}

/** Landmark slot state with settled shelf elevation. */
export type JungleSlotState = FrameSpot & { level: number };

/** Landmark pod corner state with settled shelf elevation. */
export type JunglePodState = FramePod & { level: number };

/** Pure-maths jungle terrain, creek hydrology, puddles, and arena-rule checker. */
export interface JungleLand {
  height(x: number, z: number): number;
  standing(x: number, z: number): number;
  water(x: number, z: number): number;
  depth(x: number, z: number): number;
  lift(x: number, z: number): number;
  dry(x: number, z: number, gap?: number): boolean;
  creekAt(x: number, z: number): { d: number; i: number };
  readonly puddles: readonly JunglePuddleState[];
  puddleAt(x: number, z: number): number;
  readonly creek: JungleCreekData;
  readonly slots: readonly JungleSlotState[];
  readonly pods: readonly JunglePodState[];
  setHeave(list: readonly JungleHeave[]): void;
  check(): string[];
}

/** Default heightfield and hydrology parameters for the jungle sector. */
export const LIE: JungleLie = {
  rake: { height: 0.42, over: 9, east: 0.55, west: -0.25, rough: 0.12 },
  rises: [
    { at: [0.4, -42.7], height: 1.15, spread: 2.4 },
    { at: [13.0, -36.2], height: 1.2, spread: 2.5 },
    { at: [-13.9, -36.0], height: 0.95, spread: 2.3 },
    { at: [-14.6, -30.6], height: 0.6, spread: 1.6 },
    { at: [-9.9, -30.4], height: -0.34, spread: 2.1 },
  ],
  creek: {
    path: [
      ["E.T1", 0.82], ["E.T2", 0.82], ["E.U2", 0.56], ["A.Y5", 0.56], ["A.U0", 0.3], ["A.T0", 0.3],
      ["A.T5", 0.02], ["A.T4", 0.02], ["A.T3", -0.16], ["A.U3", -0.16], ["A.X3", -0.33], ["W.U1", -0.33],
      ["W.T1", -0.45], ["W.T0", -0.45], ["W.T5", -0.52], [[-10.45, -29.35], -0.52],
    ],
    nudge: 0.32,
    width: 0.62,
    pool: 1.12,
    spring: 0.62,
    cut: 0.09,
    dell: [0.65, 2.3],
    deep: [0.16, 0.42],
    keep: { foreign: 1.6, rim: 1.5, open: 1.6 },
  },
  rim: { sill: 0.22, bank: [0.45, 0.85] },
  puddles: [
    { at: "M.T2", radius: 0.8, depth: 0.05 },
    { at: "M.U4", radius: 0.55, depth: 0.04 },
    { at: "MW.T1", radius: 0.7, depth: 0.05 },
    { at: "M.T0", radius: 0.5, depth: 0.04 },
  ],
  heave: 0.42,
  micro: [0.03, 0.012],
};
