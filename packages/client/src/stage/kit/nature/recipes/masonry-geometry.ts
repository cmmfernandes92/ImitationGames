import * as THREE from "three";
import type { PaintOut, PaintPoint } from "../../land/recipes/land.ts";
import { clamp01, lerp, makeNoise } from "../../land/recipes/noise.ts";
import { range, rng } from "../../rng.ts";

/** Block data types, transforms, and bevelled/subdivided BufferGeometry builder for `masonry.ts`. */

/** Mutable 3D corner point `[x, y, z]`, metres. */
export type Point3 = [number, number, number];

/** Eight corners of a stone block: bed four (`0..3`), then top four (`4..7`). */
export type BlockCorners = [Point3, Point3, Point3, Point3, Point3, Point3, Point3, Point3];

/** Plain-data cut-stone block built by layout helpers and meshed by `masonryGeometry`. */
export interface MasonryBlock {
  p: BlockCorners;
  /** Metres worn off each arris. */
  wear: number;
  /** Per-block shade variation, −1…1. */
  tone: number;
  kind: string;
  /** True when nothing rests on top of this block. */
  loose?: boolean;
  /** True for projecting string courses, sills, or imposts. */
  string?: boolean;
  /** Depth of a spalled face scale, metres. */
  spall?: number;
  /** Target face subdivision cell size, metres. */
  cell?: number;
  /** Face relief roughness override, metres. */
  rough?: number;
  /** True when all six faces are exposed (e.g. tumbled block). */
  whole?: boolean;
  /** True for curved/rounded blocks whose all side faces are exposed. */
  round?: boolean;
  /** Per-corner wear overrides (`null` falls back to random wear). */
  chips?: (number | null)[];
  /** Wall normal `[nx, nz]` set by `stood`. */
  face?: [number, number];
  /** Horizontal half-extent for tumbled blocks, metres. */
  reach?: number;
  /** Paving centre `[x, z]` for flag blocks, metres. */
  at?: [number, number];
}

/** Point passed to `masonryGeometry`'s painter, extending `PaintPoint` with block metadata. */
export interface MasonryPaintPoint extends PaintPoint {
  tone: number;
  /** 1 on a worn arris/corner chamfer, 0 on a face. */
  edge: number;
  kind: string;
  loose: boolean;
  block: MasonryBlock | null;
}

/** Vertex painter callback for `masonryGeometry`. */
export type MasonryPainter = (out: PaintOut, at: Readonly<MasonryPaintPoint>) => void;

/** Arguments for `boxBlock`. */
export interface BoxBlockOptions extends Partial<Omit<MasonryBlock, "p">> {
  readonly s: readonly [number, number];
  readonly y: readonly [number, number];
  readonly t: readonly [number, number];
}

const QUADS: readonly (readonly [number, number, number, number])[] = [
  [0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7],
];
const ZERO: readonly [number, number, number] = [0, 0, 0];

/** Builds a rectangular block in local `(s, y, t)` coordinates. */
export function boxBlock({ s, y, t, ...rest }: BoxBlockOptions): MasonryBlock {
  return {
    p: [[s[0], y[0], t[0]], [s[1], y[0], t[0]], [s[1], y[0], t[1]], [s[0], y[0], t[1]], [s[0], y[1], t[0]], [s[1], y[1], t[0]], [s[1], y[1], t[1]], [s[0], y[1], t[1]]],
    wear: 0.03, tone: 0, kind: "ashlar", ...rest,
  };
}

/** Transforms blocks in place from local `(s, y, t)` frame to world position `at` and heading `turn` (radians). */
export function stood(blocks: MasonryBlock[], { at = [0, 0, 0], turn = 0 }: { readonly at?: readonly [number, number, number]; readonly turn?: number } = {}): MasonryBlock[] {
  const c = Math.cos(turn), sn = Math.sin(turn);
  for (const b of blocks) {
    for (const p of b.p) { const s = p[0], t = p[2]; p[0] = at[0] + s * c - t * sn; p[1] += at[1]; p[2] = at[2] + s * sn + t * c; }
    b.face = [-sn, c];
  }
  return blocks;
}

/** Returns corners and edge/face midpoints of a block for clearance queries. */
export function blockPoints(b: MasonryBlock): Point3[] {
  const out: Point3[] = b.p.map((p) => p);
  const mid = (i: number, j: number): Point3 => {
    const a = b.p[i] as Point3, c = b.p[j] as Point3;
    return [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2];
  };
  out.push(mid(0, 2), mid(4, 6), mid(0, 1), mid(1, 2), mid(2, 3), mid(3, 0), mid(4, 5), mid(5, 6), mid(6, 7), mid(7, 4));
  return out;
}

type PaintedVertex = readonly [number, number, number, number, number, number, number, number, number, number];

