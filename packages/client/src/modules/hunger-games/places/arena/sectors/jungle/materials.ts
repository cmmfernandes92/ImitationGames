import * as THREE from "three";
import { earthMaterial } from "../../../../../../stage/kit/land/earth.ts";
import { sway } from "../../../../../../stage/kit/land/sway.ts";
import { through } from "../../../../../../stage/kit/land/through.ts";
import { waterMaterial } from "../../../../../../stage/kit/land/water.ts";
import { leafGloss, type JungleAtlas } from "../../../../../../stage/kit/nature/jungle-atlas.ts";
import { litterMaterial } from "../../../../../../stage/kit/nature/litter.ts";
import { earthDetail, rippleDetail } from "../../../../../../stage/kit/textures.ts";
import { GROUND, type MawConfig } from "./recipes/config.ts";

/**
 * Procedural detail textures and Three.js materials for the jungle sector.
 */

/** All per-sector materials, textures, and shader clocks. */
export interface JungleMaterials {
  readonly clock: { value: number };
  readonly atlas: JungleAtlas;
  readonly litterGrain: THREE.Texture;
  readonly floor: THREE.MeshStandardMaterial;
  readonly stone: THREE.MeshStandardMaterial;
  readonly bark: THREE.MeshStandardMaterial;
  readonly leaf: THREE.MeshStandardMaterial;
  readonly lantern: THREE.MeshStandardMaterial;
  readonly fallen: THREE.MeshStandardMaterial;
  readonly water: THREE.MeshPhysicalMaterial;
  readonly still: THREE.MeshPhysicalMaterial;
  readonly glowMat: THREE.MeshBasicMaterial;
  readonly waterUniforms: { uWaterTime: { value: number } };
  readonly stillUniforms: { uWaterTime: { value: number } };
  dispose(extraMaterials: readonly THREE.Material[], extraTextures: readonly THREE.Texture[]): void;
}

/** Inputs required to create jungle materials. */
export interface JungleMaterialsInput {
  readonly O: MawConfig;
  readonly seed: number;
  readonly alphaToCoverage: boolean;
  readonly atlas: JungleAtlas;
}

/** Creates the jungle sector's textures and materials using the pre-built foliage atlas. */
export function makeJungleMaterials({ O, seed, alphaToCoverage, atlas }: JungleMaterialsInput): JungleMaterials {
  const litterGrain = earthDetail({ seed: seed + 1, grain: 1.3, pebbles: 0.3, pebbleCells: 46, cracks: 0.1, crackCells: 7 });
  const barkGrain = earthDetail({ seed: seed + 2, grain: 0.8, cracks: 0.6, crackCells: 5, squeeze: 3 });
  const face = earthDetail({ seed: seed + 4, grain: 1.2, cracks: 0.5, crackCells: 7 });
  const rooty = earthDetail({ seed: seed + 14, grain: 1.2, cracks: 0.6, crackCells: 5, squeeze: 0.3, strata: 0.5, bands: 5 });
  const floor = earthMaterial({ name: "jungle-ground", top: litterGrain, side: rooty, tile: [GROUND.tile, 2.0], relief: GROUND.relief, breakup: GROUND.breakup, rough: GROUND.rough, overRough: GROUND.overRough, overRelief: GROUND.overRelief });
  const stone = earthMaterial({ name: "jungle-rock", top: face, tile: [1.3, 1.3], relief: 0.03, breakup: 0.75, overRough: 0.95, overRelief: 1.2 });
  const bark = earthMaterial({ name: "jungle-bark", top: litterGrain, side: barkGrain, tile: [1.2, 0.8], relief: 0.025, breakup: 0.8, overRough: 0.95, overRelief: 1.2 });
  const clock = { value: 0 };
  const leaf = through(sway(new THREE.MeshStandardMaterial({ name: "jungle-leaf", map: atlas.texture, alphaTest: 0.42, alphaToCoverage, side: THREE.DoubleSide, roughness: leafGloss, metalness: 0, vertexColors: true }), clock, { reach: 0.05, pace: 1.1 }), { amount: 0.5, tint: "#dcea70" });
  const lantern = through(sway(new THREE.MeshStandardMaterial({ name: "jungle-pitcher", map: atlas.texture, alphaTest: 0.42, alphaToCoverage, side: THREE.DoubleSide, roughness: leafGloss - 0.14, metalness: 0, vertexColors: true, emissiveMap: atlas.glow, emissive: 0xffffff, emissiveIntensity: 0 }), clock, { reach: 0.05, pace: 1.1 }), { amount: 0.7, tint: "#ffd27a" });
  {
    const before = lantern.onBeforeCompile;
    const key = lantern.customProgramCacheKey();
    lantern.onBeforeCompile = (shader, renderer) => {
      before.call(lantern, shader, renderer);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float aGlow; varying float vGlow;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGlow = aGlow;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vGlow;")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vGlow;");
    };
    lantern.customProgramCacheKey = () => `${key}|own-light`;
  }
  const fallen = litterMaterial(atlas.texture, "jungle-litter", { alphaToCoverage });
  const ripple = rippleDetail({ seed: seed + 3 });
  const water = waterMaterial({ name: "jungle-water", ripple, ...O.water });
  const still = waterMaterial({ name: "jungle-puddle", ripple, ...O.water, ...O.puddle });
  const glowMat = new THREE.MeshBasicMaterial({ name: "jungle-throat", color: 0x000000, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const waterUniforms = water.userData.uniforms as { uWaterTime: { value: number } };
  const stillUniforms = still.userData.uniforms as { uWaterTime: { value: number } };

  return {
    clock,
    atlas,
    litterGrain,
    floor,
    stone,
    bark,
    leaf,
    lantern,
    fallen,
    water,
    still,
    glowMat,
    waterUniforms,
    stillUniforms,
    dispose(extraMaterials, extraTextures) {
      for (const m of [floor, stone, bark, water, still, leaf, lantern, fallen, ...extraMaterials, glowMat]) m.dispose();
      for (const t of [litterGrain, barkGrain, face, rooty, ripple, ...extraTextures]) t.dispose();
    },
  };
}
