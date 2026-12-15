import type { FramePointRef } from "../../../../../board/recipes/sector-frame.ts";
import { LAGOON } from "../../../biomes/recipes/lagoon-defaults.ts";
import type { LagoonLie } from "./types.ts";

/**
 * Default heightfield, prop, steam, cascade, and colour parameters for the sulphur lagoon sector.
 */

/** Default heightfield and hydrology parameters for the sulphur lagoon sector. */
export const LIE: LagoonLie = {
  level: -0.03,
  step: 0.18,
  pool: {
    rounds: [
      [[-11.6, -33.6], 2.25], [[-9.0, -33.9], 2.2], [[-7.3, -35.1], 2.0], [[-8.7, -36.5], 1.0],
      [[-4.3, -36.3], 2.1, 1], [[-1.4, -36.75], 1.75, 1], [[1.4, -36.75], 1.75, 1], [[4.3, -36.3], 2.1, 1],
      [[7.0, -35.3], 1.9], [[9.6, -33.8], 2.1], [[11.1, -33.2], 1.9],
    ],
    blend: 2.2,
    wobble: [0.45, 0.13],
    keep: { open: 1.45, foreign: 1.7, rim: 1.5 },
    shelf: 0.2,
    deep: 0.5,
    beach: [0.45, 0.3],
    crust: 0.012,
  },
  throats: [
    { at: "A.T4", to: "A.T5", radius: 1.15, depth: 1.7, boil: 1 },
    { at: "W.T1", radius: 1.3, depth: 1.3, boil: 0.8 },
    { at: "W.T0", radius: 1.05, depth: 0.8 },
    { at: "W.T2", radius: 1.0, depth: 0.9 },
    { at: [-5.8, -35.6], radius: 1.0, depth: 0.9 },
    { at: [5.9, -36.3], radius: 0.9, depth: 0.8 },
    { at: "E.T2", radius: 1.2, depth: 1.2, boil: 0.7 },
    { at: "E.T3", radius: 0.9, depth: 0.7 },
  ],
  sinter: {
    shelves: {
      "W.S2": { step: 3, wet: 1 }, "W.S3": { step: 3 },
      "A.S0": { step: 4, wet: 1 }, "A.S1": { step: 7, wet: 1 }, "A.S2": { step: 8 }, "A.S3": { step: 8, wet: 1 },
      "E.S1": { step: 2 }, "E.S2": { step: 3, wet: 1 },
    },
    pins: [
      { at: [-1.2, -41.2], step: 9, radius: 0.9, wet: 1 },
      { at: [1.3, -41.2], step: 9, radius: 0.8, wet: 1 },
      { at: "A.T4", step: 0, radius: 0.5, wet: 1 },
      { at: "A.T5", step: 0, radius: 0.5, wet: 1 },
    ],
    bank: { west: 3, axis: 7, east: 2.5, inset: 0.75, every: 1.5 },
    lagoon: 0.55,
    power: 2.5,
    scallop: [0.4, 0.16],
    tread: { dish: 0.05, lip: 0.03, wide: 0.09, riser: 0.14 },
    foot: 0.35,
  },
  wall: { steep: 1.6, ragged: 0.12, sill: 0.1 },
  cones: [
    { name: "the great vent", at: [-1.2, -41.2], height: 3.6, radius: 1.4, foot: 1.4, lean: [0.2, 0.1], ribs: 11, swell: 0.5, steam: 1.4 },
    { name: "its shoulder", at: [1.3, -41.2], height: 2.3, radius: 1.25, foot: 1.4, lean: [-0.12, 0.08], ribs: 9, swell: 0.3, steam: 0.9 },
    { name: "the west vent", at: [-6.25, -36.81], height: 2.5, radius: 1.35, lean: [0.1, 0.12], ribs: 9, swell: 0.6, steam: 1 },
    { name: "the east vent", at: [5.05, -34.75], height: 1.7, radius: 1.2, lean: [-0.08, -0.05], ribs: 8, swell: 0.75, steam: 0.8 },
    { name: "the bank's vent", at: "W.U2", height: 0.8, radius: 0.8, lean: [0.05, 0.06], ribs: 7, steam: 0.45 },
    { name: "the shore's vent", at: "W.T5", height: 0.42, radius: 0.72, lean: [0, 0], ribs: 7, steam: 0.3 },
  ],
  springs: [
    { name: "the eye", at: "E.T1", radius: 1.2, step: 3, depth: 1.5 },
    { name: "the east spring", at: "E.T0", radius: 0.92, step: 2, depth: 1.0 },
    { name: "the far spring", at: [13.55, -36.5], radius: 0.55, step: 3, depth: 0.6 },
  ],
  micro: [0.028, 0.011],
};

