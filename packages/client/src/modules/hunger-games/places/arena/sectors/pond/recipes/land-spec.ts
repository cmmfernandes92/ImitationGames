import type { FrameHex, FramePointRef } from "../../../../../board/recipes/sector-frame.ts";
import type { SlotIndex } from "../../../../../board/recipes/slots.ts";

/**
 * Pure-maths types, internal land records, and default hydrology parameters for the pond heightfield.
 */

/** Deep channel or basin depression specification. */
export interface PondDeepSpec {
  readonly at: FramePointRef;
  readonly to?: FramePointRef;
  readonly radius: number;
  readonly depth: number;
}

/** Per-slot terrain treatment descriptor. */
export interface PondPlaceWord {
  readonly rock?: number;
  readonly isle?: number;
  readonly wade?: number;
  readonly rise?: number;
}

/** Category assigned to a landmark hex slot. */
export type PondPlaceKind = "rock" | "isle" | "wade" | "dry";

/** Elevation control pin specification for the surrounding bank rise. */
export interface PondPinSpec {
  readonly at: FramePointRef;
  readonly rise: number;
  readonly radius?: number;
}

/** Middle-hex meadow puddle specification. */
export interface PondPuddleSpec {
  readonly at: FramePointRef;
  readonly radius: number;
  readonly depth: number;
}

/** Full configuration for the pond heightfield and hydrology. */
export interface PondLie {
  readonly level: number;
  readonly pool: {
    readonly rounds: readonly (readonly [FramePointRef, number])[];
    readonly blend: number;
    readonly wobble: readonly [number, number];
    readonly keep: { readonly open: number; readonly foreign: number; readonly rim: number; readonly dry: number };
    readonly shelf: number;
    readonly deep: number;
    readonly beach: readonly [number, number];
    readonly dip: number;
  };
  readonly deeps: readonly PondDeepSpec[];
  readonly places: Readonly<Record<string, PondPlaceWord>>;
  readonly rock: { readonly skirt: readonly [number, number]; readonly rough: number };
  readonly isle: { readonly fall: number };
  readonly rise: {
    readonly pins: readonly PondPinSpec[];
    readonly bank: { readonly west: number; readonly axis: number; readonly east: number; readonly inset: number; readonly every: number };
    readonly pool: number;
    readonly power: number;
    readonly ragged: readonly [number, number];
  };
  readonly wall: { readonly steep: number; readonly ragged: number; readonly sill: number };
  readonly puddles: readonly PondPuddleSpec[];
  readonly micro: readonly [number, number];
}

/** Single-point sample returned by the pond heightfield. */
export interface PondSample {
  y: number;
  level: number;
  depth: number;
  shore: number;
  rise: number;
  rock: number;
  isle: number;
  puddle: number;
  wall: number;
  deep: number;
}

/** Resolved landmark slot record used internally by the heightfield and checker. */
export interface LandSlot {
  readonly hex: FrameHex;
  readonly slot: SlotIndex;
  readonly x: number;
  readonly z: number;
  readonly word: PondPlaceWord;
  readonly kind: PondPlaceKind;
  rise: number;
  cut: number | undefined;
}

/** Resolved landmark pod record used internally by the rise field. */
export interface LandPod {
  readonly hex: FrameHex;
  readonly x: number;
  readonly z: number;
  rise: number;
}

/** Resolved pool round centre and radius. */
export interface LandRound {
  readonly x: number;
  readonly z: number;
  readonly r: number;
}

/** Resolved puddle geometry and water level. */
export interface LandPuddle {
  readonly at: FramePointRef;
  readonly radius: number;
  readonly depth: number;
  readonly x: number;
  readonly z: number;
  readonly level: number;
}

/** Reusable boundary-distance scratch record shared between rise and ground sampling. */
export interface NearLines {
  open: number;
  foreign: number;
  rim: number;
  slot: number;
  which: LandSlot | null;
}

/** Pure-maths pond heightfield, hydrology sampler, and arena-rule checker. */
export interface PondLand {
  readonly level: number;
  height(x: number, z: number): number;
  standing(x: number, z: number): number;
  sample(x: number, z: number): PondSample;
  shore(x: number, z: number): number;
  dry(x: number, z: number, gap?: number): boolean;
  check(): string[];
  readonly places: readonly { readonly hex: FrameHex; readonly slot: SlotIndex; readonly x: number; readonly z: number; readonly kind: PondPlaceKind; readonly rise: number; readonly name: string; readonly y: number }[];
  readonly deeps: readonly { readonly x: number; readonly z: number; readonly ax: number; readonly az: number; readonly bx: number; readonly bz: number; readonly radius: number; readonly depth: number }[];
  readonly rounds: readonly LandRound[];
  readonly puddles: readonly LandPuddle[];
  puddleAt(x: number, z: number): number;
}

