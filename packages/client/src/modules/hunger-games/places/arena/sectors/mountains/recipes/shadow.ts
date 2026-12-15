import { clamp01, lerp } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import type { SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { MountainsLie } from "./types.ts";

/**
 * Lazy terrain height-grid and directional sun-ray shadow estimator for snow accumulation on the massif.
 */

/** Creates the sun direction vector and lazy height-grid shadow sampler for the landmark massif. */
export function makeMountainsShadow(params: {
  readonly frame: SectorFrame;
  readonly O: MountainsLie;
  readonly height: (x: number, z: number) => number;
}): {
  readonly toSun: readonly [number, number, number];
  shade(x: number, z: number, y?: number | null): number;
} {
  const { frame, O, height } = params;
  const { S } = frame;
  const rad = Math.PI / 180;
  const az = O.sun.azimuth * rad - frame.turn;
  const el = O.sun.elevation * rad;
  const toSun: [number, number, number] = [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
  const box = frame.role("landmark").reduce<[number, number, number, number]>(
    (b, h) => [Math.min(b[0], h.c[0] - S), Math.max(b[1], h.c[0] + S), Math.min(b[2], h.c[1] - S), Math.max(b[3], h.c[1] + S)],
    [Infinity, -Infinity, Infinity, -Infinity],
  );
  const STEP = 0.125;
  const nx = Math.ceil((box[1] - box[0]) / STEP) + 1;
  const nz = Math.ceil((box[3] - box[2]) / STEP) + 1;
  let grid: Float32Array | null = null;
  const gridAt = (x: number, z: number): number => {
    const fx = (x - box[0]) / STEP;
    const fz = (z - box[2]) / STEP;
    if (fx < 0 || fz < 0 || fx > nx - 1.001 || fz > nz - 1.001) return 0;
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    const a = j * nx + i;
    const g = grid as Float32Array;
    return lerp(lerp(g[a] as number, g[a + 1] as number, tx), lerp(g[a + nx] as number, g[a + nx + 1] as number, tx), tz);
  };
  const shade = (x: number, z: number, y: number | null = null): number => {
    if (!grid) {
      grid = new Float32Array(nx * nz);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) grid[j * nx + i] = height(box[0] + i * STEP, box[2] + j * STEP);
    }
    const from = (y ?? gridAt(x, z)) + 0.06;
    const run = Math.hypot(toSun[0], toSun[2]);
    const ux = toSun[0] / run;
    const uz = toSun[2] / run;
    const climb = toSun[1] / run;
    let most = 0;
    for (let t = 0.3; t < 18; t += 0.3) most = Math.max(most, (gridAt(x + ux * t, z + uz * t) - from - climb * t) / (0.25 + 0.05 * t));
    return clamp01(most);
  };
  return { toSun, shade };
}
