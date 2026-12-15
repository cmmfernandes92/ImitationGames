import { at } from "./canvas.ts";
import type { Random } from "../rng.ts";

/** A field over a tile's pixels: (x, y) → 0…1. */
export type Field = (x: number, y: number) => number;

/**
 * Scattered points over a tile: (x, y) → [distance to the nearest, to the next (in cells), which point the nearest
 * is (0 … n² − 1)]. One answer, reused.
 */
export type Cells = (x: number, y: number) => readonly [number, number, number];

/** Seeded noise that tiles: what the per-pixel recipes are painted from. */
export interface TileNoise {
  /** The stream the fields are drawn from; drawing from it changes every field made after. */
  readonly r: Random;
  /** Value noise, `n` cells across the tile. */
  octave(n: number): Field;
  /** Octaves of it, each `fall` times as strong as the one before, normalised to 0…1. */
  fbm(periods: readonly number[], fall?: number): Field;
  /** `n` × `n` points scattered in a jittered lattice. */
  cells(n: number): Cells;
}

/** Seeded noise that tiles over a `size`-pixel square. */
export function tileNoise(seed: number, size: number): TileNoise {
  let s = seed >>> 0 || 1;
  const r = (): number => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const wrap = (i: number, n: number): number => ((i % n) + n) % n;
  const octave = (n: number): Field => {
    const L = Float32Array.from({ length: n * n }, r), k = n / size;
    return (x, y) => {
      const fx = x * k, fy = y * k, ix = Math.floor(fx), iy = Math.floor(fy);
      let tx = fx - ix, ty = fy - iy;
      tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const x0 = wrap(ix, n), y0 = wrap(iy, n), x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
      const a = at(L, y0 * n + x0), b = at(L, y0 * n + x1), c = at(L, y1 * n + x0), d = at(L, y1 * n + x1);
      return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
    };
  };
  const fbm = (periods: readonly number[], fall = 0.55): Field => {
    const os = periods.map(octave);
    let w = 0, a = 1;
    for (let i = 0; i < os.length; i++) { w += a; a *= fall; }
    return (x, y) => { let v = 0, g = 1; for (const o of os) { v += o(x, y) * g; g *= fall; } return v / w; };
  };
  const cells = (n: number): Cells => {
    const px = Float32Array.from({ length: n * n }, () => 0.1 + r() * 0.8), py = Float32Array.from({ length: n * n }, () => 0.1 + r() * 0.8);
    const cell = size / n, out: [number, number, number] = [0, 0, 0];
    return (x, y) => {
      const gx = x / cell, gy = y / cell, cx = Math.floor(gx), cy = Math.floor(gy);
      let d1 = 9, d2 = 9, nearest = 0;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const k = wrap(cy + j, n) * n + wrap(cx + i, n);
          const d = Math.hypot(cx + i + at(px, k) - gx, cy + j + at(py, k) - gy);
          if (d < d1) { d2 = d1; d1 = d; nearest = k; } else if (d < d2) d2 = d;
        }
      }
      out[0] = d1; out[1] = d2; out[2] = nearest;
      return out;
    };
  };
  return { r, octave, fbm, cells };
}
