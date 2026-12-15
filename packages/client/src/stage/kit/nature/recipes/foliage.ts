import * as THREE from "three";
import type { TileRect } from "../../recipes/jungle-atlas.ts";

/**
 * Shared geometry primitives for atlas-textured foliage (blades, stalks, stems) and bare wood tubes.
 * Every foliage vertex carries `uv` into a sheet tile, linear vertex `color`, and `aBend` for `sway.ts`.
 */

export type { TileRect };

/** A 3D point in metres. */
export type Vec3 = readonly [number, number, number];
/** Linear RGB colour triple, 0–1+. */
export type RgbTuple = readonly [number, number, number];
/** Either one uniform tint or a `[root, tip]` gradient. */
export type TintSpec = RgbTuple | readonly [RgbTuple, RgbTuple];
/** Tube radius either as `[start, end]` metres or a function of `(t, angle)`. */
export type RadiusSpec = readonly [number, number] | ((t: number, angle: number) => number);

/** Mutable buffers accumulated for atlas-textured foliage. */
export interface FoliageData {
  readonly position: number[];
  readonly uv: number[];
  readonly bend: number[];
  readonly color: number[];
  readonly index: number[];
}

/** Mutable buffers accumulated for wood geometry (position and index only). */
export interface WoodData {
  readonly position: number[];
  readonly index: number[];
}

/** Parameters for one curved leaf blade. Lengths in metres, angles in radians. */
export interface LeafBladeOptions {
  readonly at: Vec3;
  readonly turn: number;
  readonly pitch: readonly [number, number];
  readonly roll?: number;
  readonly length: number;
  readonly width: number;
  readonly tile: TileRect;
  /** Crosswise edge lift as a share of width (negative droops). */
  readonly cup?: number;
  /** Edge ruffle amplitude as a share of width. */
  readonly wave?: number;
  readonly segments?: number;
  readonly columns?: number;
  readonly tint?: TintSpec;
  readonly bend?: readonly [number, number];
  readonly ease?: number;
  /** Metres the root is set back along the blade's initial direction. */
  readonly back?: number;
}

/** Parameters for `arc`. */
export interface ArcOptions {
  readonly turn: number;
  readonly pitch: readonly [number, number];
  readonly length: number;
  readonly steps?: number;
  readonly ease?: number;
}

/** Parameters for `hang`. */
export interface HangOptions {
  readonly sag?: number;
  readonly steps?: number;
  readonly sway?: readonly [number, number];
}

/** Parameters for `sweep`. */
export interface SweepOptions {
  readonly path: readonly Vec3[];
  readonly radius: RadiusSpec;
  readonly sides?: number;
  readonly tile: TileRect;
  readonly tint?: TintSpec;
  readonly bend?: readonly [number, number];
  readonly closed?: boolean;
}

/** Parameters for `sweepWood`. */
export interface SweepWoodOptions {
  readonly path: readonly Vec3[];
  readonly radius: RadiusSpec;
  readonly sides?: number;
  readonly rough?: ((t: number, angle: number) => number) | null;
  readonly closed?: boolean;
}

/** Empty foliage accumulator. */
export const emptyFoliage = (): FoliageData => ({ position: [], uv: [], bend: [], color: [], index: [] });

