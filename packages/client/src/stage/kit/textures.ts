import * as THREE from "three";

/**
 * The kit's textures. The ones painted from a seed are bake recipes (`recipes/`); the soft falloff is not (it has
 * clear pixels, which a canvas can't hand back exactly) and is painted once per page.
 */
export { cobbledStone, hammered, hewnStone, weatheredStone, type StoneMaps } from "./recipes/stone.ts";
export { moonSurface, needles, weave } from "./recipes/surfaces.ts";
export { honedStone, type HonedMaps, type HonedOptions } from "./recipes/honed-stone.ts";
export { patinaBronze, veinedMarble, type CrackledMaps, type MarbleOptions, type PatinaOptions } from "./recipes/crackled.ts";
export { CRACK_REACH, crazedMarble, type CrazedMaps, type CrazedOptions } from "./recipes/crazed-marble.ts";
export { crumpledFoil } from "./recipes/crumpled-foil.ts";
export { chiselledStone, type ChiselledOptions } from "./recipes/chiselled-stone.ts";
export { earthDetail, rippleDetail, type EarthDetailOptions } from "./recipes/land-detail.ts";
export { jungleAtlas, type JungleAtlasAssets, type JungleTileName, type JungleTiles, type TileRect } from "./recipes/jungle-atlas.ts";
export { pondAtlas, type PondAtlasAssets, type PondTileName, type PondTiles } from "./recipes/pond-atlas.ts";
export { ivyTexture, type IvyTextureAssets } from "./recipes/ivy.ts";

let soft: THREE.CanvasTexture | null = null;

/** Soft radial falloff used by smoke, cloud and halo sprites. */
export function softFalloff(): THREE.CanvasTexture {
  if (soft) return soft;
  const size = 256;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const x = c.getContext("2d") as CanvasRenderingContext2D;
  const g = x.createRadialGradient(size / 2, size / 2, size * 0.02, size / 2, size / 2, size / 2);
  for (let i = 0; i <= 16; i++) {             // smooth curve → no banding
    const t = i / 16;
    g.addColorStop(t, `rgba(255,255,255,${Math.pow(1 - t, 2.1).toFixed(4)})`);
  }
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  soft = new THREE.CanvasTexture(c);
  soft.colorSpace = THREE.SRGBColorSpace;
  return soft;
}
