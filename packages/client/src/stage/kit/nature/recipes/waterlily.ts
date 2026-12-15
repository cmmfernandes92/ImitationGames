import type * as THREE from "three";
import { range, rng } from "../../rng.ts";
import { emptyFoliage, foliageGeometry, leafBlade, type FoliageData, type RgbTuple, type TileRect, type Vec3 } from "./foliage.ts";

/** Water lily pads, open blooms and buds, and floating rafts wearing `pondAtlas`. */

/** Atlas tiles required for water lily pads and flowers. */
export interface LilyTiles {
  readonly pad: TileRect;
  readonly padOld: TileRect;
  readonly petal: TileRect;
  readonly heart: TileRect;
}

/** Options for `lilyPad`. Lengths in metres, angles in radians. */
export interface LilyPadOptions {
  readonly tiles: Pick<LilyTiles, "pad" | "padOld">;
  readonly at: Vec3;
  readonly size?: number;
  readonly turn?: number;
  /** True for a bronze, nibbled leaf. */
  readonly old?: boolean;
  readonly tint?: RgbTuple;
  /** Upward rim lift on one side, metres. */
  readonly curl?: number;
}

/** Options for `lilyFlower`. Lengths in metres, angles in radians. */
export interface LilyFlowerOptions {
  readonly tiles: Pick<LilyTiles, "petal" | "heart">;
  readonly at: Vec3;
  readonly size?: number;
  readonly turn?: number;
  /** Bloom openness: 0 bud to 1 fully open. */
  readonly open?: number;
  readonly tint?: RgbTuple;
}

/** Options for `lilyRaft`. Lengths in metres. */
export interface LilyRaftOptions {
  readonly tiles: LilyTiles;
  readonly seed?: number;
  readonly radius?: number;
  readonly pads?: number;
  readonly flowers?: number;
  readonly buds?: number;
  readonly size?: readonly [number, number];
  readonly bloom?: readonly [number, number];
  /** Share of pads using the bronze `padOld` tile, 0–1. */
  readonly old?: number;
  readonly allow?: (x: number, z: number, radius: number) => boolean;
}

const GOLDEN = 2.39996;

/** Appends one floating lily pad (3×3 slightly cupped grid) at `at` into `out`. */
export function lilyPad(out: FoliageData, { tiles, at, size = 0.34, turn = 0, old = false, tint = [1, 1, 1], curl = 0 }: LilyPadOptions): FoliageData {
  const t = old ? tiles.padOld : tiles.pad, half = size / 2, c = Math.cos(turn), s = Math.sin(turn), base = out.position.length / 3;
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    const u = i / 2, v = j / 2, lx = (u - 0.5) * 2 * half, lz = (v - 0.5) * 2 * half;
    const rim = (i === 1) !== (j === 1), lift = rim ? (i === 2 ? curl : 0.0015) : i === 1 ? -0.002 : 0;
    out.position.push(at[0] + lx * c - lz * s, at[1] + lift, at[2] + lx * s + lz * c);
    out.uv.push(t[0] + (t[2] - t[0]) * u, t[1] + (t[3] - t[1]) * v);
    out.bend.push(0); out.color.push(tint[0], tint[1], tint[2]);
  }
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const a = base + j * 3 + i; out.index.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); }
  return out;
}

/** Appends one water lily flower (sepals, three petal rings, and stamen heart when open) into `out`. */
export function lilyFlower(out: FoliageData, { tiles, at, size = 0.17, turn = 0, open = 1, tint = [1, 1, 1] }: LilyFlowerOptions): FoliageData {
  const R = size / 2, green: RgbTuple = [0.34 * tint[0], 0.5 * tint[1], 0.2 * tint[2]];
  const rings = [
    { n: 4, long: R * 1.0, pitch: [0.12, 0.02] as const, tint: green, lift: 0.004, wide: 0.5 },
    { n: 7, long: R * 1.05, pitch: [0.35 + 0.9 * (1 - open), 0.12 + 0.9 * (1 - open)] as const, tint, lift: 0.01, wide: 0.46 },
    { n: 7, long: R * 0.9, pitch: [0.85 + 0.5 * (1 - open), 0.6 + 0.6 * (1 - open)] as const, tint, lift: 0.016, wide: 0.42 },
    { n: 5, long: R * 0.66, pitch: [1.25, 1.05 + 0.2 * (1 - open)] as const, tint, lift: 0.02, wide: 0.4 },
  ];
  rings.forEach((ring, k) => {
    for (let i = 0; i < ring.n; i++) {
      const a = turn + k * 0.45 + (i / ring.n) * 6.2832;
      leafBlade(out, { at: [at[0] + Math.cos(a) * R * 0.08, at[1] + ring.lift, at[2] + Math.sin(a) * R * 0.08], turn: a, pitch: ring.pitch, length: ring.long, width: ring.long * ring.wide, tile: tiles.petal, cup: 0.22, segments: 2, columns: k === 3 ? 1 : 2, tint: ring.tint, bend: [0, 0] });
    }
  });
  if (open > 0.5) {
    const t = tiles.heart, h = R * 0.36, y = at[1] + R * 0.34, base = out.position.length / 3;
    for (const [dx, dz, u, v] of [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]] as const) {
      out.position.push(at[0] + dx * h, y, at[2] + dz * h); out.uv.push(t[0] + (t[2] - t[0]) * u, t[1] + (t[3] - t[1]) * v); out.bend.push(0); out.color.push(1, 1, 1);
    }
    out.index.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  return out;
}

/** Floating raft of scattered lily pads, flowers, and buds lying on `y = 0`. */
export function lilyRaft({ tiles, seed = 1, radius = 1, pads = 9, flowers = 1, buds = 0, size = [0.26, 0.44], bloom = [0.15, 0.2], old = 0.2, allow = () => true }: LilyRaftOptions): THREE.BufferGeometry {
  const r = rng(seed * 613 + 7), out = emptyFoliage(), lying: [number, number, number][] = [];
  for (let i = 0, tries = 0; i < pads && tries < pads * 12; tries++) {
    const d = radius * Math.sqrt((i + 0.5) / pads) * range(r, 0.75, 1.1), a = i * GOLDEN + range(r, -0.5, 0.5), x = Math.cos(a) * d, z = Math.sin(a) * d, across = range(r, size[0], size[1]);
    if (!allow(x, z, across * 0.5) || lying.some((p) => Math.hypot(p[0] - x, p[1] - z) < (p[2] + across) * 0.36)) continue;
    const tone = range(r, 0.8, 1.12);
    lilyPad(out, { tiles, at: [x, 0.006 + 0.004 * (i % 3), z], size: across, turn: r() * 6.28, old: r() < old, tint: [tone * range(r, 0.92, 1.08), tone, tone * range(r, 0.85, 1)], curl: r() < 0.22 ? across * range(r, 0.04, 0.1) : 0.002 });
    lying.push([x, z, across]);
    i++;
  }
  for (let i = 0, tries = 0; i < flowers + buds && tries < 60; tries++) {
    const d = radius * 0.75 * Math.sqrt(r()), a = r() * 6.28, x = Math.cos(a) * d, z = Math.sin(a) * d, across = range(r, bloom[0], bloom[1]);
    if (!allow(x, z, across * 0.5)) continue;
    lilyFlower(out, { tiles, at: [x, 0.012, z], size: across * (i < flowers ? 1 : 0.6), turn: r() * 6.28, open: i < flowers ? range(r, 0.75, 1) : range(r, 0, 0.25) });
    i++;
  }
  return foliageGeometry(out);
}
