import type * as THREE from "three";
import { range, rng } from "../../rng.ts";
import { emptyFoliage, foliageGeometry, leafBlade, type RgbTuple, type TileRect } from "./foliage.ts";

/** Options for `heatherShape`. Lengths in metres. */
export interface HeatherOptions {
  /** Atlas tiles providing `heather` and `heatherB` (e.g. from `pondAtlas`). */
  readonly tiles: { readonly heather: TileRect; readonly heatherB: TileRect };
  readonly seed?: number;
  readonly sprigs?: number;
  /** Sprig height range `[min, max]`, metres. */
  readonly height?: readonly [number, number];
  /** Cushion radius, metres. */
  readonly spread?: number;
  /** Share of sprigs using the paler `heatherB` tile, 0–1. */
  readonly pale?: number;
  readonly tint?: RgbTuple;
}

/** Low flowering heather cushion rooted at the origin, with `position`, `normal`, `uv`, `color` and `aBend`. */
export function heatherShape({ tiles, seed = 1, sprigs = 18, height = [0.22, 0.4], spread = 0.3, pale = 0.3, tint = [1, 1, 1] }: HeatherOptions): THREE.BufferGeometry {
  const r = rng(seed * 739 + 5), out = emptyFoliage();
  for (let i = 0; i < sprigs; i++) {
    const a = i * 2.39996 + range(r, -0.4, 0.4), d = spread * Math.sqrt((i + 0.3) / sprigs);
    const long = range(r, height[0], height[1]) * (1 - 0.3 * (d / spread) ** 2), tone = range(r, 0.78, 1.15);
    const out0 = 0.25 + 0.75 * (d / spread);
    leafBlade(out, {
      at: [Math.cos(a) * d, -0.02, Math.sin(a) * d], turn: a + range(r, -0.5, 0.5),
      pitch: [1.5 - 0.55 * out0 * r(), 1.5 - 0.75 * out0], roll: range(r, -1.5, 1.5),
      length: long, width: long * range(r, 0.3, 0.4),
      tile: r() < pale ? tiles.heatherB : tiles.heather, cup: 0, segments: 2, columns: 1,
      tint: [tint[0] * tone, tint[1] * tone, tint[2] * tone], bend: [0, 0.5],
    });
  }
  return foliageGeometry(out);
}
