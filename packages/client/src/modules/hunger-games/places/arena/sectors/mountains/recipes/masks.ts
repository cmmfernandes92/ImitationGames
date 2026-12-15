import { clamp01, lerp, smooth, type Noise } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import type { SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { RangeConfig } from "./config.ts";

/**
 * Pure scree-spill and inner Capitol-stone masks shared by `arena.mountains-geometry` and load-time paving.
 */

/** Creates the scree apron and fan-spill intensity field below the landmark range. */
export function createSpill(F: SectorFrame, O: RangeConfig, N: Noise): (x: number, z: number) => number {
  const { away, point } = F;
  const { FOREIGN, OPEN } = F.edges;
  const fans = O.spill.fans.map((f) => ({ from: point(f.from), to: point(f.to), width: f.width }));
  return (x: number, z: number): number => {
    let most = 0.85 * smooth(O.spill.reach, 0.2, away(OPEN, x, z) + 2.0 * N.fbm(x * 0.3 + 7, z * 0.3, 2));
    for (const f of fans) {
      const vx = f.to[0] - f.from[0];
      const vz = f.to[1] - f.from[1];
      const t = ((x - f.from[0]) * vx + (z - f.from[1]) * vz) / (vx * vx + vz * vz);
      if (t < -0.15 || t > 1.15) continue;
      const off = Math.hypot(x - f.from[0] - vx * t, z - f.from[1] - vz * t);
      const wide = lerp(f.width[0], f.width[1], clamp01(t)) * (1 + 0.3 * N.fbm(x * 0.6 + 3, z * 0.6, 2));
      most = Math.max(most, smooth(wide, wide * 0.35, off) * smooth(1.15, 0.7, t) * smooth(-0.15, 0.1, t));
    }
    return clamp01(most) * smooth(0.2, 1.3, away(FOREIGN, x, z));
  };
}

/** Pure inner-hex Capitol-stone grit transition mask shared by recipe prop scatter and load-time paving. */
export function createMountainsStoneMask(F: SectorFrame, O: RangeConfig, N: Noise): (x: number, z: number) => number {
  const { away } = F;
  const { FOREIGN, STONE } = F.edges;
  const [gritIn] = O.inner.creep;
  return (x: number, z: number): number =>
    Math.max(
      smooth(0.1, gritIn, away(STONE, x, z) + 1.5 * N.fbm(x * 0.42 + 60, z * 0.42, 2) + 0.4 * N.fbm(x * 1.7, z * 1.7 + 20, 2)),
      smooth(1.1, 0.25, away(FOREIGN, x, z)),
    );
}
