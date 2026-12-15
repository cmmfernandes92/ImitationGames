import * as THREE from "three";
import { airLight, nightOf } from "../../../../../../stage/kit/land/air-light.ts";
import { lerp, makeNoise, smooth } from "../../../../../../stage/kit/land/recipes/noise.ts";
import { jungleAtlas } from "../../../../../../stage/kit/nature/jungle-atlas.ts";
import { sectorFrame, type FrameHex } from "../../../../board/recipes/sector-frame.ts";
import { CLEAR } from "../../../../board/recipes/slots.ts";
import { makeCapitolStone } from "../../field/capitol-stone.ts";
import { assembleBakedMeshes, type SectorHexGroups } from "../baked-meshes.ts";
import type { Sector, SectorEnv, SectorLayers } from "../types.ts";
import { buildJungleAir } from "./air.ts";
import { makeJungleMaterials } from "./materials.ts";
import { GROUND, MAW, resolveMaw, type JungleMaterialKey } from "./recipes/config.ts";
import { jungleGeometry } from "./recipes/geometry.ts";
import type { JungleLie } from "./recipes/land-types.ts";
import { makeJungleLand } from "./recipes/land.ts";
import { createJungleStoneMask, makeJunglePainters } from "./recipes/paint.ts";
import { buildJungleShade } from "./shade.ts";

/**
 * Six-hex jungle sector: wet broadleaf jungle landmark with buttressed kapoks, creek, hanging glowing pitchers,
 * corpse flowers, dappled canopy shade, creek mist/haze, muddy puddle edge hexes, and creeper Capitol stone.
 * Static geometry is produced by `arena.jungle-geometry` and assembled here at load.
 */

export { MAW };

