import type * as THREE from "three";
import { defineRecipe } from "../../../assets/recipe.ts";
import { at, finish, surface, type Rgb } from "./canvas.ts";
import { tileNoise, type Field } from "./tile-noise.ts";

/** How far a crack's field reaches, as a share of the tile's width: the distance at red = 1 in `cracks`. */
export const CRACK_REACH = 0.05;

/**
 * A crazed marble's maps. `map`: the ground and its crazing (sRGB). `cracks`, not colour: red, how far the nearest
 * long crack is (0 on it; the distance is CRACK_REACH × red² of the tile's width); green, how much of a crack shows
 * there (they come and go in runs); blue, how full the crack is at that point of its length. Both tile.
 */
export interface CrazedMaps { readonly map: THREE.CanvasTexture; readonly cracks: THREE.CanvasTexture }

/** A crazed marble's options. Colours sRGB 0…255. */
export interface CrazedOptions {
  readonly size?: number; readonly seed?: number;
  /** The ground. */
  readonly tint?: Rgb;
  /** The two colours of the crazing's hairlines. */
  readonly pale?: Rgb; readonly dark?: Rgb;
  /** How strongly the ground's tone varies. */
  readonly cloud?: number;
  /** How strong the crazing is (0: none). */
  readonly craze?: number;
  /** [large, small]: how many pieces of crazing across a tile. */
  readonly figure?: readonly [number, number];
  /** How many families of long cracks cross a tile of their field. */
  readonly cracks?: number;
  /** How much of each crack's length shows (0: none … 1: all of it). */
  readonly runs?: number;
  /** How sharply a crack's line kinks. */
  readonly jag?: number;
}

/**
 * Crazed marble, polished: a dark stone of one colour whose figure is cracks that healed long ago. A clouded ground;
 * a crazing a hand or two across, its hairlines paler or darker than the ground and coming and going; and a few
 * long forking cracks, kept as a field of their own (how far the nearest is) for a material to draw at its own scale.
 */
