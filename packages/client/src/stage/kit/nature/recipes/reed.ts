import type * as THREE from "three";
import { range, rng } from "../../rng.ts";
import { emptyFoliage, foliageGeometry, sweep, type FoliageData, type RgbTuple, type TileRect, type Vec3 } from "./foliage.ts";

/** Waterside reeds: cattails with brown seed heads and stiff tufted rushes, vertex-coloured over `tiles.plain`. */

/** Parameters for one tapered strap blade. Lengths in metres, angles in radians. */
export interface StrapOptions {
  readonly tile: TileRect;
  readonly at: Vec3;
  readonly turn: number;
  readonly lean?: number;
  readonly arch?: number;
  readonly length?: number;
  readonly width?: number;
  readonly tint: readonly [RgbTuple, RgbTuple];
  readonly segments?: number;
  readonly twist?: number;
  readonly sway?: number;
}

/** Options for `cattailShape`. Lengths in metres, colours linear RGB. */
export interface CattailOptions {
  readonly tiles: { readonly plain: TileRect };
  readonly seed?: number;
  readonly blades?: number;
  readonly height?: readonly [number, number];
  readonly spread?: number;
  readonly heads?: number;
  /** Seed head `[length, radius]`, metres. */
  readonly head?: readonly [number, number];
  /** Share of blades turned to straw, 0–1. */
  readonly dead?: number;
  readonly root?: RgbTuple;
  readonly mid?: RgbTuple;
  readonly tip?: RgbTuple;
  readonly straw?: RgbTuple;
}

/** Options for `rushShape`. Lengths in metres, colours linear RGB. */
export interface RushOptions {
  readonly tiles: { readonly plain: TileRect };
  readonly seed?: number;
  readonly blades?: number;
  readonly height?: readonly [number, number];
  readonly spread?: number;
  /** Share of stems carrying a brown flower knot, 0–1. */
  readonly flowers?: number;
  readonly root?: RgbTuple;
  readonly tip?: RgbTuple;
}

