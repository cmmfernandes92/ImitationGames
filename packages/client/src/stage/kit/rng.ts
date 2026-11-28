/** A seeded random stream, 0..1: the same seed always builds the same place. */
export type Random = () => number;

export function rng(seed = 1): Random {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
export const range = (r: Random, a: number, b: number): number => a + r() * (b - a);
export const pick = <T>(r: Random, items: readonly T[]): T => items[Math.floor(r() * items.length)] as T;
