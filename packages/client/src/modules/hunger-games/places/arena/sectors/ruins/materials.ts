import type * as THREE from "three";
import { earthMaterial } from "../../../../../../stage/kit/land/earth.ts";
import { sway } from "../../../../../../stage/kit/land/sway.ts";
import { through } from "../../../../../../stage/kit/land/through.ts";
import { ivyMaterial, type IvyTexture } from "../../../../../../stage/kit/nature/ivy.ts";
import { tuftMaterial } from "../../../../../../stage/kit/nature/tuft.ts";
import { earthDetail } from "../../../../../../stage/kit/textures.ts";
import { GROUND_SURFACE } from "./recipes/config.ts";

/**
 * Detail textures and swaying materials for ruins stonework, ground, grass, and ivy.
 */

/** Owned textures, materials, ivy atlas, and sway clock for one ruins sector instance. */
export interface RuinsMaterials {
  readonly soil: THREE.Texture;
  readonly face: THREE.Texture;
  readonly ground: THREE.MeshStandardMaterial;
  readonly stone: THREE.MeshStandardMaterial;
  readonly clock: { value: number };
  readonly grass: THREE.MeshStandardMaterial;
  readonly sheet: IvyTexture;
  readonly leaf: THREE.MeshStandardMaterial;
}

/** Creates procedural detail maps and materials for one ruins sector. */
export function createRuinsMaterials({
  seed, alphaToCoverage, sheet,
}: {
  readonly seed: number;
  readonly alphaToCoverage: boolean;
  readonly sheet: IvyTexture;
}): RuinsMaterials {
  const soil = earthDetail({ seed: seed + 1, grain: 1.2, pebbles: 0.35, pebbleCells: 52, cracks: 0.22, crackCells: 8 });
  const face = earthDetail({ seed: seed + 2, grain: 1.35, cracks: 0.34, crackCells: 6, pebbles: -0.22, pebbleCells: 34 });
  const ground = earthMaterial({ name: "ruins-ground", top: soil, tile: [GROUND_SURFACE.tile, 2.1], relief: GROUND_SURFACE.relief, breakup: GROUND_SURFACE.breakup, rough: GROUND_SURFACE.rough, overRough: GROUND_SURFACE.overRough, overRelief: GROUND_SURFACE.overRelief });
  const stone = earthMaterial({ name: "ruins-stone", top: face, tile: [1.7, 1.7], relief: 0.022, breakup: 0.9, tone: 1.0, rough: 0.93, overRough: 0.98, overRelief: 0.8 });
  const clock = { value: 0 };
  const grass = sway(tuftMaterial("ruins-grass"), clock, { reach: 0.06, pace: 1.9 });
  const leaf = through(sway(ivyMaterial(sheet.texture, "ruins-ivy", { alphaToCoverage }), clock, { reach: 0.025, pace: 1.6 }), { amount: 0.55, tint: "#ffe08a" });

  return { soil, face, ground, stone, clock, grass, sheet, leaf };
}
