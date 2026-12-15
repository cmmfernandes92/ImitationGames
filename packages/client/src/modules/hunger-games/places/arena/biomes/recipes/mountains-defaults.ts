import type { Rgb } from "../../../../../../stage/kit/land/recipes/noise.ts";

/** Default parameters for the single-hex mountains biome (metres at circumradius 7.5). */
export const MOUNTAINS = {
  cells: 140,
  peaks: [
    { at: [2.4, -3.3] as readonly [number, number], height: 4.9, radius: 3.4, faces: 6 },
    { at: [-1.6, -4.1] as readonly [number, number], height: 3.3, radius: 2.6, faces: 5 },
    { at: [0.3, -2.0] as readonly [number, number], height: 1.9, radius: 2.0, faces: 5 },
    { at: [-4.4, -2.3] as readonly [number, number], height: 2.1, radius: 1.9, faces: 5 },
    { at: [4.9, -0.7] as readonly [number, number], height: 1.3, radius: 1.4, faces: 5 },
  ],
  scree: 0.28,
  crease: 0.8,
  snowline: 1.5,
  shade: [0.9, 0.35] as readonly [number, number],
  crags: [
    { at: [-4.2, 2.0] as readonly [number, number], radius: 1.75, height: 1.8, stones: 10 },
    { at: [4.3, 2.5] as readonly [number, number], radius: 1.15, height: 1.1, stones: 7 },
    { at: [-1.7, 0.8] as readonly [number, number], radius: 0.7, height: 0.55, stones: 4 },
  ],
  stones: 260,
  tufts: 80,
  wind: [0.9, 0.05, 0.15] as readonly [number, number, number],
  colors: {
    earth: [0.125, 0.085, 0.052] as Rgb,
    rock: [0.215, 0.185, 0.155] as Rgb,
    snow: [0.82, 0.86, 0.93] as Rgb,
    straw: [0.6, 0.44, 0.16] as Rgb,
    root: [0.15, 0.1, 0.04] as Rgb,
  },
};

export type MountainsBiomeOptions = typeof MOUNTAINS;
