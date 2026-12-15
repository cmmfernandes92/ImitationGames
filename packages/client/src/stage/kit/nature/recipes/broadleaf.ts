import type * as THREE from "three";
import { range, rng } from "../../rng.ts";
import { arc, emptyFoliage, foliageGeometry, leafBlade, sweep, type RgbTuple, type TileRect, type Vec3 } from "./foliage.ts";

/** Understorey broadleaf plants wearing a foliage atlas (`jungleAtlas`): aroids, bananas, bromeliads, bushes, and vines. */

const GOLDEN = 2.39996;
const tinted = (c: RgbTuple, k: number): [number, number, number] => [c[0] * k, c[1] * k, c[2] * k];

/** Atlas tiles required by `aroidShape`. */
export type AroidKind = "ear" | "caladium" | "monstera";

/** Options for `aroidShape`. Lengths in metres, angles in radians. */
export interface AroidOptions {
  readonly tiles: { readonly plain: TileRect; readonly ear: TileRect; readonly caladium: TileRect; readonly monstera: TileRect };
  readonly seed?: number;
  readonly leaves?: number;
  readonly stalk?: readonly [number, number];
  readonly blade?: readonly [number, number];
  readonly kind?: AroidKind;
  /** 0: shield-like hanging blades; 1: held up and out. */
  readonly hold?: number;
  /** How far stalks lean out, 0–1. */
  readonly spread?: number;
  readonly tint?: RgbTuple;
  /** Angular fan span in radians (default full circle). */
  readonly fan?: number;
  /** Centre heading of the fan, radians. */
  readonly face?: number;
}

/** Options for `paddleShape`. Lengths in metres. */
export interface PaddleOptions {
  readonly tiles: { readonly plain: TileRect; readonly paddle: TileRect };
  readonly seed?: number;
  readonly stem?: number;
  readonly girth?: number;
  readonly leaves?: number;
  readonly blade?: readonly [number, number];
  readonly tint?: RgbTuple;
}

/** Options for `bromeliadShape`. Lengths in metres, colours linear RGB. */
export interface BromeliadOptions {
  readonly tiles: { readonly blade: TileRect; readonly plain: TileRect };
  readonly seed?: number;
  readonly size?: number;
  readonly leaves?: number;
  readonly heart?: RgbTuple;
  readonly rim?: RgbTuple;
  /** Rosette openness, 0–1. */
  readonly open?: number;
  /** Central flower spike height in metres (0: none). */
  readonly spike?: number;
}

/** Options for `bushShape`. Lengths in metres, angles in radians. */
export interface BushOptions {
  readonly tiles: Readonly<Record<string, TileRect>>;
  readonly seed?: number;
  readonly sprays?: number;
  readonly length?: readonly [number, number];
  readonly tile?: string;
  readonly lift?: readonly [number, number];
  readonly droop?: number;
  readonly tint?: RgbTuple;
  readonly wide?: number;
}

/** Options for `strandShape`. Lengths in metres. */
export interface StrandOptions {
  readonly tiles: { readonly vine: TileRect };
  readonly seed?: number;
  readonly length?: number;
  readonly width?: number;
  readonly tint?: RgbTuple;
  readonly cross?: boolean;
}

/** Options for `creeperShape`. Lengths in metres. */
export interface CreeperOptions {
  readonly tiles: { readonly vine: TileRect };
  readonly path: readonly Vec3[];
  readonly width?: number;
  readonly tint?: RgbTuple;
}

