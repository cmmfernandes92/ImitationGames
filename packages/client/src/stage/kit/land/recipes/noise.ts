import { rng } from "../../rng.ts";

/** Seeded noise over the ground plane, in metres, that never repeats: what a biome shapes its land with and decides where things grow by. */

/** A colour as [r, g, b], linear. */
export type Rgb = [number, number, number];

/** v held to 0…1. */
export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
/** From a to b by t. */
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** 0 below `a`, 1 above `b`, eased between. `a` may be greater than `b`: it then falls instead of rising. */
export const smooth = (a: number, b: number, v: number): number => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** A colour between two, written into `out`. */
export const blend = (out: Rgb, a: Readonly<Rgb>, b: Readonly<Rgb>, t: number): Rgb => {
  out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t; out[2] = a[2] + (b[2] - a[2]) * t;
  return out;
};

/** Gradient noise over (x, z), and layers of it. */
export interface Noise {
  /** One layer, about −1 to 1. */
  noise(x: number, z: number): number;
  /** Layers, each finer and fainter: −1 to 1. */
  fbm(x: number, z: number, octaves?: number, gain?: number): number;
  /** Creased into ridges and gullies: 0 (a gully) to 1 (a crest). */
  ridged(x: number, z: number, octaves?: number, gain?: number): number;
}

/** Seeded gradient noise over the ground plane (metres; it never repeats). */
export function makeNoise(seed = 1): Noise {
  const r = rng(seed * 7919 + 13);
  const order = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j] as number, order[i] as number]; }
  const perm = Uint8Array.from({ length: 512 }, (_, i) => order[i & 255] as number);
  const gx = new Float32Array(256), gz = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const a = r() * Math.PI * 2; gx[i] = Math.cos(a); gz[i] = Math.sin(a); }
  const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  // (indices below are masked to the tables' sizes)
  const P = (i: number): number => perm[i] as number, X = (i: number): number => gx[i] as number, Z = (i: number): number => gz[i] as number;

  function noise(x: number, z: number): number {
    const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, u = fade(fx), v = fade(fz);
    // the four corners: each the gradient there, dotted with the way to the point
    const i0 = ix & 255, i1 = (ix + 1) & 255, r0 = P(iz & 255), r1 = P((iz + 1) & 255);
    const ka = P(i0 + r0), kb = P(i1 + r0), kc = P(i0 + r1), kd = P(i1 + r1);
    const a = X(ka) * fx + Z(ka) * fz, b = X(kb) * (fx - 1) + Z(kb) * fz, c = X(kc) * fx + Z(kc) * (fz - 1), d = X(kd) * (fx - 1) + Z(kd) * (fz - 1);
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 1.5;
  }
  function fbm(x: number, z: number, octaves = 4, gain = 0.5): number {
    let sum = 0, amp = 1, norm = 0, f = 1;
    for (let o = 0; o < octaves; o++) { sum += noise(x * f + o * 19.1, z * f - o * 7.7) * amp; norm += amp; amp *= gain; f *= 2.03; }
    return sum / norm;
  }
  function ridged(x: number, z: number, octaves = 5, gain = 0.5): number {
    let sum = 0, amp = 1, norm = 0, f = 1, last = 1;
    for (let o = 0; o < octaves; o++) {
      let n = 1 - Math.abs(noise(x * f + o * 31.7, z * f + o * 11.3));
      n *= n;
      sum += n * amp * last; norm += amp;   // a crest carries the finer creases; a gully stays smooth
      last = n; amp *= gain; f *= 2.07;
    }
    return sum / norm;
  }
  return { noise, fbm, ridged };
}
