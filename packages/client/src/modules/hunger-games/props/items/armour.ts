import * as THREE from "three";
import { rng } from "../../../../stage/kit/rng.ts";
import { itemMaterials, type ItemMaterials } from "./materials.ts";
import { box, finishItem, planar, sweep, V, Work, type ItemProp, type Paint } from "./work.ts";

/** Capitol cuirass and pauldrons: dark-marble shell overlaid with cream-marble plates, wine straps and gold buckles. */

export interface ArmourOptions {
  /** Waist-to-collar height in metres. */
  readonly size?: number;
  readonly seed?: number;
  readonly materials?: ItemMaterials | null;
}

const TAU = Math.PI * 2;
const DARK = { mat: "dark", frame: 0.004 } as const;
const WINE = { mat: "wine", frame: 0.003 } as const;
const ROUND = [true, false, true, false] as const;
const mirror = (p: THREE.Vector3): THREE.Vector3 => V(-p.x, p.y, p.z);

const girth = (y: number, wide: number, front: number, back: number): THREE.Vector3[] =>
  ([
    [0, front], [0.72 * wide, 0.7 * front], [wide, 0], [0.72 * wide, -0.72 * back],
    [0, -back], [-0.72 * wide, -0.72 * back], [-wide, 0], [-0.72 * wide, 0.7 * front],
  ] as const).map(([x, z]) => V(x, y, z));

const COLLAR = 12;
const collarAt = (k: number): { foot: THREE.Vector3; rim: THREE.Vector3 } => {
  const a = (k / COLLAR) * TAU;
  const fore = Math.max(0, Math.cos(a));
  return {
    foot: V(Math.sin(a) * 0.175, 0.865 - 0.065 * fore * fore, Math.cos(a) * (fore ? 0.25 : 0.215)),
    rim: V(Math.sin(a) * 0.2, 1 - 0.13 * fore ** 1.5, Math.cos(a) * (fore ? 0.205 : 0.19)),
  };
};

const CAP = {
  at: V(0.42, 0.785, 0),
  lean: 0.6,
  wide: 0.205,
  deep: 0.275,
  rings: [[1, 0], [0.74, 0.092], [0.36, 0.14]] as readonly (readonly [number, number])[],
  lip: [0.92, -0.034] as readonly [number, number],
};
const LAMES: readonly (readonly [number, number, number, number])[] = [
  [0.7, 0.57, 0.132, 0.168],
  [0.61, 0.48, 0.128, 0.16],
  [0.52, 0.4, 0.122, 0.152],
];
const ARM = { x: 0.43, reach: 1.5, parts: 6 } as const;