const mix3 = (a: RgbTuple, b: RgbTuple, t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const scale3 = (c: RgbTuple, k: number): [number, number, number] => [c[0] * k, c[1] * k, c[2] * k];

/** Appends one tapering 3D reed strap blade to `out` and returns its tip `[x, y, z]`. */
export function strap(out: FoliageData, { tile, at, turn, lean = 0.1, arch = 0.5, length = 1.5, width = 0.03, tint, segments = 4, twist = 0, sway = 1 }: StrapOptions): [number, number, number] {
  const dx = Math.cos(turn), dz = Math.sin(turn), base = out.position.length / 3, u = (tile[0] + tile[2]) / 2, v = (tile[1] + tile[3]) / 2;
  let x = at[0], y = at[1], z = at[2];
  for (let s = 0; s <= segments; s++) {
    const t = s / segments, face = turn + Math.PI / 2 + twist * t;
    if (s > 0) { const mid = lean + arch * Math.pow((s - 0.5) / segments, 1.7), step = length / segments; x += Math.sin(mid) * dx * step; y += Math.cos(mid) * step; z += Math.sin(mid) * dz * step; }
    const half = width * 0.5 * (1 - Math.pow(t, 1.6)) + 0.0015, sx = Math.cos(face), sz = Math.sin(face), c = mix3(tint[0], tint[1], Math.pow(t, 0.8));
    for (const side of [-1, 1]) {
      out.position.push(x + sx * half * side, y, z + sz * half * side);
      out.uv.push(u, v); out.bend.push(t * sway); out.color.push(c[0], c[1], c[2]);
    }
    if (s > 0) { const a = base + (s - 1) * 2; out.index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  return [x, y, z];
}

/** Clump of cattail strap blades and brown-headed stalks rooted at the origin. */
export function cattailShape({
  tiles, seed = 1, blades = 22, height = [1.4, 2.1], spread = 0.3, heads = 3, head = [0.2, 0.021], dead = 0.15,
  root = [0.07, 0.11, 0.03], mid = [0.2, 0.31, 0.08], tip = [0.44, 0.45, 0.15], straw = [0.5, 0.4, 0.19],
}: CattailOptions): THREE.BufferGeometry {
  const r = rng(seed * 449 + 3), out = emptyFoliage(), tile = tiles.plain, foot = Math.max(0.05, 0.11 * Math.sqrt(blades / 22));
  for (let b = 0; b < blades; b++) {
    const a = r() * 6.28, d = foot * Math.sqrt(r()), long = range(r, height[0], height[1]), gone = r() < dead, tone = range(r, 0.78, 1.15);
    const end = gone ? straw : mix3(mid, tip, range(r, 0.3, 1)), from = gone ? mix3(root, straw, 0.5) : root;
    strap(out, {
      tile, at: [Math.cos(a) * d, -0.04, Math.sin(a) * d], turn: a + range(r, -0.5, 0.5), lean: range(r, 0.02, 0.16), arch: spread * range(r, 0.3, 1.5) * (gone ? 2.2 : 1), length: long * (gone ? 0.75 : 1), width: range(r, 0.022, 0.036),
      tint: [scale3(from, tone), scale3(end, tone)], segments: 4, twist: range(r, -1.2, 1.2), sway: long / 1.4,
    });
  }
  for (let h = 0; h < heads; h++) {
    const a = r() * 6.28, d = foot * 0.7 * Math.sqrt(r()), tall = range(r, height[0] * 0.92, height[1] * 1.02), lean = range(r, 0, 0.09), long = head[0] * range(r, 0.8, 1.25), thick = head[1] * range(r, 0.85, 1.15);
    const at = (y: number): [number, number, number] => [Math.cos(a) * (d + lean * y), y, Math.sin(a) * (d + lean * y)];
    const stalk: [number, number, number][] = [], y0 = tall - long - 0.12, bendAt = (y: number): number => (y / 1.4) * 0.8;
    for (let s = 0; s <= 3; s++) stalk.push(at(-0.04 + ((y0 + 0.04) * s) / 3));
    sweep(out, { path: stalk, radius: [0.007, 0.0055], sides: 4, tile, tint: [scale3(mid, 0.8), mix3(mid, tip, 0.4)], bend: [0, bendAt(y0)], closed: false });
    const brown: RgbTuple = [0.2 * range(r, 0.8, 1.15), 0.095, 0.035];
    sweep(out, { path: [at(y0), at(y0 + long * 0.08), at(y0 + long * 0.5), at(y0 + long * 0.92), at(y0 + long)], radius: (t) => thick * (0.35 + 0.65 * Math.pow(Math.sin(Math.PI * Math.min(0.5, Math.min(t, 1 - t) * 4)), 0.6)), sides: 6, tile, tint: [brown, scale3(brown, 0.8)], bend: [bendAt(y0), bendAt(y0 + long)] });
    sweep(out, { path: [at(y0 + long), at(y0 + long + 0.12)], radius: [0.0045, 0.001], sides: 3, tile, tint: [0.42, 0.36, 0.16], bend: [bendAt(y0 + long), bendAt(tall)] });
  }
  return foliageGeometry(out);
}

/** Stiff tuft of waterside rushes with optional lateral flower knots. */
export function rushShape({ tiles, seed = 1, blades = 26, height = [0.35, 0.7], spread = 0.16, flowers = 0.3, root = [0.05, 0.085, 0.03], tip = [0.2, 0.3, 0.09] }: RushOptions): THREE.BufferGeometry {
  const r = rng(seed * 523 + 11), out = emptyFoliage(), tile = tiles.plain;
  for (let b = 0; b < blades; b++) {
    const a = r() * 6.28, d = 0.07 * Math.sqrt(r()), long = range(r, height[0], height[1]), tone = range(r, 0.75, 1.2), lean = range(r, 0.02, 0.2 + spread);
    const end = strap(out, { tile, at: [Math.cos(a) * d, -0.02, Math.sin(a) * d], turn: a, lean, arch: range(r, 0, 0.35), length: long, width: range(r, 0.008, 0.013), tint: [scale3(root, tone), scale3(tip, tone)], segments: 3, twist: r() * 3, sway: long / 1.2 });
    if (r() < flowers) {
      const k = range(r, 0.72, 0.86), x = Math.cos(a) * d + (end[0] - Math.cos(a) * d) * k * k, y = end[1] * k, z = Math.sin(a) * d + (end[2] - Math.sin(a) * d) * k * k, s = range(r, 0.006, 0.011);
      sweep(out, { path: [[x, y - s, z], [x + s * 0.6, y, z + s * 0.4], [x + s * 1.3, y + s * 0.8, z + s * 0.9]], radius: (t) => s * (0.5 + 0.8 * Math.sin(Math.PI * t)), sides: 4, tile, tint: [0.11, 0.065, 0.03], bend: [(k * long) / 1.2, (k * long) / 1.2] });
    }
  }
  return foliageGeometry(out);
}