/** Elephant's-ear, caladium, or monstera clump rooted at the origin. */
export function aroidShape({ tiles, seed = 1, leaves = 6, stalk = [0.6, 1.1], blade = [0.5, 0.9], kind = "ear", hold = 0.3, spread = 0.6, tint = [1, 1, 1], fan = 6.2832, face = 0 }: AroidOptions): THREE.BufferGeometry {
  const r = rng(seed * 613 + 7), out = emptyFoliage(), spin = r() * 6.28, all = fan > 6.2;
  for (let i = 0; i < leaves; i++) {
    const t = leaves > 1 ? i / (leaves - 1) : 0.5;
    const turn = all ? spin + i * GOLDEN + range(r, -0.25, 0.25) : face + (((i * 0.618 + 0.31) % 1) - 0.5) * fan + range(r, -0.12, 0.12);
    const long = range(r, blade[0], blade[1]) * (0.7 + 0.3 * t), tall = range(r, stalk[0], stalk[1]) * (0.75 + 0.25 * t);
    const lean = 1.48 - spread * (0.25 + 0.6 * t) + range(r, -0.08, 0.08);
    const fine = long > 0.75, path = arc([0, 0, 0], { turn, pitch: [lean, lean - range(r, 0.2, 0.55)], length: tall, steps: fine ? 5 : 3 });
    const shadeOf = range(r, 0.78, 1.12), stem: RgbTuple = [0.1 * shadeOf, 0.17 * shadeOf, 0.045 * shadeOf];
    sweep(out, { path, radius: [0.012 + 0.016 * long, 0.007 + 0.007 * long], sides: fine ? 5 : 4, tile: tiles.plain, tint: kind === "caladium" ? [stem[0] * 1.5, stem[1] * 0.7, stem[2]] : stem, bend: [0, 0.4], closed: false });
    const held = Math.min(1, Math.max(0, hold + range(r, -0.2, 0.2) - 0.25 * t)), from = -0.95 + 1.5 * held, big = long > 0.9;
    leafBlade(out, {
      at: path[path.length - 1] as Vec3, turn: turn + range(r, -0.2, 0.2), pitch: [from, from - range(r, 0.25, 0.6)], roll: range(r, -0.22, 0.22),
      length: long, width: long * range(r, 0.78, 0.9), back: long * 0.21, tile: tiles[kind], cup: range(r, 0.03, 0.1), wave: big ? 0.02 : 0,
      segments: big ? 6 : 4, columns: big ? 4 : 2, tint: tinted(tint, shadeOf), bend: [0.4, 1],
    });
  }
  return foliageGeometry(out);
}

/** Banana-like soft stem crowned with arching paddle leaves. */
export function paddleShape({ tiles, seed = 1, stem = 1.2, girth = 0.09, leaves = 7, blade = [1.5, 2.2], tint = [1, 1, 1] }: PaddleOptions): THREE.BufferGeometry {
  const r = rng(seed * 419 + 3), out = emptyFoliage(), spin = r() * 6.28;
  const lean: [number, number] = [range(r, -0.1, 0.1), range(r, -0.1, 0.1)];
  const stemPath: Vec3[] = Array.from({ length: 5 }, (_, i) => [lean[0] * stem * (i / 4) ** 2, stem * (i / 4), lean[1] * stem * (i / 4) ** 2]);
  sweep(out, { path: stemPath, radius: [girth, girth * 0.62], sides: 7, tile: tiles.plain, tint: [[0.03, 0.03, 0.012], [0.06, 0.1, 0.028]], bend: [0, 0.15], closed: false });
  const top = stemPath[4] as Vec3;
  for (let i = 0; i < leaves; i++) {
    const t = leaves > 1 ? i / (leaves - 1) : 0.5, turn = spin + i * GOLDEN + range(r, -0.3, 0.3), long = range(r, blade[0], blade[1]) * (0.75 + 0.25 * t);
    const rise = 1.35 - 0.75 * t + range(r, -0.1, 0.1), path = arc(top, { turn, pitch: [1.45, rise], length: long * 0.28, steps: 3 });
    const k = range(r, 0.8, 1.12);
    sweep(out, { path, radius: [girth * 0.36, girth * 0.2], sides: 5, tile: tiles.plain, tint: [0.07 * k, 0.12 * k, 0.03 * k], bend: [0.15, 0.3], closed: false });
    leafBlade(out, {
      at: path[path.length - 1] as Vec3, turn, pitch: [rise, rise - range(r, 1.0, 1.7) * (0.6 + 0.4 * t)], roll: range(r, -0.3, 0.3), length: long, width: long * range(r, 0.3, 0.37),
      tile: tiles.paddle, cup: range(r, 0.1, 0.2), wave: 0.03, segments: 7, columns: 2, tint: tinted(tint, k), bend: [0.3, 1], ease: 1.3,
    });
  }
  return foliageGeometry(out);
}

