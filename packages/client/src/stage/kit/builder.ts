import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { range, rng, type Random } from "./rng.ts";
import type { StoneMaps } from "./textures.ts";

/* ------------------------------------------------------------------ *
 * The Builder: hewn stone, merged.
 *
 * Everything is built from blocks, then merged into one mesh per
 * material. UVs are projected per face in metres, in world space, so a
 * texture keeps one scale on any block; each block carries its own tone
 * in a vertex colour, so slabs differ.
 *
 * `scope(seed, frame, fn)` is what makes a place a kit: inside it the
 * builder draws from its own random stream and builds in its own frame
 * (a Matrix4, local → world). So a piece is written once, in its own
 * coordinates, and moving or adding one never reshuffles the stones of
 * another.
 * ------------------------------------------------------------------ */

export type Tone = readonly [number, number, number];
/** [x, y, z] */
export type Triple = readonly [number, number, number];
/** A point on a flat outline. */
export type Point = readonly [number, number];

/** `tone`: multiply by the per-block vertex colour (only for materials built through the Builder). */
export function stoneMat(
  name: string,
  tex: StoneMaps,
  tile: number,
  { color = 0xffffff, bump = 1.2, rough = 1, metal = 0, tone = false }: { color?: THREE.ColorRepresentation; bump?: number; rough?: number; metal?: number; tone?: boolean } = {},
): THREE.MeshStandardMaterial {
  for (const t of [tex.map, tex.bump, tex.rough]) t.repeat.set(1 / tile, 1 / tile);
  return new THREE.MeshStandardMaterial({
    name, color, map: tex.map, bumpMap: tex.bump, bumpScale: bump, roughnessMap: tex.rough, roughness: rough, metalness: metal, vertexColors: tone,
  });
}

/** Planar UVs in metres, the plane chosen per vertex from its normal. */
export function metreUVs<G extends THREE.BufferGeometry>(geo: G): G {
  const p = geo.getAttribute("position"), n = geo.getAttribute("normal");
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const [u, v] = ay >= ax && ay >= az ? [p.getX(i), p.getZ(i)] : ax >= az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)];
    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** A number from a string, for seeding a scope by name. */
export function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0 || 1;
}

export interface BlockOptions {
  readonly rx?: number;
  readonly ry?: number;
  readonly rz?: number;
  readonly round?: number;
  readonly skew?: number;
  readonly tone?: Tone;
}

export interface CladOptions {
  readonly origin: THREE.Vector3;
  readonly along: THREE.Vector3;
  readonly normal: THREE.Vector3;
  readonly length: number;
  readonly height: number;
  /** [u0, u1, y0, y1] rectangles left bare (openings, niches). */
  readonly skip?: readonly (readonly [number, number, number, number])[];
  readonly depth?: readonly [number, number];
  readonly deep?: number;
}

export class Builder {
  private readonly parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  /** The random stream of the scope being built. */
  r: Random;
  /** The frame of the scope being built (its own coordinates → world), if it has one. */
  frame: THREE.Matrix4 | null = null;

  constructor(seed: number) {
    this.r = rng(seed);
  }

  /** Run `fn` with its own random stream and, if given, its own frame (inside the current one). */
  scope<T>(seed: number | string, frame: THREE.Matrix4 | null, fn: () => T): T {
    const r = this.r, f = this.frame;
    this.r = rng(typeof seed === "string" ? seedOf(seed) : seed);
    if (frame) this.frame = f ? f.clone().multiply(frame) : frame;
    try {
      return fn();
    } finally {
      this.r = r;
      this.frame = f;
    }
  }

  /** A stone's own tone: a little lighter or darker, a hair warmer or cooler. */
  tone(): Tone {
    const r = this.r, k = range(r, 0.78, 1.12), h = range(r, -0.035, 0.035);
    return [k * (1 + h), k, k * (1 - h)];
  }

  add(mat: THREE.Material, geo: THREE.BufferGeometry, { uv = true, tone = [1, 1, 1] }: { uv?: boolean; tone?: Tone } = {}): THREE.BufferGeometry {
    const g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
    if (this.frame) g.applyMatrix4(this.frame);
    if (uv) metreUVs(g);
    const n = g.getAttribute("position").count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.set(tone, i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    const list = this.parts.get(mat);
    if (list) list.push(g);
    else this.parts.set(mat, [g]);
    return g;
  }

  /** A hewn block: w×h×d at centre (x,y,z), worn edges, a touch of skew so nothing is quite square. */
  block(mat: THREE.Material, [w, h, d]: Triple, [x, y, z]: Triple, { rx = 0, ry = 0, rz = 0, round = 0.035, skew = 0.012, tone = this.tone() }: BlockOptions = {}): THREE.BufferGeometry {
    const r = this.r;
    const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(round, w / 2.2, h / 2.2, d / 2.2));
    g.rotateX(rx + (r() - 0.5) * skew);
    g.rotateY(ry + (r() - 0.5) * skew);
    g.rotateZ(rz + (r() - 0.5) * skew);
    g.translate(x, y, z);
    return this.add(mat, g, { tone });
  }

