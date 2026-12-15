import type { PaintOut, PaintPoint } from "../../../../../../../stage/kit/land/recipes/land.ts";
import { blend, clamp01, lerp, smooth, type makeNoise } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import type { FrameHex, SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { MereConfig, TreeKind } from "./config.ts";
import type { PondSample } from "./land-spec.ts";

/** Number of float fields stored per terrain vertex sample during ground painting. */
export const K = 8;

/** Vertex-color painting functions and vegetation density fields for pond terrain and props. */
export interface PondPainters {
  keep(s: PondSample, into: Float32Array, i: number): void;
  setSamples(samples: Float32Array | null): void;
  lush(x: number, z: number, h?: FrameHex | null): number;
  heath(x: number, z: number): number;
  paint(out: PaintOut, pt: Readonly<PaintPoint>): void;
  mossy(base: readonly [number, number, number], from: (y: number, up: number, x: number, z: number) => number, tone?: number): (out: PaintOut, pt: Readonly<PaintPoint>) => void;
  rockPaint(foot: number): (out: PaintOut, pt: Readonly<PaintPoint>) => void;
  cushionPaint(out: PaintOut, pt: Readonly<PaintPoint>): void;
  barkPaint(kind: TreeKind, foot: number): (out: PaintOut, pt: Readonly<PaintPoint>) => void;
  deadPaint(out: PaintOut, pt: Readonly<PaintPoint>): void;
}

/** Creates the vertex-color painters and lush/heath vegetation masks for the pond sector. */
export function makePondPainters(O: MereConfig, F: SectorFrame, N: ReturnType<typeof makeNoise>, W: number): PondPainters {
  const C = O.colors;
  const { away, hexAt } = F;
  const { RIM, FOREIGN, OPEN } = F.edges;

  let said: Float32Array | null = null;
  let at = 0;
  const f = { depth: -1, shore: -9, rise: 0, rock: 0, isle: 0, puddle: 0, wall: 0, deep: 0 };
  const keep = (s: PondSample, into: Float32Array, i: number): void => {
    into.set([s.depth, s.shore, s.rise, s.rock, s.isle, s.puddle, s.wall, s.deep], i * K);
  };
  const read = (i: number): void => {
    const arr = said as Float32Array;
    const o = i * K;
    f.depth = arr[o] as number; f.shore = arr[o + 1] as number; f.rise = arr[o + 2] as number; f.rock = arr[o + 3] as number;
    f.isle = arr[o + 4] as number; f.puddle = arr[o + 5] as number; f.wall = arr[o + 6] as number; f.deep = arr[o + 7] as number;
  };
  const unread = (): void => {
    f.depth = -1; f.shore = -9; f.rise = 0; f.rock = 0; f.isle = 0; f.puddle = 0; f.wall = 0; f.deep = 0;
  };
  const setSamples = (samples: Float32Array | null): void => {
    said = samples;
    at = 0;
  };

  const lush = (x: number, z: number, h: FrameHex | null = hexAt(x, z)): number => {
    const cover = h?.role === "landmark" ? 1.05 : h?.role === "middle" ? lerp(1.05, 0.8, smooth(0, 13, away(OPEN, x, z))) : 0.5;
    return clamp01((0.9 + 1.0 * N.fbm(x * 0.6, z * 0.6, 3) + 0.4 * N.fbm(x * 2.1 + 5, z * 2.1, 2)) * cover);
  };
  const heath = (x: number, z: number): number => smooth(0.05, 0.4, N.fbm(x * 0.35 + 40, z * 0.35 - 13, 3));

  const paint = (out: PaintOut, { x, z, up }: Readonly<PaintPoint>): void => {
    const h = hexAt(x, z);
    const inPond = h?.role === "landmark";
    if (said) read(at++);
    else unread();
    const settled = smooth(0, 1.0, away(FOREIGN, x, z)) * (inPond ? smooth(0, 0.3, away(RIM, x, z)) : 1);
    const n = N.fbm(x * 0.7, z * 0.7, 3);
    const fine = N.fbm(x * 2.8 + 3, z * 2.8, 2);
    const patch = smooth(-0.25, 0.3, N.fbm(x * 0.9 - 4, z * 0.9 + 9, 3));
    const depth = Math.max(0, f.depth);
    const under = smooth(0.0, 0.05, depth);
    const sunk = smooth(0.2, 1.0, depth);
    const edgeVal = inPond ? Math.exp(-Math.abs(f.shore + 0.12) / 0.3) : 0;
    const damp = Math.max(edgeVal, smooth(0, 0.5, f.puddle), inPond ? 0 : 0.6 * smooth(0.25, 0.6, N.fbm(x * 0.5 + 7, z * 0.5 + 31, 3)));
    blend(out.base, C.earth, C.mud, clamp01(damp));
    blend(out.base, out.base, C.litter, 0.4 * smooth(0.1, 0.5, N.fbm(x * 0.33 + 90, z * 0.33 - 20, 3)) * (1 - damp) * (inPond ? smooth(0.2, 0.8, f.rise) : 0));
    if (under > 0) {
      blend(out.over, C.gravel, C.silt, sunk);
      for (let i = 0; i < 3; i++) out.over[i] = (out.over[i] as number) * (0.82 + 0.5 * patch * (1 - sunk));
      blend(out.base, out.base, out.over, under);
    }
    if (f.puddle > 0) {
      blend(out.base, out.base, C.mud, smooth(0, 0.12, f.puddle));
      blend(out.base, out.base, C.gravel, 0.85 * smooth(0.1, 0.4, f.puddle));
    }
    const stony = Math.max(f.rock, 0);
    if (stony > 0) blend(out.base, out.base, C.rock, stony);
    blend(out.base, out.base, C.scarp, Math.max(f.wall, smooth(0.78, 0.5, up) * (1 - under) * (1 - stony)));
    blend(out.base, C.earth, out.base, settled);
    for (let i = 0; i < 3; i++) out.base[i] = (out.base[i] as number) * (1 + 0.28 * n * settled);
    blend(out.over, C.moss, C.mossLit, clamp01(0.5 + 0.9 * N.fbm(x * 0.45 + 8, z * 0.45, 2)));
    blend(out.over, out.over, C.mossDry, 0.45 * smooth(0.15, 0.5, N.fbm(x * 1.1 + 21, z * 1.1, 3)));
    if (!inPond || f.isle > 0) blend(out.over, out.over, C.grass, inPond ? 0.6 : 0.55 + 0.3 * patch);
    if (under > 0) blend(out.over, out.over, C.algae, under);
    const green = under > 0
      ? (0.24 + 0.56 * patch) * (1 - 0.4 * sunk) + 0.5 * stony
      : stony > 0
        ? lerp(lush(x, z, h), 0.2 + 0.85 * smooth(-0.1, 0.35, N.fbm(x * 1.3 + 50, z * 1.3, 3)), stony)
        : lush(x, z, h) - 0.75 * edgeVal * (1 - patch) - 1.2 * smooth(0.0, 0.2, f.puddle);
    out.mix = clamp01(green + 0.3 * fine) * settled * smooth(0.3, 0.6, up) * (1 - f.wall);
  };

  const mossy = (base: readonly [number, number, number], from: (y: number, up: number, x: number, z: number) => number, tone = 1) =>
    (out: PaintOut, { x, y, z, up }: Readonly<PaintPoint>): void => {
      const n = N.fbm(x * 1.5 + y, z * 1.5 - y, 2);
      for (let i = 0; i < 3; i++) out.base[i] = (base[i] as number) * tone * (1 + 0.3 * n);
      blend(out.over, C.moss, C.mossLit, clamp01(0.45 + 0.8 * N.fbm(x * 0.6 + 8, z * 0.6, 2)));
      out.mix = from(y, up, x, z) * (0.6 + 0.7 * n);
    };

  const rockPaint = (foot: number) => (out: PaintOut, { x, y, z, up }: Readonly<PaintPoint>): void => {
    const n = N.fbm(x * 1.5 + y, z * 1.5 - y, 2);
    const wet = smooth(W + 0.14, W - 0.02, y);
    blend(out.base, C.rock, C.lichen, 0.3 * smooth(0.1, 0.5, N.fbm(x * 2.3 + 17, z * 2.3 + y * 2, 2)));
    blend(out.base, out.base, C.rockDark, Math.max(0.85 * wet, 0.5 * smooth(0.2, -0.5, up)));
    for (let i = 0; i < 3; i++) out.base[i] = (out.base[i] as number) * (1 + 0.3 * n);
    blend(out.over, C.moss, C.mossLit, clamp01(0.5 + 0.8 * N.fbm(x * 0.6 + 8, z * 0.6, 2)));
    if (y < W) blend(out.over, out.over, C.algae, 0.8);
    out.mix = (y < W ? 0.45 : 0.18 + 0.9 * smooth(-0.15, 0.55, up) * smooth(-0.25, 0.3, N.fbm(x * 0.8 + 3, z * 0.8 + foot, 3))) * (0.65 + 0.6 * n);
  };

  const cushionPaint = (out: PaintOut, { x, y, z }: Readonly<PaintPoint>): void => {
    const n = N.fbm(x * 1.5 + y, z * 1.5 - y, 2);
    blend(out.base, C.moss, C.earth, 0.3);
    blend(out.over, C.moss, C.mossLit, clamp01(0.55 + 0.9 * N.fbm(x * 0.6 + 8, z * 0.6, 2)));
    blend(out.over, out.over, C.mossDry, 0.35 * smooth(0, 0.5, N.fbm(x * 1.1 + 21, z * 1.1, 3)));
    out.mix = 0.9 + 0.2 * n;
  };

  const barkPaint = (kind: TreeKind, foot: number) => (out: PaintOut, { x, y, z, up }: Readonly<PaintPoint>): void => {
    const n = N.fbm(x * 1.5 + y, z * 1.5 - y, 2);
    const up0 = y - foot;
    if (kind === "birch") {
      const mark = smooth(0.12, 0.3, N.fbm(x * 3.1 + 13, y * 2.6 + z * 3.1, 2)) * 0.9 + smooth(0.9, 0.2, up0) * 0.7;
      blend(out.base, C.birch, C.birchDark, clamp01(mark));
      for (let i = 0; i < 3; i++) out.base[i] = (out.base[i] as number) * (1 + 0.12 * n);
    } else {
      for (let i = 0; i < 3; i++) out.base[i] = (C[kind][i] as number) * (1 + 0.3 * n);
    }
    blend(out.over, C.moss, C.mossLit, clamp01(0.45 + 0.8 * N.fbm(x * 0.6 + 8, z * 0.6, 2)));
    out.mix = Math.max(smooth(kind === "birch" ? 0.5 : 1.8, 0.05, up0), kind === "birch" ? 0 : 0.42 * smooth(0.5, 0.9, up) * smooth(4.5, 1.5, up0)) * (0.6 + 0.7 * n);
  };

  const deadPaint = mossy(C.dead, (y, up) => smooth(W - 0.05, W + 0.2, y) * smooth(0.1, 0.75, up) + 0.25);

  return { keep, setSamples, lush, heath, paint, mossy, rockPaint, cushionPaint, barkPaint, deadPaint };
}

/** Pure inner-hex moss-cushion and Capitol stone transition masks shared by recipe scatter and load-time paving. */
export function createPondStoneMask(
  F: SectorFrame,
  O: MereConfig,
  N: ReturnType<typeof makeNoise>,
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
      Math.min(smooth(0.15, creepSoil, away(STONE, x, z) + 0.8 * N.fbm(x * 0.45 + 60, z * 0.45, 2)), 1 - 0.75 * smooth(0, 0.6, cushion(x, z))),
      smooth(1.1, 0.25, away(FOREIGN, x, z)),
    );
  return { cushion, stoneAt };
}
