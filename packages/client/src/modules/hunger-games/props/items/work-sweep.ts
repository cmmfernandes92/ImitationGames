import * as THREE from "three";
import { inset, painter, V, type EdgePaint, type Paint, type Point2, type SweepPaint, type Work } from "./work-core.ts";

/**
 * Ring-sweep and extruded-slab geometry helpers (`sweep`, `slab`, `box`) for Capitol-issue items.
 */

const middle = (ring: readonly THREE.Vector3[]): THREE.Vector3 =>
  ring.reduce((c, p) => c.add(p), new THREE.Vector3()).divideScalar(ring.length);

/** Sweeps faces between equal-length convex rings of 3D points, with optional end caps, loop closure, and longitudinal framing. */
export function sweep(
  W: Work,
  rings: readonly (readonly THREE.Vector3[])[],
  paint: SweepPaint,
  { caps = true, loop = false, along = false }: { readonly caps?: boolean; readonly loop?: boolean; readonly along?: boolean } = {},
): void {
  const base = painter(paint);
  const all = loop ? [...rings, rings[0] as readonly THREE.Vector3[]] : rings;
  const color = !along
    ? base
    : (i: number, j: number, part: "side" | "cap"): Paint => {
        const p = base(i, j, part);
        return part === "cap" ? p : { rims: [false, true, false, true], ...(typeof p === "string" ? { mat: p } : p) };
      };
  const mids = all.map(middle);
  const n = (all[0] as readonly THREE.Vector3[]).length;
  for (let i = 0; i < all.length - 1; i++) {
    const inside = (mids[i] as THREE.Vector3).clone().lerp(mids[i + 1] as THREE.Vector3, 0.5);
    const ri = all[i] as readonly THREE.Vector3[];
    const rNext = all[i + 1] as readonly THREE.Vector3[];
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      W.poly([ri[j] as THREE.Vector3, ri[k] as THREE.Vector3, rNext[k] as THREE.Vector3, rNext[j] as THREE.Vector3], color(i, j, "side"), inside);
    }
  }
  if (caps && !loop) {
    W.poly(all[0] as readonly THREE.Vector3[], color(0, 0, "cap"), mids[1] as THREE.Vector3);
    W.poly(all[all.length - 1] as readonly THREE.Vector3[], color(all.length - 2, 1, "cap"), mids[mids.length - 2] as THREE.Vector3);
  }
}

/** Extrudes a 2D convex outline from `z0` to `z1`, with optional bevelled edges and transform `matrix`. */
export function slab(
  W: Work,
  outline: readonly Point2[],
  z0: number,
  z1: number,
  paint: Paint,
  { matrix = null, bevel = 0, side = paint, edge = side }: { readonly matrix?: THREE.Matrix4 | null; readonly bevel?: number; readonly side?: EdgePaint; readonly edge?: EdgePaint } = {},
): void {
  const at = (pts: readonly Point2[], z: number): THREE.Vector3[] =>
    pts.map(([x, y]) => {
      const p = V(x, y, z);
      return matrix ? p.applyMatrix4(matrix) : p;
    });
  const sideOf = painter(side);
  const edgeOf = painter(edge);
  if (!bevel) {
    sweep(W, [at(outline, z0), at(outline, z1)], (_i, j, part) => (part === "cap" ? paint : sideOf(j)));
    return;
  }
  const small = inset(outline, bevel);
  const s = Math.sign(z1 - z0);
  const rings = [at(small, z0), at(outline, z0 + bevel * s), at(outline, z1 - bevel * s), at(small, z1)];
  sweep(W, rings, (i, j, part) => (part === "cap" ? paint : i === 1 ? sideOf(j) : edgeOf(j)));
}

/** Rectangular slab `w × h × d` centred on the origin, placed by `matrix`. */
export function box(
  W: Work,
  [w, h, d]: readonly [number, number, number],
  matrix: THREE.Matrix4 | null,
  paint: Paint,
  options: { readonly bevel?: number; readonly side?: EdgePaint; readonly edge?: EdgePaint } = {},
): void {
  slab(W, [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], -d / 2, d / 2, paint, { matrix, ...options });
}
