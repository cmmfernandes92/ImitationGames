import * as THREE from "three";
import type { Lattice } from "./land.ts";

/**
 * Pure geometry half of `water.ts` (ADR 31): water surface and level pool geometry carrying position, normal,
 * `aDepth`, `aFlow`, and `aFroth`.
 */

/** Water's geometry from loose lists: positions [x, y, z…], depths, flows [x, z…], froths; `index` the triangles. */
export function waterGeometry({ position, depth, flow, froth, index, normal = null }: {
  position: readonly number[]; depth: readonly number[]; flow: readonly number[]; froth: readonly number[]; index: number[]; normal?: readonly number[] | null;
}): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("aDepth", new THREE.Float32BufferAttribute(depth, 1));
  g.setAttribute("aFlow", new THREE.Float32BufferAttribute(flow, 2));
  g.setAttribute("aFroth", new THREE.Float32BufferAttribute(froth, 1));
  g.setIndex(index);
  if (normal) g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  else g.computeVertexNormals();
  return g;
}

/** A pool over a land. */
export interface PoolOptions {
  readonly lattice: Lattice;
  /** The land's height at each lattice point (`makeLand`'s `heights`). */
  readonly heights: Float32Array;
  /** The water's level, metres. */
  readonly level: number;
  /** A triangle is water if its lowest point is under `level + margin`. */
  readonly margin?: number;
  /** Over that many metres in from the lattice's edge the water thins to nothing (0: it doesn't). */
  readonly edge?: number;
  /** Which way it runs at (x, z): [x, z], metres a second. */
  readonly flow?: (x: number, z: number) => readonly [number, number];
}

/** Level water over a land, wherever the land lies below `level`. */
export function poolGeometry({ lattice, heights, level, margin = 0.03, edge = 0, flow = () => [0, 0] }: PoolOptions): THREE.BufferGeometry {
  const { x, z, inset, triangles } = lattice, seen = new Map<number, number>();
  const position: number[] = [], depth: number[] = [], run: number[] = [], froth: number[] = [], index: number[] = [];
  const h = (i: number): number => heights[i] as number;
  const use = (i: number): number => {
    let k = seen.get(i);
    if (k === undefined) {
      k = depth.length; seen.set(i, k);
      const xi = x[i] as number, zi = z[i] as number;
      position.push(xi, level, zi); depth.push((level - h(i)) * (edge ? Math.min(1, (inset[i] as number) / edge) : 1)); run.push(...flow(xi, zi)); froth.push(0);
    }
    return k;
  };
  for (let t = 0; t < triangles.length; t += 3) {
    const a = triangles[t] as number, b = triangles[t + 1] as number, c = triangles[t + 2] as number;
    if (Math.min(h(a), h(b), h(c)) < level + margin) index.push(use(a), use(b), use(c));
  }
  return waterGeometry({ position, depth, flow: run, froth, index });
}
