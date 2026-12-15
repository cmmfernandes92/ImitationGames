import * as THREE from "three";
import { range, rng } from "../../rng.ts";

/** Options for `tuftShape`. Lengths in metres, colours linear RGB. */
export interface TuftOptions {
  readonly seed?: number;
  readonly blades?: number;
  readonly height?: number;
  /** Horizontal tip fan-out radius, metres. */
  readonly spread?: number;
  readonly width?: number;
  readonly root?: readonly [number, number, number];
  readonly tip?: readonly [number, number, number];
}

/** Grass tuft of tapered 3D blades rooted at the origin, with `position`, `normal`, `color` and `aBend`. */
export function tuftShape({ seed = 1, blades = 14, height = 0.32, spread = 0.2, width = 0.014, root = [0.16, 0.11, 0.04], tip = [0.62, 0.46, 0.17] }: TuftOptions = {}): THREE.BufferGeometry {
  const r = rng(seed * 911 + 5), position: number[] = [], normal: number[] = [], color: number[] = [], bend: number[] = [];
  const STEPS = 3;
  for (let b = 0; b < blades; b++) {
    const a = r() * Math.PI * 2, out = range(r, 0.25, 1) * spread, h = height * range(r, 0.55, 1.1), w = width * range(r, 0.7, 1.3);
    const dx = Math.cos(a), dz = Math.sin(a), sx = -dz, sz = dx, rx = dx * 0.03 * r(), rz = dz * 0.03 * r();
    const shade = range(r, 0.75, 1.15);
    const point = (t: number, side: number): void => {
      const lean = out * t * t, half = w * (1 - t) * side;
      position.push(rx + dx * lean + sx * half, h * t * (1 - 0.18 * t), rz + dz * lean + sz * half);
      normal.push(dx * 0.35, 0.94, dz * 0.35);
      color.push((root[0] + (tip[0] - root[0]) * t) * shade, (root[1] + (tip[1] - root[1]) * t) * shade, (root[2] + (tip[2] - root[2]) * t) * shade);
      bend.push(t);
    };
    for (let s = 0; s < STEPS; s++) {
      const t0 = s / STEPS, t1 = (s + 1) / STEPS;
      point(t0, -1); point(t0, 1); point(t1, 1);
      point(t0, -1); point(t1, 1); point(t1, -1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  g.setAttribute("aBend", new THREE.Float32BufferAttribute(bend, 1));
  return g;
}
