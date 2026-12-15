import type * as THREE from "three";
import { defineRecipe } from "../../../assets/recipe.ts";
import { at, finish, surface, type Rgb } from "./canvas.ts";
import type { Field } from "./tile-noise.ts";

/** A honed stone's maps: colour, its own share of the roughness (about 0.7 on average: multiply the material's by it), and a tangent-space normal map. */
export interface HonedMaps { readonly map: THREE.CanvasTexture; readonly rough: THREE.CanvasTexture; readonly normal: THREE.CanvasTexture }

/** A honed stone's options: tint and vein in sRGB 0…255; `mottle`, `speckle`, `veins` 1 = as drawn, 0 = none; `relief`: how deep the normal map is cut. */
export interface HonedOptions {
  readonly size?: number; readonly tint?: Rgb; readonly seed?: number; readonly mottle?: number; readonly speckle?: number; readonly veins?: number; readonly relief?: number;
  /** The wisps' own colour; without it a wisp is only a paler shade of the tint. */
  readonly vein?: Rgb | null;
  /** How far toward `vein` the wisps turn at their strongest. */
  readonly veinMix?: number;
}

/**
 * Honed dark stone (a slate or dark granite, ground flat and left satin): soft clouds, the cleft plates each a shade
 * apart, pale wisps where two plates meet, a fine salt-and-pepper grain, a few bright flecks. Colour, roughness and
 * relief come out of the same fields, so they agree. Per pixel, tileable, seeded.
 */
