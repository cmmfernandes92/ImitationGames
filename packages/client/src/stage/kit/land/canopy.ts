import * as THREE from "three";
import { tileNoise } from "../recipes/tile-noise.ts";
import { clamp01, smooth } from "./recipes/noise.ts";

/**
 * A canopy that is never drawn: leaves overhead that only cast their shade. Hang it between the ground and the sun
 * and the sun's own shadow map does the rest. Green is leaf in both textures. (Painted at load, not baked: the sheet
 * takes a function, and the round one was never kept as a file.)
 */

const leafData = (data: Uint8Array, size: number): THREE.DataTexture => {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
};

/** The leaves over a round piece of ground `radius` metres across: `cover` of the sky hidden (0–1), in crowns about `patch` metres wide, thinner toward its rim. */
export function canopyTexture(seed: number, { cover, patch, radius }: { cover: number; patch: number; radius: number }, size = 512): THREE.DataTexture {
  const across = Math.max(2, Math.round((2 * radius) / patch)), { fbm } = tileNoise(seed, size);
  const crowns = fbm([across, across * 2, across * 4], 0.6), leaves = fbm([across * 8, across * 16], 0.6);
  const data = new Uint8Array(size * size * 4), sill = 0.5 - (cover - 0.5) * 0.4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const out = Math.hypot(x / size - 0.5, y / size - 0.5) * 2;
      data.set([0, 255 * clamp01(0.5 + (0.75 * crowns(x, y) + 0.25 * leaves(x, y) - sill - 0.7 * smooth(0.5, 1, out)) * 9), 0, 255], (y * size + x) * 4);
    }
  }
  return leafData(data, size);
}

/**
 * The same leaves over a square of ground `side` metres across, as thick at each point as `cover(u, v)` says (0: open
 * sky; u runs with x, v with z, 0 to 1 across), so the shade can be kept to ground of any outline.
 */
export function canopySheet(seed: number, { side, patch, cover }: { side: number; patch: number; cover: (u: number, v: number) => number }, size = 1024): THREE.DataTexture {
  const across = Math.max(2, Math.round(side / patch)), { fbm } = tileNoise(seed, size);
  const crowns = fbm([across, across * 2, across * 4], 0.6), leaves = fbm([across * 8, across * 16], 0.6);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const c = cover((x + 0.5) / size, (y + 0.5) / size), sill = 0.5 - (c - 0.5) * 0.4;
      const leaf = c <= 0.01 ? 0 : clamp01(0.5 + (0.75 * crowns(x, y) + 0.25 * leaves(x, y) - sill) * 9) * smooth(0.01, 0.08, c);
      data.set([0, 255 * leaf, 0, 255], (y * size + x) * 4);
    }
  }
  return leafData(data, size);
}

/** The material for a mesh that wears either texture: it writes no colour and no depth, and casts the shade. */
export function shadeMaterial(map: THREE.Texture, name = "canopy-shade"): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ name, alphaMap: map, alphaTest: 0.5, colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
}