/** Stiff spined-strap bromeliad rosette, with optional central flower spike. */
export function bromeliadShape({ tiles, seed = 1, size = 0.8, leaves = 20, heart = [0.72, 0.03, 0.09], rim = [0.2, 0.34, 0.08], open = 0.7, spike = 0 }: BromeliadOptions): THREE.BufferGeometry {
  const r = rng(seed * 733 + 11), out = emptyFoliage(), spin = r() * 6.28;
  for (let i = 0; i < leaves; i++) {
    const t = i / (leaves - 1), turn = spin + i * GOLDEN, long = size * (0.5 + 0.5 * Math.sqrt(t)) * range(r, 0.85, 1.1);
    const from = 1.4 - (0.5 + 0.35 * open) * t + range(r, -0.07, 0.07), to = 1.1 - (1.3 + 0.9 * open) * Math.pow(t, 1.25) + range(r, -0.1, 0.1);
    const k = range(r, 0.8, 1.15), root: RgbTuple = [(heart[0] + (rim[0] - heart[0]) * t) * k, (heart[1] + (rim[1] - heart[1]) * t) * k, (heart[2] + (rim[2] - heart[2]) * t) * k];
    leafBlade(out, {
      at: [Math.cos(turn) * size * 0.03, 0, Math.sin(turn) * size * 0.03], turn, pitch: [from, to], length: long, width: size * 0.13 * (0.75 + 0.35 * t), tile: tiles.blade,
      cup: 0.24, segments: 4, columns: 2, tint: [root, tinted(heart, k * 1.1)], bend: [0, 0.35], ease: 1.5,
    });
  }
  if (spike > 0) sweep(out, { path: [[0, size * 0.1, 0], [0.01, spike * 0.6, 0.01], [0.02, spike, 0]], radius: (t) => size * 0.05 * (0.5 + 1.2 * Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 0.7) * (1 - 0.7 * t), sides: 6, tile: tiles.plain, tint: [[0.9, 0.1, 0.2], [1.0, 0.45, 0.1]], bend: [0, 0.2] });
  return foliageGeometry(out);
}

/** Massed leafy sprays radiating from one root for undergrowth or crown fill. */
export function bushShape({ tiles, seed = 1, sprays = 7, length = [0.5, 0.9], tile = "spray", lift = [0.3, 1.2], droop = 0.6, tint = [1, 1, 1], wide = 0.85 }: BushOptions): THREE.BufferGeometry {
  const r = rng(seed * 271 + 5), out = emptyFoliage(), spin = r() * 6.28, rect = tiles[tile] as TileRect;
  for (let i = 0; i < sprays; i++) {
    const turn = spin + i * GOLDEN + range(r, -0.3, 0.3), long = range(r, length[0], length[1]), from = range(r, lift[0], lift[1]);
    leafBlade(out, {
      at: [0, 0, 0], turn, pitch: [from, from - range(r, 0.3, 1.0) * droop - 0.2], roll: range(r, -0.4, 0.4), length: long, width: long * wide * range(r, 0.85, 1.1), tile: rect,
      cup: range(r, -0.05, 0.1), segments: 3, columns: 2, tint: tinted(tint, range(r, 0.72, 1.12)), bend: [0, 1],
    });
  }
  return foliageGeometry(out);
}

/** Hanging vine strand (crossed or single plane) dropping straight down from the origin. */
export function strandShape({ tiles, seed = 1, length = 2, width = 0.36, tint = [1, 1, 1], cross = true }: StrandOptions): THREE.BufferGeometry {
  const r = rng(seed * 151 + 9), out = emptyFoliage(), turn = r() * 6.28, sway = range(r, -0.12, 0.12);
  for (const quarter of cross ? [0, Math.PI / 2] : [0]) {
    leafBlade(out, { at: [0, 0, 0], turn: turn + quarter, pitch: [-1.5 + sway, -1.57 - sway], length, width, tile: tiles.vine, cup: 0, segments: 4, columns: 1, tint, bend: [0, 1] });
  }
  return foliageGeometry(out);
}

/** Flat leafy creeper ribbon laid along a ground `path`. */
export function creeperShape({ tiles, path, width = 0.22, tint = [1, 1, 1] }: CreeperOptions): THREE.BufferGeometry {
  const out = emptyFoliage(), n = path.length, t = tiles.vine;
  let run = 0;
  const total = path.reduce((s, p, i) => {
    if (!i) return 0;
    const prev = path[i - 1] as Vec3;
    return s + Math.hypot(p[0] - prev[0], p[2] - prev[2]);
  }, 0);
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)] as Vec3, b = path[Math.min(n - 1, i + 1)] as Vec3, cur = path[i] as Vec3;
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, sx = -(b[2] - a[2]) / len, sz = (b[0] - a[0]) / len;
    if (i) { const prev = path[i - 1] as Vec3; run += Math.hypot(cur[0] - prev[0], cur[2] - prev[2]); }
    const v = (run / total) * Math.max(1, Math.round(total / (width * 4)));
    for (const side of [-1, 1]) {
      out.position.push(cur[0] + sx * side * width * 0.5, cur[1], cur[2] + sz * side * width * 0.5);
      out.uv.push(side < 0 ? t[0] : t[2], t[1] + (t[3] - t[1]) * Math.abs(((v + 1) % 2) - 1));
      out.bend.push(0); out.color.push(tint[0], tint[1], tint[2]);
    }
    if (i) { const q = (i - 1) * 2; out.index.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
  }
  return foliageGeometry(out);
}
