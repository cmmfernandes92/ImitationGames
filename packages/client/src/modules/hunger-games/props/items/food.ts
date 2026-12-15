import * as THREE from "three";
import { rng } from "../../../../stage/kit/rng.ts";
import { emblemOn, wheat } from "./emblems.ts";
import { itemMaterials, type ItemMaterials } from "./materials.ts";
import { box, finishItem, stack, turn, V, Work, type ItemProp } from "./work.ts";

/** Capitol ration pack: marble-cased ration bricks bound in wine lacquer and a dark-marble canister embossed with wheat. */

export interface FoodOptions {
  /** Overall pack width in metres. */
  readonly size?: number;
  readonly seed?: number;
  readonly materials?: ItemMaterials | null;
}

const PROUD = 0.0016;
const stand = (at: THREE.Vector3, yaw = 0): THREE.Matrix4 =>
  new THREE.Matrix4().makeTranslation(at.x, at.y, at.z).multiply(new THREE.Matrix4().makeRotationY(yaw));
const LAID = new THREE.Matrix4().makeRotationX(-Math.PI / 2);

interface BrickOptions {
  readonly band?: readonly [number, number] | null;
  readonly mark?: { readonly at: number; readonly size: number; readonly turn: number } | null;
}

function brick(W: Work, M: THREE.Matrix4, [l, h, w]: readonly [number, number, number], { band = [0, 0.3], mark = null }: BrickOptions = {}): void {
  const lay = M.clone().multiply(LAID);
  box(W, [l, w, h], lay, "cream", { bevel: 0.009 });
  if (band) {
    const wine = { mat: "wine", frame: 0 } as const;
    const round = lay.clone().multiply(new THREE.Matrix4().makeTranslation(band[0] * l, 0, 0));
    box(W, [l * band[1], w + PROUD * 2, h + PROUD * 2], round, wine, { side: (j) => (j % 2 ? "gold" : wine) });
  }
  if (mark) {
    const up = V(0, 1, 0).transformDirection(M);
    const toward = V(Math.cos(mark.turn), 0, -Math.sin(mark.turn)).transformDirection(M);
    wheat(W, emblemOn(V(mark.at * l, h / 2, 0).applyMatrix4(M), up, toward, mark.size), { mat: "gold", tone: 0.45 });
  }
}

/** Builds a Capitol ration pack (bricks and canister) of width `size` metres. */
export function makeFood({ size = 0.34, seed = 1, materials = null }: FoodOptions = {}): ItemProp {
  const mats = materials ?? itemMaterials({ seed });
  const W = new Work(rng(seed * 23 + 1), { tile: 0.55, frame: 0.0035 });

  const TALL = 0.2;
  const THIN = 0.05;
  brick(W, stand(V(-0.18, TALL / 2, 0.08), 0.16), [0.44, TALL, 0.27]);
  brick(W, stand(V(0.16, 0.085, 0.22), -0.42), [0.3, 0.17, 0.22]);
  brick(W, stand(V(-0.12, TALL + PROUD + THIN / 2, 0.07), 0.5), [0.44, THIN, 0.25], { band: [0.33, 0.17], mark: { at: -0.1, size: 0.2, turn: 0.5 } });

  const C = new THREE.Matrix4().makeTranslation(0.27, 0, -0.14);
  const top = stack(W, [
    ["gold", 0.008, 0.196, 0.206], ["gold", 0.052, 0.206], ["gold", 0.008, 0.206, 0.199],
    ["dark", 0.3, 0.196],
    ["gold", 0.012, 0.201], [{ mat: "gold", tone: 0.35 }, 0.012, 0.19],
    ["gold", 0.082, 0.214], ["gold", 0.008, 0.214, 0.207],
  ], { matrix: C, sides: 44, open: "end" });
  turn(W, [[0.207, top], [0.186, top], [0.178, top - 0.016], [0, top - 0.016]], (i) => (i === 2 ? "dark" : "gold"), { matrix: C, sides: 44 });
  wheat(W, emblemOn(V(0.27, top - 0.016, -0.14), V(0, 1, 0), V(-0.5, 0, -1), 0.25), "gold");

  return finishItem("food", W, mats, { size, owned: !materials });
}
