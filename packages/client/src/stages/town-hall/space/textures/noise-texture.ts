import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, RepeatWrapping, UnsignedByteType } from 'three';
import { createRng, type Rng } from '../../util/rng.ts';

const SIZE = 256;

/** One octave of value noise that repeats every `period` cells across the tile. */
function lattice(period: number, rng: Rng): (x: number, y: number) => number {
  const values = Float32Array.from({ length: period * period }, () => rng());
  const at = (ix: number, iy: number) => values[(((iy % period) + period) % period) * period + (((ix % period) + period) % period)]!;
  const smooth = (t: number) => t * t * (3 - 2 * t);
  return (x, y) => {
    const fx = x * period;
    const fy = y * period;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = smooth(fx - ix);
    const ty = smooth(fy - iy);
    const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * tx;
    const bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * tx;
    return top + (bottom - top) * ty;
  };
}

/** Fractal noise in 0..1 that tiles, starting at `period` cells and doubling `octaves` times. */
function fbm(period: number, octaves: number, rng: Rng): (x: number, y: number) => number {
  const layers = Array.from({ length: octaves }, (_, i) => lattice(period * 2 ** i, rng));
  const norm = 2 - 2 ** (1 - octaves);
  return (x, y) => layers.reduce((sum, layer, i) => sum + layer(x, y) / 2 ** i, 0) / norm;
}

/**
 * A tiling noise tile the shaders sample instead of computing noise per pixel
 * (far cheaper on this GPU). Channels: R and G are two detailed fields (used to
 * warp and to pick hue), B is a mid-scale field (ridged into veins), A is a
 * slow field (where veins and puddles gather).
 */
export function createNoiseTexture(seed = 7): DataTexture {
  const rng = createRng(seed);
  const fields = [fbm(4, 5, rng), fbm(4, 5, rng), fbm(3, 4, rng), fbm(2, 3, rng)];
  const data = new Uint8Array(SIZE * SIZE * 4);
  fields.forEach((field, channel) => {
    const values = new Float32Array(SIZE * SIZE);
    for (let i = 0; i < values.length; i++) values[i] = field((i % SIZE) / SIZE, Math.floor(i / SIZE) / SIZE);
    // Summed octaves bunch around the middle: stretch each field to the full range, so the shaders' thresholds mean something.
    const lo = values.reduce((m, v) => Math.min(m, v), 1);
    const hi = values.reduce((m, v) => Math.max(m, v), 0);
    for (let i = 0; i < values.length; i++) data[i * 4 + channel] = Math.round(((values[i]! - lo) / (hi - lo)) * 255);
  });
  const texture = new DataTexture(data, SIZE, SIZE, RGBAFormat, UnsignedByteType);
  texture.colorSpace = NoColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
