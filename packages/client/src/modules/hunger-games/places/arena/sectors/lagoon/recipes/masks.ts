import { clamp01, smooth, type Noise } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import { merge, type Loose } from "../../../../../../../stage/kit/recipes/layout-util.ts";
import type { SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import { CAULDRON, type CauldronConfig } from "./config.ts";

/**
 * Pure field masks and config merge helpers shared by the lagoon geometry recipe and Capitol stone paving.
 */

/** Placed middle-hex vent entry used by both surface staining and prop placement. */
export interface SmallVent {
  readonly at: CauldronConfig["middle"]["vents"][number]["at"];
  readonly radius: number;
  readonly height: number;
  readonly steam: number;
  readonly p: readonly [number, number];
}

/** Merges biome overrides onto a fresh copy of `CAULDRON` without mutating `biome`. */
export function resolveCauldron(biome: Readonly<Record<string, unknown>> | undefined): CauldronConfig {
  return merge<CauldronConfig>(structuredClone(CAULDRON), biome as Loose<CauldronConfig> | undefined);
}

/** Creates the vent-and-fissure sulphur staining field for non-landmark hexes. */
export function createBreathed(
  smallVents: readonly SmallVent[],
  fissures: readonly (readonly [number, number][])[],
): (x: number, z: number) => number {
  return (x: number, z: number): number => {
    let most = 0;
    for (const v of smallVents) most = Math.max(most, smooth(v.radius * 2.6, v.radius * 0.9, Math.hypot(x - v.p[0], z - v.p[1])));
    for (const path of fissures) {
      for (let i = 0; i < path.length - 1; i++) {
        const [ax, az] = path[i] as [number, number];
        const [bx, bz] = path[i + 1] as [number, number];
        const vx = bx - ax;
        const vz = bz - az;
        const t = clamp01(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz));
        most = Math.max(most, 0.8 * smooth(0.55, 0.08, Math.hypot(x - ax - vx * t, z - az - vz * t)));
      }
    }
    return most;
  };
}

/** Pure Capitol-stone crust and inner-fissure distance masks shared by inner-hex props and paving. */
export function createInnerMasks(
  F: SectorFrame,
  O: CauldronConfig,
  N: Noise,
): { readonly stoneAt: (x: number, z: number) => number; readonly toCrack: (x: number, z: number) => number } {
  const { away } = F;
  const { FOREIGN, STONE } = F.edges;
  const [crustIn] = O.inner.creep;
  const cracksIn = O.inner.fissures;
  const toCrack = (x: number, z: number): number => {
    let best = Infinity;
    for (const path of cracksIn) {
      for (let i = 0; i < path.length - 1; i++) {
        const [ax, az] = path[i] as [number, number];
        const [bx, bz] = path[i + 1] as [number, number];
        const vx = bx - ax;
        const vz = bz - az;
        const t = clamp01(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz));
        best = Math.min(best, Math.hypot(x - ax - vx * t, z - az - vz * t));
      }
    }
    return best;
  };
  const bare = (x: number, z: number): number => smooth(1.1, 0.25, away(FOREIGN, x, z));
  const stoneAt = (x: number, z: number): number =>
    Math.max(smooth(0.05, crustIn, away(STONE, x, z) + 0.7 * N.fbm(x * 0.5 + 60, z * 0.5, 2) + 0.3 * N.fbm(x * 1.9, z * 1.9 + 20, 2)), bare(x, z));
  return { stoneAt, toCrack };
}
