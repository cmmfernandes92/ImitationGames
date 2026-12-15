import type * as THREE from "three";
import { defineRecipe } from "../../../assets/recipe.ts";
import { at, finish, surface } from "./canvas.ts";
import { tileNoise } from "./tile-noise.ts";

/**
 * Crumpled foil: a thin metal sheet folded and pulled tight again, sharp creases at every size running any way, flat
 * between them. A tangent-space normal map only: the foil's colour is whatever it reflects. `relief`: how deep the
 * creases are cut.
 */
function paintCrumpledFoil({ size = 512, seed = 1, relief = 1 }: { size?: number; seed?: number; relief?: number } = {}): { normal: THREE.CanvasTexture } {
  const { octave, fbm } = tileNoise(seed, size);
  const pullX = fbm([3, 7]), pullY = fbm([3, 7]), pull = size * 0.06;
  const folds = [5, 9, 17, 35, 71].map(octave);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const ax = x + (pullX(x, y) - 0.5) * 2 * pull, ay = y + (pullY(x, y) - 0.5) * 2 * pull;
      let v = 0, a = 1, w = 0;
      for (const o of folds) { v += a * (1 - Math.abs(2 * o(ax, ay) - 1)); w += a; a *= 0.58; }   // a ridge wherever the noise crosses its middle
      height[y * size + x] = v / w;
    }
  }
  const N = surface(size), ni = N.x.createImageData(size, size), cut = relief * 40 * (size / 512);
  for (let y = 0; y < size; y++) {
    const yu = ((y + size - 1) % size) * size, yd = ((y + 1) % size) * size, row = y * size;
    for (let x = 0; x < size; x++) {
      const xl = (x + size - 1) % size, xr = (x + 1) % size;
      const dx = (at(height, row + xr) - at(height, row + xl)) * 0.5 * cut, dy = (at(height, yd + x) - at(height, yu + x)) * 0.5 * cut;
      const l = 1 / Math.sqrt(dx * dx + dy * dy + 1), o = (row + x) * 4;
      ni.data[o] = (-dx * l * 0.5 + 0.5) * 255; ni.data[o + 1] = (-dy * l * 0.5 + 0.5) * 255; ni.data[o + 2] = (l * 0.5 + 0.5) * 255; ni.data[o + 3] = 255;
    }
  }
  N.x.putImageData(ni, 0, 0);
  return { normal: finish(N.c, { srgb: false }) };
}

/** Crumpled foil, as a normal map. */
export const crumpledFoil = defineRecipe("kit/crumpled-foil", paintCrumpledFoil);
