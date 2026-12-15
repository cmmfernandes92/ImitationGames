import type { Rgb } from "../../../../../../../stage/kit/land/recipes/noise.ts";

/** Design circumradius (metres) used by the single-hex forest biome layout. */
export const DESIGN = 7.5;

/** Default parameters for the single-hex forest biome (metres at circumradius 7.5). */
export const FOREST = {
  cells: 112,
  rise: { at: [2.2, -3.6] as readonly [number, number], height: 0.62, spread: 2.1 },
  clearing: { at: [0.3, 3.1] as readonly [number, number], spread: 2.2 },
  brook: {
    path: [
      [2.1, -4.2], [2.9, -3.1], [3.3, -2.0], [4.2, -1.0], [4.7, 0.2], [5.7, 1.0], [6.5, 1.9], [7.4, 2.5],
    ] as readonly (readonly [number, number])[],
    width: 0.62,
    falls: [0.14, 0.3, 0.46, 0.62, 0.8] as readonly number[],
    out: -0.06,
  },
  pines: [
    { at: [-4.3, -2.6] as readonly [number, number], height: 14, girth: 0.5 },
    { at: [-2.4, -5.0] as readonly [number, number], height: 12.5, girth: 0.36 },
    { at: [-0.6, -5.4] as readonly [number, number], height: 13.2, girth: 0.33 },
    { at: [4.2, -3.7] as readonly [number, number], height: 13, girth: 0.3 },
  ],
  boulders: [
    { at: [-4.4, 1.9] as readonly [number, number], size: 1.8 },
    { at: [3.9, 3.7] as readonly [number, number], size: 0.8 },
  ],
  ferns: 200,
  clumps: 22,
  stones: 70,
  tufts: 260,
  fireflies: 0,
  shade: { far: 30, radius: 10.5, cover: 0.44, patch: 4.2 },
  shafts: 8,
  light: 0.085,
  wind: [0.12, 0, 0.06] as readonly [number, number, number],
  water: {
    shallow: "#3f5a3c", deep: "#0a1b18", froth: "#eef2ea", fall: 9, edge: 0.03, clear: 0.55, cloud: 0,
    scale: 1.4, strength: 0.7, speed: 1.6, shoreFroth: 0, shoreWidth: 0.02, rough: 0.1, mirror: 0.15, glint: 0.18,
  },
  colors: {
    humus: [0.06, 0.04, 0.024] as Rgb,
    earth: [0.2, 0.135, 0.078] as Rgb,
    bed: [0.13, 0.115, 0.09] as Rgb,
    moss: [0.035, 0.09, 0.014] as Rgb,
    mossLit: [0.13, 0.2, 0.03] as Rgb,
    mossDry: [0.12, 0.1, 0.03] as Rgb,
    rock: [0.17, 0.155, 0.135] as Rgb,
    bark: [0.12, 0.08, 0.052] as Rgb,
    grassRoot: [0.03, 0.06, 0.015] as Rgb,
    grassTip: [0.2, 0.34, 0.07] as Rgb,
    firefly: "#d8ff6e",
  },
};

/** Configuration options for the single-hex forest biome. */
export type ForestBiomeOptions = typeof FOREST;
