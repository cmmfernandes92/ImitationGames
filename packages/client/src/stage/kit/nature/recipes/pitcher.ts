import type * as THREE from "three";
import { range, rng, type Random } from "../../rng.ts";
import { arc, emptyFoliage, foliageGeometry, leafBlade, sweep, type FoliageData, type RgbTuple, type TileRect, type Vec3 } from "./foliage.ts";

/** Hanging pitcher traps and ground-rosette pitcher plants wearing `jungleAtlas`. */

/** Atlas tiles required by `pitcherShape`. */
export interface PitcherTiles {
  readonly skin: TileRect;
  readonly plain: TileRect;
  readonly lid: TileRect;
}

/** Options for `pitcherShape`. Lengths in metres, angles in radians. */
export interface PitcherOptions {
  readonly tiles: PitcherTiles;
  readonly seed?: number;
  readonly size?: number;
  /** Belly radius as a share of `size`. */
  readonly fat?: number;
  /** Drop from hold point to mouth, metres. */
  readonly drop?: number;
  /** Mouth heading, radians. */
  readonly face?: number;
  readonly tint?: RgbTuple;
  readonly sides?: number;
}

/** Options for `pitcherPlantShape`. Lengths in metres. */
export interface PitcherPlantOptions {
  readonly tiles: PitcherTiles & { readonly paddle: TileRect };
  readonly seed?: number;
  readonly leaves?: number;
  readonly length?: number;
  readonly pitchers?: number;
  readonly size?: readonly [number, number];
  readonly tint?: RgbTuple;
}

const PROFILE: readonly (readonly [number, number])[] = [[0, 0.04], [0.035, 0.34], [0.1, 0.66], [0.2, 0.92], [0.32, 1], [0.45, 0.92], [0.58, 0.76], [0.7, 0.68], [0.82, 0.7], [0.92, 0.8], [1, 0.9]];
const LIP: readonly (readonly [number, number])[] = [[0.0, 0.0], [0.11, 0.05], [0.17, -0.03], [0.12, -0.12], [0.04, -0.14]];
const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

function jug(out: FoliageData, { tiles, r, base, size, fat, face = 0, lean = 0.12, tint = [1, 1, 1], sides = 14, bend = [0.2, 0.3] }: {
  tiles: PitcherTiles; r: Random; base: Vec3; size: number; fat: number; face?: number; lean?: number; tint?: RgbTuple; sides?: number; bend?: readonly [number, number];
}): { mouth: [number, number, number]; back: [number, number, number]; heel: [number, number, number]; R: number } {
  const R = size * fat, fx = Math.cos(face), fz = Math.sin(face), start = out.position.length / 3, slant = 0.62;
  const axis = (t: number): [number, number, number] => [base[0] + fx * size * lean * t * t, base[1] + size * t, base[2] + fz * size * lean * t * t];
  const skin = tiles.skin, plain = tiles.plain, wide = sides + 1;
  const ring = (t: number, radius: number, drop: number, tile: TileRect, v: number | readonly [number, number], colour: RgbTuple, bendAt: number): void => {
    const [cx, cy, cz] = axis(t);
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), toFront = c * fx + s * fz;
      out.position.push(cx + c * radius, cy - toFront * drop + (typeof v === "number" ? 0 : v[1]), cz + s * radius);
      out.uv.push(tile === skin ? skin[0] + (skin[2] - skin[0]) * (k / sides) : (tile[0] + tile[2]) / 2, tile === skin ? skin[1] + (skin[3] - skin[1]) * (typeof v === "number" ? v : v[0]) : (tile[1] + tile[3]) / 2);
      out.bend.push(bendAt); out.color.push(colour[0], colour[1], colour[2]);
    }
  };
  const join = (rows: number): void => { for (let i = 1; i < rows; i++) for (let k = 0; k < sides; k++) { const a = start + (i - 1) * wide + k, b = a + wide; out.index.push(a, b, a + 1, a + 1, b, b + 1); } };
  let rows = 0;
  for (const [t, rad] of PROFILE) {
    const k = 0.9 + 0.2 * t;
    ring(t, R * rad, R * slant * smooth(0.72, 1, t), skin, t * 0.97 + 0.015, [tint[0] * k, tint[1] * (1.06 - 0.12 * t), tint[2] * (1.05 - 0.15 * t)], bend[0] + (bend[1] - bend[0]) * t);
    rows++;
  }
  const rim = R * (PROFILE[PROFILE.length - 1] as readonly [number, number])[1], crimson: RgbTuple = [0.5 * tint[0], 0.035, 0.07];
  for (const [o, up] of LIP.slice(1)) { ring(1, rim + R * o, R * slant, plain, [0, R * up], [crimson[0] * (1 + 2 * Math.max(0, up)), crimson[1], crimson[2]], bend[1]); rows++; }
  join(rows);
  const inner = out.position.length / 3;
  ring(1, rim * 0.97, R * slant, plain, [0, -R * 0.02], [0.3, 0.05, 0.04], bend[1]);
  ring(0.78, R * 0.6, R * slant * 0.3, plain, 0, [0.12, 0.02, 0.02], bend[1]);
  ring(0.6, R * 0.5, 0, plain, 0, [0.05, 0.012, 0.01], bend[1]);
  ring(0.58, R * 0.02, 0, plain, 0, [0.16, 0.07, 0.01], bend[1]);
  for (let i = 1; i < 4; i++) for (let k = 0; k < sides; k++) { const a = inner + (i - 1) * wide + k, b = a + wide; out.index.push(a, a + 1, b, a + 1, b + 1, b); }
  const top = axis(1), mouth: [number, number, number] = [top[0], top[1], top[2]], back: [number, number, number] = [top[0] - fx * rim, top[1] + R * slant, top[2] - fz * rim];
  const neck = arc(back, { turn: face + Math.PI, pitch: [1.5, 1.2], length: R * 0.5, steps: 2 });
  sweep(out, { path: neck, radius: [R * 0.11, R * 0.08], sides: 5, tile: plain, tint: crimson, bend: [bend[1], bend[1]], closed: false });
  leafBlade(out, { at: neck[2] as Vec3, turn: face + range(r, -0.2, 0.2), pitch: [range(r, 0.75, 1.1), range(r, -0.05, 0.35)], length: rim * 3.0, width: rim * 2.5, back: rim * 0.1, tile: tiles.lid, cup: -0.16, segments: 4, columns: 2, tint, bend: [bend[1], bend[1] + 0.2] });
  const low = axis(0.14);
  return { mouth, back, heel: [low[0] - fx * R * 0.72, low[1], low[2] - fz * R * 0.72], R };
}

