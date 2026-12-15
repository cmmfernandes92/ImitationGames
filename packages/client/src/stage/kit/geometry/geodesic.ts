/**
 * Geodesic dome lattice as pure data: dual of a subdivided icosahedron (Goldberg polyhedron) with a pentagon at
 * the pole, clipped at the equator (`y = 0`) to keep the upper hemisphere on the unit sphere (`y` up).
 */

export type Vec3 = readonly [number, number, number];

export interface GoldbergCell {
  readonly centre: Vec3;
  readonly corners: readonly Vec3[];
}

export interface GeodesicCell {
  readonly centre: Vec3;
  /** Node indices going anticlockwise as seen from outside. */
  readonly corners: readonly number[];
  /** Polygon side count on the full sphere (5 or 6). */
  readonly sides: number;
  /** True when the equator clipped or touched this cell. */
  readonly cut: boolean;
}

export interface GeodesicEdge {
  readonly a: number;
  readonly b: number;
  /** True when both endpoints lie on the equator (`y = 0`). */
  readonly rim: boolean;
}

export interface GeodesicLink {
  readonly edge: number;
  readonly node: number;
}

export interface GeodesicDome {
  readonly cells: readonly GeodesicCell[];
  /** Unique corner coordinates on the unit sphere, y up. */
  readonly nodes: readonly Vec3[];
  /** Unique undirected edges by node index. */
  readonly edges: readonly GeodesicEdge[];
  /** Outgoing edges and neighbour node indices for each node. */
  readonly around: readonly (readonly GeodesicLink[])[];
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** An icosahedron on the unit sphere with a vertex at each pole (y up). */
function icosahedron(): { v: Vec3[]; f: [number, number, number][] } {
  const k = 2 / Math.sqrt(5);
  const h = 1 / Math.sqrt(5);
  const v: Vec3[] = [[0, 1, 0]];
  for (let i = 0; i < 5; i++) {
    const a = (2 * Math.PI * i) / 5;
    v.push([Math.cos(a) * k, h, Math.sin(a) * k]);
  }
  for (let i = 0; i < 5; i++) {
    const a = (2 * Math.PI * i) / 5 + Math.PI / 5;
    v.push([Math.cos(a) * k, -h, Math.sin(a) * k]);
  }
  v.push([0, -1, 0]);
  const f: [number, number, number][] = [];
  for (let i = 0; i < 5; i++) {
    const a = 1 + i;
    const b = 1 + ((i + 1) % 5);
    const c = 6 + i;
    const d = 6 + ((i + 1) % 5);
    f.push([0, a, b], [a, c, b], [b, c, d], [11, d, c]);
  }
  return { v, f };
}

/** Whole-sphere Goldberg polyhedron cells at subdivision `frequency`, with corners sorted anticlockwise from outside. */
export function goldbergCells(frequency: number): GoldbergCell[] {
  const n = frequency;
  const { v: V, f: F } = icosahedron();
  const verts: Vec3[] = [];
  const index = new Map<string, number>();
  const tris: [number, number, number][] = [];
  const vid = (p: Vec3): number => {
    const u = unit(p);
    const key = u.map((c) => Math.round(c * 1e6)).join(",");
    let id = index.get(key);
    if (id === undefined) {
      id = verts.length;
      index.set(key, id);
      verts.push(u);
    }
    return id;
  };
  for (const [a, b, c] of F) {
    const A = V[a] as Vec3;
    const B = V[b] as Vec3;
    const C = V[c] as Vec3;
    const grid = new Map<string, number>();
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= n - i; j++) {
        const k = n - i - j;
        grid.set(`${i},${j}`, vid([
          (A[0] * k + B[0] * i + C[0] * j) / n,
          (A[1] * k + B[1] * i + C[1] * j) / n,
          (A[2] * k + B[2] * i + C[2] * j) / n,
        ]));
      }
    }
    const g = (i: number, j: number): number => grid.get(`${i},${j}`) as number;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n - i; j++) {
        tris.push([g(i, j), g(i + 1, j), g(i, j + 1)]);
        if (i + j < n - 1) tris.push([g(i + 1, j), g(i + 1, j + 1), g(i, j + 1)]);
      }
    }
  }
  const middles = tris.map((t) => {
    const p0 = verts[t[0]] as Vec3;
    const p1 = verts[t[1]] as Vec3;
    const p2 = verts[t[2]] as Vec3;
    return unit([p0[0] + p1[0] + p2[0], p0[1] + p1[1] + p2[1], p0[2] + p1[2] + p2[2]]);
  });
  const around: number[][] = verts.map(() => []);
  tris.forEach((t, ti) => {
    for (const vi of t) (around[vi] as number[]).push(ti);
  });
  return verts.map((c, vi) => {
    // (u, w, c) is right-handed so increasing angle walks anticlockwise seen from outside.
    const u = unit(cross(c, [0.3, 0.5, 0.8]));
    const w = cross(c, u);
    const corners = (around[vi] as number[])
      .map((ti) => {
        const p = middles[ti] as Vec3;
        const d = sub(p, c);
        return { p, angle: Math.atan2(dot(d, w), dot(d, u)) };
      })
      .sort((p, q) => p.angle - q.angle)
      .map((o) => o.p);
    return { centre: c, corners };
  });
}

