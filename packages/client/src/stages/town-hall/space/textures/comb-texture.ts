import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, RepeatWrapping, UnsignedByteType } from 'three';
import { createRng } from '../../util/rng.ts';

/** Hairs across the tile, and steps along one hair's length. */
const HAIRS = 2048;
const LENGTH = 64;

/** A smooth value in 0..1 along a hair's length that repeats: a few random levels, eased between. */
function along(levels: readonly number[]): (v: number) => number {
  const n = levels.length;
  return (v) => {
    const f = v * n;
    const i = Math.floor(f);
    const t = f - i;
    const eased = t * t * (3 - 2 * t);
    return levels[i % n]! + (levels[(i + 1) % n]! - levels[i % n]!) * eased;
  };
}

/**
 * Light as it looks through a comb, or through half-closed lashes: thousands
 * of upright hairs of light side by side, most of them faint and a few bright,
 * gathered in sheaves, each swelling and fading along its length.
 *
 * One texel across is one hair; down the tile runs the hair's length. Read
 * with mipmaps, so a veil far away is a soft glow and not a shimmer. Channels:
 * R = the hairs, G = the same sheaves without their hairs (a veil's body),
 * B = hairs of a second, unrelated set. Tiles both ways.
 */
export function createCombTexture(seed = 0xc0b): DataTexture {
  const rng = createRng(seed);
  const data = new Uint8Array(HAIRS * LENGTH * 4);
  // Sheaves: where hairs gather, some tens of hairs wide. A few random levels across the tile, eased between.
  const sheaf = along(Array.from({ length: 48 }, () => rng() ** 1.6));
  const wide = along(Array.from({ length: 11 }, () => 0.25 + 0.75 * rng()));
  for (let x = 0; x < HAIRS; x++) {
    const u = x / HAIRS;
    // Between the sheaves there is nothing: more than half of the comb is dark.
    const raw = sheaf(u) * wide(u);
    const gathered = Math.min(1, Math.max(0, (raw - 0.16) / 0.5)) ** 1.5;
    // Most hairs are faint; a few are several times brighter than the rest.
    const strength = rng() ** 7;
    const other = rng() ** 6;
    const swell = along(Array.from({ length: 5 }, () => 0.15 + 0.85 * rng()));
    const swellOther = along(Array.from({ length: 4 }, () => 0.2 + 0.8 * rng()));
    const body = along(Array.from({ length: 3 }, () => 0.5 + 0.5 * rng()));
    for (let y = 0; y < LENGTH; y++) {
      const v = y / LENGTH;
      const i = (y * HAIRS + x) * 4;
      data[i] = Math.round(255 * Math.min(1, strength * swell(v) * (0.04 + 0.96 * gathered) * 1.8));
      data[i + 1] = Math.round(255 * gathered * body(v));
      data[i + 2] = Math.round(255 * Math.min(1, other * swellOther(v) * 1.6));
      data[i + 3] = 255;
    }
  }
  const texture = new DataTexture(data, HAIRS, LENGTH, RGBAFormat, UnsignedByteType);
  texture.colorSpace = NoColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
