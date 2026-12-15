import * as THREE from "three";

/** Smoothed ground-height map sampled beneath the fog volume. */
export interface GroundMap {
  /** RGBA half-float height map (metres in R) covering `[-reach, reach]` in x and z. */
  readonly texture: THREE.DataTexture;
  /** Half-side of the sampled square, metres. */
  readonly reach: number;
  /** Highest smoothed ground height in the map (at least 0), metres. */
  readonly top: number;
}

/**
 * Samples the ground beneath the fog: takes the lowest ground within two grid cells of each point (clamped to
 * `[-0.6, most]`), then box-smooths over a 5×5 neighbourhood so fog pools in hollows while rocks and peaks stand out.
 */
export function landUnder(
  heightAt: (x: number, z: number) => number,
  reach: number,
  samples = 112,
  most = 2.4,
): GroundMap {
  const n = samples;
  const step = (2 * reach) / n;
  const raw = new Float32Array(n * n);
  const low = new Float32Array(n * n);
  const out = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      raw[j * n + i] = Math.min(most + 2, heightAt((i + 0.5) * step - reach, (j + 0.5) * step - reach));
    }
  }
  const over = (
    from: Float32Array,
    to: Float32Array,
    r: number,
    fold: (acc: number, value: number) => number,
    start: number,
    end: (acc: number, count: number) => number,
  ): void => {
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        let v = start;
        let k = 0;
        for (let dj = -r; dj <= r; dj++) {
          for (let di = -r; di <= r; di++) {
            const a = i + di;
            const b = j + dj;
            if (a >= 0 && b >= 0 && a < n && b < n) {
              v = fold(v, from[b * n + a]!);
              k++;
            }
          }
        }
        to[j * n + i] = end(v, k);
      }
    }
  };
  over(raw, low, 2, Math.min, Infinity, (v) => Math.min(most, Math.max(-0.6, v)));
  over(low, out, 2, (a, b) => a + b, 0, (v, k) => v / k);

  const half = new Uint16Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const h = THREE.DataUtils.toHalfFloat(out[i]!);
    half.set([h, h, h, h], i * 4);
  }
  const texture = new THREE.DataTexture(half, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  let top = 0;
  for (let i = 0; i < out.length; i++) top = Math.max(top, out[i]!);
  return { texture, reach, top };
}
