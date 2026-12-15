import * as THREE from "three";
import { rng } from "../../../../stage/kit/rng.ts";
import { itemMaterials, type ItemMaterialName, type ItemMaterials } from "./materials.ts";
import { finishItem, rod, slab, stack, sweep, V, Work, type ItemProp } from "./work.ts";

/** Capitol recurve bow, leaning quiver, and standalone flight arrow. */

export interface BowOptions {
  /** Bow tip-to-tip length in metres. */
  readonly size?: number;
  readonly seed?: number;
  /** Tilt angle leaning the bow over in radians (0 = upright). */
  readonly lean?: number;
  /** Include the quiver and arrows beside the bow. */
  readonly quiver?: boolean;
  readonly arrows?: number;
  readonly materials?: ItemMaterials | null;
}

export interface ArrowOptions {
  /** Arrow length in metres. */
  readonly size?: number;
  readonly seed?: number;
  readonly materials?: ItemMaterials | null;
}

type BowStation = readonly [number, number, number, number] | readonly [number, number, number, number, ItemMaterialName];

const HALF: readonly BowStation[] = [
  [-0.17, 0, 0.09, 0.05],
  [-0.169, 0.07, 0.092, 0.05, "wine"],
  [-0.1685, 0.078, 0.1, 0.055, "gold"],
  [-0.158, 0.13, 0.098, 0.05, "dark"],
  [-0.156, 0.138, 0.106, 0.055, "gold"],
  [-0.146, 0.165, 0.118, 0.046, "cream"],
  [-0.105, 0.26, 0.092, 0.036, "cream"],
  [-0.05, 0.345, 0.07, 0.03, "cream"],
  [0, 0.41, 0.054, 0.026, "cream"],
  [0.03, 0.455, 0.042, 0.022, "cream"],
  [0.04, 0.49, 0.034, 0.019, "cream"],
  [0.03, 0.522, 0.026, 0.016, "gold"],
  [0.008, 0.548, 0.005, 0.005, "gold"],
];
const NOCK = [0.054, 0.488] as const;
const ARROW = 0.5;
const TAU = Math.PI * 2;

function section([x, y, deep, thick]: readonly [number, number, number, number], ahead: readonly [number, number], M: THREE.Matrix4): THREE.Vector3[] {
  const l = Math.hypot(ahead[0], ahead[1]);
  const nx = ahead[1] / l;
  const ny = -ahead[0] / l;
  return ([[0.5, 0], [0.4, 0.5], [-0.4, 0.5], [-0.5, 0], [-0.4, -0.5], [0.4, -0.5]] as const)
    .map(([d, t]) => V(x + nx * d * deep, y + ny * d * deep, t * thick).applyMatrix4(M));
}

function sections(line: readonly (readonly [number, number, number, number])[], M: THREE.Matrix4): THREE.Vector3[][] {
  return line.map((p, i) => {
    const a = line[Math.max(i - 1, 0)] as readonly [number, number, number, number];
    const b = line[Math.min(i + 1, line.length - 1)] as readonly [number, number, number, number];
    return section(p, [b[0] - a[0], b[1] - a[1]], M);
  });
}

function arrow(W: Work, from: THREE.Vector3, dir: THREE.Vector3, spin: number): void {
  const L = ARROW;
  const up = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.clone().normalize());
  const M = new THREE.Matrix4().compose(from, up, V(1, 1, 1)).multiply(new THREE.Matrix4().makeRotationY(spin));
  stack(W, [["gold", 0.036, 0.0005, 0.01], ["gold", 0.01, 0.01, 0.0042], ["gold", L - 0.058, 0.0042], [{ mat: "gold", tone: 1.15 }, 0.012, 0.0062]], { matrix: M, sides: 8 });
  const vane = { mat: "cream", frame: 0, tone: 1.08 } as const;
  for (let i = 0; i < 3; i++) {
    const leaf = M.clone().multiply(new THREE.Matrix4().makeRotationY((i / 3) * TAU));
    slab(W, [[0.004, L - 0.108], [0.03, L - 0.09], [0.004, L - 0.02]], -0.0014, 0.0014, vane, { matrix: leaf, side: { mat: "gold", tone: 0.9 } });
  }
}

