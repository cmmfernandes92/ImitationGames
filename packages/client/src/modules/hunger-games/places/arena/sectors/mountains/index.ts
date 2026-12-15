import * as THREE from "three";
import { airLight, nightOf } from "../../../../../../stage/kit/land/air-light.ts";
import { earthMaterial } from "../../../../../../stage/kit/land/earth.ts";
import { lerp, makeNoise, smooth } from "../../../../../../stage/kit/land/recipes/noise.ts";
import { sway } from "../../../../../../stage/kit/land/sway.ts";
import { tuftMaterial } from "../../../../../../stage/kit/nature/tuft.ts";
import { earthDetail } from "../../../../../../stage/kit/textures.ts";
import { sectorFrame, type FrameHex } from "../../../../board/recipes/sector-frame.ts";
import { CLEAR } from "../../../../board/recipes/slots.ts";
import { assembleBakedMeshes, type SectorHexGroups } from "../baked-meshes.ts";
import type { Sector, SectorEnv, SectorLayers } from "../types.ts";
import { buildMountainsAir } from "./air.ts";
import { buildMountainsPaving } from "./ground.ts";
import { GROUND_LOOK, LIE, RANGE, resolveRange, type MountainsMaterialKey } from "./recipes/config.ts";
import { mountainsGeometry } from "./recipes/geometry.ts";
import { makeMountainsLand } from "./recipes/land.ts";
import type { MountainsLie } from "./recipes/types.ts";

/**
 * Six-hex mountains sector: faceted massif landmark with snow, spindrift, and cloud over a stony scree foot
 * and lichen-creeping Capitol stone inner hex.
 * Static geometry is produced by `arena.mountains-geometry` and assembled here at load.
 */

export { LIE, makeMountainsLand, RANGE };
export type {
  MountainsAreteSpec,
  MountainsBenchSpec,
  MountainsCut,
  MountainsLand,
  MountainsLie,
  MountainsPeakSpec,
  MountainsSample,
} from "./recipes/types.ts";

/** Builds the six-hex mountains sector. */
export function makeMountainsSector(env: SectorEnv): Sector {
  const O = resolveRange(env.biome);
  const seed = env.seed;
  const N = makeNoise(seed);
  const F = sectorFrame(env);
  const { k } = F;
  const clear = CLEAR / k;
  const land = makeMountainsLand(F, O as MountainsLie, seed, clear);
  const height = land.height;
  const group = F.place(new THREE.Group());
  group.name = "mountains";

  const range3 = F.role("landmark");
  const inner = F.role("inner")[0] as FrameHex;

  const baked = mountainsGeometry({
    size: env.size,
    axis: env.axis,
    seed,
    hexes: env.hexes.map((h) => ({ key: h.key, role: h.role, centre: [h.centre[0], h.centre[1]] as const })),
    ...(env.neighbours !== undefined && { neighbours: { cw: env.neighbours.cw, ccw: env.neighbours.ccw } }),
    biome: env.biome,
  });

  const gravel = earthDetail({ seed: seed + 1, grain: 1.25, pebbles: 0.4, pebbleCells: 56, cracks: 0.2, crackCells: 5 });
  const face = earthDetail({ seed: seed + 2, grain: 1.3, cracks: 0.5, crackCells: 13, strata: 0.9, bands: 11 });
  const rock = earthMaterial({ name: "mountains-rock", top: gravel, side: face, tile: [GROUND_LOOK.tile, 2.6], relief: GROUND_LOOK.relief, breakup: GROUND_LOOK.breakup, overRough: 0.62, overRelief: 0.2 });
  rock.flatShading = true;
  const plain = earthMaterial({ name: "mountains-foot", top: gravel, tile: [GROUND_LOOK.tile, 2.6], relief: GROUND_LOOK.relief, breakup: GROUND_LOOK.breakup, overRough: 0.9, overRelief: 0.9 });
  const clock = { value: 0 };
  const grass = sway(tuftMaterial("mountains-tuft"), clock, { reach: 0.05, pace: 2.2 });
  const materials: Readonly<Record<MountainsMaterialKey, THREE.Material>> = { rock, plain, grass };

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

  let paving!: ReturnType<typeof buildMountainsPaving>["paving"];
  const assembled = assembleBakedMeshes({
    hexKeys: F.hexes.map((h) => h.key),
    meshes: baked.meshes,
    materials,
    parts,
    onBeforePlots: () => {
      paving = buildMountainsPaving({ F, O, N, env, inner, gravel, parts }).paving;
    },
  });

  const airs = buildMountainsAir({ F, O, seed, range3, height, parts });

  const lit = new THREE.Color();
  return {
    name: "mountains",
    group,
    heightAt(x, z) {
      const [lx, lz] = F.toLocal(x, z);
      return k * height(lx, lz);
    },
    hexes: new Map([...parts].map(([key, layers]) => [key, { layers: layers as SectorLayers }])),
    setTaken(key, slots) {
      assembled.setTaken(key, F.arenaSlots(slots));
    },
    setTime(hour) {
      const night = nightOf(hour);
      const dusk = smooth(20, 8, hour.sun.elevation) * (1 - night);
      paving.setSky(hour.env);
      airLight(hour, lit);
      const H = O.air.hours;
      const fade = lerp(lerp(H.day, H.dusk, dusk), H.night, night);
      for (const air of airs) air.set({ color: lit, base: lit, wind: O.wind, fade });
    },
    update({ dt }) {
      clock.value += dt;
      for (const air of airs) air.update(dt);
    },
    dispose() {
      assembled.dispose();
      paving.dispose();
      for (const air of airs) air.dispose();
      for (const m of [rock, plain, grass]) m.dispose();
      for (const t of [gravel, face]) t.dispose();
    },
  };
}
