import * as THREE from "three";

/** Cutout material and canvas texture wrapper for arching leaf strips. */

/** Options for `leafMaterial`. */
export interface LeafMaterialOptions {
  readonly rough?: number;
  /** Alpha cutoff for shadows and non-MSAA rendering, 0–1. */
  readonly cut?: number;
  /** Smooth cut edges with MSAA alpha-to-coverage (default true). */
  readonly alphaToCoverage?: boolean;
}

/** Cutout two-sided material for leaf strips; `alphaToCoverage` defaults to true. */
export function leafMaterial(name: string, map: THREE.Texture, { rough = 0.78, cut = 0.5, alphaToCoverage = true }: LeafMaterialOptions = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ name, map, alphaTest: cut, alphaToCoverage, side: THREE.DoubleSide, roughness: rough, metalness: 0 });
}

/** Wraps a 2D leaf canvas as an sRGB texture with anisotropy 4. */
export function leafTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
