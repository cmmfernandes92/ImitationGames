import * as THREE from "three";
import { airLight, nightOf } from "../../../../../../stage/kit/land/air-light.ts";
import { canopyTexture } from "../../../../../../stage/kit/land/canopy.ts";
import { makeMotes } from "../../../../../../stage/kit/land/motes.ts";
import { smooth } from "../../../../../../stage/kit/land/recipes/noise.ts";
import { makeShafts } from "../../../../../../stage/kit/land/shafts.ts";
import { makeVapour } from "../../../../../../stage/kit/land/vapour.ts";
import { range, type Random } from "../../../../../../stage/kit/rng.ts";
import type { BiomeHour } from "../types.ts";
import type { ForestBiomeOptions } from "./recipes/config.ts";
import type { ForestTerrain } from "./terrain.ts";

/** Overhead canopy shade disc, sun shafts, waterfall mist, and fireflies. */

export interface ForestAtmosphereContext {
  readonly options: ForestBiomeOptions;
  readonly seed: number;
  readonly r: Random;
  readonly terrain: ForestTerrain;
  readonly last: number;
  readonly group: THREE.Group;
  readonly somewhere: () => [number, number];
}

export interface ForestAtmosphere {
  readonly shadeMat: THREE.MeshBasicMaterial;
  readonly gaps: THREE.DataTexture;
  setTime(hour: BiomeHour, toSun: THREE.Vector3): void;
  update(dt: number, time: number): void;
  dispose(): void;
}

/** Builds canopy shade, sun shafts, waterfall mist, and fireflies and attaches them to `group`. */
export function buildForestAtmosphere(ctx: ForestAtmosphereContext): ForestAtmosphere {
  const { options: O, seed, r, terrain, last, group, somewhere } = ctx;
  const { count, lip, pts, falls, surf, height } = terrain;
  const C = O.colors;

  const gaps = canopyTexture(seed + 6, O.shade);
  const shadeGeo = new THREE.CircleGeometry(O.shade.radius, 40);
  const shadeMat = new THREE.MeshBasicMaterial({ name: "forest-shade", alphaMap: gaps, alphaTest: 0.5, colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
  const shade = new THREE.Mesh(shadeGeo, shadeMat);
  const hang = new THREE.Vector3(0, O.shade.far, 0);
  shade.name = "forest-shade";
  shade.castShadow = true;
  shade.frustumCulled = false;
  shade.userData.noRays = true;
  group.add(shade);

  const shafts = makeShafts({
    spots: Array.from({ length: O.shafts }, (): [number, number, number] => {
      const [x, z] = somewhere();
      return [x * 0.8, Math.max(height(x * 0.8, z * 0.8), 0) - 0.3, z * 0.8];
    }),
    length: 15,
    width: [0.9, 2.2],
    seed: seed + 9,
    name: "forest-shafts",
  });
  group.add(shafts.mesh);

  const mist = makeVapour({
    seed: seed + 5,
    name: "forest-mist",
    sources: falls
      .filter((f) => f <= last)
      .map((f) => {
        const pf = pts[f] as THREE.Vector3;
        return {
          at: [pf.x, (surf[Math.min(count, f + lip)] as number) + 0.08, pf.z] as const,
          spread: [0.15, 0.03, 0.15] as const,
          rise: [0, 0.22, 0] as const,
          loose: 0.5,
          life: 2.6,
          size: [0.15, 0.65] as const,
          opacity: 0.12,
          count: 8,
          bend: 1,
        };
      }),
  });
  const spots = (n: number, low: number, high: number): [number, number, number][] =>
    Array.from({ length: n }, () => {
      const [x, z] = somewhere();
      return [x, Math.max(height(x, z), 0) + range(r, low, high), z];
    });
  const fireflies = makeMotes({ spots: spots(O.fireflies, 0.25, 1.5), wander: [0.7, 0.3, 0.7], size: 0.03, color: C.firefly, blink: 1, pace: 1, seed: seed + 7, name: "forest-fireflies" });
  group.add(mist.mesh, fireflies.mesh);

  const lit = new THREE.Color();
  return {
    shadeMat,
    gaps,
    setTime(hour, toSun) {
      const night = nightOf(hour);
      hang.copy(toSun).multiplyScalar(O.shade.far);
      shade.position.copy(hang);
      shade.lookAt(0, 0, 0);
      shade.scale.set(1, Math.max(0.2, toSun.y), 1);
      shafts.set({ toSun, color: lit.set(hour.sun.color), strength: O.light * (1 - night) * smooth(0.05, 0.3, toSun.y) });
      airLight(hour, lit);
      mist.set({ color: lit, base: lit, wind: O.wind });
      fireflies.set({ glow: 2.6 * Math.sqrt(night) });
    },
    update(dt, time) {
      mist.update(dt);
      fireflies.update(dt);
      shafts.update(dt);
      shade.position.set(hang.x + Math.sin(time * 0.31) * 0.12, hang.y, hang.z + Math.cos(time * 0.23) * 0.1);
    },
    dispose() {
      mist.dispose();
      fireflies.dispose();
      shafts.dispose();
      shadeGeo.dispose();
    },
  };
}
