import * as THREE from "three";
import { makeClouds, makeMoon } from "./atmosphere.ts";
import { makeHeightFog, type HeightFog } from "./fog.ts";
import { buildLand, type LandOptions } from "./land.ts";
import { rng } from "./rng.ts";

/* ------------------------------------------------------------------ *
 * What lies outside a place at night: a moon, a mountain, pines in a
 * cold fog, slow cloud. The same for a room seen through its window
 * and for a court under the open sky.
 * ------------------------------------------------------------------ */

/** A layout's `outside`. */
export interface OutsideOptions extends LandOptions {
  readonly sky: { readonly top: string; readonly horizon: string };
  readonly fog: { readonly base: string; readonly glow: string; readonly density: number; readonly falloff: number; readonly pool: number; readonly poolFalloff: number; readonly haze: number; readonly bankRange: number };
  readonly moon: { readonly disc: string; readonly gain: number; readonly rim: string; readonly halo: string; readonly rimOpacity: number; readonly haloOpacity: number; readonly haloScale: number };
  readonly clouds: string;
}

export const OUTSIDE: OutsideOptions = {
  seed: 5, valley: -13, trees: 700, stars: 900,
  sky: { top: "#03050a", horizon: "#141a26" },
  fog: { base: "#0a0e16", glow: "#27324a", density: 0.012, falloff: 0.03, pool: 0.05, poolFalloff: 0.16, haze: 0.0012, bankRange: 120 },
  moon: { disc: "#dce6f8", gain: 1.5, rim: "#b8cae8", halo: "#4a5a80", rimOpacity: 0.35, haloOpacity: 0.16, haloScale: 70 },
  clouds: "#1c2230",
};

export interface Outside {
  /** Everything outside, fogged. Add it to the scene. */
  readonly group: THREE.Group;
  /** The sky dome. Add it to the scene. */
  readonly sky: THREE.Mesh;
  readonly fog: HeightFog;
  update(dt: number): void;
}

/**
 * `moonDir`: where the disc sits. The land is built looking out toward −z from z = `edge`; `turn` (a rotation
 * about the vertical) faces it any other way.
 */
export function buildOutside(O: OutsideOptions, moonDir: THREE.Vector3, edge: number, turn: THREE.Matrix4 | null = null): Outside {
  const group = new THREE.Group();
  group.name = "outside";
  const fog = makeHeightFog({ moonDir, ...O.fog, floor: O.valley });
  const sky = fog.makeSky(O.sky);
  const { gain, ...moon } = O.moon;
  group.add(makeMoon(moonDir.clone().multiplyScalar(300), { ...moon, disc: new THREE.Color(O.moon.disc).multiplyScalar(gain) }));
  const land = buildLand(O, edge);
  const clouds = makeClouds(rng(41), 14);
  clouds.group.traverse((o) => {
    if (o instanceof THREE.Sprite) o.material.color.set(O.clouds);
  });
  land.add(clouds.group);
  if (turn) land.applyMatrix4(turn);
  group.add(land);
  // the outside does not reflect the place's environment (it would glow with the fire)
  group.traverse((o) => {
    const material = (o as THREE.Mesh).material;
    if (material instanceof THREE.MeshStandardMaterial) material.envMapIntensity = 0;
  });
  fog.apply(group);
  return {
    group,
    sky,
    fog,
    update(dt) {
      fog.update(dt);
      clouds.update(dt);
    },
  };
}
