import * as THREE from "three";
import { range, type Random } from "../../../../stage/kit/rng.ts";
import type { ItemMaterialName } from "./materials.ts";

/**
 * Core triangle accumulator (`Work`), paint specification types, and 2D polygon inset helper for Capitol-issue items.
 */

/** 2D point `[x, y]` or `[radius, y]` tuple. */
export type Point2 = readonly [number, number];

/** Explicit material, tone, and gold-framing options for a polygon face. */
export interface PaintSpec {
  readonly mat: ItemMaterialName;
  readonly tone?: number;
  readonly frame?: number;
  readonly rim?: ItemMaterialName;
  readonly rimTone?: number;
  readonly rims?: readonly boolean[] | null;
}

/** Material name or detailed paint specification. */
export type Paint = ItemMaterialName | PaintSpec;
/** Paint or per-segment callback for `sweep`. */
export type SweepPaint = Paint | ((i: number, j: number, part: "side" | "cap") => Paint);
/** Paint or per-edge callback for `slab` and `box`. */
export type EdgePaint = Paint | ((j: number) => Paint);
/** Paint or per-band callback for `turn`. */
export type TurnPaint = Paint | ((band: number, side?: number) => Paint);

/** Built Capitol-issue item prop ready to mount and dispose. */
export interface ItemProp {
  readonly group: THREE.Group;
  readonly size: THREE.Vector3;
  readonly mount: "table" | "air";
  dispose(): void;
}

/** Shorthand constructor for `THREE.Vector3`. */
export const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

const STONE = new Set<string>(["cream", "dark", "wine"]);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

/** Normalises a constant `Paint` or callback into a paint callback. */
export const painter = <Args extends unknown[]>(paint: Paint | ((...args: Args) => Paint)): ((...args: Args) => Paint) =>
  typeof paint === "function" ? paint : () => paint;

/** Insets a 2D polygon outline `[[x, y], …]` inward by `d` along every edge normal. */
export function inset(outline: readonly Point2[], d: number): [number, number][] {
  const n = outline.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = outline[i] as Point2;
    const [x1, y1] = outline[(i + 1) % n] as Point2;
    area += x0 * y1 - x1 * y0;
  }
  const s = area >= 0 ? 1 : -1;
  return outline.map(([x, y], i) => {
    const [px, py] = outline[(i + n - 1) % n] as Point2;
    const [nx, ny] = outline[(i + 1) % n] as Point2;
    const l0 = Math.hypot(x - px, y - py) || 1;
    const l1 = Math.hypot(nx - x, ny - y) || 1;
    const ax = (-(y - py) / l0) * s;
    const ay = ((x - px) / l0) * s;
    const bx = (-(ny - y) / l1) * s;
    const by = ((nx - x) / l1) * s;
    const k = d / Math.max(0.2, 1 + ax * bx + ay * by);
    return [x + (ax + bx) * k, y + (ay + by) * k];
  });
}

/** Single vertex corner with position, normal, and UV coordinates. */
export interface Corner {
  readonly p: THREE.Vector3;
  readonly n: THREE.Vector3;
  readonly uv: readonly [number, number];
}

/** Raw attribute arrays accumulated for one item material. */
export interface PartBuffer {
  readonly pos: number[];
  readonly nor: number[];
  readonly uv: number[];
  readonly col: number[];
}

/** Resolved paint specification with defaults filled in. */
export interface ResolvedPaint {
  readonly mat: ItemMaterialName;
  readonly tone: number;
  readonly frame: number;
  readonly rim: ItemMaterialName;
  readonly rimTone: number;
  readonly rims: readonly boolean[] | null;
}

/** Per-material triangle accumulator for faceted and turned Capitol-issue items. */
export class Work {
  readonly r: Random;
  readonly tile: number;
  readonly frame: number;
  tone: number;
  readonly parts = new Map<ItemMaterialName, PartBuffer>();

  constructor(r: Random, { tile = 0.5, frame = 0.012, tone = 0.07 }: { readonly tile?: number; readonly frame?: number; readonly tone?: number } = {}) {
    this.r = r;
    this.tile = tile;
    this.frame = frame;
    this.tone = tone;
  }

  part(name: ItemMaterialName): PartBuffer {
    let buf = this.parts.get(name);
    if (!buf) {
      buf = { pos: [], nor: [], uv: [], col: [] };
      this.parts.set(name, buf);
    }
    return buf;
  }

  read(paint: Paint): ResolvedPaint {
    const p: PaintSpec = typeof paint === "string" ? { mat: paint } : paint;
    return {
      mat: p.mat,
      tone: p.tone ?? 1,
      frame: p.frame ?? (STONE.has(p.mat) ? this.frame : 0),
      rim: p.rim ?? "gold",
      rimTone: p.rimTone ?? 1,
      rims: p.rims ?? null,
    };
  }

  /** Emits one triangle wound to agree with its corner normals. */
  tri(name: ItemMaterialName, A: Corner, B: Corner, C: Corner, tone = 1): void {
    const g = _a.subVectors(B.p, A.p).cross(_b.subVectors(C.p, A.p));
    if (g.lengthSq() < 1e-20) return;
    const buf = this.part(name);
    for (const v of g.dot(A.n) + g.dot(B.n) + g.dot(C.n) < 0 ? [A, C, B] : [A, B, C]) {
      buf.pos.push(v.p.x, v.p.y, v.p.z);
      buf.nor.push(v.n.x, v.n.y, v.n.z);
      buf.uv.push(v.uv[0], v.uv[1]);
      buf.col.push(tone, tone, tone);
    }
  }