/** Builds a standalone flight arrow centred at the origin along x, pointing toward +x. */
export function makeArrow({ size = 0.5, seed = 1, materials = null }: ArrowOptions = {}): ItemProp {
  const mats = materials ?? itemMaterials({ seed });
  const W = new Work(rng(seed * 17 + 3), { tile: 0.3, frame: 0.0032 });
  arrow(W, V(ARROW / 2, 0, 0), V(-1, 0, 0), 0.4);
  return { ...finishItem("arrow", W, mats, { size, measure: ARROW, rest: false, owned: !materials }), mount: "air" };
}

/** Builds a Capitol marble-and-gold recurve bow (and optional quiver of arrows) of length `size` metres. */
export function makeBow({ size = 1.15, seed = 1, lean = 0.87, quiver = true, arrows = 5, materials = null }: BowOptions = {}): ItemProp {
  const mats = materials ?? itemMaterials({ seed });
  const r = rng(seed * 31 + 9);
  const W = new Work(r, { tile: 0.3, frame: 0.0032 });
  const M = new THREE.Matrix4().makeRotationZ(-lean);

  const line: [number, number, number, number][] = [
    ...HALF.slice(1).reverse().map(([x, y, d, t]): [number, number, number, number] => [x, -y, d, t]),
    ...HALF.map(([x, y, d, t]): [number, number, number, number] => [x, y, d, t]),
  ];
  const mid = HALF.length - 1;
  sweep(W, sections(line, M), (i, j, part) => {
    const what = HALF[i < mid ? mid - i : i - mid + 1]?.[4] as ItemMaterialName;
    if (part === "cap" || what === "gold") return "gold";
    if (what !== "cream") return { mat: what, frame: 0.0026 };
    return { mat: "cream", tone: j === 1 || j === 4 ? 1 : j === 2 || j === 3 ? 0.74 : 0.86 };
  }, { along: true });
  rod(W, V(NOCK[0], NOCK[1], 0).applyMatrix4(M), V(NOCK[0], -NOCK[1], 0).applyMatrix4(M), 0.0022, "gold", { sides: 6 });

  if (quiver) {
    const ground = W.bounds().min.y;
    const H = 0.33;
    const BAND = 0.075;
    const SUNK = 0.035;
    const Q = new THREE.Matrix4().makeTranslation(0.28, ground, -0.14).multiply(new THREE.Matrix4().makeRotationZ(-0.26)).multiply(new THREE.Matrix4().makeRotationY(-0.5));
    const ring = (y: number, grow = 0): THREE.Vector3[] => {
      const k = y / H;
      const a = 0.08 + 0.02 * k + grow;
      const b = 0.062 + 0.014 * k + grow;
      return ([[-a, -b], [a, -b], [a, b], [-a, b]] as const).map(([x, z]) => V(x, y, z).applyMatrix4(Q));
    };
    const face = (j: number) => (j === 2 ? ("cream" as const) : ({ mat: "dark", frame: 0.0032 } as const));
    sweep(W, [ring(0), ring(H - BAND)], (_i, j, part) => (part === "cap" ? { mat: "gold", tone: 0.5 } : face(j)));
    sweep(W, [ring(H - BAND, 0.0015), ring(H, 0.0015)], (_i, _j, part) => (part === "cap" ? "gold" : { mat: "wine", frame: 0.003 }));
    const lip = ring(H + 0.0005, -0.008);
    const well = ring(H - SUNK, -0.008);
    const axis = V(0, H - SUNK / 2, 0).applyMatrix4(Q);
    for (let j = 0; j < 4; j++) W.poly([lip[j] as THREE.Vector3, lip[(j + 1) % 4] as THREE.Vector3, well[(j + 1) % 4] as THREE.Vector3, well[j] as THREE.Vector3], "shadow", axis, { flip: true });
    W.poly(well, "shadow", V(0, H - 1, 0).applyMatrix4(Q));
    for (let i = 0; i < arrows; i++) {
      const k = arrows > 1 ? i / (arrows - 1) - 0.5 : 0;
      const z = i % 2 ? 0.02 : -0.02;
      const from = V(k * 0.08, 0.03, z).applyMatrix4(Q);
      const dir = V(k * 0.2 + (r() - 0.5) * 0.03, 1, z * 2).transformDirection(Q);
      arrow(W, from, dir, r() * 2);
    }
  }

  const tipY = (HALF[HALF.length - 1] as BowStation)[1];
  return finishItem("bow", W, mats, { size, measure: tipY * 2, owned: !materials });
}
