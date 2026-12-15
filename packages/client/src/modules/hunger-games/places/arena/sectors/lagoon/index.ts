import * as THREE from "three";
import { airLight, nightOf } from "../../../../../../stage/kit/land/air-light.ts";
import { earthMaterial } from "../../../../../../stage/kit/land/earth.ts";
import { lerp, makeNoise, smooth } from "../../../../../../stage/kit/land/recipes/noise.ts";
import { underlit } from "../../../../../../stage/kit/land/underlight.ts";
import { waterMaterial } from "../../../../../../stage/kit/land/water.ts";
import { fissureMaterial } from "../../../../../../stage/kit/nature/fissure.ts";
import { earthDetail, rippleDetail } from "../../../../../../stage/kit/textures.ts";
import { sectorFrame, type FrameHex } from "../../../../board/recipes/sector-frame.ts";
import { CLEAR } from "../../../../board/recipes/slots.ts";
import { assembleBakedMeshes } from "../baked-meshes.ts";
import type { Sector, SectorEnv, SectorLayers } from "../types.ts";
import { buildLagoonPaving } from "./ground.ts";
import { CAULDRON, GROUND_LOOK, LIE } from "./recipes/config.ts";
import { lagoonGeometry } from "./recipes/geometry.ts";
import { makeLagoonLand } from "./recipes/land.ts";
import { resolveCauldron } from "./recipes/masks.ts";
import type { LagoonHexLayers, LagoonLie, LagoonMaterialKey } from "./recipes/types.ts";
import { buildLagoonSteam } from "./steam.ts";

/**
 * Six-hex sulphur lagoon sector: terraced sinter landmark, boiling lagoon, cascading risers, steaming vents,
 * baked night underlight, cracked flats, and salt/fissure-creeping Capitol stone inner hex.
 * Static geometry is produced by the `arena.lagoon-geometry` bake recipe and assembled here at load.
 */

export { CAULDRON, LIE, makeLagoonLand };
export type {
  LagoonConeSpec,
  LagoonLand,
  LagoonLie,
  LagoonPinSpec,
  LagoonSample,
  LagoonShelfSpec,
  LagoonSpringSpec,
  LagoonThroatSpec,
} from "./recipes/types.ts";

