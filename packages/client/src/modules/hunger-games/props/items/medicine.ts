import * as THREE from "three";
import { rng } from "../../../../stage/kit/rng.ts";
import { cross, emblemOn } from "./emblems.ts";
import { itemMaterials, type ItemMaterials } from "./materials.ts";
import { box, finishItem, slab, stack, turn, V, Work, type ItemProp } from "./work.ts";

/** Capitol medicine kit: gold rack of glass vials filled with dark-red serum beside a cross-inlaid marble case. */

export interface MedicineOptions {
  /** Combined width of case and rack in metres. */
  readonly size?: number;
  readonly seed?: number;
  readonly vials?: number;
  readonly materials?: ItemMaterials | null;
}

const GLASS = 0.074;
const PITCH = GLASS * 2 * 1.36;
const SHELF = 0.04;
const RAIL = 0.5;
const CASE = { wide: 0.3, high: 0.5 } as const;
const PALE = { mat: "gold", tone: 1.12 } as const;
const BRONZE = { mat: "gold", tone: 0.42 } as const;

function vial(W: Work, x: number): void {
  const M = new THREE.Matrix4().makeTranslation(x, SHELF, 0);
  const sides = 28;
  const R = GLASS;
  turn(W, [[0, 0.014], [R - 0.03, 0.014], [R - 0.012, 0.022], [R - 0.007, 0.042], [R - 0.007, 0.3], [0, 0.3]], "liquid", { matrix: M, sides, crease: 0.9 });
  turn(W, [[0, 0.004], [R - 0.03, 0.004], [R - 0.009, 0.014], [R, 0.04], [R, 0.4], [R - 0.006, 0.424], [0.052, 0.44], [0.044, 0.45], [0.044, 0.5]], "glass", { matrix: M, sides, crease: 0.9 });
  stack(W, [[PALE, 0.012, 0.054, 0.062], [PALE, 0.075, 0.062], [PALE, 0.008, 0.062, 0.056], [BRONZE, 0.05, 0.046], [BRONZE, 0.008, 0.046, 0.04]],
    { matrix: new THREE.Matrix4().makeTranslation(x, SHELF + 0.462, 0), sides });
  stack(W, [["gold", 0.04, R + 0.014, R + 0.007]], { matrix: M, sides, open: "end" });
}

/** Builds a Capitol medicine kit of width `size` metres holding `vials` glass vials. */
export function makeMedicine({ size = 0.32, seed = 1, vials = 3, materials = null }: MedicineOptions = {}): ItemProp {
  const mats = materials ?? itemMaterials({ seed });
  const W = new Work(rng(seed * 29 + 7), { tile: 0.6, frame: 0.004 });
  const width = 0.085 + vials * PITCH;
  const at = (x: number, y: number, z: number): THREE.Matrix4 => new THREE.Matrix4().makeTranslation(x, y, z);

  box(W, [width, SHELF, 0.2], at(width / 2, SHELF / 2, 0), "gold", { bevel: 0.006, side: { mat: "gold", tone: 0.8 } });
  box(W, [width - 0.08, RAIL - SHELF, 0.016], at(width / 2 + 0.02, (RAIL + SHELF) / 2, -0.086), { mat: "dark", frame: 0 });
  box(W, [width - 0.06, 0.03, 0.036], at(width / 2 + 0.03, RAIL, -0.078), "gold");
  box(W, [width - 0.06, 0.022, 0.022], at(width / 2 + 0.03, RAIL, 0.082), "gold");
  for (const z of [-0.078, 0.082]) box(W, [0.026, RAIL + 0.011 - SHELF, 0.026], at(width - 0.013, (RAIL + 0.011 + SHELF) / 2, z), "gold");
  box(W, [0.022, 0.022, 0.16], at(width - 0.013, RAIL, 0.002), "gold");
  for (let i = 0; i < vials; i++) vial(W, 0.058 + PITCH * (i + 0.5));

  const { wide, high } = CASE;
  const x0 = 0.06 - wide;
  slab(W, [[x0, 0.17], [x0, 0.36], [x0 + 0.13, high], [0.06, high], [0.06, 0], [x0 + 0.15, 0]], -0.05, 0.14, "cream", { bevel: 0.016, side: { mat: "dark", frame: 0.004 }, edge: { mat: "gold", tone: 0.85 } });
  cross(W, emblemOn(V(x0 + wide * 0.56, high * 0.5, 0.14), V(0, 0, 1), V(0, 1, 0), 0.17), { mat: "cream", tone: 0.74, frame: 0 }, { mat: "gold", tone: 0.7 });

  return finishItem("medicine", W, mats, { size, measure: width + wide - 0.06, owned: !materials });
}