  /** A plain box (cloth, wood, iron, a book): its own UVs, no tone, no skew. */
  box(mat: THREE.Material, [w, h, d]: Triple, [x, y, z]: Triple, { rx = 0, ry = 0, rz = 0, round = 0.02 }: { rx?: number; ry?: number; rz?: number; round?: number } = {}): THREE.BufferGeometry {
    const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(round, w / 3, h / 3, d / 3));
    g.rotateX(rx);
    g.rotateY(ry);
    g.rotateZ(rz);
    g.translate(x, y, z);
    return this.add(mat, g, { uv: false });
  }

  /**
   * Clad a wall in tall slabs. The wall runs from `origin` along `along` for `length`, `normal` into the room.
   * Each column of slabs is split once or twice up its height and stands proud by its own depth.
   */
  clad(mat: THREE.Material, { origin, along, normal, length, height, skip = [], depth = [0.04, 0.14], deep = 0.1 }: CladOptions): void {
    const r = this.r;
    const cuts = [0, length, ...skip.flatMap(([u0, u1]) => [u0, u1]).filter((u) => u > 0 && u < length)].sort((a, b) => a - b);
    const cols: [number, number][] = [];
    for (let i = 0; i < cuts.length - 1; i++) {
      let u = cuts[i] as number;
      const end = cuts[i + 1] as number;
      while (end - u > 0.05) {
        let w = range(r, 0.45, 1.05);
        if (end - u - w < 0.35) w = end - u;
        cols.push([u, u + w]);
        u += w;
      }
    }
    const ry = Math.atan2(-along.z, along.x), gap = 0.022;
    for (const [ua, ub] of cols) {
      // the column's free stretches of height, around whatever is skipped here
      let free: [number, number][] = [[0, height]];
      for (const [s0, s1, y0, y1] of skip) {
        if (s0 >= ub - 1e-3 || s1 <= ua + 1e-3) continue;
        free = free.flatMap(([a, b]): [number, number][] => [[a, Math.min(b, y0)], [Math.max(a, y1), b]]).filter(([a, b]) => b - a > 0.12);
      }
      for (const [ya, yb] of free) {
        const n = 1 + Number(r() < 0.6) + Number(r() < 0.25);
        const ys = [ya, ...Array.from({ length: n - 1 }, () => range(r, ya + 0.4, yb - 0.4)).sort((a, b) => a - b), yb];
        for (let k = 0; k < n; k++) {
          const y0 = ys[k] as number, y1 = ys[k + 1] as number;
          if (y1 - y0 < 0.12) continue;
          const d = r() < deep ? depth[1] + range(r, 0.06, 0.12) : range(r, ...depth);
          const uc = (ua + ub) / 2, yc = (y0 + y1) / 2;
          const at = origin.clone().addScaledVector(along, uc).addScaledVector(normal, d / 2).setY(yc);
          this.block(mat, [ub - ua - gap, y1 - y0 - gap, d], [at.x, at.y, at.z], { ry, round: 0.016, skew: 0.006 });
        }
      }
    }
  }

  /** One extruded band between two outlines: `outer` minus `inner`, `depth` deep, its front face at `front`. */
  ring(mat: THREE.Material, outer: readonly Point[], inner: readonly Point[], front: number, depth: number): THREE.BufferGeometry {
    const s = new THREE.Shape(outer.map(([x, y]) => new THREE.Vector2(x, y)));
    s.holes.push(new THREE.Path(inner.map(([x, y]) => new THREE.Vector2(x, y))));
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 });
    g.translate(0, 0, front - depth);
    return this.add(mat, g, { tone: this.tone() });
  }

  /**
   * A flat-sided block standing on an outline of [x, z] points (going round by rising angle, where a point at
   * angle a is [sin a, cos a]): every side its own stone, the top one piece. `top`: its material (default `side`).
   */
  prism(side: THREE.Material, outline: readonly Point[], y0: number, y1: number, top: THREE.Material = side): THREE.BufferGeometry {
    const n = outline.length;
    for (let i = 0; i < n; i++) {
      const [ax, az] = outline[i] as Point, [bx, bz] = outline[(i + 1) % n] as Point;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute([ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y0, az, bx, y1, bz, ax, y1, az], 3));
      g.computeVertexNormals();
      this.add(side, g, { tone: this.tone() });
    }
    const cap = new THREE.ShapeGeometry(new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z))));
    cap.rotateX(-Math.PI / 2);
    cap.translate(0, y1, 0);
    return this.add(top, cap, { tone: this.tone() });
  }

  /** Stacked blocks up a pilaster, each a little different. */
  pilaster(mat: THREE.Material, [w, d]: Point, [x, z]: Point, from: number, to: number, courses: number): void {
    const r = this.r;
    const h = (to - from) / courses;
    for (let i = 0; i < courses; i++) {
      const jw = w * range(r, 0.92, 1.06), jd = d * range(r, 0.9, 1.08);
      this.block(mat, [jw, h - 0.012, jd], [x + range(r, -0.02, 0.02), from + h * (i + 0.5), z + range(r, -0.02, 0.02)], { round: 0.022 });
    }
  }

  /** Everything built so far, as one mesh per material. */
  build(name: string): THREE.Group {
    const group = new THREE.Group();
    group.name = name;
    for (const [mat, geos] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(geos), mat);
      mesh.name = `${name}-${mat.name}`;
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      for (const geo of geos) geo.dispose();
    }
    return group;
  }
}
