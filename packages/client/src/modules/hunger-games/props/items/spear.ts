import * as THREE from "three";
import { rng } from "../../../../stage/kit/rng.ts";
import { itemMaterials, type ItemMaterials } from "./materials.ts";
import { finishItem, stack, V, Work, type ItemProp, type StackSection } from "./work.ts";

/** Capitol spear: turned marble-and-lacquer shaft banded in gold with a stepped faceted cream-marble lozenge head. */

export interface SpearOptions {
  /** Total spear length in metres. */
  readonly size?: number;
  readonly seed?: number;
  /** Pitch angle raising the point in radians (0 = lying level). */
  readonly tilt?: number;
  readonly materials?: ItemMaterials | null;
}

const R = 0.0155;
const RING = 0.0185;
const NECK = 0.0142;
const FINE: StackSection = ["gold", 0.005, 0.0175];
const SHAFT: readonly StackSection[] = [
  ["gold", 0.006, 0.0135, RING], ["gold", 0.05, RING], ["gold", 0.004, RING, 0.0165], ["dark", 0.035, R], ["gold", 0.009, RING],
  ["cream", 0.16, R], ["gold", 0.01, RING],
  ["wine", 0.06, R], FINE, ["wine", 0.07, R], FINE, ["wine", 0.06, R], ["gold", 0.01, RING],
  ["cream", 0.14, R], ["gold", 0.01, RING],
  ["dark", 0.045, R],
  ["gold", 0.012, RING], ["gold", 0.02, 0.022], ["gold", 0.007, 0.022, 0.0175], ["gold", 0.012, NECK],
];
const HEAD = { wide: 0.043, thick: 0.02, swell: 0.28, step: { up: 0.42, wide: 0.6, thick: 0.92 } } as const;

/** Builds a Capitol marble-and-gold spear of length `size` metres. */
export function makeSpear({ size = 1.9, seed = 1, tilt = 0.36, materials = null }: SpearOptions = {}): ItemProp {
  const mats = materials ?? itemMaterials({ seed });
  const W = new Work(rng(seed * 19 + 5), { tile: 0.16, frame: 0.0022 });
  const M = new THREE.Matrix4().makeRotationZ(tilt - Math.PI / 2);

  const neck = stack(W, SHAFT, { matrix: M, sides: 22, open: "end" });

  const P = (x: number, y: number, z = 0): THREE.Vector3 => V(x, y, z).applyMatrix4(M);
  const y0 = neck - 0.004;
  const wide = y0 + (1 - y0) * HEAD.swell;
  const tip = P(0, 1);
  const heart = P(0, wide);
  const left = P(-HEAD.wide, wide);
  const right = P(HEAD.wide, wide);
  const neckL = P(-NECK, y0);
  const neckR = P(NECK, y0);
  const { up, wide: share, thick } = HEAD.step;
  const mid = y0 + (wide - y0) * up;
  const stepL = P(-HEAD.wide * share, mid);
  const stepR = P(HEAD.wide * share, mid);
  for (const s of [1, -1]) {
    const ridge = P(0, wide, HEAD.thick * s);
    const neckF = P(0, y0, NECK * s);
    const stepF = P(0, mid, HEAD.thick * thick * s);
    W.poly([tip, left, ridge], "cream", heart);
    W.poly([tip, ridge, right], { mat: "cream", tone: 0.9, rims: [false, true, true] }, heart);
    W.poly([left, stepL, stepF, ridge], { mat: "cream", tone: 0.76 }, heart);
    W.poly([right, ridge, stepF, stepR], { mat: "cream", tone: 0.7 }, heart);
    W.poly([stepL, neckL, neckF, stepF], { mat: "cream", tone: 0.62 }, heart);
    W.poly([stepR, stepF, neckF, neckR], { mat: "cream", tone: 0.58 }, heart);
  }

  return finishItem("spear", W, mats, { size, owned: !materials });
}
