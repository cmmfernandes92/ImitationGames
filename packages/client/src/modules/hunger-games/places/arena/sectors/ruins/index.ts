import * as THREE from "three";
import { blend, makeNoise, smooth } from "../../../../../../stage/kit/land/recipes/noise.ts";
import { ivyTexture } from "../../../../../../stage/kit/nature/ivy.ts";
import { sectorFrame, type FrameHex } from "../../../../board/recipes/sector-frame.ts";
import { CLEAR } from "../../../../board/recipes/slots.ts";
import { makeCapitolStone } from "../../field/capitol-stone.ts";
import { assembleBakedMeshes, type SectorHexGroups } from "../baked-meshes.ts";
import type { Sector, SectorEnv, SectorLayers } from "../types.ts";
import { buildRuinsAir } from "./air.ts";
import { createRuinsMaterials } from "./materials.ts";
import { GROUND_SURFACE, resolveRuin, RUIN, type RuinsMaterialKey } from "./recipes/config.ts";
import { createInnerFootprintSampler } from "./recipes/footprint.ts";
import { ruinsGeometry } from "./recipes/geometry.ts";
import type { RuinsLie } from "./recipes/land-spec.ts";
import { makeRuinsLand } from "./recipes/land.ts";
import { createRuinsGroundPaint, createRuinsStoneMask } from "./recipes/paint.ts";

/**
 * Six-hex ruins sector: terraced limestone sanctuary with arches, tower, stoa, curtain wall, flagged ways,
 * tumbled blocks, ivy and red creeper, dry golden grass, sun shafts, warm haze, and night glow-worms.
 * Static geometry is produced by `arena.ruins-geometry` and assembled here at load.
 */

export { RUIN };

/** Builds the six-hex ruins sector. */
export function makeRuinsSector(env: SectorEnv): Sector {
  const O = resolveRuin(env.biome);
  const C = O.colors;
  const seed = env.seed;
  const N = makeNoise(seed);
  const F = sectorFrame(env);
  const { S, k, away } = F;
  const { FOREIGN, STONE } = F.edges;
  const clear = CLEAR / k;
  const alphaToCoverage = env.alphaToCoverage ?? true;
  const land = makeRuinsLand(F, O as RuinsLie, seed, clear);
  const height = land.height;
  const group = F.place(new THREE.Group());
  group.name = "ruins";
  const inner = F.role("inner")[0] as FrameHex;

  const sheet = ivyTexture(seed + 5);
  const baked = ruinsGeometry({
    size: env.size,
    axis: env.axis,
    seed,
    hexes: env.hexes.map((h) => ({ key: h.key, role: h.role, centre: [h.centre[0], h.centre[1]] as const })),
    ...(env.neighbours !== undefined && { neighbours: { cw: env.neighbours.cw, ccw: env.neighbours.ccw } }),
    biome: env.biome,
    ivyTiles: sheet.tiles,
  });

  const materials = createRuinsMaterials({ seed, alphaToCoverage, sheet });
  const materialMap: Readonly<Record<RuinsMaterialKey, THREE.Material>> = {
    ground: materials.ground,
    stone: materials.stone,
    grass: materials.grass,
    leaf: materials.leaf,
  };

  // ---------- every hex's own groups ----------
  const parts = new Map<string, SectorHexGroups>();
  for (const h of F.hexes) {
    const g = new THREE.Group();
    g.name = `hex ${h.key} (${h.role})`;
    const layers: SectorHexGroups = { ground: new THREE.Group(), major: new THREE.Group(), minor: new THREE.Group(), fx: new THREE.Group() };
    layers.ground.name = "ground";
    layers.major.name = "major";
    layers.minor.name = "minor";
    layers.fx.name = "fx";
    g.add(layers.ground, layers.major, layers.minor, layers.fx);
    group.add(g);
    parts.set(h.key, layers);
  }

  const innerSampler = createInnerFootprintSampler(baked.innerFootprint);
  const groundPaint = createRuinsGroundPaint({ O, frame: F, N, dustAt: innerSampler.dustAt, isFlagged: innerSampler.isFlagged });
  const stoneAt = createRuinsStoneMask(F, O, N);
  const [, creepGrass] = O.growth.creep;

  let paving!: ReturnType<typeof makeCapitolStone>;
  const assembled = assembleBakedMeshes({
    hexKeys: F.hexes.map((h) => h.key),
    meshes: baked.meshes,
    materials: materialMap,
    parts,
    onBeforePlots: () => {
      paving = makeCapitolStone({
        centre: inner.c,
        size: S,
        cells: O.cells.inner,
        paving: env.paving,
        name: "ruins-capitol-stone",
        stone: stoneAt,
        paint: (out, at) => {
          groundPaint(out, { ...at, up: 1 });
          out.mix = Math.min(out.mix, 0.55);
          blend(out.over, out.over, C.straw, 0.35);
        },
        creep: (x, z) => 0.7 * smooth(creepGrass, 0.8, away(STONE, x, z) + 1.5 * N.fbm(x * 0.4 + 11, z * 0.4, 2)) * smooth(0.6, 1.8, away(FOREIGN, x, z)),
        ground: { top: materials.soil, ...GROUND_SURFACE },
        ...O.inner.stone,
      });
      parts.get(inner.key)!.ground.add(paving.mesh);
    },
  });

  const air = buildRuinsAir({ O, frame: F, land, seed, parts, shafts: baked.shafts, worms: baked.worms });

  return {
    name: "ruins",
    group,
    heightAt(x, z) {
      const [lx, lz] = F.toLocal(x, z);
      return k * height(lx, lz);
    },
    hexes: new Map([...parts].map(([key, layers]) => [key, { layers: layers as SectorLayers }])),
    setTaken(key, slots) {
      assembled.setTaken(key, F.arenaSlots(slots));
    },
    setTime(hour, { toSun }) {
      paving.setSky(hour.env);
      air.setTime(hour, toSun);
    },
    update({ dt }) {
      materials.clock.value += dt;
      air.update(dt);
    },
    dispose() {
      assembled.dispose();
      paving.dispose();
      materials.sheet.dispose();
      air.dispose();
      for (const m of [materials.ground, materials.stone, materials.grass, materials.leaf]) m.dispose();
      for (const t of [materials.soil, materials.face]) t.dispose();
    },
  };
}