function tendril(out: FoliageData, tiles: PitcherTiles, from: Vec3, to: Vec3, pull: readonly [Vec3, Vec3], thick: number, bend: readonly [number, number]): void {
  const path: [number, number, number][] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12, a = (1 - t) ** 3, b = 3 * (1 - t) ** 2 * t, c = 3 * (1 - t) * t * t, d = t ** 3;
    path.push([
      a * from[0] + b * (from[0] + pull[0][0]) + c * (to[0] + pull[1][0]) + d * to[0],
      a * from[1] + b * (from[1] + pull[0][1]) + c * (to[1] + pull[1][1]) + d * to[1],
      a * from[2] + b * (from[2] + pull[0][2]) + c * (to[2] + pull[1][2]) + d * to[2],
    ]);
  }
  sweep(out, { path, radius: [thick, thick * 0.55], sides: 5, tile: tiles.plain, tint: [[0.42, 0.1, 0.07], [0.3, 0.28, 0.1]], bend, closed: false });
}

/** Single pitcher trap hanging by a tendril from the origin, returning geometry, mouth point, and size. */
export function pitcherShape({ tiles, seed = 1, size = 1.2, fat = 0.16, drop = 0.3, face = 0, tint = [1, 1, 1], sides = 14 }: PitcherOptions): { geometry: THREE.BufferGeometry; mouth: [number, number, number]; size: number } {
  const r = rng(seed * 881 + 3), out = emptyFoliage(), fx = Math.cos(face), fz = Math.sin(face), R = size * fat;
  const base: Vec3 = [fx * R * 1.5, -drop - size, fz * R * 1.5];
  const made = jug(out, { tiles, r, base, size, fat, face, lean: range(r, 0.06, 0.16), tint, sides, bend: [0.5, 0.35] });
  tendril(out, tiles, made.heel, [0, 0, 0], [[-fx * size * 0.5, -size * 0.2, -fz * size * 0.5], [-fx * size * 0.42, -(drop + size) * 0.55, -fz * size * 0.42]], R * 0.17 + 0.008, [0.5, 0]);
  return { geometry: foliageGeometry(out), mouth: made.mouth, size };
}

/** Ground-rosette pitcher plant with strap leaves ending in tendrils and standing pitchers. */
export function pitcherPlantShape({ tiles, seed = 1, leaves = 9, length = 0.7, pitchers = 3, size = [0.3, 0.5], tint = [1, 1, 1] }: PitcherPlantOptions): { geometry: THREE.BufferGeometry; mouths: [number, number, number][] } {
  const r = rng(seed * 557 + 9), out = emptyFoliage(), spin = r() * 6.28, mouths: [number, number, number][] = [];
  for (let i = 0; i < leaves; i++) {
    const t = i / (leaves - 1), turn = spin + i * 2.39996 + range(r, -0.2, 0.2), long = length * range(r, 0.7, 1.1), k = range(r, 0.8, 1.1), from = 1.2 - 0.9 * t;
    const tip = leafBlade(out, { at: [0, 0.02, 0], turn, pitch: [from, from - range(r, 0.5, 0.9)], length: long, width: long * 0.3, tile: tiles.paddle, cup: 0.14, segments: 5, columns: 2, tint: [0.9 * k, 1 * k, 0.75 * k], bend: [0, 0.6] });
    if (i >= leaves - pitchers) {
      const tall = range(r, size[0], size[1]), far = long * range(r, 0.25, 0.5), base: Vec3 = [tip[0] + Math.cos(turn) * far, 0, tip[2] + Math.sin(turn) * far];
      const made = jug(out, { tiles, r, base, size: tall, fat: range(r, 0.15, 0.19), face: turn + range(r, -0.6, 0.6), lean: 0.1, tint, sides: 10, bend: [0, 0.15] });
      tendril(out, tiles, made.heel, tip, [[-Math.cos(turn) * tall * 0.3, -tall * 0.1, -Math.sin(turn) * tall * 0.3], [Math.cos(turn) * far * 0.3, -tip[1] * 0.4, Math.sin(turn) * far * 0.3]], made.R * 0.16 + 0.004, [0, 0.6]);
      mouths.push(made.mouth);
    }
  }
  return { geometry: foliageGeometry(out), mouths };
}
