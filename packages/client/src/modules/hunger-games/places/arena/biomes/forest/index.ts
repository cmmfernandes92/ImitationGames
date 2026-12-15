import * as THREE from "three";
import { earthMaterial } from "../../../../../../stage/kit/land/earth.ts";
import { makeLand } from "../../../../../../stage/kit/land/recipes/land.ts";
import { hexLattice } from "../../../../../../stage/kit/land/recipes/lattice.ts";
import { makeNoise } from "../../../../../../stage/kit/land/recipes/noise.ts";
import { waterMaterial } from "../../../../../../stage/kit/land/water.ts";
import { merge, type Loose } from "../../../../../../stage/kit/recipes/layout-util.ts";
import { rng } from "../../../../../../stage/kit/rng.ts";
import { earthDetail, rippleDetail } from "../../../../../../stage/kit/textures.ts";
import { makePlots } from "../../../../board/recipes/plots.ts";
import type { Biome, BiomeEnv } from "../types.ts";
import { buildForestAtmosphere } from "./atmosphere.ts";
import { DESIGN, FOREST, type ForestBiomeOptions } from "./recipes/config.ts";
import { populateForestProps } from "./props.ts";
import { buildBrookGeometry, buildForestTerrain } from "./terrain.ts";

/** Single-hex forest biome: mossy floor, stepped brook, pines, ferns, boulders, canopy shade, and motes. */

export { FOREST, type ForestBiomeOptions };

/** Builds the single-hex forest biome scaled to `size` metres. */
export function makeForest({ size, seed, options, alphaToCoverage = true }: BiomeEnv): Biome {
  const O = merge<ForestBiomeOptions>(structuredClone(FOREST), options as Loose<ForestBiomeOptions> | undefined);
  const S = DESIGN;
  const k = size / S;
  const C = O.colors;
  const r = rng(seed * 71 + 5);
  const N = makeNoise(seed);
  const group = new THREE.Group();
  group.name = "forest";
  group.scale.setScalar(k);

  const terrain = buildForestTerrain(O, N);

  const litter = earthDetail({ seed: seed + 1, grain: 1.3, pebbles: 0.25, pebbleCells: 70, cracks: 0.12, crackCells: 7 });
  const barkGrain = earthDetail({ seed: seed + 2, grain: 0.8, cracks: 1, crackCells: 5, squeeze: 4 });
  const face = earthDetail({ seed: seed + 4, grain: 1.2, cracks: 0.5, crackCells: 7 });
  const floor = earthMaterial({ name: "forest-ground", top: litter, tile: [1.9, 1.9], relief: 0.016, breakup: 0.85, overRough: 0.95, overRelief: 1.4 });
  const stone = earthMaterial({ name: "forest-rock", top: face, tile: [1.3, 1.3], relief: 0.03, breakup: 0.7, overRough: 0.95 });
  const wood = earthMaterial({ name: "forest-bark", top: litter, side: barkGrain, tile: [1.2, 0.9], relief: 0.035, breakup: 0.7, overRough: 0.95 });
  const surround = earthMaterial({ name: "forest-surround", top: litter, tile: [1.9, 1.9], relief: 0.016, color: new THREE.Color(...C.earth) });

  const lattice = hexLattice(S, O.cells);
  const land = makeLand({ lattice, heightAt: terrain.height, paint: terrain.paint, material: floor, name: "forest-land" });
  group.add(land.mesh);

  const ripple = rippleDetail({ seed: seed + 3 });
  const water = waterMaterial({ name: "forest-water", ripple, ...O.water });
  const { geometry: brookGeo, last } = buildBrookGeometry(terrain);
  const brook = new THREE.Mesh(brookGeo, water);
  brook.name = "forest-brook";
  brook.renderOrder = 1;
  brook.receiveShadow = true;
  group.add(brook);

  const plots = makePlots(S);
  const clock = { value: 0 };
  const somewhere = (): [number, number] => {
    const a = r() * 6.28;
    const d = S * 0.97 * Math.sqrt(r());
    return [Math.cos(a) * d, Math.sin(a) * d];
  };

  const { needles, fernLeaf, grass } = populateForestProps({
    options: O, seed, alphaToCoverage, r, N, terrain, last, plots, clock, stone, wood, somewhere,
  });
  group.add(plots.build());

  const atmosphere = buildForestAtmosphere({ options: O, seed, r, terrain, last, group, somewhere });

  const waterUniforms = water.userData.uniforms as Record<string, THREE.IUniform<number>>;
  return {
    name: "forest",
    terrain: "forest",
    group,
    heightAt(x, z) {
      const px = x / k;
      const pz = z / k;
      const h = terrain.height(px, pz);
      const b = terrain.brookAt(px, pz);
      return k * (b.d < (terrain.wide[b.i] as number) / 2 ? Math.max(h, terrain.surf[b.i] as number) : h);
    },
    reach: 17 * k,
    sunken: true,
    surround,
    setTaken: plots.setTaken,
    setTime(hour, { toSun }) {
      atmosphere.setTime(hour, toSun);
    },
    update({ dt }) {
      clock.value += dt;
      (waterUniforms.uWaterTime as THREE.IUniform<number>).value = clock.value;
      atmosphere.update(dt, clock.value);
    },
    dispose() {
      land.dispose();
      plots.dispose();
      atmosphere.dispose();
      brookGeo.dispose();
      for (const m of [floor, stone, wood, surround, water, needles, fernLeaf, grass, atmosphere.shadeMat]) {
        if ("map" in m && m.map) m.map.dispose();
        m.dispose();
      }
      for (const t of [litter, barkGrain, face, ripple, atmosphere.gaps]) t.dispose();
    },
  };
}