/** Keeps the portion of a polygon with y >= 0; points generated on the cut have y = 0 exactly. */
function clipAbove(points: readonly Vec3[]): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i] as Vec3;
    const q = points[(i + 1) % points.length] as Vec3;
    if (p[1] >= 0) out.push(p);
    if ((p[1] > 0 && q[1] < 0) || (p[1] < 0 && q[1] > 0)) {
      const t = p[1] / (p[1] - q[1]);
      out.push([p[0] + (q[0] - p[0]) * t, 0, p[2] + (q[2] - p[2]) * t]);
    }
  }
  return out;
}

/** Builds the upper-hemisphere Goldberg geodesic dome lattice at `frequency` subdivisions (default 6). */
export function geodesicDome(frequency = 6): GeodesicDome {
  const nodes: Vec3[] = [];
  const nodeIndex = new Map<string, number>();
  const edges: GeodesicEdge[] = [];
  const edgeIndex = new Map<string, number>();
  const cells: GeodesicCell[] = [];
  const nid = (p: Vec3): number => {
    const key = p.map((c) => Math.round(c * 1e5)).join(",");
    let id = nodeIndex.get(key);
    if (id === undefined) {
      id = nodes.length;
      nodeIndex.set(key, id);
      nodes.push(p);
    }
    return id;
  };
  for (const cell of goldbergCells(frequency)) {
    if (!cell.corners.some((p) => p[1] > 1e-9)) continue;
    const kept = clipAbove(cell.corners.map((p): Vec3 => (Math.abs(p[1]) < 1e-9 ? [p[0], 0, p[2]] : p)));
    const ids = kept.map(nid).filter((id, i, all) => id !== all[(i + 1) % all.length]);
    if (ids.length < 3) continue;
    for (let i = 0; i < ids.length; i++) {
      const u = ids[i] as number;
      const v = ids[(i + 1) % ids.length] as number;
      const a = Math.min(u, v);
      const b = Math.max(u, v);
      const key = `${a}-${b}`;
      if (!edgeIndex.has(key)) {
        edgeIndex.set(key, edges.length);
        edges.push({ a, b, rim: (nodes[a] as Vec3)[1] === 0 && (nodes[b] as Vec3)[1] === 0 });
      }
    }
    cells.push({
      centre: cell.centre,
      corners: ids,
      sides: cell.corners.length,
      cut: kept.length !== cell.corners.length || kept.some((p) => p[1] === 0),
    });
  }
  const around: GeodesicLink[][] = nodes.map(() => []);
  edges.forEach((e, i) => {
    (around[e.a] as GeodesicLink[]).push({ edge: i, node: e.b });
    (around[e.b] as GeodesicLink[]).push({ edge: i, node: e.a });
  });
  return { cells, nodes, edges, around };
}