/** Default parameters for the sulphur lagoon sector in North-sector design metres. */
export const CAULDRON = {
  ...LIE,
  cells: { landmark: 140, middle: 56, inner: 56 },
  crags: [
    { at: "W.T3" as FramePointRef, radius: 1.35, height: 3.3, stones: 8 },
    { at: "W.U3" as FramePointRef, radius: 0.8, height: 1.7, stones: 5 },
    { at: "W.T4" as FramePointRef, radius: 0.85, height: 1.25, stones: 4 },
    { at: "E.T5" as FramePointRef, radius: 0.95, height: 1.6, stones: 5 },
    { at: "E.U0" as FramePointRef, radius: 0.75, height: 1.3, stones: 4 },
    { at: "E.T4" as FramePointRef, radius: 0.55, height: 0.65, stones: 3 },
    { at: [-9.4, -33.5] as FramePointRef, radius: 0.6, height: 0.9, stones: 3 },
    { at: [9.4, -33.6] as FramePointRef, radius: 0.55, height: 0.75, stones: 3 },
    { at: [-2.0, -35.65] as FramePointRef, radius: 0.45, height: 0.5, stones: 3 },
    { at: "M.T5" as FramePointRef, radius: 0.5, height: 0.5, stones: 4 },
    { at: "MW.T3" as FramePointRef, radius: 0.62, height: 0.72, stones: 4 },
    { at: "MW.U2" as FramePointRef, radius: 0.5, height: 0.5, stones: 3 },
  ],
  landmark: { stones: 150, flakes: 130, slot: { stones: [1, 3] as [number, number], flakes: [1, 3] as [number, number] } },
  middle: {
    stones: 46,
    flakes: 70,
    vents: [
      { at: "M.T2" as FramePointRef, radius: 0.55, height: 0.42, steam: 0.32 },
      { at: "MW.T1" as FramePointRef, radius: 0.5, height: 0.36, steam: 0.26 },
      { at: "M.U0" as FramePointRef, radius: 0.4, height: 0.26, steam: 0.18 },
    ],
    fissures: [
      [[-2.2, -31.2], [-2.4, -29.6], [-1.7, -28.7]],
      [[-0.95, -27.6], [-1.9, -26.3], [-2.6, -25.0], [-2.2, -23.6], [-1.5, -22.6], [-1.2, -21.3], [-1.6, -20.2], [-1.4, -19.49]],
      [[-9.5, -25.2], [-9.9, -23.6], [-10.0, -22.25]],
      [[-9.6, -21.1], [-8.6, -20.3], [-8.4, -19.0], [-8.9, -18.0]],
      [[-6.6, -18.9], [-5.6, -18.3], [-4.69, -17.87]],
    ] as [number, number][][],
  },
  inner: {
    flakes: 7,
    pebbles: 12,
    creep: [0.55, 3.4] as [number, number],
    fissures: [
      [[-1.4, -19.49], [-1.1, -18.6], [-1.7, -17.6]],
      [[-4.69, -17.87], [-3.9, -17.2], [-2.9, -16.9]],
    ] as [number, number][][],
    stone: { skyline: [0.03, 0.26] as [number, number], land: [0.5, 0.5, 0.46] as [number, number, number] },
  },
  steam: {
    plume: { rise: [0.5, 0.8] as [number, number], life: [4.6, 0.7] as [number, number], size: [0.16, 0.8, 1.15] as [number, number, number], opacity: 0.26, count: 150 },
    haze: { lift: 0.25, opacity: 0.045, count: 8, size: [1.0, 2.8] as [number, number] },
    wisp: { opacity: 0.13, count: 26 },
    thread: { opacity: 0.12, count: 5, every: 3 },
    hours: { day: 1, dusk: 1.15, night: 0.85 },
  },
  falls: {
    share: [-0.4, 0] as [number, number],
    depth: 1.8,
    froth: 0.18,
    speed: 1.2,
    glow: 0.8,
    water: { shallow: "#62dccb", deep: "#067a8a", clear: 0.7, cloud: 0.2, rough: 0.18, mirror: 0.3, glint: 0.6 },
  },
  wind: [0.9, 0, 0.15] as [number, number, number],
  glow: 0.55,
  underlight: { strength: 0.9, every: 1.1, wrap: 0.35 },
  water: { ...LAGOON.water, shoreFroth: 0.3, shoreWidth: 0.028 },
  colors: {
    ...LAGOON.colors,
    rock: [0.06, 0.053, 0.048] as [number, number, number],
    sinter: [0.4, 0.31, 0.19] as [number, number, number],
    salt: [0.74, 0.7, 0.59] as [number, number, number],
    rust: [0.52, 0.2, 0.035] as [number, number, number],
    dark: [0.03, 0.025, 0.02] as [number, number, number],
  },
};

/** Full configuration type for the sulphur lagoon sector. */
export type CauldronConfig = typeof CAULDRON;

/** Shared surface material tiling and relief settings for lagoon ground and inner stone. */
export const GROUND_LOOK = { tile: 2.3, relief: 0.014, breakup: 0.8, tone: 0.9, rough: 0.95, overRough: 0.93, overRelief: 1.0 } as const;
