import * as THREE from "three";
import { defineRecipe } from "../../../assets/recipe.ts";
import { rng } from "../rng.ts";
import {
  JUNGLE_AT, JUNGLE_PAINTERS, JUNGLE_SIZE, JUNGLE_SOLID, rgb,
  type JungleTileName, type JungleTiles, type TileRect,
} from "./jungle-atlas-tiles.ts";

/** Baked textures and tile rectangles for a broadleaf jungle foliage sheet. */
export type { JungleTileName, JungleTiles, TileRect };

/** Result of the `kit/jungle-atlas` bake recipe: albedo/alpha sheet, emissive glow map, and tile UVs. */
export interface JungleAtlasAssets {
  readonly texture: THREE.DataTexture;
  readonly glow: THREE.CanvasTexture;
  readonly tiles: JungleTiles;
}

function paintJungleAtlas({ seed = 1 }: { readonly seed?: number } = {}): JungleAtlasAssets {
  const sheet = document.createElement("canvas");
  sheet.width = sheet.height = JUNGLE_SIZE;
  const S = sheet.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  const data = new Uint8Array(JUNGLE_SIZE * JUNGLE_SIZE * 4);
  const tiles = {} as Record<JungleTileName, TileRect>;
  let n = 0;
  for (const [name, [x, y, w, h]] of Object.entries(JUNGLE_AT) as [JungleTileName, readonly [number, number, number, number]][]) {
    const tile = document.createElement("canvas");
    tile.width = w; tile.height = h;
    const g = tile.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
    const base = JUNGLE_PAINTERS[name](g, w, h, rng(seed * 97 + 31 * ++n));
    // Paint over the leaf's matte colour so mipmaps never darken cut edges.
    S.fillStyle = rgb(base); S.fillRect(x, y, w, h);
    S.drawImage(tile, x, y);
    const colour = S.getImageData(x, y, w, h).data, alpha = g.getImageData(0, 0, w, h).data, solid = JUNGLE_SOLID.has(name);
    for (let j = 0; j < h; j++) {
      const row = (JUNGLE_SIZE - 1 - (y + j)) * JUNGLE_SIZE + x;
      for (let i = 0; i < w; i++) {
        const o = (row + i) * 4, s = (j * w + i) * 4;
        data[o] = colour[s] as number; data[o + 1] = colour[s + 1] as number; data[o + 2] = colour[s + 2] as number;
        data[o + 3] = solid ? 255 : (alpha[s + 3] as number);
      }
    }
    const pad = solid ? 2.5 : 0.5;
    tiles[name] = [(x + pad) / JUNGLE_SIZE, 1 - (y + h - pad) / JUNGLE_SIZE, (x + w - pad) / JUNGLE_SIZE, 1 - (y + pad) / JUNGLE_SIZE];
  }
  const texture = new THREE.DataTexture(data, JUNGLE_SIZE, JUNGLE_SIZE, THREE.RGBAFormat);
  texture.name = "jungle-atlas";
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter; texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  // Night emissive map: pitcher belly and lid lit from within, quarter resolution.
  const lit = document.createElement("canvas");
  lit.width = lit.height = JUNGLE_SIZE / 4;
  const L = lit.getContext("2d") as CanvasRenderingContext2D;
  L.fillStyle = "#000"; L.fillRect(0, 0, lit.width, lit.height);
  {
    const x = JUNGLE_AT.skin[0] / 4, y = JUNGLE_AT.skin[1] / 4, w = JUNGLE_AT.skin[2] / 4, h = JUNGLE_AT.skin[3] / 4;
    const g = L.createLinearGradient(0, y + h, 0, y);
    g.addColorStop(0, "#3a2408"); g.addColorStop(0.3, "#ffb040"); g.addColorStop(0.62, "#e07a20"); g.addColorStop(1, "#5a1c08");
    L.fillStyle = g; L.fillRect(x, y, w, h);
    L.globalCompositeOperation = "multiply"; L.drawImage(sheet, JUNGLE_AT.skin[0], JUNGLE_AT.skin[1], JUNGLE_AT.skin[2], JUNGLE_AT.skin[3], x, y, w, h); L.globalCompositeOperation = "source-over";
    const lx = JUNGLE_AT.lid[0] / 4, ly = JUNGLE_AT.lid[1] / 4, lw = JUNGLE_AT.lid[2] / 4, lh = JUNGLE_AT.lid[3] / 4;
    L.fillStyle = "#2a1204"; L.fillRect(lx, ly, lw, lh);
  }
  const glow = new THREE.CanvasTexture(lit);
  glow.name = "jungle-atlas-glow";
  glow.colorSpace = THREE.SRGBColorSpace;
  return { texture, glow, tiles };
}

/** Bake recipe for the jungle foliage atlas: colour/alpha sheet, emissive glow map, and tile UVs. */
export const jungleAtlas = defineRecipe("kit/jungle-atlas", paintJungleAtlas);
