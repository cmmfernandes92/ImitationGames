import type { Lattice } from "./land.ts";

/**
 * Triangular lattice filling a flat-top regular hexagon: the grid land and water meshes are built on.
 * Every triangle is congruent and the hex boundary is straight.
 */

export interface HexLattice extends Lattice {
  /** Triangles along each edge of the hexagon. */
  readonly n: number;
  /** Edge length of each triangle in metres. */
  readonly step: number;
}

/** Signed distance in metres inside a flat-top hexagon of circumradius `size` (negative outside). */
function hexInset(x: number, z: number, size: number): number {
  const across = 0.8660254037844386 * x;
  const along = 0.5 * z;
  return (size * Math.sqrt(3)) / 2 - Math.max(Math.abs(z), Math.abs(across + along), Math.abs(across - along));
}

/** Builds a flat-top regular hexagon lattice of circumradius `size` (metres) with `n` triangles per edge. */
export function hexLattice(size: number, n: number): HexLattice {
  const step = size / n;
  const wide = 2 * n + 1;
  const index = new Int32Array(wide * wide).fill(-1);
  const xs: number[] = [];
  const zs: number[] = [];
  const key = (q: number, r: number): number => (q + n) * wide + (r + n);
  for (let q = -n; q <= n; q++) {
    for (let r = Math.max(-n, -q - n); r <= Math.min(n, -q + n); r++) {
      index[key(q, r)] = xs.length;
      xs.push((q + r * 0.5) * step);
      zs.push(r * 0.8660254037844386 * step);
    }
  }
  const at = (q: number, r: number): number =>
    Math.abs(q) > n || Math.abs(r) > n || Math.abs(q + r) > n ? -1 : (index[key(q, r)] ?? -1);
  const tris: number[] = [];
  for (let q = -n; q < n; q++) {
    for (let r = -n; r < n; r++) {
      const a = at(q, r);
      const b = at(q + 1, r);
      const c = at(q, r + 1);
      const d = at(q + 1, r + 1);
      if (a >= 0 && b >= 0 && c >= 0) tris.push(a, c, b);
      if (b >= 0 && c >= 0 && d >= 0) tris.push(b, c, d);
    }
  }
  const x = Float32Array.from(xs);
  const z = Float32Array.from(zs);
  const inset = Float32Array.from(xs, (_, i) => Math.max(0, hexInset(x[i] as number, z[i] as number, size)));
  return { n, step, count: xs.length, x, z, inset, triangles: Uint32Array.from(tris) };
}
