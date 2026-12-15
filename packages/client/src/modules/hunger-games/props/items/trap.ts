import * as THREE from "three";
import { rng } from "../../../../stage/kit/rng.ts";
import { itemMaterials, type ItemMaterials } from "./materials.ts";
import { box, finishItem, sweep, turn, V, Work, type ItemProp, type Paint, type Point2 } from "./work.ts";

/** Capitol snare trap: bronze-and-dark-marble jaw ring with cream-marble teeth, hinge brackets, latch, and central tread plate. */

export interface TrapOptions {
  /** Outer trap diameter in metres. */
  readonly size?: number;
  readonly seed?: number;
  readonly materials?: ItemMaterials | null;
}

const N = 16;
const R = 0.455;
const HALF = 0.045;
const HIGH = 0.07;
const TOOTH = { high: 0.15, share: 0.4, thick: 0.017 } as const;
const HINGES = [4, 12] as const;
const LATCH = [1, 2] as const;
const BRONZE = { mat: "gold", tone: 0.62 } as const;
const DEEP = { mat: "gold", tone: 0.4 } as const;
const INLAY = { mat: "dark", frame: 0.004 } as const;

const STEP = (Math.PI * 2) / N;
const at = (r: number, y: number, a: number): THREE.Vector3 => V(Math.sin(a) * r, y, Math.cos(a) * r);
const cut = (k: number, outline: readonly Point2[]): THREE.Vector3[] => outline.map(([r, y]) => at(r, y, (k - 0.5) * STEP));

/** Builds a Capitol marble-and-bronze jaw trap of diameter `size` metres. */
export function makeTrap({ size = 0.62, seed = 1, materials = null }: TrapOptions = {}): ItemProp {
  const mats = materials ?? itemMaterials({ seed });
  const W = new Work(rng(seed * 37 + 11), { tile: 0.45, frame: 0.0034 });

  const BAND: readonly Point2[] = [[R - HALF, 0], [R + HALF, 0], [R + HALF, HIGH], [R - HALF, HIGH]];
  sweep(W, Array.from({ length: N }, (_, k) => cut(k, BAND)), (i, j) => (j === 2 ? { mat: "gold", tone: 0.82 } : j === 1 ? (i % 2 ? BRONZE : INLAY) : DEEP), { loop: true });

  const out = R + HALF + 0.006;
  const inn = R - HALF - 0.006;
  const BLOCK: readonly Point2[] = [[inn, 0], [out, 0], [out, 0.098], [out - 0.02, 0.118], [inn + 0.02, 0.118], [inn, 0.098]];
  sweep(
    W,
    Array.from({ length: LATCH.length + 1 }, (_, i) => cut(LATCH[0] + i, BLOCK)),
    (_i, j, part) => (part === "cap" ? BRONZE : j === 1 ? { mat: "dark", frame: 0.006 } : j === 5 || j === 0 ? DEEP : { mat: "gold", tone: 0.85 }),
  );

  for (let k = 0; k < N; k++) {
    if ((HINGES as readonly number[]).includes(k) || (LATCH as readonly number[]).includes(k)) continue;
    const a0 = (k - TOOTH.share) * STEP;
    const a1 = (k + TOOTH.share) * STEP;
    const base = [at(R - TOOTH.thick, HIGH, a0), at(R + TOOTH.thick, HIGH, a0), at(R + TOOTH.thick, HIGH, a1), at(R - TOOTH.thick, HIGH, a1)];
    const point = at(R, HIGH + TOOTH.high, k * STEP);
    const heart = at(R, HIGH + 0.03, k * STEP);
    for (let j = 0; j < 4; j++) W.poly([base[j] as THREE.Vector3, base[(j + 1) % 4] as THREE.Vector3, point], "cream", heart);
  }

  for (const k of HINGES) {
    const a = k * STEP;
    const p = at(R, 0.045, a);
    box(W, [0.085, 0.09, HALF * 2], new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeRotationY(a)), { mat: "gold", tone: 0.8 }, { bevel: 0.008, side: BRONZE });
  }

  box(W, [(R - HALF) * 2, 0.02, 0.062], new THREE.Matrix4().makeTranslation(0, 0.066, 0), BRONZE);
  for (const a of [0.72, -0.72]) box(W, [0.034, 0.024, (R - HALF) * 2], new THREE.Matrix4().makeRotationY(a).setPosition(0, 0.03, 0), DEEP);
  turn(W, [[0, 0], [0.07, 0], [0.07, 0.022], [0.04, 0.034], [0.04, 0.08]], DEEP, { sides: 8, smooth: false });
  const TREAD: readonly Point2[] = [[0.04, 0.076], [0.138, 0.09], [0.152, 0.09], [0.152, 0.106], [0.14, 0.113], [0.034, 0.126], [0.02, 0.134], [0, 0.134]];
  const paints: readonly Paint[] = [DEEP, DEEP, "gold", "gold", { mat: "cream", rims: [true, false, true, false] }, "gold", "gold"];
  turn(W, TREAD, (i) => paints[i] as Paint, { sides: 10, smooth: false });

  return finishItem("trap", W, mats, { size, measure: (R + HALF) * 2, owned: !materials });
}
