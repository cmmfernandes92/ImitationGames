import type * as THREE from "three";
import { makeNoise } from "../../land/recipes/noise.ts";
import { range, rng } from "../../rng.ts";
import { arc, emptyFoliage, emptyWood, foliageGeometry, leafBlade, sweepWood, woodGeometry, type RgbTuple, type TileRect, type Vec3 } from "./foliage.ts";

/** Temperate waterside broadleaf trees (alder, birch, willow) built from one parameterised generator. */

/** Crown geometry settings for `deciduousShape`. */
export interface DeciduousCrownOptions {
  readonly radius?: number;
  readonly bunches?: number;
  readonly leaves?: number;
  readonly size?: readonly [number, number];
  readonly tile?: string;
  readonly wide?: number;
}

/** Hanging strand settings for weeping deciduous trees (e.g. willow). */
export interface DeciduousStrandOptions {
  readonly length?: readonly [number, number];
  readonly width?: number;
  readonly tile?: string;
}

/** Clearance query kind passed to `DeciduousOptions.open`. */
export type DeciduousClearanceKind = "bunch" | "leaf" | "limb" | "strand";

/** Options for `deciduousShape`. Lengths in metres, angles in radians. */
export interface DeciduousOptions {
  readonly tiles: Readonly<Record<string, TileRect>>;
  readonly seed?: number;
  readonly height?: number;
  readonly girth?: number;
  readonly stems?: number;
  readonly splay?: number;
  readonly lean?: readonly [number, number];
  readonly fork?: number;
  readonly limbs?: number;
  readonly twigs?: number;
  readonly crown?: DeciduousCrownOptions;
  readonly weep?: number;
  readonly strands?: number;
  readonly strand?: DeciduousStrandOptions;
  readonly flare?: number;
  readonly tint?: RgbTuple | (() => RgbTuple);
  /** Returns 0–1 growth allowance at `(x, y, z)` for `what` (0 keeps clear). */
  readonly open?: (x: number, y: number, z: number, what: DeciduousClearanceKind) => number;
  /** Maximum hanging strand drop from `(x, y, z)`, metres. */
  readonly drop?: (x: number, y: number, z: number) => number;
}

/** Built deciduous tree parts and metrics. */
export interface DeciduousResult {
  readonly trunk: THREE.BufferGeometry;
  readonly crown: THREE.BufferGeometry;
  readonly holds: [number, number, number][];
  readonly top: number;
  readonly reach: number;
}

/** Multi-stemmed alder preset for `deciduousShape`. */
export const ALDER = { stems: 3, splay: 0.3, girth: 0.14, height: 8.5, fork: 0.26, limbs: 7, twigs: 1, crown: { radius: 2.7, bunches: 3, leaves: 9, size: [0.52, 0.82] as const, tile: "spray", wide: 1.0 }, weep: 0.12, flare: 0.7 } as const;
/** Slender single-stem birch preset for `deciduousShape`. */
export const BIRCH = { stems: 1, girth: 0.11, height: 9.5, fork: 0.36, limbs: 11, twigs: 1, crown: { radius: 1.8, bunches: 3, leaves: 7, size: [0.65, 0.95] as const, tile: "twig", wide: 1.0 }, weep: 0.45, flare: 0.5 } as const;
/** Wide weeping willow preset with hanging strands for `deciduousShape`. */
export const WILLOW = { stems: 1, girth: 0.32, height: 8, fork: 0.22, limbs: 8, twigs: 2, crown: { radius: 3.6, bunches: 2, leaves: 6, size: [0.7, 1.05] as const, tile: "spray", wide: 0.85 }, weep: 0.8, strands: 130, strand: { length: [1.8, 4.4] as const, width: 0.42, tile: "strand" }, flare: 0.9 } as const;

const GOLDEN = 2.39996;

