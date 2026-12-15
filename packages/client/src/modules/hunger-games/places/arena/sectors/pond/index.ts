import * as THREE from "three";
import { airLight, nightOf } from "../../../../../../stage/kit/land/air-light.ts";
import { lerp, makeNoise, smooth } from "../../../../../../stage/kit/land/recipes/noise.ts";
import { pondAtlas } from "../../../../../../stage/kit/nature/pond-atlas.ts";
import { sectorFrame, type FrameHex } from "../../../../board/recipes/sector-frame.ts";
import { CLEAR } from "../../../../board/recipes/slots.ts";
import { makeCapitolStone } from "../../field/capitol-stone.ts";
import { assembleBakedMeshes, type SectorHexGroups } from "../baked-meshes.ts";
import type { Sector, SectorEnv, SectorLayers } from "../types.ts";
import { buildPondLife } from "./life.ts";
import { makePondMaterials, type StillWaterUniforms } from "./materials.ts";
import { GROUND, MERE, resolveMere, type PondMaterialKey } from "./recipes/config.ts";
import { pondGeometry } from "./recipes/geometry.ts";
import type { PondLie } from "./recipes/land-spec.ts";
import { makePondLand } from "./recipes/land.ts";
import { createPondStoneMask, makePondPainters } from "./recipes/paint.ts";

/**
 * Six-hex pond sector: still clear woodland pond with baked surround reflection, swimming fish, water lilies,
 * willows/alders/birches, cattails, heather, damp meadow puddles, and wet-film Capitol stone.
 * Static geometry and the surround mirror map are produced by `arena.pond-geometry` and assembled here at load.
 */

export { MERE };

/** Builds the six-hex woodland pond sector. */
export function makePondSector(env: SectorEnv): Sector {
  const O = resolveMere(env.biome);
  const seed = env.seed;
  const N = makeNoise(seed);
  const F = sectorFrame(env);
  const { S, k, away } = F;
  const { FOREIGN, STONE } = F.edges;
  const clear = CLEAR / k;
  const alphaToCoverage = env.alphaToCoverage ?? true;
  const land = makePondLand(F, O as PondLie, seed, clear);
  const W = land.level;
  const group = F.place(new THREE.Group());
  group.name = "pond";
  const inner = F.role("inner")[0] as FrameHex;

  const atlas = pondAtlas(seed);
  const baked = pondGeometry({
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

  const materials = makePondMaterials(O, F, seed, alphaToCoverage, atlas, baked.surround);
  const materialMap: Readonly<Record<PondMaterialKey, THREE.Material>> = {
    ground: materials.ground,
    stone: materials.stone,
    bark: materials.bark,
    leaf: materials.leaf,
    pad: materials.pad,
    fallen: materials.fallen,
    water: materials.water,
    still: materials.still,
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

  const painters = makePondPainters(O, F, N, W);
  const { cushion, stoneAt } = createPondStoneMask(F, O, N, baked.cushions);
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
        name: "pond-capitol-stone",
        stone: stoneAt,
        paint: (out, p) => {
          painters.paint(out, { ...p, up: 1 });
          out.mix = Math.max(out.mix, smooth(0, 0.5, cushion(p.x, p.z)));
          for (let i = 0; i < 3; i++) out.over[i] = (out.over[i] as number) * 0.7;
        },
        creep: (x, z) => smooth(creepMoss, 0.8, away(STONE, x, z) + 1.2 * N.fbm(x * 0.4 + 11, z * 0.4, 2)) * smooth(0.5, 1.6, away(FOREIGN, x, z)),
        ground: { top: materials.turf, ...GROUND },
        ...O.inner.stone,
      });
      parts.get(inner.key)!.ground.add(paving.mesh);
    },
  });

  // ---------- the air and the water's life ----------
  const fx = buildPondLife({ O, F, seed, land, swimmers: baked.swimmers, fireflies: baked.fireflies, parts });

  const { ground, stone, bark, leaf, pad, fallen, water, still, turf, rooty, face, barkGrain, ripple, clock, surroundMap } = materials;
  const M = O.mist;
  const lit = new THREE.Color();
  const base = new THREE.Color();
  const sunLit = new THREE.Color();
  const around = new THREE.Color();
  return {
    name: "pond",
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
      const low = smooth(24, 8, hour.sun.elevation) * (1 - night);
      const east = hour.sun.azimuth < 180 ? 1 : 0;
      const morning = low * east;
      const dusk = low * (1 - east);
      paving.setSky(hour.env);
      sunLit.set(hour.sun.color).multiplyScalar(hour.sun.intensity);
      const ML = O.light.mirror;
      const up = smooth(0, 0.25, toSun.y);
      around.set(hour.hemi.sky).multiplyScalar(hour.hemi.intensity * ML.shade).add(lit.copy(sunLit).multiplyScalar(0.012));
      const run = Math.hypot(toSun.x, toSun.z) || 1;
      for (const m of [water, still]) {
        const U = m.userData.uniforms as StillWaterUniforms;
        U.uAround.value.copy(around);
        U.uSkyAll.value.set(hour.hemi.sky).multiplyScalar(hour.hemi.intensity * ML.sky).add(lit.copy(sunLit).multiplyScalar(0.02 * up));
        U.uFront.value.copy(sunLit).multiplyScalar(ML.front * up);
        U.uThrough.value.copy(sunLit).multiplyScalar(ML.through * up).multiply(lit.setRGB(1, 0.95, 0.45));
        U.uSunWay.value.set(toSun.x / run, toSun.z / run);
        if (U.uWater) {
          if (m.userData.glint === undefined) m.userData.glint = U.uWater.value.w;
          U.uWater.value.w = (m.userData.glint as number) * (hour.glint ?? 1);
        }
      }
      for (const o of fx) o.shafts?.set({ toSun, color: lit.set(hour.sun.color), strength: O.shafts.light * (1 - night) * smooth(0.05, 0.3, toSun.y) * (1 + 0.9 * low) });
      pad.emissiveIntensity = O.glow.lily * night;
      airLight(hour, lit);
      const H = M.hours;
      const fade = lerp(lerp(lerp(H.day, H.dusk, dusk), H.morning, morning), H.night, night);
      for (const o of fx) {
        o.mist?.set({ color: lit, base: base.copy(lit), wind: O.wind, fade });
        o.fish?.set({ light: base.copy(around).multiplyScalar(2.6).add(sunLit.clone().multiplyScalar(0.2 * smooth(0, 0.3, toSun.y))).multiplyScalar(1 - 0.72 * night) });
        o.fireflies?.set({ glow: 2.6 * Math.sqrt(night) });
      }
    },
    update({ dt }) {
      clock.value += dt;
      (water.userData.uniforms as StillWaterUniforms).uWaterTime.value = (still.userData.uniforms as StillWaterUniforms).uWaterTime.value = clock.value;
      for (const o of fx) {
        o.fish?.update(dt);
        o.mist?.update(dt);
        o.shafts?.update(dt);
        o.fireflies?.update(dt);
      }
    },
    dispose() {
      assembled.dispose();
      paving.dispose();
      atlas.dispose();
      surroundMap.dispose();
      for (const o of fx) {
        o.fish?.dispose();
        o.mist?.dispose();
        o.shafts?.dispose();
        o.fireflies?.dispose();
      }
      for (const m of [ground, stone, bark, leaf, pad, fallen, water, still]) m.dispose();
      for (const t of [turf, rooty, face, barkGrain, ripple]) t.dispose();
    },
  };
}
