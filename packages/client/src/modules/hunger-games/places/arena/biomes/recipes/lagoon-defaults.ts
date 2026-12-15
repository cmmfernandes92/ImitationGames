import type { Rgb } from "../../../../../../stage/kit/land/recipes/noise.ts";

/** Default parameters for the single-hex sulphur lagoon biome (metres at circumradius 7.5). */
export const LAGOON = {
  cells: 112,
  level: -0.1,
  pool: { at: [0.3, -1.3] as readonly [number, number], radius: 3.9, stretch: [1.15, 0.9] as readonly [number, number], wobble: 0.2, depth: 1.25 },
  vents: [
    { at: [-3.5, -2.7] as readonly [number, number], height: 1.05, radius: 1.25, steam: 1 },
    { at: [3.9, 1.3] as readonly [number, number], height: 1.25, radius: 1.4, steam: 1 },
    { at: [1.9, -4.7] as readonly [number, number], height: 0.55, radius: 0.8, steam: 0.5 },
  ],
  outflow: {
    path: [[-2.4, 1.2], [-3.3, 2.6], [-4.4, 3.4], [-5.6, 3.9], [-6.8, 4.3]] as readonly (readonly [number, number])[],
    width: 0.75,
  },
  crags: [
    { at: [-4.5, 0.4] as readonly [number, number], radius: 1.55, height: 1.9, stones: 7 },
    { at: [-0.9, -5.1] as readonly [number, number], radius: 0.95, height: 1.0, stones: 4 },
    { at: [5.3, -2.7] as readonly [number, number], radius: 0.6, height: 0.6, stones: 3 },
  ],
  stones: 230,
  wind: [0.4, 0, -0.25] as readonly [number, number, number],
  glow: 0.55,
  water: {
    shallow: "#86e8c2", deep: "#005e68", froth: "#f3f2dc", fall: 1.9, clear: 0.5, cloud: 0.3,
    scale: 0.21, strength: 0.55, speed: 0.8, shoreFroth: 0.35, shoreWidth: 0.05, rough: 0.12, mirror: 0.45, glint: 0.7, glow: 0.06,
  },
  colors: {
    earth: [0.115, 0.078, 0.048] as Rgb,
    silt: [0.3, 0.5, 0.34] as Rgb,
    shelf: [0.62, 0.58, 0.36] as Rgb,
    crust: [0.72, 0.62, 0.43] as Rgb,
    sulphur: [0.78, 0.5, 0.02] as Rgb,
    rock: [0.2, 0.17, 0.135] as Rgb,
    glow: "#3ff2c0",
  },
};

export type LagoonBiomeOptions = typeof LAGOON;
