import * as THREE from "three";
import { makeNoise } from "../../../../../../stage/kit/land/recipes/noise.ts";
import { assembleBakedMeshes, type SectorHexGroups } from "../baked-meshes.ts";
import type { Sector, SectorEnv, SectorLayers } from "../types.ts";
import { buildForestAtmosphere } from "./atmosphere.ts";
import { buildInnerPaving } from "./ground.ts";
import { buildForestMaterials } from "./materials.ts";
import { buildForestBrook } from "./recipes/brook.ts";
import { resolveWood, WOOD, type ForestMaterialKey, type WoodConfig } from "./recipes/config.ts";
import { forestGeometry } from "./recipes/geometry.ts";
import { buildForestFrame } from "./recipes/layout.ts";
import { buildForestTerrain, makeGiantPlan } from "./recipes/terrain.ts";

/**
 * Six-hex forest sector: old-growth pine landmark climbing to a rim scarp with a cascading brook, fallen giant,
 * unseen dappled shade canopy, wood's-edge middle hexes, and moss-creeping Capitol stone inner hex.
 * Static geometry is produced by `arena.forest-geometry` and assembled here at load.
 */

export { WOOD, type WoodConfig };

/** Builds the six-hex forest sector. */
export function makeForestSector(env: SectorEnv): Sector {
  const O = resolveWood(env.biome);
  const seed = env.seed;
  const N = makeNoise(seed);
  const alphaToCoverage = env.alphaToCoverage ?? true;

  const recipeHexes = env.hexes.map((h) => ({ key: h.key, role: h.role, centre: [h.centre[0], h.centre[1]] as const }));
  const layout = buildForestFrame({ size: env.size, axis: env.axis, hexes: recipeHexes });
  const brook = buildForestBrook(O, N);

  const baked = forestGeometry({
    size: env.size,
    axis: env.axis,
    seed,
    hexes: recipeHexes,
    ...(env.neighbours !== undefined && { neighbours: { cw: env.neighbours.cw, ccw: env.neighbours.ccw } }),
    biome: env.biome,
    paving: {
      ...(env.paving.origin !== undefined && { origin: [env.paving.origin[0], env.paving.origin[1]] as const }),
      ...(env.paving.tile !== undefined && { tile: env.paving.tile }),
    },
  });

  const { giant, alongGiant } = makeGiantPlan(O);
  const terrain = buildForestTerrain(O, N, layout, brook, { giant, pines: baked.pineRoots, alongGiant });

  const clock = { value: 0 };
  const materials = buildForestMaterials(O, seed, alphaToCoverage, clock);
  const materialMap: Readonly<Record<ForestMaterialKey, THREE.Material>> = {
    floor: materials.floor,
    stone: materials.stone,
    bark: materials.bark,
    deadwood: materials.deadwood,
    needles: materials.needles,
    fernLeaf: materials.fernLeaf,
    grass: materials.grass,
    fallen: materials.fallen,
    water: materials.water,
  };

  const group = new THREE.Group();
  group.name = "forest";
  group.rotation.y = -layout.turn;
  group.scale.setScalar(layout.k);

  const parts = new Map<string, SectorHexGroups>();
  for (const h of layout.hexes) {
    const g = new THREE.Group();
    g.name = `hex ${h.key} (${h.role})`;
    const layers: SectorHexGroups = {
      ground: new THREE.Group(),
      major: new THREE.Group(),
      minor: new THREE.Group(),
      fx: new THREE.Group(),
    };
    layers.ground.name = "ground";
    layers.major.name = "major";
    layers.minor.name = "minor";
    layers.fx.name = "fx";
    g.add(layers.ground, layers.major, layers.minor, layers.fx);
    group.add(g);
    parts.set(h.key, layers);
  }

  let paving!: ReturnType<typeof buildInnerPaving>;
  const assembled = assembleBakedMeshes({
    hexKeys: layout.hexes.map((h) => h.key),
    meshes: baked.meshes,
    materials: materialMap,
    parts,
    onBeforePlots: () => {
      paving = buildInnerPaving({ O, N, env, layout, terrain, materials, cushions: baked.cushions, parts });
    },
  });

  const atmosphere = buildForestAtmosphere({
    options: O,
    seed,
    group,
    parts,
    layout,
    brook,
    terrain,
    shafts: baked.shafts,
    fireflies: baked.fireflies,
  });

  return {
    name: "forest",
    group,
    heightAt(x, z) {
      const [lx, lz] = layout.toLocal(x, z);
      return layout.k * terrain.standing(lx, lz);
    },
    hexes: new Map([...parts].map(([key, layers]) => [key, { layers: layers as SectorLayers }])),
    setTaken(key, slots) {
      assembled.setTaken(key, slots.map((s) => (s === 0 ? 0 : ((s - 1 + layout.quarter + 6) % 6) + 1)));
    },
    setTime(hour, { toSun }) {
      atmosphere.setTime(hour, toSun, (skyEnv) => paving.setSky(skyEnv));
    },
    update({ dt }) {
      clock.value += dt;
      materials.waterUniforms.uWaterTime.value = clock.value;
      atmosphere.update(dt, clock.value);
    },
    dispose() {
      assembled.dispose();
      paving.dispose();
      atmosphere.dispose();
      materials.dispose();
    },
  };
}
