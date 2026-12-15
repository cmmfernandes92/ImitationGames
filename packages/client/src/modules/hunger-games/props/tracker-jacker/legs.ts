import type * as THREE from "three";
import { sweep, V } from "../../../../stage/kit/facets.ts";
import type { Random } from "../../../../stage/kit/rng.ts";
import type { JackerMaterials, LegRig, PieceBuilder } from "./types.ts";

const LEGS = [
  { hip: [0.07, 0.245, 0.235], foot: [0.23, 0, 0.44], a: 0.2, b: 0.27, tuck: [0.05, -0.17, 0.07] },
  { hip: [0.078, 0.24, 0.15], foot: [0.33, 0, 0.14], a: 0.22, b: 0.28, tuck: [0.09, -0.21, -0.04] },
  { hip: [0.07, 0.245, 0.07], foot: [0.29, 0, -0.24], a: 0.26, b: 0.34, tuck: [0.07, -0.22, -0.22] },
] as const;

/** Builds three symmetric pairs of articulated thigh, shin, and toe segments. */
export function buildLegs(
  root: THREE.Group,
  r: Random,
  piece: PieceBuilder,
  materials: JackerMaterials,
): LegRig[] {
  const { DEEP, GOLD } = materials;
  const stick = (name: string, length: number, from: number, to: number, color: THREE.Color): THREE.Group =>
    piece(name, root, V(0, 0, 0), (_F, G) => {
      const ring = (w: number, y: number): THREE.Vector3[] => [V(0, y, w), V(w, y, 0), V(0, y, -w), V(-w, y, 0)];
      sweep(G, [ring(from, 0.006), ring(to, -length)], color, { tone: 0.12 });
    });

  const legs: LegRig[] = [];
  for (const side of [1, -1]) {
    LEGS.forEach((L, i) => {
      const flip = (v: readonly [number, number, number]): THREE.Vector3 => V(v[0] * side, v[1], v[2]);
      const name = `leg-${side > 0 ? "left" : "right"}-${i + 1}`;
      legs.push({
        hip: flip(L.hip),
        foot: flip(L.foot),
        tuck: flip(L.tuck),
        a: L.a,
        b: L.b,
        side,
        sway: r() * 6,
        thigh: stick(`${name}-thigh`, L.a, 0.022, 0.015, DEEP),
        shin: stick(`${name}-shin`, L.b, 0.016, 0.01, GOLD),
        toe: stick(`${name}-toe`, 0.1, 0.01, 0.004, GOLD),
      });
    });
  }
  return legs;
}