function paintCrazedMarble({ size = 1024, seed = 1, tint = [70, 12, 16], pale = [150, 46, 40], dark = [26, 4, 8], cloud = 1, craze = 1, figure = [9, 23], cracks = 2, runs = 0.55, jag = 1 }: CrazedOptions = {}): CrazedMaps {
  const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
  const smooth = (a: number, b: number, v: number): number => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

  // ---------- the ground and its crazing ----------
  const { r, fbm, cells } = tileNoise(seed, size);
  const pullX = fbm([3, 7, 17, 37], 0.6), pullY = fbm([3, 7, 17, 37], 0.6), pull = size * 0.075;   // pulled about hard: no piece keeps a tidy shape
  const broad = fbm([3, 6, 12]), mottle = fbm([14, 28, 56], 0.7), grit = fbm([size / 8, size / 4], 0.7);
  const patch = fbm([5, 11], 0.6), side = fbm([6, 13], 0.6), broken = fbm([19, 43], 0.7);
  const waverX = fbm([29, 67], 0.7), waverY = fbm([29, 67], 0.7), waver = size * 0.009;   // and a hairline wavers: it is never ruled
  const big = cells(figure[0]), small = cells(figure[1]);
  const piece = Float32Array.from({ length: figure[0] * figure[0] }, r);

  const C = surface(size), ci = C.x.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const ax = x + (pullX(x, y) - 0.5) * 2 * pull + (waverX(x, y) - 0.5) * 2 * waver, ay = y + (pullY(x, y) - 0.5) * 2 * pull + (waverY(x, y) - 0.5) * 2 * waver;
      const b = broad(x, y), m = mottle(x, y), g = grit(x, y);
      const wide = big(ax, ay), wideEdge = wide[1] - wide[0], own = at(piece, wide[2]);
      const near = small(ax, ay), fineEdge = near[1] - near[0];
      const where = smooth(0.42, 0.66, patch(x, y));                           // the crazing shows in patches,
      const run = smooth(0.38, 0.6, broken(x, y));                             // and a hairline in runs: it is seldom whole round a piece
      const hair = craze * Math.max((1 - smooth(0, 0.035, wideEdge)) * (0.15 + 0.85 * where) * (0.25 + 0.75 * run), (1 - smooth(0, 0.055, fineEdge)) * where * run * 0.5);
      const flush = craze * (1 - smooth(0, 0.3, wideEdge)) * 0.2 * (0.3 + 0.7 * where);   // the colour a hairline has bled into the stone beside it
      const paler = smooth(0.44, 0.56, side(x, y));                            // which of the two colours the hairlines are, here
      const tone = 1 - 0.06 * cloud + cloud * (1.15 * (b - 0.5) + 0.8 * (m - 0.5) + 0.22 * (g - 0.5)) + 0.26 * craze * (own - 0.5);
      const line = clamp01(hair * (0.5 + 0.5 * paler) + flush * paler), shade = clamp01(hair * 0.4 * (1 - paler));
      const o = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) {
        const ground = at(tint, c) * tone;
        ci.data[o + c] = (ground + (at(pale, c) * (0.8 + 0.4 * m) - ground) * line) * (1 - shade) + at(dark, c) * shade;   // (the array clamps)
      }
      ci.data[o + 3] = 255;
    }
  }
  C.x.putImageData(ci, 0, 0);

  // ---------- the long cracks ----------
  // A crack is a contour of a slow field: a long line that wanders and closes on itself far off, never a net. The
  // field is read through a creased pull, so the line runs straight for a while and then kinks. Two such fields
  // (`cracks` of them) give two families of lines that cross here and there, which reads as forking.
  const N = tileNoise(seed * 7 + 11, size);
  const crease = (periods: readonly number[]): Field => {
    const os = periods.map(N.octave);
    return (x, y) => { let v = 0, a = 1, w = 0; for (const o of os) { v += a * (1 - Math.abs(2 * o(x, y) - 1)); w += a; a *= 0.6; } return v / w; };
  };
  /** The value under which `share` of a field lies (read on a coarse grid). */
  const level = (field: Field, share: number): number => {
    const v: number[] = [];
    for (let y = 0; y < size; y += size / 64) for (let x = 0; x < size; x += size / 64) v.push(field(x, y));
    v.sort((a, b) => a - b);
    return at(v, Math.min(v.length - 1, Math.floor(share * v.length)));
  };
  const away = new Float32Array(size * size).fill(1), show = new Float32Array(size * size), F = new Float32Array(size * size);
  for (let f = 0; f < cracks; f++) {
    const flow = N.fbm([2, 3], 0.5), kinkX = crease([7, 17, 41]), kinkY = crease([7, 17, 41]), kink = size * 0.028 * jag;   // (nothing finer in the field itself: that would close small rings)
    const shown = N.fbm([2, 4, 9], 0.55);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) F[y * size + x] = flow(x + (kinkX(x, y) - 0.5) * 2 * kink, y + (kinkY(x, y) - 0.5) * 2 * kink);
    }
    const mid = level(flow, 0.5), from = level(shown, 1 - runs), spread = Math.max(1e-4, (level(shown, 0.9) - level(shown, 0.1)) * 0.12);
    for (let y = 0; y < size; y++) {
      const yu = ((y + size - 1) % size) * size, yd = ((y + 1) % size) * size, row = y * size;
      for (let x = 0; x < size; x++) {
        const dx = (at(F, row + (x + 1) % size) - at(F, row + (x + size - 1) % size)) * 0.5, dy = (at(F, yd + x) - at(F, yu + x)) * 0.5;
        const d = Math.abs(at(F, row + x) - mid) / Math.max(Math.hypot(dx, dy), 1e-5) / size;   // of the tile's width, to this family's nearest line
        if (d < at(away, row + x)) { away[row + x] = d; show[row + x] = smooth(from - spread, from + spread, shown(x, y)); }
      }
    }
  }
  const full = N.fbm([13, 29, 61], 0.7);
  const K = surface(size), ki = K.x.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x, o = i * 4;
      ki.data[o] = 255 * Math.sqrt(Math.min(1, at(away, i) / CRACK_REACH));
      ki.data[o + 1] = 255 * at(show, i);
      ki.data[o + 2] = 255 * clamp01(0.5 + (full(x, y) - 0.5) * 2.6);
      ki.data[o + 3] = 255;
    }
  }
  K.x.putImageData(ki, 0, 0);
  return { map: finish(C.c), cracks: finish(K.c, { srgb: false }) };
}

/** Crazed marble: its colour, and the field of its long cracks. */
export const crazedMarble = defineRecipe("kit/crazed-marble", paintCrazedMarble);