/** Temperate deciduous tree (`trunk` + `crown` wearing `pondAtlas`), plus limb holds, height, and ground reach. */
export function deciduousShape({
  tiles, seed = 1, height = 8, girth = 0.15, stems = 1, splay = 0.25, lean = [0, 0], fork = 0.38, limbs = 6, twigs = 1,
  crown = {}, weep = 0, strands = 0, strand = {}, flare = 0.6, tint = [1, 1, 1], open = () => 1, drop = () => Infinity,
}: DeciduousOptions): DeciduousResult {
  const C = { radius: 2.3, bunches: 3, leaves: 7, size: [0.75, 1.1] as readonly [number, number], tile: "spray", wide: 0.9, ...crown };
  const SD = { length: [1.5, 3.4] as readonly [number, number], width: 0.38, tile: "strand", ...strand };
  const r = rng(seed * 467 + 5), N = makeNoise(seed + 900);
  const wood = emptyWood(), leaves = emptyFoliage(), holds: [number, number, number][] = [];
  const tintOf = typeof tint === "function" ? tint : () => tint;
  let top = 0, reach = 0;

  const bunch = (at: Vec3, big = 1): void => {
    if (r() > open(at[0], at[1], at[2], "bunch")) return;
    const n = Math.round(C.leaves * range(r, 0.8, 1.2)), spin = r() * 6.28, base = tintOf();
    const tileRect = tiles[C.tile] as TileRect;
    for (let k = 0; k < n; k++) {
      const long = range(r, C.size[0], C.size[1]) * big, from = range(r, -0.35, 0.95) - 0.75 * weep, turn = spin + k * GOLDEN + range(r, -0.3, 0.3), tone = range(r, 0.72, 1.14);
      const px = at[0] + range(r, -0.22, 0.22), py = at[1] + range(r, -0.2, 0.25), pz = at[2] + range(r, -0.22, 0.22), mid = long * 0.5 * Math.cos(from);
      if (!open(px + Math.cos(turn) * mid, py, pz + Math.sin(turn) * mid, "leaf")) continue;
      leafBlade(leaves, {
        at: [px, py, pz], turn, pitch: [from, from - range(r, 0.25, 0.8) - 0.5 * weep], roll: range(r, -0.5, 0.5), length: long, width: long * C.wide * range(r, 0.85, 1.1), tile: tileRect,
        cup: range(r, -0.04, 0.1), segments: 2, columns: 2, tint: [base[0] * tone * (r() < 0.15 ? 1.2 : 1), base[1] * tone, base[2] * tone * 0.92], bend: [0.3, 1],
      });
      reach = Math.max(reach, Math.hypot(px + Math.cos(turn) * long, pz + Math.sin(turn) * long));
      top = Math.max(top, py + long * 0.5);
    }
  };
  const limb = (from: Vec3, turn: number, long: number, thick: number, pitch: readonly [number, number], depth: number): void => {
    const run = (len: number): [number, number, number][] =>
      arc(from, { turn, pitch, length: len, steps: 6, ease: 1 + 0.9 * weep }).map(([x, y, z], i) => [x + 0.1 * Math.sin(i * 1.7 + turn * 3) * (i / 6), y, z + 0.1 * Math.cos(i * 1.3 + turn * 2) * (i / 6)]);
    const free = (p: readonly [number, number, number][]): boolean =>
      [3, 5, 6].every((i) => { const pt = p[i] as [number, number, number]; return open(pt[0], pt[1], pt[2], "limb"); });
    let path = run(long);
    if (!free(path)) { long *= 0.55; path = run(long); if (!free(path)) return; }
    sweepWood(wood, { path, radius: (t) => Math.max(0.008, thick * (1 - 0.86 * t)), sides: depth === twigs ? 6 : 5, rough: (t, a) => 0.08 * N.fbm(a * 1.5 + t * 9, turn * 5, 2) });
    for (const t of [0.5, 0.75, 1]) holds.push(path[Math.round(t * 6)] as [number, number, number]);
    for (let b = 0; b < C.bunches; b++) bunch(path[Math.round((1 - 0.27 * b) * 6)] as Vec3, 1 - 0.1 * b);
    if (depth > 0) for (const side of [-1, 1]) if (r() < 0.85) limb(path[Math.round(range(r, 0.3, 0.6) * 6)] as Vec3, turn + side * range(r, 0.55, 1.1), long * range(r, 0.5, 0.68), thick * 0.5, [pitch[0] * range(r, 0.55, 0.95), pitch[1] - range(r, 0, 0.25)], depth - 1);
  };

  const spin = r() * 6.28;
  for (let s = 0; s < stems; s++) {
    const a = spin + (s / stems) * 6.2832 + (stems > 1 ? range(r, -0.4, 0.4) : 0), main = s === 0;
    const tall = height * (main ? 1 : range(r, 0.72, 0.93)), thick = girth * (main ? 1 : range(r, 0.62, 0.88)), tilt = stems > 1 ? splay * range(r, 0.7, 1.25) : range(r, 0, 0.06), wave = r() * 6.28;
    const STEPS = 14, path: [number, number, number][] = [];
    let x = stems > 1 ? Math.cos(a) * thick * 0.9 : 0, y = -0.4, z = stems > 1 ? Math.sin(a) * thick * 0.9 : 0;
    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS;
      path.push([x + 0.07 * Math.sin(t * 6.1 + wave) * t, y, z + 0.07 * Math.cos(t * 5.3 + wave) * t]);
      const lay = tilt * Math.pow(1 - t, 1.3), step = (tall + 0.4) / STEPS;
      x += Math.sin(lay) * Math.cos(a) * step + lean[0] * step; z += Math.sin(lay) * Math.sin(a) * step + lean[1] * step; y += Math.cos(lay) * step;
    }
    const radiusAt = (t: number): number => Math.max(0.012, thick * (1 - 0.82 * Math.pow(t, 0.85)) * (1 + flare * Math.exp(-Math.max(0, t * (tall + 0.4) - 0.4) / 0.24)));
    sweepWood(wood, { path, radius: radiusAt, sides: 9, rough: (t, ang) => 0.07 * N.fbm(Math.cos(ang) * 2 + t * 11 + s * 5, Math.sin(ang) * 2 - t * 7, 2) + 0.1 * Math.exp(-t * 30) * Math.sin(ang * 4 + s) });
    const at = (t: number): [number, number, number] => {
      const f = Math.min(STEPS - 1e-6, t * STEPS), i = Math.floor(f), u = f - i;
      const p = path[i] as [number, number, number], q = path[i + 1] as [number, number, number];
      return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u];
    };
    const turn0 = r() * 6.28;
    for (let j = 0; j < limbs; j++) {
      const t = fork + (0.96 - fork) * ((j + range(r, 0.1, 0.9)) / limbs), low = 1 - (t - fork) / (1 - fork);
      let turn = turn0 + j * GOLDEN + range(r, -0.35, 0.35);
      if (stems > 1) { const away = Math.atan2(Math.sin(turn - a), Math.cos(turn - a)); turn = a + away * 0.62; }
      const long = C.radius * (0.5 + 0.5 * Math.sin(Math.PI * (0.12 + 0.72 * low))) * range(r, 0.78, 1.08), up = 1.05 - 0.6 * low;
      limb(at(t), turn, long, radiusAt(t) * 0.58, [up, up - 0.3 - 1.0 * weep], twigs);
    }
    const tip = at(1);
    bunch(tip, 0.9); bunch(at(0.93), 1);
    holds.push(tip);
    top = Math.max(top, tip[1]);
  }
  const strandTile = tiles[SD.tile] as TileRect;
  for (let n = 0, tries = 0; n < strands && tries < strands * 5; tries++) {
    const h = holds[Math.floor(r() * holds.length)] as [number, number, number];
    const x = h[0] + range(r, -0.25, 0.25), z = h[2] + range(r, -0.25, 0.25), y = h[1] - 0.05;
    const long = Math.min(range(r, SD.length[0], SD.length[1]), drop(x, y, z));
    if (long < 0.7 || !open(x, y - long, z, "strand")) continue;
    const base = tintOf(), tone = range(r, 0.78, 1.15), turn = r() * 6.28, sway = range(r, -0.07, 0.07);
    for (const quarter of [0, 1.5708]) leafBlade(leaves, { at: [x, y, z], turn: turn + quarter, pitch: [-1.5 + sway, -1.58 - sway], length: long, width: SD.width * range(r, 0.8, 1.2), tile: strandTile, cup: 0, segments: 4, columns: 1, tint: [base[0] * tone, base[1] * tone, base[2] * tone * 0.9], bend: [0.05, 1.5] });
    reach = Math.max(reach, Math.hypot(x, z));
    n++;
  }
  return { trunk: woodGeometry(wood), crown: foliageGeometry(leaves), holds, top, reach };
}