function paintHonedStone({ size = 1024, tint = [56, 55, 57], seed = 1, mottle = 1, speckle = 1, veins = 1, relief = 1, vein = null, veinMix = 0.8 }: HonedOptions = {}): HonedMaps {
  let s = seed >>> 0 || 1;
  const r = (): number => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  // periodic value noise, n cells across the tile; it wraps both ways, so a pulled-about lookup still tiles
  const octave = (n: number): Field => {
    const L = Float32Array.from({ length: n * n }, r), k = n / size;
    return (x, y) => {
      const fx = x * k, fy = y * k, ix = Math.floor(fx), iy = Math.floor(fy);
      let tx = fx - ix, ty = fy - iy;
      tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const x0 = ((ix % n) + n) % n, y0 = ((iy % n) + n) % n, x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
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
  const pullX = fbm([4, 9]), pullY = fbm([4, 9]), pull = size * 0.05;
  const cloud = fbm([7, 15, 31, 63], 1);     // soft clouds, with as much small figure as large
  const cleft = fbm([11, 23, 47], 0.5);      // the slate's plates: bands of this field
  const honing = fbm([7, 15, 31, 63], 0.85); // where the grinding took more, or less
  const grit = fbm([size / 8, size / 4], 0.7);
  const flow = vein ? fbm([3, 5, 11], 0.45) : null;   // the slow field a marble's veins follow
  const PLATES = 6, plateTone = Float32Array.from({ length: PLATES + 2 }, r);
  const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

  // the three broad fields are smooth: worked out on a grid a quarter as fine, and read back between its points
  const G = Math.max(64, size >> 2), cell = size / G;
  const cF = new Float32Array(G * G), kF = new Float32Array(G * G), hF = new Float32Array(G * G);
  for (let j = 0; j < G; j++) {
    for (let i = 0; i < G; i++) {
      const x = i * cell, y = j * cell;
      const ax = x + (pullX(x, y) - 0.5) * 2 * pull, ay = y + (pullY(x, y) - 0.5) * 2 * pull;
      cF[j * G + i] = cloud(ax, ay); kF[j * G + i] = cleft(ax, ay); hF[j * G + i] = honing(ay + size * 0.37, ax);
    }
  }

  const C = surface(size), R = surface(size), N = surface(size);
  const ci = C.x.createImageData(size, size), ri = R.x.createImageData(size, size), ni = N.x.createImageData(size, size);
  const cd = ci.data, rd = ri.data, nd = ni.data;
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const fy = y / cell, j0 = Math.floor(fy), ty = fy - j0, r0 = (j0 % G) * G, r1 = ((j0 + 1) % G) * G;
    for (let x = 0; x < size; x++) {
      const fx = x / cell, i0 = Math.floor(fx), tx = fx - i0, a = i0 % G, b = (i0 + 1) % G;
      const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty, p00 = r0 + a, p10 = r0 + b, p01 = r1 + a, p11 = r1 + b;
      const c = at(cF, p00) * w00 + at(cF, p10) * w10 + at(cF, p01) * w01 + at(cF, p11) * w11;
      const k = at(kF, p00) * w00 + at(kF, p10) * w10 + at(kF, p01) * w01 + at(kF, p11) * w11;
      const h = at(hF, p00) * w00 + at(hF, p10) * w10 + at(hF, p01) * w01 + at(hF, p11) * w11;
      const g = grit(x, y), w = r();
      // the plates: the cleft field cut into bands, each its own shade, soft where two meet
      const band = clamp01((k - 0.25) / 0.5) * PLATES, on = Math.min(PLATES - 1, Math.floor(band)), into = band - on;
      const step = clamp01((into - 0.5) / 0.55 + 0.5), soft = step * step * (3 - 2 * step);
      const plate = at(plateTone, on) + (at(plateTone, on + 1) - at(plateTone, on)) * soft;
      // a pale wisp along a few of those meetings, where the clouds allow it
      const edge = Math.max(0, 1 - Math.abs(into - 0.5) / 0.07);
      const wisp = veins * edge * edge * clamp01((c - 0.52) * 9) * clamp01((h - 0.48) * 7);
      const fleck = w > 0.9955 ? speckle * (0.3 + 0.7 * r()) : 0;

      const tone = 1 + mottle * (0.7 * (c - 0.5) + 0.16 * (plate - 0.5) + 0.3 * (h - 0.5))
        + speckle * (0.36 * (g - 0.5) + 0.16 * (w - 0.5)) + 0.3 * wisp + 0.5 * fleck;
      const cool = 0.05 * (h - 0.5) * mottle;   // a breath bluer here, browner there
      const i = y * size + x, o = i * 4;
      cd[o] = tint[0] * tone * (1 - cool); cd[o + 1] = tint[1] * tone; cd[o + 2] = tint[2] * tone * (1 + cool);   // (the array clamps)
      if (vein && flow) {
        // a marble's veins: long thin lines that wander with the clouds (two of the clouds' contours), fading in and
        // out with the honing field, and the plates' wisps beside them
        const f = flow(x + (pullX(x, y) - 0.5) * 2 * pull, y + (pullY(x, y) - 0.5) * 2 * pull);
        const along = Math.max(0, 1 - Math.abs(f - 0.5) / 0.0075), along2 = Math.max(0, 1 - Math.abs(f - 0.63) / 0.005);
        const line = (along * along * clamp01((h - 0.36) * 4) + 0.6 * along2 * along2 * clamp01((c - 0.48) * 5)) * veins * 0.45;
        const v = veinMix * clamp01(line + wisp * 0.15);
        cd[o] = at(cd, o) + (vein[0] * (0.85 + 0.3 * h) - at(cd, o)) * v;
        cd[o + 1] = at(cd, o + 1) + (vein[1] * (0.85 + 0.3 * h) - at(cd, o + 1)) * v;
        cd[o + 2] = at(cd, o + 2) + (vein[2] * (0.85 + 0.3 * h) - at(cd, o + 2)) * v;
      }
      const rough = 0.7 + mottle * (0.5 * (h - 0.5) + 0.3 * (c - 0.5) + 0.1 * (plate - 0.5)) + speckle * 0.14 * (g - 0.5) + 0.1 * wisp - 0.2 * fleck;
      rd[o] = rd[o + 1] = rd[o + 2] = 255 * Math.max(0.2, Math.min(1, rough));
      cd[o + 3] = rd[o + 3] = nd[o + 3] = 255;
      height[i] = 0.6 * c + 0.22 * k + 0.05 * g;
    }
  }
  // the normal map, from the height's slope (wrapped)
  const cut = relief * 34 * (size / 1024);
  for (let y = 0; y < size; y++) {
    const yu = ((y + size - 1) % size) * size, yd = ((y + 1) % size) * size, row = y * size;
    for (let x = 0; x < size; x++) {
      const xl = (x + size - 1) % size, xr = (x + 1) % size;
      const dx = (at(height, row + xr) - at(height, row + xl)) * 0.5 * cut, dy = (at(height, yd + x) - at(height, yu + x)) * 0.5 * cut;
      const l = 1 / Math.sqrt(dx * dx + dy * dy + 1), o = (row + x) * 4;
      nd[o] = (-dx * l * 0.5 + 0.5) * 255; nd[o + 1] = (-dy * l * 0.5 + 0.5) * 255; nd[o + 2] = (l * 0.5 + 0.5) * 255;
    }
  }
  C.x.putImageData(ci, 0, 0); R.x.putImageData(ri, 0, 0); N.x.putImageData(ni, 0, 0);
  return { map: finish(C.c), rough: finish(R.c, { srgb: false }), normal: finish(N.c, { srgb: false }) };
}

/** Honed stone (slate, dark granite; with `vein`, a marble), as colour, roughness and normal maps. */
export const honedStone = defineRecipe("kit/honed-stone", paintHonedStone);
