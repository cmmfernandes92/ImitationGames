import * as THREE from "three";
import { ivyTexture as ivyRecipe, type IvyTextureAssets } from "../recipes/ivy.ts";

/** Ivy sheet texture and cutout material for ivy and creeper cards. */
export type { IvyTextureAssets };

/** Ivy sheet texture, spray tile UVs, and disposal handle. */
export interface IvyTexture extends IvyTextureAssets {
  dispose(): void;
}

/** Returns the baked ivy foliage sheet for `seed`, with a `dispose()` method. */
export function ivyTexture(seed = 1): IvyTexture {
  const { texture, tiles } = ivyRecipe({ seed });
  return { texture, tiles, dispose() { texture.dispose(); } };
}

/** Vertex-coloured cutout material for ivy and creeper cards; `alphaToCoverage` defaults to true. */
export const ivyMaterial = (texture: THREE.Texture, name = "ivy", { alphaToCoverage = true }: { readonly alphaToCoverage?: boolean } = {}): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ name, map: texture, alphaTest: 0.4, alphaToCoverage, side: THREE.DoubleSide, vertexColors: true, roughness: 0.62, metalness: 0 });
