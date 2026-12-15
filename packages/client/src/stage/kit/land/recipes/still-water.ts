/**
 * Pure CPU baker for the still-water surround reflection height/colour map (`stage/kit/land/still-water.ts`).
 */

/** Pure surround map accumulator before wrapping into a `THREE.DataTexture`. */
export interface SurroundDataBaker {
  readonly width: number;
  readonly height: number;
  readonly box: readonly [number, number, number, number];
  readonly top: number;
  /** Metres a texel covers. */
  readonly cell: number;
  /** A thing standing at (x, z): a disc of ground `radius` across from its middle, `height` high, colour `c`. */
  stamp(x: number, z: number, radius: number, height: number, c: readonly [number, number, number]): void;
  /** The land itself, where it stands over `level` and nothing stands higher on it. `colourAt` writes into `out`. */
  land(heightAt: (x: number, z: number) => number, colourAt: (x: number, z: number, out: [number, number, number]) => void, level?: number): void;
  /** Softens heights slightly, fills edge colours, and returns the packed RGBA `Uint8Array`. */
  commit(): Uint8Array;
}

/** Starts a pure surround map baker: heights and colours on a grid `size` across the box's longer side. */
export function bakeSurroundData({ box, size = 384, top = 16 }: { box: readonly [number, number, number, number]; size?: number; top?: number }): SurroundDataBaker {
  const [x0, z0, x1, z1] = box;
  const wide = Math.round(size * Math.min(1, (x1 - x0) / (z1 - z0))) || size;
  const tall = Math.round(size * Math.min(1, (z1 - z0) / (x1 - x0))) || size;
  const high = new Float32Array(wide * tall);
  const colour = new Float32Array(wide * tall * 3);
  const cell = (x1 - x0) / wide;
  const data = new Uint8Array(wide * tall * 4);
  const H = (a: number): number => high[a] as number;
  const K = (a: number): number => colour[a] as number;

  return {
    width: wide,
    height: tall,
    box,
    top,
    cell,
    stamp(x, z, radius, height, c) {
      const i0 = Math.max(0, Math.floor((x - radius - x0) / cell));
      const i1 = Math.min(wide - 1, Math.ceil((x + radius - x0) / cell));
      const j0 = Math.max(0, Math.floor((z - radius - z0) / cell));
      const j1 = Math.min(tall - 1, Math.ceil((z + radius - z0) / cell));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const d = Math.hypot(x0 + (i + 0.5) * cell - x, z0 + (j + 0.5) * cell - z);
          if (d > radius + cell * 0.5) continue;
          const a = j * wide + i;
          const h = height * (radius > cell * 2 ? Math.sqrt(Math.max(0.15, 1 - (d / radius) ** 2 * 0.7)) : 1);
          if (h > H(a)) {
            high[a] = h;
            colour[a * 3] = c[0];
            colour[a * 3 + 1] = c[1];
            colour[a * 3 + 2] = c[2];
          }
        }
      }
    },
    land(heightAt, colourAt, level = 0) {
      const c: [number, number, number] = [0, 0, 0];
      for (let j = 0; j < tall; j++) {
        for (let i = 0; i < wide; i++) {
          const x = x0 + (i + 0.5) * cell;
          const z = z0 + (j + 0.5) * cell;
          const h = heightAt(x, z) - level;
          const a = j * wide + i;
          if (h > H(a) && h > 0.02) {
            high[a] = h;
            colourAt(x, z, c);
            colour[a * 3] = c[0];
            colour[a * 3 + 1] = c[1];
            colour[a * 3 + 2] = c[2];
          }
        }
      }
    },
    commit() {
      const soft = new Float32Array(wide * tall);
      for (let j = 0; j < tall; j++) {
        for (let i = 0; i < wide; i++) {
          let sum = 0;
          let n = 0;
          for (let dj = -1; dj <= 1; dj++) {
            for (let di = -1; di <= 1; di++) {
              const ii = i + di;
              const jj = j + dj;
              if (ii < 0 || jj < 0 || ii >= wide || jj >= tall) continue;
              sum += H(jj * wide + ii);
              n++;
            }
          }
          soft[j * wide + i] = 0.5 * H(j * wide + i) + 0.5 * (sum / n);
        }
      }
      const enc = (v: number): number => Math.round(255 * Math.sqrt(Math.min(1, Math.max(0, v))));
      for (let a = 0; a < wide * tall; a++) {
        let r = K(a * 3);
        let g = K(a * 3 + 1);
        let b = K(a * 3 + 2);
        if (H(a) <= 0) {
          const i = a % wide;
          const j = (a - i) / wide;
          let best = 0;
          for (let dj = -2; dj <= 2; dj++) {
            for (let di = -2; di <= 2; di++) {
              const ii = i + di;
              const jj = j + dj;
              if (ii < 0 || jj < 0 || ii >= wide || jj >= tall) continue;
              const q = jj * wide + ii;
              if (H(q) > best) {
                best = H(q);
                r = K(q * 3);
                g = K(q * 3 + 1);
                b = K(q * 3 + 2);
              }
            }
          }
        }
        data[a * 4] = enc(r);
        data[a * 4 + 1] = enc(g);
        data[a * 4 + 2] = enc(b);
        data[a * 4 + 3] = Math.round(255 * Math.min(1, (soft[a] as number) / top));
      }
      return data;
    },
  };
}
