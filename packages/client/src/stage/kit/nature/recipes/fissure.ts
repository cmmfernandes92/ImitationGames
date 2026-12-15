import * as THREE from "three";
import { range, rng } from "../../rng.ts";

/** Linear RGB triple, 0–1. */
type Rgb = readonly [number, number, number];

/** Colours of a fissure's dark crack, mineral lip, and outer stain (linear RGB). */
export interface FissureColors {
  readonly crack?: Rgb;
  readonly lip?: Rgb;
  readonly stain?: Rgb;
}

/** Options for `fissureShape`. Lengths in metres. */
export interface FissureOptions {
  /** Waypoints `[x, z]` along the ground. */
  readonly path: readonly (readonly [number, number])[];
  /** Ground height at `(x, z)`, metres. */
  readonly heightAt?: (x: number, z: number) => number;
  readonly seed?: number;
  /** Dark crack width `[min, max]`, metres. */
  readonly width?: readonly [number, number];
  /** Mineral stain reach beyond each lip, metres. */
  readonly stain?: number;
  /** Random lateral offset per stride, metres. */
  readonly jag?: number;
  /** Target spacing between fissure vertices, metres. */
  readonly stride?: number;
  /** Vertical lift above the ground surface, metres. */
  readonly lift?: number;
  readonly colors?: FissureColors;
}

/** Ground-hugging fissure ribbon geometry and interior points `[x, y, z]` where vapour can rise. */
export interface FissureResult {
  readonly geometry: THREE.BufferGeometry;
  readonly points: [number, number, number][];
}

/** Jagged surface fissure with mineral-stained lips, carrying RGBA vertex colours for `fissureMaterial`. */
export function fissureShape({
  path, heightAt = () => 0, seed = 1, width = [0.02, 0.05], stain = 0.16, jag = 0.09, stride = 0.16, lift = 0.004,
  colors = {},
}: FissureOptions): FissureResult {
  const crack: Rgb = colors.crack ?? [0.012, 0.01, 0.008];
  const lip: Rgb = colors.lip ?? [0.74, 0.52, 0.06];
  const stained: Rgb = colors.stain ?? [0.72, 0.66, 0.5];
  const r = rng(seed * 911 + 5);
  const way: [number, number][] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, az] = path[i] as readonly [number, number], [bx, bz] = path[i + 1] as readonly [number, number];
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / stride));
    for (let j = i ? 1 : 0; j <= n; j++) {
      const t = j / n, end = (i === 0 && j === 0) || (i === path.length - 2 && j === n), off = end ? 0 : range(r, -jag, jag);
      way.push([ax + (bx - ax) * t - ((bz - az) / len) * off, az + (bz - az) * t + ((bx - ax) / len) * off]);
    }
  }
  const position: number[] = [], color: number[] = [], index: number[] = [], points: [number, number, number][] = [];
  const n = way.length;
  let gape = range(r, 0.3, 1);
  for (let i = 0; i < n; i++) {
    const a = way[Math.max(0, i - 1)] as [number, number], b = way[Math.min(n - 1, i + 1)] as [number, number], cur = way[i] as [number, number];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / len, nz = (b[0] - a[0]) / len;
    gape = Math.min(1, Math.max(0, gape + range(r, -0.3, 0.3)));
    const taper = Math.min(1, i / 3, (n - 1 - i) / 3), half = (width[0] + (width[1] - width[0]) * gape) * 0.5 * taper;
    const reach = stain * taper * range(r, 0.6, 1.25), crust = half + 0.012 * taper + 0.001;
    const offs = [-(half + reach), -crust, -half, half, crust, half + reach] as const;
    const tint: readonly Rgb[] = [stained, lip, crack, crack, lip, stained], alpha = [0, 0.92, 1, 1, 0.92, 0] as const;
    for (let k = 0; k < 6; k++) {
      const x = cur[0] + nx * (offs[k] as number), z = cur[1] + nz * (offs[k] as number), warm = range(r, 0.82, 1.1);
      const col = tint[k] as Rgb;
      position.push(x, heightAt(x, z) + lift, z);
      color.push(col[0] * warm, col[1] * warm, col[2] * warm, (alpha[k] as number) * (k === 0 || k === 5 ? 1 : Math.min(1, taper * 2)));
    }
    if (i) { const q = (i - 1) * 6; for (let k = 0; k < 5; k++) index.push(q + k, q + k + 6, q + k + 1, q + k + 1, q + k + 6, q + k + 7); }
    if (i > 1 && i < n - 2) points.push([cur[0], heightAt(cur[0], cur[1]), cur[1]]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(color, 4));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const normal = geometry.getAttribute("normal");
  for (let i = 0; i < normal.count; i++) if (normal.getY(i) < 0) normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i));
  return { geometry, points };
}
