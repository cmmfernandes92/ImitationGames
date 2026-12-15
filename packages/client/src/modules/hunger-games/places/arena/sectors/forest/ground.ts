import type { PaintOut, PaintPoint } from "../../../../../../stage/kit/land/recipes/land.ts";
import { smooth, type Noise } from "../../../../../../stage/kit/land/recipes/noise.ts";
import { makeCapitolStone, type CapitolStone } from "../../field/capitol-stone.ts";
import type { SectorHexGroups } from "../baked-meshes.ts";
import type { SectorEnv } from "../types.ts";
import type { ForestMaterials } from "./materials.ts";
import { DESIGN, GROUND, type WoodConfig } from "./recipes/config.ts";
import type { ForestFrame } from "./recipes/layout.ts";
import { createForestStoneMask, type ForestTerrain } from "./recipes/terrain.ts";

/** Moss-creeping Capitol stone inner hex for the forest sector. */

/** Builds the Capitol stone inner hex mesh from baked moss cushions. */
export function buildInnerPaving(params: {
  readonly O: WoodConfig;
  readonly N: Noise;
  readonly env: SectorEnv;
  readonly layout: ForestFrame;
  readonly terrain: ForestTerrain;
  readonly materials: ForestMaterials;
  readonly cushions: readonly (readonly [number, number, number])[];
  readonly parts: ReadonlyMap<string, SectorHexGroups>;
}): CapitolStone {
  const { O, N, env, layout, terrain, materials, cushions, parts } = params;
  const { inner, STONE, FOREIGN, away } = layout;
  const [, creepMoss] = O.inner.creep;
  const { cushion, stoneAt } = createForestStoneMask(layout, O, N, cushions);
  const floorPaint = (out: PaintOut, at: Readonly<PaintPoint>): void => {
    terrain.paint(out, at);
    out.mix = Math.max(out.mix, smooth(0, 0.5, cushion(at.x, at.z)));
  };
  const paving = makeCapitolStone({
    centre: inner.c,
    size: DESIGN,
    cells: O.cells.inner,
    paving: env.paving,
    name: "forest-capitol-stone",
    stone: stoneAt,
    paint: floorPaint,
    creep: (x, z) => smooth(creepMoss, 1.2, away(STONE, x, z)) * smooth(0.5, 1.6, away(FOREIGN, x, z)),
    ground: { top: materials.litter, ...GROUND },
    ...O.inner.stone,
  });
  parts.get(inner.key)!.ground.add(paving.mesh);
  return paving;
}