/** Default heightfield and basin parameters for the pond sector. */
export const LIE: PondLie = {
  level: -0.04,
  pool: {
    rounds: [
      [[0, -38.6], 3.3], [[-3.6, -37.2], 2.5], [[3.6, -37.2], 2.5], [[0, -40.9], 1.9],
      [[-5.8, -35.6], 2.2], [[-8.6, -33.4], 2.8], [[-11.6, -33.2], 2.7], [[-8.0, -30.7], 2.0], [[-12.9, -34.5], 1.6],
      [[5.8, -35.6], 2.2], [[8.8, -33.6], 2.6], [[11.4, -33.4], 2.6], [[13.3, -32.6], 1.5], [[10.2, -30.9], 1.6],
    ],
    blend: 2.0,
    wobble: [0.4, 0.12],
    keep: { open: 1.15, foreign: 1.9, rim: 2.2, dry: 0.08 },
    shelf: 0.15,
    deep: 0.3,
    beach: [0.55, 0.5],
    dip: 2.6,
  },
  deeps: [
    { at: "A.T1", to: "A.T2", radius: 1.3, depth: 1.3 },
    { at: "A.T0", radius: 1.2, depth: 0.9 },
    { at: "A.T3", radius: 1.2, depth: 0.9 },
    { at: "A.T4", to: "A.T5", radius: 0.9, depth: 0.4 },
    { at: [5.0, -34.9], to: [6.3, -36.8], radius: 1.0, depth: 0.85 },
    { at: [-5.1, -34.6], to: [-5.9, -36.0], radius: 0.8, depth: 0.3 },
    { at: "W.T0", radius: 1.2, depth: 0.8 },
    { at: "W.T1", radius: 1.0, depth: 0.7 },
    { at: "W.T5", to: "W.T4", radius: 0.9, depth: 0.45 },
    { at: "E.T2", radius: 1.2, depth: 0.9 },
    { at: "E.T3", radius: 1.1, depth: 0.7 },
    { at: "E.T1", radius: 1.0, depth: 0.5 },
    { at: "E.T4", radius: 0.8, depth: 0.35 },
  ],
  places: {
    "A.S0": { rock: 0.24 }, "A.S4": { wade: 0.12 }, "A.S6": { wade: 0.2 }, "A.S1": { rise: 0.6 }, "A.S3": { rise: 0.55 }, "A.S2": { rise: 1.2 },
    "W.S0": { wade: 0.18 }, "W.S1": { rock: 0.16 }, "W.S6": { wade: 0.1 }, "W.S2": { rise: 0.7 }, "W.S3": { rise: 0.55 },
    "E.S0": { isle: 0.09 }, "E.S3": { wade: 0.2 }, "E.S1": { rise: 0.65 }, "E.S2": { rise: 0.75 },
  },
  rock: { skirt: [0.3, 0.75], rough: 0.02 },
  isle: { fall: 0.9 },
  rise: {
    pins: [
      { at: "A.U1", rise: 1.75, radius: 0.5 }, { at: "A.U2", rise: 1.85, radius: 0.5 },
      { at: "W.U2", rise: 1.3, radius: 0.4 }, { at: "E.U1", rise: 1.4, radius: 0.4 },
      { at: "W.U1", rise: 1.1, radius: 0.4 }, { at: "E.U2", rise: 1.2, radius: 0.4 },
    ],
    bank: { west: 1.2, axis: 1.7, east: 1.4, inset: 1.15, every: 1.5 },
    pool: 0.55,
    power: 2.5,
    ragged: [0.16, 0.06],
  },
  wall: { steep: 1.5, ragged: 0.15, sill: 0.12 },
  puddles: [
    { at: "M.T1", radius: 0.8, depth: 0.05 }, { at: "M.U3", radius: 0.55, depth: 0.045 }, { at: "M.T4", radius: 0.5, depth: 0.04 },
    { at: "MW.T1", radius: 0.8, depth: 0.05 }, { at: "MW.T5", radius: 0.5, depth: 0.04 },
  ],
  micro: [0.014, 0.006],
};
