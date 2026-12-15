import * as THREE from "three";
import { range, rng } from "../../rng.ts";

/** Options for `litterShape`. Lengths in metres. */
export interface LitterOptions {
  readonly seed?: number;
  readonly count?: number;
  /** Scatter radius from origin, metres. */
  readonly spread?: number;
  /** Patch width range `[min, max]`, metres. */
  readonly size?: readonly [number, number];
}

/** Cluster of ground-hugging leaf/needle litter cards on `y = 0`, sampling the four quadrants of `map`. */
export function litterShape({ seed = 1, count = 8, spread = 0.5, size = [0.22, 0.4] }: LitterOptions = {}): THREE.BufferGeometry {
  const r = rng(seed * 1237 + 9), position: number[] = [], normal: number[] = [], uv: number[] = [], index: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = r() * 6.28, d = spread * Math.sqrt(r()), cx = Math.cos(a) * d, cz = Math.sin(a) * d;
    const half = range(r, size[0], size[1]) / 2, turn = r() * 6.28, c = Math.cos(turn) * half, s = Math.sin(turn) * half;
    const q = Math.floor(r() * 4), u0 = (q % 2) * 0.5, v0 = Math.floor(q / 2) * 0.5, y = 0.004 + 0.001 * (i % 5), base = position.length / 3;
    position.push(cx - c + s, y, cz - s - c, cx + c + s, y, cz + s - c, cx + c - s, y, cz + s + c, cx - c - s, y, cz - s + c);
    normal.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    uv.push(u0, v0, u0 + 0.5, v0, u0 + 0.5, v0 + 0.5, u0, v0 + 0.5);
    index.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}