  quad(name: ItemMaterialName, A: Corner, B: Corner, C: Corner, D: Corner, tone?: number): void {
    this.tri(name, A, B, C, tone);
    this.tri(name, A, C, D, tone);
  }

  /** Adds a convex polygon facing away from `inside`, optionally framed in a rim material. */
  poly(points: readonly THREE.Vector3[], paint: Paint, inside: THREE.Vector3, { flip = false }: { readonly flip?: boolean } = {}): void {
    const P = this.read(paint);
    const n = points.length;
    const N = new THREE.Vector3();
    const mid = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const a = points[i] as THREE.Vector3;
      const b = points[(i + 1) % n] as THREE.Vector3;
      N.x += (a.y - b.y) * (a.z + b.z);
      N.y += (a.z - b.z) * (a.x + b.x);
      N.z += (a.x - b.x) * (a.y + b.y);
      mid.add(a);
    }
    if (N.lengthSq() < 1e-20) return;
    N.normalize();
    mid.divideScalar(n);
    let pts: readonly THREE.Vector3[] = points;
    let rims = P.rims;
    if ((N.dot(_a.subVectors(mid, inside)) < 0) !== flip) {
      N.negate();
      pts = points.slice().reverse();
      if (rims) rims = pts.map((_, j) => Boolean((P.rims as readonly boolean[])[(2 * n - 2 - j) % n]));
    }
    const U = (Math.abs(N.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).cross(N).normalize();
    const T = new THREE.Vector3().crossVectors(N, U);
    const off: [number, number] = [this.r() * 7, this.r() * 7];
    const tile = this.tile;
    const corner = (p: THREE.Vector3, normal = N): Corner => ({ p, n: normal, uv: [p.dot(U) / tile + off[0], p.dot(T) / tile + off[1]] });
    const shade = 1 + range(this.r, -this.tone, this.tone * 0.6);
    const fan = (name: ItemMaterialName, ring: readonly THREE.Vector3[], tone: number): void => {
      const c = ring.map((p) => corner(p));
      for (let i = 1; i < c.length - 1; i++) this.tri(name, c[0] as Corner, c[i] as Corner, c[i + 1] as Corner, tone);
    };
    if (!P.frame) {
      fan(P.mat, pts, P.tone * shade);
      return;
    }
    const flat = pts.map((p): [number, number] => [p.dot(U), p.dot(T)]);
    const c2: [number, number] = [mid.dot(U), mid.dot(T)];
    const inward = flat.map(([x0, y0], i): [number, number] => {
      const [x1, y1] = flat[(i + 1) % n] as [number, number];
      const l = Math.hypot(x1 - x0, y1 - y0) || 1;
      return [-(y1 - y0) / l, (x1 - x0) / l];
    });
    let room = Infinity;
    for (let i = 0; i < n; i++) {
      const fi = flat[i] as [number, number];
      const ii = inward[i] as [number, number];
      room = Math.min(room, Math.abs((c2[0] - fi[0]) * ii[0] + (c2[1] - fi[1]) * ii[1]));
    }
    const d = Math.min(P.frame, room * 0.34);
    const wide = inward.map((_, i) => (rims && !rims[i] ? 0 : d));
    const inner = pts.map((p, i) => {
      const h = (i + n - 1) % n;
      const a = inward[h] as [number, number];
      const b = inward[i] as [number, number];
      const c = a[0] * b[0] + a[1] * b[1];
      const k = 1 - c * c;
      const wh = wide[h] as number;
      const wi = wide[i] as number;
      let x: number;
      let y: number;
      if (k < 1e-4) {
        const m = Math.max(wh, wi);
        x = b[0] * m;
        y = b[1] * m;
      } else {
        const s = (wh - c * wi) / k;
        const t = (wi - c * wh) / k;
        x = a[0] * s + b[0] * t;
        y = a[1] * s + b[1] * t;
      }
      return p.clone().addScaledVector(U, x).addScaledVector(T, y);
    });
    fan(P.mat, inner, P.tone * shade);
    for (let i = 0; i < n; i++) {
      if (!wide[i]) continue;
      const j = (i + 1) % n;
      const inI = inward[i] as [number, number];
      const over = N.clone().multiplyScalar(0.8).addScaledVector(U, -inI[0] * 0.6).addScaledVector(T, -inI[1] * 0.6).normalize();
      this.quad(P.rim, corner(pts[i] as THREE.Vector3, over), corner(pts[j] as THREE.Vector3, over), corner(inner[j] as THREE.Vector3), corner(inner[i] as THREE.Vector3), P.rimTone * shade);
    }
  }

  /** Axis-aligned bounding box of all gathered geometry so far. */
  bounds(): THREE.Box3 {
    const b = new THREE.Box3();
    for (const { pos } of this.parts.values()) {
      for (let i = 0; i < pos.length; i += 3) b.expandByPoint(_a.set(pos[i] as number, pos[i + 1] as number, pos[i + 2] as number));
    }
    return b;
  }

  /** Builds one mesh per used material from `materials`. */
  meshes(materials: Readonly<Record<ItemMaterialName, THREE.Material>>): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [name, buf] of this.parts) {
      if (!buf.pos.length) continue;
      const mat = materials[name];
      if (!mat) throw new Error(`items: no material called "${name}"`);
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(buf.pos), 3));
      g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(buf.nor), 3));
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(buf.uv), 2));
      g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(buf.col), 3));
      const mesh = new THREE.Mesh(g, mat);
      mesh.name = name;
      out.push(mesh);
    }
    return out;
  }
}
