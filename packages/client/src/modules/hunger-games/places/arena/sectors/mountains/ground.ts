import type * as THREE from "three";
import { blend, clamp01, smooth, type Noise } from "../../../../../../stage/kit/land/recipes/noise.ts";
import type { FrameHex, SectorFrame } from "../../../../board/recipes/sector-frame.ts";
import { makeCapitolStone, type CapitolStone } from "../../field/capitol-stone.ts";
import type { SectorHexGroups } from "../baked-meshes.ts";
import type { SectorEnv } from "../types.ts";
import { GROUND_LOOK, type RangeConfig } from "./recipes/config.ts";
import { createMountainsStoneMask } from "./recipes/masks.ts";

/**
 * Inner-hex Capitol stone paving for the mountains sector.
 */

/** Builds the inner-hex Capitol stone slab with grit and lichen creep. */
export function buildMountainsPaving(params: {
  readonly F: SectorFrame;
  readonly O: RangeConfig;
  readonly N: Noise;
  readonly env: SectorEnv;
  readonly inner: FrameHex;
  readonly gravel: THREE.Texture;
  readonly parts: ReadonlyMap<string, SectorHexGroups>;
}): { readonly paving: CapitolStone } {
  const { F, O, N, env, inner, gravel, parts } = params;
  const { S, away } = F;
  const { FOREIGN, STONE } = F.edges;
  const C = O.colors;
  const [, lichenIn] = O.inner.creep;
  const stoneAt = createMountainsStoneMask(F, O, N);
  const paving = makeCapitolStone({
    centre: inner.c,
    size: S,
    cells: O.cells.inner,
    paving: env.paving,
    name: "mountains-capitol-stone",
    stone: stoneAt,
    paint: (out, { x, z }) => {
      const n = N.fbm(x * 0.8, z * 0.8, 3);
      blend(out.base, C.grit, C.scree, clamp01(0.3 + 0.5 * N.fbm(x * 1.3 + 40, z * 1.3, 2)));
      for (let i = 0; i < 3; i++) {
        out.base[i] = (out.base[i] as number) * (1 + 0.25 * n);
        out.over[i] = C.lichen[i] as number;
      }
      out.mix = 0;
    },
    creep: (x, z) => 0.62 * smooth(lichenIn, 0.8, away(STONE, x, z) + 1.6 * N.fbm(x * 0.4 + 11, z * 0.4, 2)) * smooth(0.6, 1.8, away(FOREIGN, x, z)),
    ground: { top: gravel, ...GROUND_LOOK, overRough: 0.95, overRelief: 0.9 },
    ...O.inner.stone,
  });
  parts.get(inner.key)!.ground.add(paving.mesh);
  return { paving };
}
