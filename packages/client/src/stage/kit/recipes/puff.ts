import * as THREE from "three";
import { defineRecipe } from "../../../assets/recipe.ts";
import { tileNoise } from "./tile-noise.ts";

/** One soft, lumpy puff of vapour: grey (red, green and blue alike) is how thick it is; alpha is opaque. */
function paintPuff({ size = 128 }: { size?: number } = {}): THREE.DataTexture {
  const { fbm } = tileNoise(41, size);
  const lumps = fbm([3, 6, 12], 0.6), data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x / size - 0.5, y / size - 0.5) * 2, body = Math.max(0, 1 - d);
      const a = Math.min(1, Math.max(0, Math.pow(body, 1.4) * (lumps(x, y) * 2.6 - 0.62)));
      data.set([255 * a, 255 * a, 255 * a, 255], (y * size + x) * 4);
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/** The texture every vapour's puffs wear. */
export const puffTexture = defineRecipe("kit/puff", paintPuff);
