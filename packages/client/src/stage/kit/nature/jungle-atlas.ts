import {
  jungleAtlas as jungleAtlasRecipe,
  type JungleAtlasAssets, type JungleTileName, type JungleTiles, type TileRect,
} from "../recipes/jungle-atlas.ts";

/** Jungle foliage atlas wrapper that adds `dispose()` around the `kit/jungle-atlas` bake recipe. */
export type { JungleAtlasAssets, JungleTileName, JungleTiles, TileRect };

/** Wet broadleaf roughness used with the jungle atlas. */
export const leafGloss = 0.58;

/** Jungle atlas textures, tile UVs, and disposal handle. */
export interface JungleAtlas extends JungleAtlasAssets {
  dispose(): void;
}

/** Returns the jungle foliage atlas for `seed`, with a `dispose()` method. */
export function jungleAtlas(seed = 1): JungleAtlas {
  const { texture, glow, tiles } = jungleAtlasRecipe({ seed });
  return { texture, glow, tiles, dispose() { texture.dispose(); glow.dispose(); } };
}