/** Builds one BufferGeometry (`position`, `normal`, `color`, `aOver`, `aMix`) for any number of stone blocks. */
export function masonryGeometry(blocks: readonly MasonryBlock[], paint: MasonryPainter | null = null, { seed = 1 }: { readonly seed?: number } = {}): THREE.BufferGeometry {
  const N = makeNoise(seed + 77), r = rng(seed * 733 + 5);
  const pos: number[] = [], nor: number[] = [], base: number[] = [], over: number[] = [], mix: number[] = [];
  const out: PaintOut = { base: [0.4, 0.36, 0.3], over: [0.2, 0.2, 0.1], mix: 0 };
  const at: MasonryPaintPoint = { x: 0, y: 0, z: 0, up: 1, nx: 0, nz: 0, inset: Infinity, tone: 0, edge: 0, kind: "", loose: false, block: null };
  const C: Point3 = [0, 0, 0];
  const painted = (p: readonly [number, number, number], n: readonly [number, number, number], edge: number): PaintedVertex => {
    at.x = p[0]; at.y = p[1]; at.z = p[2]; at.nx = n[0]; at.up = n[1]; at.nz = n[2]; at.edge = edge;
    out.mix = 0;
    if (paint) paint(out, at);
    return [p[0], p[1], p[2], out.base[0], out.base[1], out.base[2], out.over[0], out.over[1], out.over[2], clamp01(out.mix)];
  };
  const tri = (a: PaintedVertex, b: PaintedVertex, c: PaintedVertex): void => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-10) return;
    if (nx * ((a[0] + b[0] + c[0]) / 3 - C[0]) + ny * ((a[1] + b[1] + c[1]) / 3 - C[1]) + nz * ((a[2] + b[2] + c[2]) / 3 - C[2]) < 0) { const t = b; b = c; c = t; nx = -nx; ny = -ny; nz = -nz; }
    for (const v of [a, b, c]) { pos.push(v[0], v[1], v[2]); nor.push(nx / len, ny / len, nz / len); base.push(v[3], v[4], v[5]); over.push(v[6], v[7], v[8]); mix.push(v[9]); }
  };
  const unit = (a: Point3, b: Point3, most: number): readonly [number, number, number] => {
    const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], len = Math.hypot(x, y, z) || 1, k = Math.min(most, len * 0.3) / len;
    return [x * k, y * k, z * k];
  };

  for (const B of blocks) {
    const P = B.p;
    C[0] = C[1] = C[2] = 0;
    for (const p of P) { C[0] += p[0] / 8; C[1] += p[1] / 8; C[2] += p[2] / 8; }
    at.tone = B.tone ?? 0; at.kind = B.kind ?? "ashlar"; at.loose = !!B.loose; at.block = B;
    const least = Math.min(
      Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]),
      Math.hypot(P[3][0] - P[0][0], P[3][1] - P[0][1], P[3][2] - P[0][2]),
      B.kind === "flag" ? 9 : Math.hypot(P[4][0] - P[0][0], P[4][1] - P[0][1], P[4][2] - P[0][2]),
    );
    const chip = P.map((_, k) => B.chips?.[k] ?? Math.min(least * 0.32, B.wear * (0.55 + 0.9 * r()) * ((B.whole || k >= 4) && r() < (B.loose ? 0.3 : 0.07) ? range(r, 2.5, 4.5) : 1)));
    const faces = B.kind === "flag" ? [1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5];
    const Q: Point3[][] = [], normals: Point3[] = [];
    for (const f of [0, 1, 2, 3, 4, 5]) {
      const q = QUADS[f] as readonly [number, number, number, number], a = P[q[0]] as Point3, b = P[q[1]] as Point3, c2 = P[q[2]] as Point3, d = P[q[3]] as Point3;
      const nx = (b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]);
      const ny = (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]);
      const nz = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
      const len = Math.hypot(nx, ny, nz) || 1, cx = (a[0] + c2[0]) / 2 - C[0], cy = (a[1] + c2[1]) / 2 - C[1], cz = (a[2] + c2[2]) / 2 - C[2];
      const flip = nx * cx + ny * cy + nz * cz < 0 ? -1 : 1;
      normals.push([(nx / len) * flip, (ny / len) * flip, (nz / len) * flip]);
      Q.push(q.map((k, i): Point3 => {
        const to = q[(i + 1) % 4] as number, back = q[(i + 3) % 4] as number, stands = !B.whole && k < 4;
        const pk = P[k] as Point3, ck = chip[k] as number;
        const e1 = stands && to >= 4 ? ZERO : unit(pk, P[to] as Point3, ck), e2 = stands && back >= 4 ? ZERO : unit(pk, P[back] as Point3, ck);
        return [pk[0] + e1[0] + e2[0], pk[1] + e1[1] + e2[1], pk[2] + e1[2] + e2[2]];
      }));
    }
    const rough = B.rough ?? B.wear * 0.45, cell = B.cell ?? 0.3;
    const span = (f: number, i: number): number => {
      const qf = Q[f] as Point3[], q0 = qf[0] as Point3, qi = qf[i] as Point3;
      return Math.hypot(qi[0] - q0[0], qi[1] - q0[1], qi[2] - q0[2]);
    };
    const area = [0, 1, 2, 3, 4, 5].map((f) => span(f, 1) * span(f, 3)), great = Math.max(area[2] as number, area[3] as number, area[4] as number, area[5] as number);
    for (const f of faces) {
      const q = Q[f] as Point3[], n = normals[f] as Point3;
      const af = area[f] as number;
      const fine = B.whole ? af >= 0.5 * great : f >= 2 && af >= 0.6 * great && B.kind !== "flag" && B.kind !== "step";
      const nu = fine ? Math.max(1, Math.min(6, Math.round(span(f, 1) / cell))) : 1;
      const nv = fine ? Math.max(1, Math.min(6, Math.ceil(span(f, 3) / cell - 0.2))) : 1;
      const grid: PaintedVertex[] = [];
      const q0 = q[0] as Point3, q1 = q[1] as Point3, q2 = q[2] as Point3, q3 = q[3] as Point3;
      for (let j = 0; j <= nv; j++) {
        for (let i = 0; i <= nu; i++) {
          const u = i / nu, v = j / nv, p: Point3 = [0, 0, 0];
          for (let c = 0; c < 3; c++) p[c] = lerp(lerp(q0[c] as number, q1[c] as number, u), lerp(q3[c] as number, q2[c] as number, u), v);
          if (i > 0 && i < nu && j > 0 && j < nv) {
            let d = rough * 1.6 * N.fbm(p[0] * 2.3 + p[1] * 1.7, p[2] * 2.3 - p[1] * 1.3, 2);
            if (B.spall) { const lost = N.fbm(p[0] * 1.9 - p[1] * 1.1 + 31, p[2] * 1.9 + p[1] * 0.7, 2); d -= B.spall * Math.min(1, Math.max(0, (lost + 0.15) * 3)); }
            p[0] += n[0] * d; p[1] += n[1] * d; p[2] += n[2] * d;
          }
          grid.push(painted(p, n, 0));
        }
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
        tri(grid[a] as PaintedVertex, grid[b] as PaintedVertex, grid[d] as PaintedVertex);
        tri(grid[a] as PaintedVertex, grid[d] as PaintedVertex, grid[c] as PaintedVertex);
      }
    }
    const seen = new Map<number, number>();
    for (const f of faces) (QUADS[f] as readonly [number, number, number, number]).forEach((k, i) => {
      const qf = QUADS[f] as readonly [number, number, number, number];
      const k2 = qf[(i + 1) % 4] as number, key = Math.min(k, k2) * 8 + Math.max(k, k2), g = seen.get(key);
      if (g == null) { seen.set(key, f); return; }
      const qg = QUADS[g] as readonly [number, number, number, number];
      const a = (Q[f] as Point3[])[i] as Point3, b = (Q[f] as Point3[])[(i + 1) % 4] as Point3;
      const c = (Q[g] as Point3[])[qg.indexOf(k)] as Point3, d = (Q[g] as Point3[])[qg.indexOf(k2)] as Point3;
      const nf = normals[f] as Point3, ng = normals[g] as Point3;
      const n: Point3 = [(nf[0] + ng[0]) / 2, (nf[1] + ng[1]) / 2, (nf[2] + ng[2]) / 2];
      const pa = painted(a, n, 1), pb = painted(b, n, 1), pc = painted(c, n, 1), pd = painted(d, n, 1);
      tri(pa, pb, pd); tri(pa, pd, pc);
    });
    for (let k = 0; k < 8; k++) {
      const three: [Point3, Point3][] = [];
      for (const f of faces) { const i = (QUADS[f] as readonly number[]).indexOf(k); if (i >= 0) three.push([(Q[f] as Point3[])[i] as Point3, normals[f] as Point3]); }
      if (three.length < 3) continue;
      const t0 = three[0] as [Point3, Point3], t1 = three[1] as [Point3, Point3], t2 = three[2] as [Point3, Point3];
      const n: Point3 = [(t0[1][0] + t1[1][0] + t2[1][0]) / 3, (t0[1][1] + t1[1][1] + t2[1][1]) / 3, (t0[1][2] + t1[1][2] + t2[1][2]) / 3];
      tri(painted(t0[0], n, 1), painted(t1[0], n, 1), painted(t2[0], n, 1));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(base), 3));
  g.setAttribute("aOver", new THREE.BufferAttribute(new Float32Array(over), 3));
  g.setAttribute("aMix", new THREE.BufferAttribute(new Float32Array(mix), 1));
  return g;
}