/** Builds Capitol cuirass armour of waist-to-collar height `size` metres. */
export function makeArmour({ size = 0.6, seed = 1, materials = null }: ArmourOptions = {}): ItemProp {
  const mats = materials ?? itemMaterials({ seed });
  const W = new Work(rng(seed * 43 + 17), { tile: 0.6, frame: 0.0045 });
  const HEART = V(0, 0.5, 0);
  const both = (points: readonly THREE.Vector3[], paint: Paint, inside = HEART, options?: { readonly flip?: boolean }): void => {
    W.poly(points, paint, inside, options);
    W.poly(points.map(mirror), paint, mirror(inside), options);
  };
  const sheet = (points: readonly THREE.Vector3[], paint: Paint, inside: THREE.Vector3): void => {
    both(points, paint, inside);
    both(points, "shadow", inside, { flip: true });
  };

  // Shell
  sweep(W, [girth(0.06, 0.225, 0.17, 0.15), girth(0.2, 0.22, 0.18, 0.16), girth(0.5, 0.33, 0.225, 0.19), girth(0.76, 0.34, 0.19, 0.18), girth(0.845, 0.2, 0.16, 0.16)], { mat: "dark", frame: 0 });

  // Chest
  const prow = V(0, 0.6, 0.36);
  const under = V(0, 0.4, 0.3);
  const c1 = V(0.15, 0.875, 0.165);
  const c3 = V(0.375, 0.6, 0.15);
  const [neck, c2] = planar(prow, c1, c3, V(0, 0.8, 0), V(0.335, 0.8, 0)) as [THREE.Vector3, THREE.Vector3];
  const [c4] = planar(prow, c3, under, V(0.3, 0.5, 0)) as [THREE.Vector3];
  const [flat] = planar(prow, c1, c3, V(0.18, 0.71, 0)) as [THREE.Vector3];
  const boss = V(flat.x, flat.y, flat.z + 0.03);
  ([[neck, c1], [c1, c2], [c2, c3], [c3, prow], [prow, neck]] as const).forEach(([a, b], i) => both([a, b, boss], { mat: "cream", tone: i % 2 ? 0.94 : 1 }));
  both([prow, c3, c4, under], { mat: "cream", tone: 0.88 });

  // Belly and side plates
  const b0 = V(0, 0.415, 0.285);
  const b1 = V(0.27, 0.505, 0.15);
  const tip = V(0, 0.07, 0.225);
  const [b2] = planar(b0, b1, tip, V(0.17, 0.2, 0)) as [THREE.Vector3];
  both([b0, b1, b2, tip], "cream");
  const s1 = V(0.335, 0.45, 0.05);
  const [s2] = planar(b1, s1, b2, V(0.265, 0.17, 0)) as [THREE.Vector3];
  both([b1, s1, s2, b2], DARK);

  // Back plates
  const k0 = V(0, 0.885, -0.228);
  const k1 = V(0.33, 0.8, -0.15);
  const k3 = V(0, 0.42, -0.262);
  const [k2] = planar(k0, k1, k3, V(0.36, 0.52, 0)) as [THREE.Vector3];
  both([k0, k1, k2, k3], "cream");
  const l0 = V(0, 0.45, -0.248);
  const l1 = V(0.3, 0.535, -0.165);
  const l3 = V(0, 0.06, -0.21);
  const [l2] = planar(l0, l1, l3, V(0.24, 0.12, 0)) as [THREE.Vector3];
  both([l0, l1, l2, l3], { mat: "cream", tone: 0.92 });

  // Standing collar
  const NECK = V(0, 0.92, 0);
  const drop = (p: THREE.Vector3): THREE.Vector3 => V(p.x * 0.86, 0.845, p.z * 0.86);
  for (let k = 0; k < COLLAR; k++) {
    const a = collarAt(k);
    const b = collarAt(k + 1);
    W.poly([a.foot, b.foot, b.rim, a.rim], { mat: "dark", frame: 0.007, rims: ROUND }, NECK);
    W.poly([a.rim, b.rim, drop(b.rim), drop(a.rim)], "shadow", NECK, { flip: true });
  }

  // Shoulder caps
  const seat = new THREE.Matrix4().makeTranslation(CAP.at.x, CAP.at.y, CAP.at.z).multiply(new THREE.Matrix4().makeRotationZ(-CAP.lean));
  const capRing = ([share, height]: readonly [number, number]): THREE.Vector3[] =>
    Array.from({ length: 6 }, (_, k) => {
      const a = ((k + 0.5) / 6) * TAU;
      return V(Math.cos(a) * CAP.wide * share, height, Math.sin(a) * CAP.deep * share).applyMatrix4(seat);
    });
  const rings = CAP.rings.map(capRing);
  const lip = capRing(CAP.lip);
  const core = V(0, 0.02, 0).applyMatrix4(seat);
  const ring0 = rings[0] as THREE.Vector3[];
  for (let k = 0; k < 6; k++) {
    const j = (k + 1) % 6;
    rings.slice(0, -1).forEach((ring, i) => {
      const next = rings[i + 1] as THREE.Vector3[];
      both([ring[k] as THREE.Vector3, ring[j] as THREE.Vector3, next[j] as THREE.Vector3, next[k] as THREE.Vector3], { mat: "cream", tone: i ? 1 : 0.9 }, core);
    });
    both([ring0[k] as THREE.Vector3, ring0[j] as THREE.Vector3, lip[j] as THREE.Vector3, lip[k] as THREE.Vector3], { mat: "gold", tone: 0.7 }, core);
  }
  both(rings[rings.length - 1] as THREE.Vector3[], "cream", core);
  both(lip, "shadow", V(0, 0.2, 0).applyMatrix4(seat));

  // Arm lames and wine tabs
  const arc = (y: number, radius: number, reach: number = ARM.reach, parts: number = ARM.parts): THREE.Vector3[] =>
    Array.from({ length: parts + 1 }, (_, i) => {
      const a = -reach + (2 * reach * i) / parts;
      return V(ARM.x + Math.cos(a) * radius, y, Math.sin(a) * radius * 1.15);
    });
  const hang = (top: readonly THREE.Vector3[], bottom: readonly THREE.Vector3[], paint: Paint, axis: THREE.Vector3): void => {
    for (let i = 0; i < top.length - 1; i++) sheet([top[i] as THREE.Vector3, top[i + 1] as THREE.Vector3, bottom[i + 1] as THREE.Vector3, bottom[i] as THREE.Vector3], paint, axis);
  };
  for (const [y0, y1, r0, r1] of LAMES) hang(arc(y0, r0), arc(y1, r1), { mat: "dark", frame: 0.006, rims: ROUND }, V(ARM.x, (y0 + y1) / 2, 0));
  hang(arc(0.44, 0.118, 0.95, 4), arc(0.33, 0.136, 0.95, 4), { mat: "wine", frame: 0.004, rims: ROUND }, V(ARM.x, 0.38, 0));

  // Shoulder straps and buckles
  const onChest = (x: number, y: number): THREE.Vector3 => {
    const [p] = planar(prow, c1, c3, V(x, y, 0)) as [THREE.Vector3];
    return V(p.x, p.y, p.z + 0.012);
  };
  const strap: readonly (readonly [THREE.Vector3, THREE.Vector3])[] = [
    [onChest(0.175, 0.73), onChest(0.275, 0.71)],
    [onChest(0.16, 0.868), onChest(0.265, 0.835)],
    [V(0.165, 0.905, 0.06), V(0.27, 0.872, 0.06)],
    [V(0.165, 0.905, -0.06), V(0.27, 0.872, -0.06)],
    [V(0.165, 0.86, -0.19), V(0.27, 0.82, -0.175)],
  ];
  for (let k = 0; k < strap.length - 1; k++) {
    const s0 = strap[k] as readonly [THREE.Vector3, THREE.Vector3];
    const s1 = strap[k + 1] as readonly [THREE.Vector3, THREE.Vector3];
    both([s0[0], s0[1], s1[1], s1[0]], { mat: "wine", frame: 0.004, rims: [k === 0, true, false, true] }, V(0.22, 0.6, 0));
  }
  const buckle = [onChest(0.165, 0.775), onChest(0.285, 0.752), onChest(0.28, 0.8), onChest(0.16, 0.823)].map((p) => V(p.x, p.y, p.z + 0.01));
  both(buckle, "gold", V(0.22, 0.6, 0));
  both(buckle.map((p, i) => p.clone().lerp(buckle[(i + 2) % 4] as THREE.Vector3, 0.22)).map((p) => V(p.x, p.y, p.z + 0.004)), { mat: "gold", tone: 0.55 }, V(0.22, 0.6, 0));

  // Belt and hip buckles
  sweep(W, [girth(0.065, 0.262, 0.205, 0.176), girth(0.14, 0.265, 0.21, 0.181)], () => ({ mat: "wine", frame: 0.004, rims: ROUND }), { caps: false });
  for (const s of [1, -1]) {
    const hip = new THREE.Matrix4().makeTranslation(0.232 * s, 0.1025, 0.078).multiply(new THREE.Matrix4().makeRotationY(1.11 * s));
    box(W, [0.1, 0.055, 0.02], hip, "gold", { bevel: 0.006 });
    box(W, [0.05, 0.05, 0.01], hip.clone().multiply(new THREE.Matrix4().makeTranslation(0.012 * s, -0.045, 0.002)), WINE);
  }

  return finishItem("armour", W, mats, { size, owned: !materials });
}
