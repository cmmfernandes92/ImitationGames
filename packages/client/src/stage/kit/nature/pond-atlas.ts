import {
  pondAtlas as pondAtlasRecipe,
  type PondAtlasAssets, type PondTileName, type PondTiles,
} from "../recipes/pond-atlas.ts";

/** Pond foliage atlas wrapper that adds `dispose()` around the `kit/pond-atlas` bake recipe. */
export type { PondAtlasAssets, PondTileName, PondTiles };

/** Temperate waterside leaf roughness used with the pond atlas. */
export const leafSheen = 0.78;

/** Pond atlas textures, tile UVs, and disposal handle. */
export interface PondAtlas extends PondAtlasAssets {
  dispose(): void;
}

/** Returns the pond foliage atlas for `seed`, with a `dispose()` method. */
export function pondAtlas(seed = 1): PondAtlas {
  const { texture, glow, tiles } = pondAtlasRecipe({ seed });
  return { texture, glow, tiles, dispose() { texture.dispose(); glow.dispose(); } };
}
