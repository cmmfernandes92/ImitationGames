import type * as THREE from "three";
import { earthMaterial } from "../../../../../../stage/kit/land/earth.ts";
import { sway, type SwayClock } from "../../../../../../stage/kit/land/sway.ts";
import { through } from "../../../../../../stage/kit/land/through.ts";
import { waterMaterial } from "../../../../../../stage/kit/land/water.ts";
import { sprayTexture } from "../../../../../../stage/kit/nature/conifer.ts";
import { frondTexture } from "../../../../../../stage/kit/nature/fern.ts";
import { litterMaterial, litterTexture } from "../../../../../../stage/kit/nature/litter.ts";
import { leafMaterial } from "../../../../../../stage/kit/nature/strip.ts";
import { tuftMaterial } from "../../../../../../stage/kit/nature/tuft.ts";
import { earthDetail, rippleDetail } from "../../../../../../stage/kit/textures.ts";
import { GROUND, type WoodConfig } from "./recipes/config.ts";

/** Shared earth, foliage, litter, and water materials plus their procedural detail textures for the forest sector. */

/** Collection of procedural materials and textures owned by a forest sector instance. */
export interface ForestMaterials {
  readonly litter: THREE.Texture;
  readonly floor: THREE.MeshStandardMaterial;
  readonly stone: THREE.MeshStandardMaterial;
  readonly bark: THREE.MeshStandardMaterial;
  readonly deadwood: THREE.MeshStandardMaterial;
  readonly needles: THREE.MeshStandardMaterial;
  readonly fernLeaf: THREE.MeshStandardMaterial;
  readonly grass: THREE.MeshStandardMaterial;
  readonly fallen: THREE.MeshStandardMaterial;
  readonly water: THREE.MeshPhysicalMaterial;
  readonly waterUniforms: { uWaterTime: { value: number } };
  dispose(): void;
}

/** Creates the forest sector's earth, foliage, litter, and water textures and materials. */
export function buildForestMaterials(
  O: WoodConfig,
  seed: number,
  alphaToCoverage: boolean,
  clock: SwayClock,
): ForestMaterials {
  const litter = earthDetail({ seed: seed + 1, grain: 1.3, pebbles: 0.25, pebbleCells: 70, cracks: 0.12, crackCells: 7 });
  const barkGrain = earthDetail({ seed: seed + 2, grain: 0.8, cracks: 1, crackCells: 5, squeeze: 4 });
  const lyingGrain = earthDetail({ seed: seed + 12, grain: 0.8, cracks: 1, crackCells: 5, squeeze: 0.25 });
  const face = earthDetail({ seed: seed + 4, grain: 1.2, cracks: 0.5, crackCells: 7 });
  const ledge = earthDetail({ seed: seed + 14, grain: 1.2, cracks: 0.3, crackCells: 4, strata: 1, bands: 6 });

  const floor = earthMaterial({ name: "forest-ground", top: litter, side: ledge, tile: [GROUND.tile, 2.2], relief: GROUND.relief, breakup: GROUND.breakup, overRough: GROUND.overRough, overRelief: GROUND.overRelief });
  const stone = earthMaterial({ name: "forest-rock", top: face, tile: [1.3, 1.3], relief: 0.03, breakup: 0.7, overRough: 0.95 });
  const bark = earthMaterial({ name: "forest-bark", top: litter, side: barkGrain, tile: [1.2, 0.9], relief: 0.035, breakup: 0.7, overRough: 0.95 });
  const deadwood = earthMaterial({ name: "forest-deadwood", top: lyingGrain, side: lyingGrain, tile: [1.1, 1.1], relief: 0.035, breakup: 0.7, overRough: 0.95 });

  const boughs = sprayTexture(seed);
  const frond = frondTexture(seed);
  const needlePic = litterTexture(seed);
  const needles = through(sway(leafMaterial("forest-needles", boughs, { cut: 0.38, alphaToCoverage }), clock, { reach: 0.07, pace: 0.9 }), { amount: 0.55, tint: "#c4dc6a" });
  const fernLeaf = through(sway(leafMaterial("forest-fern", frond, { alphaToCoverage }), clock, { reach: 0.03, pace: 1.5 }), { amount: 0.5 });
  const grass = sway(tuftMaterial("forest-tuft"), clock, { reach: 0.025, pace: 1.8 });
  const fallen = litterMaterial(needlePic, "forest-litter", { alphaToCoverage });
  const ripple = rippleDetail({ seed: seed + 3 });
  const water = waterMaterial({ name: "forest-water", ripple, ...O.water });
  const waterUniforms = water.userData.uniforms as { uWaterTime: { value: number } };

  return {
    litter, floor, stone, bark, deadwood, needles, fernLeaf, grass, fallen, water, waterUniforms,
    dispose() {
      for (const m of [floor, stone, bark, deadwood, water, needles, fernLeaf, grass, fallen]) m.dispose();
      for (const t of [litter, barkGrain, lyingGrain, face, ledge, ripple, boughs, frond, needlePic]) t.dispose();
    },
  };
}