/** Builds the six-hex sulphur lagoon sector. */
export function makeLagoonSector(env: SectorEnv): Sector {
  const O = resolveCauldron(env.biome);
  const C = O.colors;
  const seed = env.seed;
  const N = makeNoise(seed);
  const F = sectorFrame(env);
  const { k } = F;
  const clear = CLEAR / k;
  const land = makeLagoonLand(F, O as LagoonLie, seed, clear);
  const group = F.place(new THREE.Group());
  group.name = "lagoon";

  const inner = F.role("inner")[0] as FrameHex;

  const baked = lagoonGeometry({
    size: env.size,
    axis: env.axis,
    seed,
    hexes: env.hexes.map((h) => ({ key: h.key, role: h.role, centre: [h.centre[0], h.centre[1]] as const })),
    ...(env.neighbours !== undefined && { neighbours: { cw: env.neighbours.cw, ccw: env.neighbours.ccw } }),
    biome: env.biome,
  });

  const gravel = earthDetail({ seed: seed + 1, grain: 1.25, pebbles: 0.3, pebbleCells: 60, cracks: 0.6, crackCells: 6 });
  const flute = earthDetail({ seed: seed + 4, grain: 1.0, cracks: 0.75, crackCells: 7, squeeze: 3.2, strata: 0.35, bands: 9 });
  const face = earthDetail({ seed: seed + 2, cracks: 0.9, crackCells: 5, strata: 0.8, bands: 6 });
  const underlight = { value: new THREE.Color(0, 0, 0) };
  const ground = underlit(earthMaterial({ name: "lagoon-ground", top: gravel, side: flute, tile: [GROUND_LOOK.tile, 1.5], relief: GROUND_LOOK.relief, breakup: GROUND_LOOK.breakup, overRough: GROUND_LOOK.overRough, overRelief: GROUND_LOOK.overRelief }), underlight);
  const stone = underlit(earthMaterial({ name: "lagoon-rock", top: face, tile: [1.6, 1.6], relief: 0.05, breakup: 0.6 }), underlight);
  const ripple = rippleDetail({ seed: seed + 3 });
  const water = waterMaterial({ name: "lagoon-water", ripple, ...O.water });
  const cascade = waterMaterial({ name: "lagoon-falls", ripple, ...O.water, ...O.falls.water });
  const cracked = fissureMaterial("lagoon-fissure");
  const materials: Readonly<Record<LagoonMaterialKey, THREE.Material>> = { ground, stone, water, cascade, cracked };

  const parts = new Map<string, LagoonHexLayers>();
  for (const h of F.hexes) {
    const g = new THREE.Group();
    g.name = `hex ${h.key} (${h.role})`;
    const layers = { ground: new THREE.Group(), major: new THREE.Group(), minor: new THREE.Group(), fx: new THREE.Group() };
    layers.ground.name = "ground";
    layers.major.name = "major";
    layers.minor.name = "minor";
    layers.fx.name = "fx";
    g.add(layers.ground, layers.major, layers.minor, layers.fx);
    group.add(g);
    parts.set(h.key, layers);
  }

  let paving!: ReturnType<typeof buildLagoonPaving>;
  const assembled = assembleBakedMeshes({
    hexKeys: F.hexes.map((h) => h.key),
    meshes: baked.meshes,
    materials,
    parts,
    onBeforePlots: () => {
      paving = buildLagoonPaving({ F, O, N, env, inner, gravel, parts });
    },
  });

  const { steams, checkDrift } = buildLagoonSteam({ F, O, seed, envSize: env.size, breaths: baked.breaths, parts });
  checkDrift();

  const lit = new THREE.Color();
  const base = new THREE.Color();
  const glowing = new THREE.Color(C.glow);
  const waterUniforms = water.userData.uniforms as { uGlow: { value: number }; uWaterTime: { value: number } };
  const cascadeUniforms = cascade.userData.uniforms as { uGlow: { value: number }; uWaterTime: { value: number } };
  let clock = 0;
  return {
    name: "lagoon",
    group,
    heightAt(x, z) {
      const [lx, lz] = F.toLocal(x, z);
      return k * land.standing(lx, lz);
    },
    hexes: new Map([...parts].map(([key, layers]) => [key, { layers: layers as SectorLayers }])),
    setTaken(key, slots) {
      assembled.setTaken(key, F.arenaSlots(slots));
    },
    setTime(hour) {
      const night = nightOf(hour);
      const dusk = smooth(20, 8, hour.sun.elevation) * (1 - night);
      const own = O.glow * Math.max(0, (hour.lamps - 0.8) / 0.7);
      waterUniforms.uGlow.value = O.water.glow + own;
      cascadeUniforms.uGlow.value = O.water.glow + own * O.falls.glow;
      underlight.value.copy(glowing).multiplyScalar(O.underlight.strength * own * night);
      paving.setSky(hour.env);
      airLight(hour, lit);
      const H = O.steam.hours;
      const fade = lerp(lerp(H.day, H.dusk, dusk), H.night, night);
      for (const steam of steams) steam.set({ color: lit, base: base.copy(lit).lerp(glowing, 0.55 * night), wind: O.wind, fade });
    },
    update({ dt }) {
      clock += dt;
      waterUniforms.uWaterTime.value = cascadeUniforms.uWaterTime.value = clock;
      for (const steam of steams) steam.update(dt);
    },
    dispose() {
      assembled.dispose();
      paving.dispose();
      for (const steam of steams) steam.dispose();
      for (const m of [ground, stone, water, cascade, cracked]) m.dispose();
      for (const t of [gravel, flute, face, ripple]) t.dispose();
    },
  };
}
