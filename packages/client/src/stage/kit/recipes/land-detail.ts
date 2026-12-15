import * as THREE from "three";
import { defineRecipe } from "../../../assets/recipe.ts";
import { at } from "./canvas.ts";
import { tileNoise } from "./tile-noise.ts";

/** The fine grain of the land, drawn once into textures that repeat: for the earth and for water. */

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number): number => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

function dataTexture(data: Uint8Array, size: number, name: string): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.name = name;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** The earth's grain. Counts are across one repeat. */
export interface EarthDetailOptions {
  readonly size?: number; readonly seed?: number;
  /** Plain roughness. */
  readonly grain?: number;
  /** Stones, and how many across. */
  readonly pebbles?: number; readonly pebbleCells?: number;
  /** Dried mud or a rock's joints, and how many across. */
  readonly cracks?: number; readonly crackCells?: number;
  /** The cracks drawn that many times narrower than tall (bark, columns). */
  readonly squeeze?: number;
  /** Beds of rock lying level, for a face seen from the side, and how many. */
  readonly strata?: number; readonly bands?: number;
}

/** Red: tone (a half is "no change"); green: relief, what the light catches and where one surface breaks into the next; blue: a second, slower mottling. */
function paintEarthDetail({ size = 512, seed = 1, grain = 1, pebbles = 0, pebbleCells = 22, cracks = 0, crackCells = 6, squeeze = 1, strata = 0, bands = 7 }: EarthDetailOptions = {}): THREE.DataTexture {
  const { fbm, cells, r } = tileNoise(seed, size);
  const broad = fbm([4, 8, 16]), mid = fbm([24, 48], 0.6), fine = fbm([size >> 3, size >> 2], 0.7), slow = fbm([3, 7, 13]);
  const pullX = fbm([5, 11]), pullY = fbm([5, 11]);
  const stones = pebbles ? cells(pebbleCells) : null, joints = cracks ? cells(crackCells) : null;
  const bedTone = Float32Array.from({ length: bands }, () => r());
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const b = broad(x, y) - 0.5, m = mid(x, y) - 0.5, f = fine(x, y) - 0.5;
      let relief = 0.5 + grain * (0.5 * b + 0.45 * m + 0.35 * f);
      let tone = 0.5 + grain * (0.35 * b + 0.3 * m + 0.3 * f);
      const px = (pullX(x, y) - 0.5) * size * 0.05, py = (pullY(x, y) - 0.5) * size * 0.05;
      if (stones) {
        const c = stones(x + px * 0.4, y + py * 0.4), dome = 1 - smooth(0.05, 0.55, c[0]), gap = 1 - smooth(0, 0.12, c[1] - c[0]);
        relief += pebbles * (0.45 * dome - 0.25 * gap);
        tone += pebbles * (0.16 * (dome - 0.4) - 0.2 * gap);
      }
      if (joints) {
        const c = joints((x + px) * squeeze, y + py), line = 1 - smooth(0, 0.075, c[1] - c[0]);
        relief += cracks * (0.1 * smooth(0, 0.5, c[0]) - 0.7 * line);
        tone -= cracks * 0.32 * line;
      }
      if (strata) {
        const v = (y / size) * bands + (pullX(x, y) - 0.5) * 1.1 + b * 0.5, bed = Math.floor(v), s = v - bed;
        const ledge = smooth(0, 0.12, s) * (1 - smooth(0.62, 1, s));
        relief += strata * 0.42 * (ledge - 0.5);
        tone += strata * (0.24 * (at(bedTone, ((bed % bands) + bands) % bands) - 0.5) - 0.14 * (1 - smooth(0, 0.1, s)));
      }
      const o = (y * size + x) * 4;
      data[o] = 255 * clamp01(tone); data[o + 1] = 255 * clamp01(relief); data[o + 2] = 255 * clamp01(slow(x, y)); data[o + 3] = 255;
    }
  }
  return dataTexture(data, size, "earth-detail");
}

/** Red and green: the lean of the water's surface; blue: its froth. */
function paintRippleDetail({ size = 256, seed = 3 }: { size?: number; seed?: number } = {}): THREE.DataTexture {
  const { fbm } = tileNoise(seed, size);
  const swell = fbm([4, 8, 16, 32], 0.6), froth = fbm([10, 20, 40], 0.65);
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = swell(x, y);
  const height = (x: number, y: number): number => at(h, ((y + size) % size) * size + ((x + size) % size));
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4;
      data[o] = 255 * clamp01(0.5 + (height(x - 1, y) - height(x + 1, y)) * 6);
      data[o + 1] = 255 * clamp01(0.5 + (height(x, y - 1) - height(x, y + 1)) * 6);
      data[o + 2] = 255 * froth(x, y); data[o + 3] = 255;
    }
  }
  return dataTexture(data, size, "ripple-detail");
}

/** The earth's detail texture (for `earthMaterial`): tone, relief and a slow mottle. */
export const earthDetail = defineRecipe("kit/earth-detail", paintEarthDetail);
/** Water's detail texture (for `waterMaterial` and `stillWaterMaterial`): surface lean and froth. */
export const rippleDetail = defineRecipe("kit/ripple-detail", paintRippleDetail);