/** Builds the six-hex jungle sector. */
export function makeJungleSector(env: SectorEnv): Sector {
  const O = resolveMaw(env.biome);
  const seed = env.seed;
  const N = makeNoise(seed);
  const F = sectorFrame(env);
  const { S, k, away } = F;
  const { FOREIGN, STONE } = F.edges;
  const clear = CLEAR / k;
  const alphaToCoverage = env.alphaToCoverage ?? true;
  const land = makeJungleLand(F, O as JungleLie, seed, clear);
  const group = F.place(new THREE.Group());
  group.name = "jungle";
  const inner = F.role("inner")[0] as FrameHex;

  const atlas = jungleAtlas(seed);
  const baked = jungleGeometry({
    size: env.size,
    axis: env.axis,
    seed,
    hexes: env.hexes.map((h) => ({ key: h.key, role: h.role, centre: [h.centre[0], h.centre[1]] as const })),
    ...(env.neighbours !== undefined && { neighbours: { cw: env.neighbours.cw, ccw: env.neighbours.ccw } }),
    biome: env.biome,
    tiles: atlas.tiles,
    paving: {
      ...(env.paving.origin !== undefined && { origin: [env.paving.origin[0], env.paving.origin[1]] as const }),
      ...(env.paving.tile !== undefined && { tile: env.paving.tile }),
    },
  });
  land.setHeave(baked.heave);

  const mat = makeJungleMaterials({ O, seed, alphaToCoverage, atlas });
  const materialMap: Readonly<Record<JungleMaterialKey, THREE.Material>> = {
    floor: mat.floor,
    stone: mat.stone,
    bark: mat.bark,
    leaf: mat.leaf,
    lantern: mat.lantern,
    fallen: mat.fallen,
    water: mat.water,
    still: mat.still,
    glowMat: mat.glowMat,
  };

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

  const painters = makeJunglePainters({ O, N, F, land });
  const { cushion, stoneAt } = createJungleStoneMask(F, O, N, baked.cushions);
  const [, creepMoss] = O.inner.creep;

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
        name: "jungle-capitol-stone",
        stone: stoneAt,
        paint: (out, at) => {
          painters.paint(out, at);
          out.mix = Math.max(out.mix, smooth(0, 0.5, cushion(at.x, at.z)));
          for (let i = 0; i < 3; i++) out.over[i] = (out.over[i] as number) * 0.62;
        },
        creep: (x, z) => smooth(creepMoss, 1.0, away(STONE, x, z)) * smooth(0.5, 1.6, away(FOREIGN, x, z)),
        ground: { top: mat.litterGrain, ...GROUND },
        ...O.inner.stone,
      });
      parts.get(inner.key)!.ground.add(paving.mesh);
    },
  });

  const shade = buildJungleShade(O, F, land, group, seed);
  const fx = buildJungleAir({
    O,
    F,
    parts,
    throats: baked.throats,
    breaths: baked.breaths,
    shafts: baked.shafts,
    fireflies: baked.fireflies,
    seed,
  });

  const SH = O.shade;
  const M = O.mist;
  const lit = new THREE.Color();
  const base = new THREE.Color();
  const gold = new THREE.Color();
  const glowing = new THREE.Color(O.glow.color);
  const sunLocal = new THREE.Vector3();
  const cos = Math.cos(F.turn);
  const sin = Math.sin(F.turn);

  return {
    name: "jungle",
    group,
    heightAt(x, z) {
      const [lx, lz] = F.toLocal(x, z);
      return k * land.standing(lx, lz);
    },
    hexes: new Map([...parts].map(([key, layers]) => [key, { layers: layers as SectorLayers }])),
    setTaken(key, slots) {
      assembled.setTaken(key, F.arenaSlots(slots));
    },
    setTime(hour, { toSun }) {
      const night = nightOf(hour);
      const dusk = smooth(20, 8, hour.sun.elevation) * (1 - night);
      const own = Math.max(0, (hour.lamps - 0.8) / 0.7);
      sunLocal.set(toSun.x * cos + toSun.z * sin, toSun.y, -toSun.x * sin + toSun.z * cos);
      shade.hangBy.set(sunLocal.x, 0, sunLocal.z).multiplyScalar(SH.lift / Math.max(sunLocal.y, 0.1));
      shade.shade.position.copy(shade.hangBy);
      lit.set(hour.sun.color);
      for (const o of fx) o.shafts?.set({ toSun, color: lit, strength: O.light * (1 - night) * smooth(0.05, 0.3, toSun.y) * (1 + 0.8 * dusk) });
      paving.setSky(hour.env);
      mat.glowMat.color.copy(glowing).multiplyScalar(O.glow.flower * own * (0.25 + 0.75 * night));
      mat.lantern.emissiveIntensity = O.glow.pitcher * own * (0.2 + 0.8 * night);
      airLight(hour, lit);
      const H = M.hours;
      const fade = lerp(lerp(H.day, H.dusk, dusk), H.night, night);
      const G = M.haze.hours;
      gold.setRGB(lerp(M.haze.gold[0], 1, night), lerp(M.haze.gold[1], 1, night), lerp(M.haze.gold[2], 1, night)).multiply(lit);
      for (const o of fx) {
        o.mist?.set({ color: lit, base: base.copy(lit), wind: O.wind, fade });
        o.haze?.set({ color: gold, base: gold, wind: O.wind, fade: lerp(lerp(G.day, G.dusk, dusk), G.night, night) });
        o.fireflies?.set({ glow: 2.6 * Math.sqrt(night) });
        o.lures?.set({ glow: 0.5 * own * (0.15 + 0.85 * night) });
      }
    },
    update({ dt }) {
      mat.clock.value += dt;
      mat.waterUniforms.uWaterTime.value = mat.stillUniforms.uWaterTime.value = mat.clock.value;
      for (const o of fx) {
        o.mist?.update(dt);
        o.haze?.update(dt);
        o.fireflies?.update(dt);
        o.shafts?.update(dt);
        o.lures?.update(dt);
      }
      shade.shade.position.set(shade.hangBy.x + Math.sin(mat.clock.value * 0.31) * 0.12, 0, shade.hangBy.z + Math.cos(mat.clock.value * 0.23) * 0.1);
    },
    dispose() {
      assembled.dispose();
      paving.dispose();
      shade.shadeGeo.dispose();
      mat.atlas.dispose();
      for (const o of fx) {
        o.shafts?.dispose();
        o.fireflies?.dispose();
        o.lures?.dispose();
        o.mist?.dispose();
        o.haze?.dispose();
      }
      mat.dispose([shade.shadeMat], [shade.gaps]);
    },
  };
}
