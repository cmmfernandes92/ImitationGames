import * as THREE from "three";
import { earthMaterial } from "../../../../../../stage/kit/land/earth.ts";
import { stillWaterMaterial } from "../../../../../../stage/kit/land/still-water.ts";
import { sway } from "../../../../../../stage/kit/land/sway.ts";
import { through } from "../../../../../../stage/kit/land/through.ts";
import { litterMaterial } from "../../../../../../stage/kit/nature/litter.ts";
import { leafSheen, type PondAtlas } from "../../../../../../stage/kit/nature/pond-atlas.ts";
import { earthDetail, rippleDetail } from "../../../../../../stage/kit/textures.ts";
import type { SectorFrame } from "../../../../board/recipes/sector-frame.ts";
import { GROUND, type MereConfig, type PondSurroundData } from "./recipes/config.ts";

/** Shader uniforms exposed on still-water materials for time-of-day updates. */
export interface StillWaterUniforms {
  uWaterTime: { value: number };
  uMirrored: { value: number };
  uAround: { value: THREE.Color };
  uSkyAll: { value: THREE.Color };
  uFront: { value: THREE.Color };
  uThrough: { value: THREE.Color };
  uSunWay: { value: THREE.Vector2 };
  uWater?: { value: THREE.Vector4 };
}

/** All per-instance textures, surround map, atlas, and materials for one pond sector. */
export interface PondMaterials {
  readonly turf: THREE.DataTexture;
  readonly rooty: THREE.DataTexture;
  readonly face: THREE.DataTexture;
  readonly barkGrain: THREE.DataTexture;
  readonly ripple: THREE.DataTexture;
  readonly ground: THREE.MeshStandardMaterial;
  readonly stone: THREE.MeshStandardMaterial;
  readonly bark: THREE.MeshStandardMaterial;
  readonly clock: { value: number };
  readonly atlas: PondAtlas;
  readonly leaf: THREE.MeshStandardMaterial;
  readonly pad: THREE.MeshStandardMaterial;
  readonly fallen: THREE.MeshStandardMaterial;
  readonly surroundMap: THREE.DataTexture;
  readonly water: THREE.MeshPhysicalMaterial;
  readonly still: THREE.MeshPhysicalMaterial;
}

/** Creates the per-instance procedural textures, reflection texture wrapper, and materials. */
export function makePondMaterials(
  O: MereConfig,
  F: SectorFrame,
  seed: number,
  alphaToCoverage: boolean,
  atlas: PondAtlas,
  surround: PondSurroundData,
): PondMaterials {
  const turf = earthDetail({ seed: seed + 1, grain: 1.25, pebbles: 0.35, pebbleCells: 52, cracks: 0.1, crackCells: 7 });
  const rooty = earthDetail({ seed: seed + 14, grain: 1.2, cracks: 0.6, crackCells: 5, squeeze: 0.3, strata: 0.5, bands: 5 });
  const face = earthDetail({ seed: seed + 4, grain: 1.25, cracks: 0.45, crackCells: 6, pebbles: 0.12, pebbleCells: 30 });
  const barkGrain = earthDetail({ seed: seed + 2, grain: 0.8, cracks: 0.6, crackCells: 5, squeeze: 3 });
  const ground = earthMaterial({ name: "pond-ground", top: turf, side: rooty, tile: [GROUND.tile, 2.0], relief: GROUND.relief, breakup: GROUND.breakup, rough: GROUND.rough, overRough: GROUND.overRough, overRelief: GROUND.overRelief });
  const stone = earthMaterial({ name: "pond-rock", top: face, tile: [1.4, 1.4], relief: 0.028, breakup: 0.8, rough: 0.86, overRough: 0.97, overRelief: 1.4 });
  const bark = earthMaterial({ name: "pond-bark", top: turf, side: barkGrain, tile: [1.2, 0.7], relief: 0.02, breakup: 0.75, overRough: 0.95, overRelief: 1.2 });
  const clock = { value: 0 };
  const leaf = through(sway(new THREE.MeshStandardMaterial({ name: "pond-leaf", map: atlas.texture, alphaTest: 0.4, alphaToCoverage, side: THREE.DoubleSide, roughness: leafSheen, metalness: 0, envMapIntensity: 0.6, vertexColors: true }), clock, { reach: 0.05, pace: 1.1 }), { amount: 0.75, tint: "#e6ee80", deep: O.light.deep });
  const pad = new THREE.MeshStandardMaterial({ name: "pond-lily", map: atlas.texture, alphaTest: 0.4, alphaToCoverage, side: THREE.DoubleSide, roughness: 0.5, metalness: 0, envMapIntensity: 0.5, vertexColors: true, emissiveMap: atlas.glow, emissive: new THREE.Color(O.glow.color), emissiveIntensity: 0 });
  const fallen = litterMaterial(atlas.texture, "pond-litter", { alphaToCoverage });
  const ripple = rippleDetail({ seed: seed + 3 });
  const surroundMap = new THREE.DataTexture(surround.data, surround.width, surround.height, THREE.RGBAFormat);
  surroundMap.name = "surround";
  surroundMap.magFilter = surroundMap.minFilter = THREE.LinearFilter;
  surroundMap.wrapS = surroundMap.wrapT = THREE.ClampToEdgeWrapping;
  surroundMap.needsUpdate = true;
  const mirrorOf = { map: surroundMap, box: surround.box, turn: F.turn, scale: F.k, top: surround.top, reach: O.mirror.reach, steps: O.mirror.steps, far: O.mirror.far, sheen: O.mirror.sheen };
  const water = stillWaterMaterial({ name: "pond-water", ripple, ...O.water, surround: mirrorOf });
  const still = stillWaterMaterial({ name: "pond-puddle", ripple, ...O.water, ...O.puddle, surround: mirrorOf });
  for (const m of [water, still]) (m.userData.uniforms as StillWaterUniforms).uMirrored.value = O.mirror.show;

  return { turf, rooty, face, barkGrain, ripple, ground, stone, bark, clock, atlas, leaf, pad, fallen, surroundMap, water, still };
}
