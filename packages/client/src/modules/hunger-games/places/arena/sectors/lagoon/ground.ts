import type * as THREE from "three";
import { blend, clamp01, smooth, type Noise } from "../../../../../../stage/kit/land/recipes/noise.ts";
import type { FrameHex, SectorFrame } from "../../../../board/recipes/sector-frame.ts";
import { makeCapitolStone, type CapitolStone } from "../../field/capitol-stone.ts";
import type { SectorEnv } from "../types.ts";
import { GROUND_LOOK, type CauldronConfig } from "./recipes/config.ts";
import { createInnerMasks } from "./recipes/masks.ts";
import type { LagoonHexLayers } from "./recipes/types.ts";

/**
 * Capitol stone paving builder for the sulphur lagoon's inner hex (built at load).
 */

/** Builds the inner-hex Capitol stone slab with salt and fissure creep. */
export function buildLagoonPaving(params: {
  readonly F: SectorFrame;
  readonly O: CauldronConfig;
  readonly N: Noise;
  readonly env: SectorEnv;
  readonly inner: FrameHex;
  readonly gravel: THREE.Texture;
  readonly parts: ReadonlyMap<string, LagoonHexLayers>;
}): CapitolStone {
  const { F, O, N, env, inner, gravel, parts } = params;
  const { S, away } = F;
  const { FOREIGN, STONE } = F.edges;
  const C = O.colors;
  const [, saltIn] = O.inner.creep;
  const { stoneAt, toCrack } = createInnerMasks(F, O, N);
  const paving = makeCapitolStone({
    centre: inner.c,
    size: S,
    cells: O.cells.inner,
    paving: env.paving,
    name: "lagoon-capitol-stone",
    stone: stoneAt,
    paint: (out, { x, z }) => {
      const n = N.fbm(x * 0.8, z * 0.8, 3);
      const patch = smooth(-0.25, 0.3, N.fbm(x * 0.9 - 4, z * 0.9 + 9, 3));
      blend(out.base, C.earth, C.crust, 0.55);
      for (let i = 0; i < 3; i++) out.base[i] = (out.base[i] as number) * (1 + 0.25 * n);
      blend(out.over, C.salt, C.sulphur, clamp01(0.85 * smooth(0.25, 0.75, patch) * smooth(-0.1, 0.5, N.fbm(x * 0.33 + 70, z * 0.33, 2)) + 0.6 * smooth(0.5, 0.1, toCrack(x, z))));
      out.mix = clamp01(0.55 + 0.6 * N.fbm(x * 2.6 + 7, z * 2.6, 3));
    },
    creep: (x, z) => Math.max(0.55 * smooth(saltIn, 0.5, away(STONE, x, z) + 1.5 * N.fbm(x * 0.4 + 11, z * 0.4, 2)), 0.8 * smooth(0.6, 0.12, toCrack(x, z))) * smooth(0.6, 1.8, away(FOREIGN, x, z)),
    ground: { top: gravel, ...GROUND_LOOK },
    growth: { width: 0.024, ragged: 2.4 },
    ...O.inner.stone,
  });
  parts.get(inner.key)!.ground.add(paving.mesh);
  return paving;
}
