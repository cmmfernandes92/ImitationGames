import * as THREE from "three";

/** Arching leaf strip geometry builders (fern fronds, conifer boughs). */

/** Mutable buffers accumulated by `archStrip` before `stripGeometry`. */
export interface StripData {
  readonly position: number[];
  readonly normal: number[];
  readonly uv: number[];
  readonly bend: number[];
  readonly index: number[];
}

/** Parameters for one arching strip. Angles in radians, lengths in metres. */
export interface ArchStripOptions {
  readonly at: readonly [number, number, number];
  /** Heading on the XZ plane, radians. */
  readonly turn: number;
  readonly length: number;
  readonly width: number;
  /** Pitch `[root, tip]` in radians above horizontal. */
  readonly pitch: readonly [number, number];
  readonly segments?: number;
  /** Shallow V-fold lift of edges as a share of width. */
  readonly fold?: number;
  readonly ease?: number;
}

/** Empty strip accumulator. */
export const emptyStrip = (): StripData => ({ position: [], normal: [], uv: [], bend: [], index: [] });

/** Appends one arching ribbon to `out`; `bend` runs 0 at the root to 1 at the tip (`sway.ts`). */
export function archStrip(out: StripData, { at, turn, length, width, pitch, segments = 5, fold = 0.1, ease = 1.15 }: ArchStripOptions): StripData {
  const dx = Math.cos(turn), dz = Math.sin(turn), sx = -dz, sz = dx, base = out.position.length / 3;
  let reach = 0, y = 0;
  for (let s = 0; s <= segments; s++) {
    const t = s / segments, here = pitch[0] + (pitch[1] - pitch[0]) * Math.pow(t, ease);
    if (s > 0) {
      const mid = pitch[0] + (pitch[1] - pitch[0]) * Math.pow((s - 0.5) / segments, ease);
      reach += (Math.cos(mid) * length) / segments; y += (Math.sin(mid) * length) / segments;
    }
    for (const side of [-1, 1]) {
      out.position.push(at[0] + dx * reach + sx * side * width * 0.5, at[1] + y + fold * width, at[2] + dz * reach + sz * side * width * 0.5);
      out.normal.push(-Math.sin(here) * dx, Math.cos(here), -Math.sin(here) * dz);
      out.uv.push(side < 0 ? 0 : 1, t);
      out.bend.push(t);
    }
    if (s > 0) { const a = base + (s - 1) * 2; out.index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  return out;
}

/** Builds a BufferGeometry with `position`, `normal`, `uv` and `aBend` from accumulated strips. */
export function stripGeometry(out: StripData): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out.position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(out.normal, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(out.uv, 2));
  g.setAttribute("aBend", new THREE.Float32BufferAttribute(out.bend, 1));
  g.setIndex(out.index);
  return g;
}
