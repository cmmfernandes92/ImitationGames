import type { PaintOut, PaintPoint } from "../../../../../../../stage/kit/land/recipes/land.ts";
import { blend, clamp01, lerp, smooth, type makeNoise } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import type { FrameHex, SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { MawConfig } from "./config.ts";
import type { JungleLand } from "./land-types.ts";

/**
 * Pure vertex-painting rules and inner-hex Capitol stone mask shared by `arena.jungle-geometry` and load-time paving.
 */

type Noise = ReturnType<typeof makeNoise>;

/** Vertex-color painting helpers and vegetation lushness field for the jungle sector. */
export interface JunglePainters {
  lush(x: number, z: number, h?: FrameHex | null): number;
  paint(out: PaintOut, pt: Readonly<PaintPoint>): void;
  mossy(base: readonly [number, number, number], from: (y: number, up: number) => number, tone?: number): (out: PaintOut, pt: Readonly<PaintPoint>) => void;
}

/** Creates the pure vertex-color painters and lushness field for the jungle sector. */
export function makeJunglePainters({ O, N, F, land }: {
  readonly O: MawConfig;
  readonly N: Noise;
  readonly F: SectorFrame;
  readonly land: JungleLand;
}): JunglePainters {
  const C = O.colors;
  const { away, hexAt } = F;
  const { RIM, FOREIGN, OPEN } = F.edges;
  const creek = land.creek;

  const lush = (x: number, z: number, h: FrameHex | null = hexAt(x, z)): number => {
    const cover = h?.role === "landmark" ? lerp(0.7, 1.05, smooth(0.5, 5, land.depth(x, z))) : lerp(0.9, 0.5, smooth(0, 12, away(OPEN, x, z)));
    return clamp01((0.66 + 1.4 * N.fbm(x * 0.7, z * 0.7, 3) + 0.5 * N.fbm(x * 2.1 + 5, z * 2.1, 2)) * cover);
  };

  const paint = (out: PaintOut, { x, z, up }: Readonly<PaintPoint>): void => {
    const h = hexAt(x, z);
    const inJungle = h?.role === "landmark";
    const settled = smooth(0, 1.0, away(FOREIGN, x, z)) * (inJungle ? smooth(0, 0.35, away(RIM, x, z)) : 1);
    const n = N.fbm(x * 0.7, z * 0.7, 3);
    const fine = N.fbm(x * 2.8 + 3, z * 2.8, 2);
    const drift = smooth(-0.1, 0.4, N.fbm(x * 0.33 + 90, z * 0.33 - 20, 3));
    let wet = 0;
    let bank = 0;
    let damp = 0;
    if (inJungle) {
      const b = land.creekAt(x, z);
      const half = (creek.wide[b.i] as number) / 2;
      if (half > 0.02 && b.d < 9) {
        wet = smooth(half + 0.3, half - 0.1, b.d);
        bank = Math.exp(-(((b.d - half - 0.3) / 0.45) ** 2));
        damp = smooth(half + 1.8, half + 0.1, b.d);
      }
    } else if (h?.role === "middle") {
      const p = land.puddleAt(x, z);
      wet = smooth(0.05, 0.3, p);
      damp = Math.max(smooth(-0.1, 0.25, p), 0.8 * smooth(0.2, 0.55, N.fbm(x * 0.5 + 7, z * 0.5 + 31, 3)));
    }
    blend(out.base, C.humus, C.earth, clamp01(0.42 + 0.4 * n));
    blend(out.base, out.base, C.litter, 0.75 * drift * (1 - damp));
    blend(out.base, out.base, C.mud, 0.85 * damp);
    blend(out.base, out.base, inJungle ? C.bed : C.humus, wet);
    blend(out.base, out.base, C.dark, smooth(0.8, 0.5, up) * (1 - wet) * 0.8);
    blend(out.base, C.earth, out.base, settled);
    for (let i = 0; i < 3; i++) out.base[i] = (out.base[i] as number) * (1 + 0.25 * n * settled);
    blend(out.over, C.moss, C.mossLit, clamp01(0.5 + 0.9 * N.fbm(x * 0.45 + 8, z * 0.45, 2)));
    blend(out.over, out.over, C.mossDry, 0.5 * smooth(0.15, 0.5, N.fbm(x * 1.1 + 21, z * 1.1, 3)) * (1 - bank));
    out.mix = clamp01(lush(x, z, h) + 0.3 * fine + 0.7 * bank - (inJungle ? 0 : 0.5 * damp)) * (1 - wet) * settled * smooth(0.25, 0.55, up);
  };

  const mossy = (base: readonly [number, number, number], from: (y: number, up: number) => number, tone = 1) =>
    (out: PaintOut, { x, y, z, up }: Readonly<PaintPoint>): void => {
      const n = N.fbm(x * 1.5 + y, z * 1.5 - y, 2);
      for (let i = 0; i < 3; i++) out.base[i] = (base[i] as number) * tone * (1 + 0.3 * n);
      blend(out.over, C.moss, C.mossLit, clamp01(0.45 + 0.8 * N.fbm(x * 0.6 + 8, z * 0.6, 2)));
      out.mix = from(y, up) * (0.6 + 0.7 * n);
    };

  return { lush, paint, mossy };
}

/** Pure inner-hex moss-cushion and Capitol stone transition masks shared by recipe scatter and load-time paving. */
export function createJungleStoneMask(
  F: SectorFrame,
  O: MawConfig,
  N: Noise,
  cushions: readonly (readonly [number, number, number])[],
): { readonly cushion: (x: number, z: number) => number; readonly stoneAt: (x: number, z: number) => number } {
  const { away } = F;
  const { FOREIGN, STONE } = F.edges;
  const [creepSoil] = O.inner.creep;
  const cushion = (x: number, z: number): number => {
    let most = 0;
    for (const [cx, cz, across] of cushions) {
      most = Math.max(most, 1 - Math.hypot(x - cx, z - cz) / (across * (1 + 0.45 * N.fbm(x * 2.4 + 31, z * 2.4, 2))));
    }
    return Math.max(0, most);
  };
  const stoneAt = (x: number, z: number): number =>
    Math.max(
      Math.min(smooth(0.2, creepSoil, away(STONE, x, z) + 1.0 * N.fbm(x * 0.45 + 60, z * 0.45, 2)), 1 - 0.75 * smooth(0, 0.6, cushion(x, z))),
      smooth(1.1, 0.25, away(FOREIGN, x, z)),
    );
  return { cushion, stoneAt };
}
