import * as THREE from "three";
import type { PlinthPoint } from "./types.ts";

/** Built buffer geometries and footprint containment test for a plinth slab. */
export interface PlinthGeometrySet {
  readonly top: THREE.BufferGeometry;
  readonly trim: THREE.BufferGeometry | null;
  readonly side: THREE.BufferGeometry;
  over(x: number, z: number): boolean;
}

/** Insets a convex outline inward by `d` metres perpendicular to each edge. */
function inset(outline: readonly PlinthPoint[], d: number, sign: number): [number, number][] {
  const n = outline.length;
  const lines = outline.map(([x, z], i) => {
    const [bx, bz] = outline[(i + 1) % n] as PlinthPoint;
    const tx = bx - x;
    const tz = bz - z;
    const l = Math.hypot(tx, tz);
    return { x: x - (tz / l) * sign * d, z: z + (tx / l) * sign * d, tx, tz };
  });
  return outline.map((_, i) => {
    const a = lines[(i + n - 1) % n] as (typeof lines)[number];
    const b = lines[i] as (typeof lines)[number];
    const det = a.tx * b.tz - a.tz * b.tx;
    const t = ((b.x - a.x) * b.tz - (b.z - a.z) * b.tx) / det;
    return [a.x + a.tx * t, a.z + a.tz * t];
  });
}

/** Builds the top polygon, bevelled trim skirt, vertical side walls, and inner footprint test. */
export function buildPlinthGeometry(params: {
  readonly outline: readonly PlinthPoint[];
  readonly centre: readonly [number, number];
  readonly y: number;
  readonly top: number;
  readonly foot: number;
  readonly cut: number;
}): PlinthGeometrySet {
  const { outline, centre, y, top, foot, cut } = params;
  const [cx, cz] = centre;
  const outer: [number, number][] = outline.map(([x, z]) => [cx + x, cz + z]);
  const n = outer.length;
  const area = outer.reduce((s, [x, z], i) => {
    const next = outer[(i + 1) % n] as [number, number];
    return s + x * next[1] - next[0] * z;
  }, 0);
  const sign = Math.sign(area) || 1;
  const inner = cut ? inset(outer, cut, sign) : outer;
  const mid = outer.reduce<[number, number]>((m, [x, z]) => [m[0] + x / n, m[1] + z / n], [0, 0]);

  type Triple = readonly [number, number, number];
  const face = () => ({ position: [] as number[], normal: [] as number[] });
  const quad = (into: ReturnType<typeof face>, a: Triple, b: Triple, c: Triple, d: Triple, normal: Triple): void => {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = d[0] - a[0];
    const vy = d[1] - a[1];
    const vz = d[2] - a[2];
    const facing = (uy * vz - uz * vy) * normal[0] + (uz * vx - ux * vz) * normal[1] + (ux * vy - uy * vx) * normal[2];
    for (const p of facing >= 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) {
      into.position.push(p[0], p[1], p[2]);
      into.normal.push(normal[0], normal[1], normal[2]);
    }
  };
  const tops = face();
  const trims = face();
  const sides = face();
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = inner[i] as [number, number];
    const b = inner[j] as [number, number];
    const oa = outer[i] as [number, number];
    const ob = outer[j] as [number, number];
    const l = Math.hypot(ob[0] - oa[0], ob[1] - oa[1]);
    const ox = ((ob[1] - oa[1]) / l) * sign;
    const oz = (-(ob[0] - oa[0]) / l) * sign;
    for (const p of sign > 0 ? [mid, b, a] : [mid, a, b]) {
      tops.position.push(p[0], top, p[1]);
      tops.normal.push(0, 1, 0);
    }
    if (cut) quad(trims, [a[0], top, a[1]], [b[0], top, b[1]], [ob[0], top - cut, ob[1]], [oa[0], top - cut, oa[1]], [ox * Math.SQRT1_2, Math.SQRT1_2, oz * Math.SQRT1_2]);
    quad(sides, [oa[0], top - cut, oa[1]], [ob[0], top - cut, ob[1]], [ob[0], y - foot, ob[1]], [oa[0], y - foot, oa[1]], [ox, 0, oz]);
  }
  const built = (f: ReturnType<typeof face>): THREE.BufferGeometry => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(f.position, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(f.normal, 3));
    return g;
  };
  const over = (x: number, z: number): boolean =>
    inner.every(([ax, az], i) => {
      const [bx, bz] = inner[(i + 1) % n] as [number, number];
      return ((bx - ax) * (z - az) - (bz - az) * (x - ax)) * sign >= 0;
    });

  return { top: built(tops), trim: cut ? built(trims) : null, side: built(sides), over };
}