const pair = (v: TintSpec): readonly [RgbTuple, RgbTuple] => (Array.isArray(v[0]) ? (v as readonly [RgbTuple, RgbTuple]) : [v as RgbTuple, v as RgbTuple]);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Appends a curved, cupped leaf blade to `out` and returns its tip `[x, y, z]`. */
export function leafBlade(out: FoliageData, { at, turn, pitch, roll = 0, length, width, tile, cup = 0.1, wave = 0, segments = 4, columns = 2, tint = [1, 1, 1], bend = [0, 1], ease = 1.15, back = 0 }: LeafBladeOptions): [number, number, number] {
  const dx = Math.cos(turn), dz = Math.sin(turn), sx = -dz, sz = dx, base = out.position.length / 3, [t0, t1] = pair(tint);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  let px = at[0] - dx * Math.cos(pitch[0]) * back, py = at[1] - Math.sin(pitch[0]) * back, pz = at[2] - dz * Math.cos(pitch[0]) * back;
  for (let s = 0; s <= segments; s++) {
    const t = s / segments, here = pitch[0] + (pitch[1] - pitch[0]) * Math.pow(t, ease);
    if (s > 0) {
      const mid = pitch[0] + (pitch[1] - pitch[0]) * Math.pow((s - 0.5) / segments, ease), step = length / segments;
      px += Math.cos(mid) * dx * step; py += Math.sin(mid) * step; pz += Math.cos(mid) * dz * step;
    }
    const ux = -Math.sin(here) * dx, uy = Math.cos(here), uz = -Math.sin(here) * dz;
    const ax = sx * cr + ux * sr, ay = uy * sr, az = sz * cr + uz * sr, bx = ux * cr - sx * sr, by = uy * cr, bz = uz * cr - sz * sr;
    for (let c = 0; c <= columns; c++) {
      const u = c / columns, side = u * 2 - 1, lift = (cup * side * side + wave * Math.sin(t * 9 + side * 2.3) * Math.abs(side)) * width;
      out.position.push(px + ax * side * width * 0.5 + bx * lift, py + ay * side * width * 0.5 + by * lift, pz + az * side * width * 0.5 + bz * lift);
      out.uv.push(mix(tile[0], tile[2], u), mix(tile[1], tile[3], t));
      out.bend.push(mix(bend[0], bend[1], t));
      out.color.push(mix(t0[0], t1[0], t), mix(t0[1], t1[1], t), mix(t0[2], t1[2], t));
    }
    if (s > 0) for (let c = 0; c < columns; c++) { const a = base + (s - 1) * (columns + 1) + c, b = a + columns + 1; out.index.push(a, a + 1, b, a + 1, b + 1, b); }
  }
  return [px, py, pz];
}

/** Builds a polyline leaving `from` along `turn`, curving from `pitch[0]` to `pitch[1]`. */
export function arc(from: Vec3, { turn, pitch, length, steps = 5, ease = 1 }: ArcOptions): [number, number, number][] {
  const dx = Math.cos(turn), dz = Math.sin(turn), path: [number, number, number][] = [[from[0], from[1], from[2]]];
  let [x, y, z] = from;
  for (let s = 1; s <= steps; s++) {
    const mid = pitch[0] + (pitch[1] - pitch[0]) * Math.pow((s - 0.5) / steps, ease), step = length / steps;
    x += Math.cos(mid) * dx * step; y += Math.sin(mid) * step; z += Math.cos(mid) * dz * step;
    path.push([x, y, z]);
  }
  return path;
}

/** Builds a sagging rope polyline between `from` and `to`. */
export function hang(from: Vec3, to: Vec3, { sag = 1, steps = 12, sway = [0, 0] }: HangOptions = {}): [number, number, number][] {
  const path: [number, number, number][] = [];
  for (let s = 0; s <= steps; s++) {
    const t = s / steps, droop = 4 * t * (1 - t);
    path.push([mix(from[0], to[0], t) + sway[0] * droop, mix(from[1], to[1], t) - sag * droop, mix(from[2], to[2], t) + sway[1] * droop]);
  }
  return path;
}

const _t = new THREE.Vector3(), _n = new THREE.Vector3(), _b = new THREE.Vector3();

/** Emits parallel-transported rings along `path`. */
function rings(
  path: readonly Vec3[], sides: number, radiusAt: (t: number, angle: number) => number,
  each: (i: number, t: number, k: number, x: number, y: number, z: number) => void,
): void {
  const n = path.length;
  _n.set(0, 0, 0);
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)] as Vec3, c = path[Math.min(n - 1, i + 1)] as Vec3, cur = path[i] as Vec3;
    _t.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]).normalize();
    if (i === 0) _n.set(Math.abs(_t.y) > 0.9 ? 1 : 0, Math.abs(_t.y) > 0.9 ? 0 : 1, 0);
    _n.addScaledVector(_t, -_n.dot(_t)).normalize();
    _b.crossVectors(_t, _n);
    const t = i / (n - 1);
    for (let k = 0; k < sides; k++) {
      const ang = (k / sides) * Math.PI * 2, r = radiusAt(t, ang), c0 = Math.cos(ang), s0 = Math.sin(ang);
      each(i, t, k, cur[0] + (_n.x * c0 + _b.x * s0) * r, cur[1] + (_n.y * c0 + _b.y * s0) * r, cur[2] + (_n.z * c0 + _b.z * s0) * r);
    }
  }
}

