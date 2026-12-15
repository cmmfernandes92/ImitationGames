import * as THREE from "three";
import { rng } from "../../../../stage/kit/rng.ts";
import { itemMaterials, type ItemMaterials } from "./materials.ts";
import { finishItem, sweep, V, Work, type ItemProp } from "./work.ts";

/** Capitol dagger: faceted cream-marble blade, hooked gold quillon, hexagonal wine-lacquer grip, and curled gold pommel. */

export interface KnifeOptions {
  /** Total length in metres. */
  readonly size?: number;
  readonly seed?: number;
  /** Pitch angle raising the grip in radians (0 = lying level). */
  readonly tilt?: number;
  readonly materials?: ItemMaterials | null;
}

const LENGTH = 1;
const BLADE = 0.6;
const HANDLE = { at: [0.69, 0.108] as const, drop: 0.14 };
const GRIP: readonly (readonly [number, number, number, number])[] = [
  [0, -0.1, 0.105, 0.03], [0.07, -0.088, 0.107, 0.034], [0.14, -0.092, 0.11, 0.035], [0.2, -0.078, 0.112, 0.032],
];
const BEAK: readonly (readonly [number, number, number])[] = [
  [0.2, 0.012, 1.06], [0.23, 0.008, 0.92], [0.252, -0.03, 0.66], [0.246, -0.08, 0.36], [0.222, -0.114, 0.05],
];
const QUILLON: readonly (readonly [number, number, number])[] = [
  [0.648, 0.012, 1], [0.672, -0.05, 0.85], [0.71, -0.098, 0.5], [0.752, -0.116, 0.06],
];

function along(
  line: readonly (readonly [number, number, number])[],
  shape: readonly (readonly [number, number])[],
  place: (x: number, y: number, z: number) => THREE.Vector3,
): THREE.Vector3[][] {
  return line.map(([x, y, k], i) => {
    const a = line[Math.max(i - 1, 0)] as readonly [number, number, number];
    const b = line[Math.min(i + 1, line.length - 1)] as readonly [number, number, number];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nx = -(b[1] - a[1]) / l;
    const ny = (b[0] - a[0]) / l;
    return shape.map(([v, w]) => place(x + nx * v * k, y + ny * v * k, w * k));
  });
}

/** Builds a Capitol marble-and-gold knife of length `size` metres. */
export function makeKnife({ size = 0.36, seed = 1, tilt = 0.3, materials = null }: KnifeOptions = {}): ItemProp {
  const mats = materials ?? itemMaterials({ seed });
  const W = new Work(rng(seed * 17 + 3), { tile: 0.34, frame: 0.004, tone: 0.045 });
  const M = new THREE.Matrix4().makeRotationZ(tilt);
  const P = (x: number, y: number, z = 0): THREE.Vector3 => V(x, y, z).applyMatrix4(M);
  const H = M.clone().multiply(new THREE.Matrix4().makeTranslation(HANDLE.at[0], HANDLE.at[1], 0)).multiply(new THREE.Matrix4().makeRotationZ(-HANDLE.drop));
  const G = (x: number, y: number, z = 0): THREE.Vector3 => V(x, y, z).applyMatrix4(H);

  const point = P(0, 0);
  const heart = P(0.4, 0.06);
  const edge = P(BLADE + 0.012, -0.03);
  const ridge: [THREE.Vector3, THREE.Vector3] = [P(BLADE, 0.09, 0.02), P(BLADE, 0.09, -0.02)];
  const back: [THREE.Vector3, THREE.Vector3] = [P(BLADE - 0.012, 0.17, 0.007), P(BLADE - 0.012, 0.17, -0.007)];
  for (const s of [0, 1] as const) {
    W.poly([point, ridge[s], edge], "cream", heart);
    W.poly([point, back[s], ridge[s]], { mat: "cream", tone: 0.56 }, heart);
  }
  W.poly([point, back[0], back[1]], { mat: "gold", tone: 0.85 }, heart);

  const swell = [G(-0.004, -0.108), G(0.002, 0.004, 0.035), G(-0.002, 0.118, 0.022), G(-0.002, 0.118, -0.022), G(0.002, 0.004, -0.035)];
  sweep(W, [[edge, ridge[0], back[0], back[1], ridge[1]], swell], "cream", { along: true });
  const grown = (ring: readonly THREE.Vector3[], by: number, dx: number): THREE.Vector3[] =>
    ring.map((p) => p.clone().sub(G(0, 0)).multiplyScalar(by).add(G(dx, 0)));
  sweep(W, [grown(swell, 1.05, 0), grown(swell, 1.05, 0.009)], { mat: "gold", tone: 0.8 });

  sweep(W, along(QUILLON, [[0.024, 0], [0, 0.017], [-0.024, 0], [0, -0.017]], P), { mat: "gold", tone: 0.9 });

  const six = (under: number, over: number, half: number): [number, number][] => {
    const waist = (under + over) / 2;
    return ([[over, 0.7], [waist, 1], [under, 0.55], [under, -0.55], [waist, -1], [over, -0.7]] as const).map(([y, k]) => [y, k * half]);
  };
  sweep(W, GRIP.map(([x, under, over, half]) => six(under, over, half).map(([y, z]) => G(x, y, z))), { mat: "wine", frame: 0.003 }, { along: true });
  sweep(
    W,
    GRIP.map(([x, , over, half]) => ([[over - 0.004, 0.6], [over + 0.011, 0.6], [over + 0.011, -0.6], [over - 0.004, -0.6]] as const).map(([y, k]) => G(x, y, k * half))),
    (_i, _j, part) => (part === "cap" ? "gold" : { mat: "dark", frame: 0.0035 }),
    { along: true },
  );

  const [, under, over, half] = GRIP[GRIP.length - 1] as readonly [number, number, number, number];
  const mid = (under + over) / 2;
  sweep(W, along(BEAK.map(([x, y, k]) => [x, y + mid, k] as const), six(under - mid, over - mid, half), G), { mat: "gold", tone: 0.9 });

  return finishItem("knife", W, mats, { size, measure: LENGTH, owned: !materials });
}
