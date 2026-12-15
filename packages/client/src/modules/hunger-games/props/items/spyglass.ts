import * as THREE from "three";
import { rng } from "../../../../stage/kit/rng.ts";
import { itemMaterials, type ItemMaterials } from "./materials.ts";
import { finishItem, slab, turn, Work, type ItemProp, type Paint } from "./work.ts";

/** Capitol spyglass: four-draw turned marble-and-gold telescope with deep amber lens and optional bronze cradle block. */

export interface SpyglassOptions {
  /** Total length in metres. */
  readonly size?: number;
  readonly seed?: number;
  /** Pitch angle raising the eyepiece in radians. */
  readonly tilt?: number;
  /** Include the dark-marble cradle block beneath the barrel. */
  readonly rest?: boolean;
  readonly materials?: ItemMaterials | null;
}

const BRONZE = { mat: "gold", tone: 0.42 } as const;
const DEEP = { mat: "gold", tone: 0.3 } as const;

type BodyStation = readonly [number, number] | readonly [number, number, Paint];

const BODY: readonly BodyStation[] = [
  [0, 0.014],
  [0.034, 0.017, "lens"], [0.06, 0.025, "lens"], [0.078, 0.038, "lens"],
  [0.084, 0.008, DEEP], [0.089, 0, "gold"], [0.097, 0, "gold"], [0.103, 0.008, "gold"], [0.1065, 0.032, "gold"], [0.103, 0.058, "gold"], [0.094, 0.066, "gold"],
  [0.09, 0.066, "gold"], [0.082, 0.26, "cream"],
  [0.0855, 0.26, "gold"], [0.0855, 0.27, "gold"],
  [0.079, 0.27, "gold"], [0.071, 0.44, "dark"],
  [0.0745, 0.44, "gold"], [0.0745, 0.449, "gold"],
  [0.068, 0.449, "gold"], [0.058, 0.62, "wine"],
  [0.0645, 0.62, "gold"], [0.066, 0.626, "gold"], [0.066, 0.652, "gold"], [0.0645, 0.658, "gold"],
  [0.052, 0.658, "gold"], [0.046, 0.85, "cream"],
  [0.054, 0.85, "gold"], [0.054, 0.92, "gold"], [0.058, 0.925, "gold"], [0.058, 0.94, "gold"], [0.052, 0.947, "gold"],
  [0.032, 0.947, "gold"], [0.029, 0.932, DEEP], [0, 0.932, "lens"],
];
const LENGTH = Math.max(...BODY.map(([, y]) => y));
const GIRTH = 1.22;
const REST = { at: 0.33, long: 0.2, wide: 0.13 } as const;

/** Builds a Capitol marble-and-gold spyglass of length `size` metres. */
export function makeSpyglass({ size = 0.42, seed = 1, tilt = 0.26, rest = true, materials = null }: SpyglassOptions = {}): ItemProp {
  const mats = materials ?? itemMaterials({ seed });
  const W = new Work(rng(seed * 41 + 13), { tile: 0.42, frame: 0.004 });
  const M = new THREE.Matrix4().makeRotationZ(tilt - Math.PI / 2);
  turn(W, BODY.map(([radius, y]) => [radius * GIRTH, y] as const), (i) => (BODY[i + 1] as readonly [number, number, Paint])[2], { matrix: M, sides: 48, crease: 0.42 });

  if (rest) {
    const ground = W.bounds().min.y - 0.01;
    const x = REST.at * Math.cos(tilt);
    const top = REST.at * Math.sin(tilt) - 0.045 * GIRTH;
    const h = REST.long / 2;
    slab(
      W,
      [[x - h, ground], [x + h, ground], [x + h * 0.72, top + h * 0.72 * Math.tan(tilt)], [x - h * 0.72, top - h * 0.72 * Math.tan(tilt)]],
      -REST.wide / 2,
      REST.wide / 2,
      { mat: "dark", frame: 0.004 },
      { bevel: 0.014, side: BRONZE, edge: { mat: "gold", tone: 0.72 } },
    );
  }

  return finishItem("spyglass", W, mats, { size, measure: LENGTH, owned: !materials });
}