/** Appends a foliage tube (stalk, stem, tendril) swept along `path` into `out`. */
export function sweep(out: FoliageData, { path, radius, sides = 5, tile, tint = [1, 1, 1], bend = [0, 0], closed = true }: SweepOptions): FoliageData {
  const base = out.position.length / 3, n = path.length, [t0, t1] = pair(tint);
  const radiusAt = typeof radius === "function" ? radius : (t: number) => mix(radius[0], radius[1], t);
  const u = (tile[0] + tile[2]) / 2, v = (tile[1] + tile[3]) / 2;
  rings(path, sides, radiusAt, (_i, t, _k, x, y, z) => {
    out.position.push(x, y, z); out.uv.push(u, v); out.bend.push(mix(bend[0], bend[1], t));
    out.color.push(mix(t0[0], t1[0], t), mix(t0[1], t1[1], t), mix(t0[2], t1[2], t));
  });
  for (let i = 1; i < n; i++) for (let k = 0; k < sides; k++) { const a = base + (i - 1) * sides + k, b = base + (i - 1) * sides + ((k + 1) % sides); out.index.push(a, b, a + sides, b, b + sides, a + sides); }
  if (closed) {
    const tip = out.position.length / 3, last = base + (n - 1) * sides, e = path[n - 1] as Vec3;
    out.position.push(e[0], e[1], e[2]); out.uv.push(u, v); out.bend.push(bend[1]); out.color.push(t1[0], t1[1], t1[2]);
    for (let k = 0; k < sides; k++) out.index.push(last + k, last + ((k + 1) % sides), tip);
  }
  return out;
}

/** Builds a BufferGeometry with `position`, `uv`, `aBend`, `color` and computed vertex normals. */
export function foliageGeometry(out: FoliageData): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out.position, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(out.uv, 2));
  g.setAttribute("aBend", new THREE.Float32BufferAttribute(out.bend, 1));
  g.setAttribute("color", new THREE.Float32BufferAttribute(out.color, 3));
  g.setIndex(out.index);
  g.computeVertexNormals();
  return g;
}

/** Remaps full-frame UVs onto `tile`, ensures `color` and `aBend`, and normalises attribute order for merging. */
export function retile(geometry: THREE.BufferGeometry, tile: TileRect, tint: RgbTuple = [1, 1, 1], bend = 1): THREE.BufferGeometry {
  const uv = geometry.getAttribute("uv"), n = uv.count;
  for (let i = 0; i < n; i++) uv.setXY(i, mix(tile[0], tile[2], uv.getX(i)), mix(tile[1], tile[3], uv.getY(i)));
  if (!geometry.getAttribute("color")) {
    const color = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) color.set(tint, i * 3);
    geometry.setAttribute("color", new THREE.BufferAttribute(color, 3));
  }
  if (!geometry.getAttribute("aBend")) geometry.setAttribute("aBend", new THREE.BufferAttribute(new Float32Array(n), 1));
  else if (bend !== 1) { const b = geometry.getAttribute("aBend"); for (let i = 0; i < n; i++) b.setX(i, b.getX(i) * bend); }
  const g = new THREE.BufferGeometry();
  for (const name of ["position", "uv", "aBend", "color", "normal"] as const) {
    const attr = geometry.getAttribute(name);
    if (attr) g.setAttribute(name, attr);
  }
  g.setIndex(geometry.getIndex());
  return g;
}

/** Empty wood accumulator. */
export const emptyWood = (): WoodData => ({ position: [], index: [] });

/** Appends a bark/wood tube swept along `path` into `out` (position and index only). */
export function sweepWood(out: WoodData, { path, radius, sides = 7, rough = null, closed = true }: SweepWoodOptions): WoodData {
  const base = out.position.length / 3, n = path.length;
  const round = typeof radius === "function" ? radius : (t: number) => mix(radius[0], radius[1], t);
  const radiusAt = rough ? (t: number, a: number) => round(t, a) * (1 + rough(t, a)) : round;
  rings(path, sides, radiusAt, (_i, _t, _k, x, y, z) => { out.position.push(x, y, z); });
  for (let i = 1; i < n; i++) for (let k = 0; k < sides; k++) { const a = base + (i - 1) * sides + k, b = base + (i - 1) * sides + ((k + 1) % sides); out.index.push(a, b, a + sides, b, b + sides, a + sides); }
  if (closed) {
    const tip = out.position.length / 3, last = base + (n - 1) * sides, e = path[n - 1] as Vec3;
    out.position.push(e[0], e[1], e[2]);
    for (let k = 0; k < sides; k++) out.index.push(last + k, last + ((k + 1) % sides), tip);
  }
  return out;
}

/** Builds a BufferGeometry with `position` and computed vertex normals from accumulated wood. */
export function woodGeometry(out: WoodData): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out.position, 3));
  g.setIndex(out.index);
  g.computeVertexNormals();
  return g;
}
