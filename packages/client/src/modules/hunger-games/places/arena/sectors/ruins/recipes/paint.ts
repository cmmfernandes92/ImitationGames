import type { PaintOut, PaintPoint } from "../../../../../../../stage/kit/land/recipes/land.ts";
import { blend, clamp01, lerp, smooth, type Noise } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import type { MasonryPaintPoint } from "../../../../../../../stage/kit/nature/recipes/masonry.ts";
import type { Random } from "../../../../../../../stage/kit/rng.ts";
import type { SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { RuinConfig } from "./config.ts";
import type { RuinsLand } from "./land-spec.ts";
import type { StoneworkStore } from "./structures.ts";

/**
 * Pure vertex-painting rules and inner-hex Capitol stone mask shared by `arena.ruins-geometry` and load-time paving.
 */

/** Creates the pure vertex painter for ruins ground and inner Capitol stone. */
export function createRuinsGroundPaint({
  O, frame, N, dustAt, isFlagged,
}: {
  readonly O: RuinConfig;
  readonly frame: SectorFrame;
  readonly N: Noise;
  readonly dustAt: (x: number, z: number) => number;
  readonly isFlagged: (x: number, z: number) => boolean;
}): (out: PaintOut, at: Readonly<PaintPoint>) => void {
  const C = O.colors;
  const { away, hexAt } = frame;
  const { FOREIGN, OPEN } = frame.edges;

  return (out: PaintOut, { x, z, up }: Readonly<PaintPoint>): void => {
    const h = hexAt(x, z);
    const inRuin = h?.role === "landmark";
    const settled = smooth(0.05, 1.3, away(FOREIGN, x, z));
    const n = N.fbm(x * 0.6, z * 0.6, 3);
    const fine = N.fbm(x * 2.7 + 3, z * 2.7, 2);
    const patch = N.fbm(x * 0.27 + 50, z * 0.27 - 20, 3);
    const dust = dustAt(x, z);
    const flag = isFlagged(x, z) ? 1 : 0;
    blend(out.base, C.earth, C.dust, clamp01(0.3 + 0.45 * n + 0.6 * dust));
    for (let i = 0; i < 3; i++) out.base[i] = (out.base[i] as number) * (1 + 0.25 * n);
    blend(out.over, C.turf, C.green, clamp01(0.18 + 0.75 * N.fbm(x * 0.4 + 9, z * 0.4 + 31, 2) + 0.3 * dust));
    for (let i = 0; i < 3; i++) out.over[i] = (out.over[i] as number) * (1 + 0.2 * fine);
    const thick = inRuin ? 0.68 : lerp(0.56, 0.4, smooth(2, 11, away(OPEN, x, z)));
    if (flag) blend(out.over, out.over, C.green, 0.3);
    out.mix = clamp01(thick + 0.85 * patch + 0.25 * fine - 0.35 * dust - 0.1 * flag) * settled * smooth(0.45, 0.78, up);
  };
}

/** Creates the pure vertex painter for weathered ruins limestone masonry and rubble stones. */
export function createRuinsStonePaint({
  O, land, N, store, r,
}: {
  readonly O: RuinConfig;
  readonly land: RuinsLand;
  readonly N: Noise;
  readonly store: StoneworkStore;
  readonly r: Random;
}): (out: PaintOut, at: Readonly<MasonryPaintPoint>) => void {
  const C = O.colors;
  const { height } = land;
  const { metaOf } = store;

  const sun = land.toSun;
  const run = Math.hypot(sun[0], sun[2]) || 1;
  const sunX = sun[0] / run;
  const sunZ = sun[2] / run;

  return (out: PaintOut, at: Readonly<MasonryPaintPoint>): void => {
    const { x, y, z, up, nx, nz, tone, edge, kind } = at;
    const B = at.block;
    const bm = B ? metaOf(B) : null;
    const upright = up < 0.6;
    const flag = kind === "flag";
    const trodden = flag || kind === "step";
    const hue = bm ? (bm.hue ??= r()) : 0.5;
    const sort = bm ? (bm.sort ??= r()) : 0.5;
    const above = upright ? y - height(x + nx * 0.35, z + nz * 0.35) : 9;
    const n = N.fbm(x * 0.55 + y * 0.4, z * 0.55 - y * 0.3, 2);
    const fine = N.fbm(x * 2.6 + y * 1.9, z * 2.6 - y * 1.4, 2);
    blend(out.base, C.stone, C.pale, clamp01(0.42 + 0.6 * tone + 0.45 * n));
    blend(out.base, out.base, C.warm, clamp01(0.75 * (0.25 + 0.9 * N.fbm(x * 0.3 + 40, z * 0.3 + y * 0.25, 2)) + 0.5 * (hue - 0.55)));
    blend(out.base, out.base, C.grey, clamp01(1.3 * (0.36 - hue)));
    if (sort > 0.9) blend(out.base, out.base, C.rust, 0.5);
    const damp = trodden ? 0 : smooth(0.95, 0, above);
    const shade = 0.5 - 0.5 * (nx * sunX + nz * sunZ);
    let lit = 1 + 0.14 * tone + 0.13 * fine;
    if (sort < 0.14) lit *= lerp(0.66, 0.9, sort / 0.14);
    let stain = 0;
    if (upright) {
      stain = 0.42 * smooth(0.0, 0.42, N.fbm(x * 4.3 + 7, z * 4.3 + y * 0.2, 2));
      if (bm?.ledge != null && bm.ledge - y > -0.06) stain = Math.max(stain, smooth(2.1, 0.0, bm.ledge - y) * clamp01(0.42 + 1.4 * N.fbm(x * 5.3 + 17, z * 5.3 + y * 0.12, 2)));
    }
    stain = Math.max(stain, 0.55 * smooth(0.45, 0, above));
    if (flag) {
      lit *= lerp(0.62, 0.94, sort) * (1 - 0.16 * smooth(-0.1, 0.4, N.fbm(x * 1.7 + 5, z * 1.7, 2)));
      blend(out.base, out.base, C.dust, 0.35 * clamp01(0.4 + 1.2 * N.fbm(x * 0.9 + 23, z * 0.9, 2)));
    } else if (kind === "step") {
      blend(out.base, out.base, C.pale, 0.3);
      lit *= 0.92;
    }
    blend(out.base, out.base, C.stain, 0.72 * stain);
    lit *= 1 - 0.2 * damp;
    if (edge) {
      blend(out.base, out.base, C.joint, 0.62);
      lit *= 0.82;
    }
    for (let i = 0; i < 3; i++) out.base[i] = (out.base[i] as number) * lit;
    const lichen = smooth(-0.05, 0.4, N.fbm(x * 1.15 + y * 0.8 + 11, z * 1.15 - y * 0.6, 3));
    blend(out.over, C.lichen, C.ochre, smooth(-0.05, 0.3, N.fbm(x * 0.5 + 77, z * 0.5 + y * 0.4, 2)));
    let mix = lichen * (0.2 + (trodden ? 0.3 : 0.5) * smooth(0.3, 0.9, up) + 0.32 * shade * (upright ? 1 : 0)) * (at.loose ? 1.25 : 1);
    let moss = damp * smooth(0.15, 0.7, 0.55 * shade + 0.5 * fine + 0.3) * (kind === "fallen" ? 0.8 : 1);
    if (!upright && !trodden) moss = Math.max(moss, 0.75 * smooth(0.1, 0.5, N.fbm(x * 0.8 + 3, z * 0.8 + 51, 2)) * smooth(0.2, 0.7, up));
    if (flag) moss = Math.max(moss, (edge ? 0.85 : 0.5) * smooth(0.0, 0.4, N.fbm(x * 1.4 + 9, z * 1.4 + 2, 2)));
    if (moss * 0.85 > mix) {
      blend(out.over, out.over, C.moss, clamp01(moss * 1.3));
      mix = moss * 0.85;
    }
    out.mix = mix * (edge && !flag ? 0.8 : 1);
  };
}

/** Pure Capitol-stone mask on the inner hex shared by recipe growth scatter and load-time paving. */
export function createRuinsStoneMask(frame: SectorFrame, O: RuinConfig, N: Noise): (x: number, z: number) => number {
  const { away } = frame;
  const { FOREIGN, STONE } = frame.edges;
  const [creepSoil] = O.growth.creep;
  return (x: number, z: number): number =>
    Math.max(
      smooth(0.1, creepSoil, away(STONE, x, z) + 1.3 * N.fbm(x * 0.45 + 60, z * 0.45, 2) + 0.35 * N.fbm(x * 1.7, z * 1.7 + 20, 2)),
      smooth(1.1, 0.25, away(FOREIGN, x, z)),
    );
}
