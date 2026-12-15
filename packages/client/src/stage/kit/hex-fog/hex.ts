/**
 * Generic flat-top axial hex grid geometry: keys ("q,r"), distances, centres, bearings and world-to-hex rounding.
 * Points on the ground are [x, z] in metres (x east, z south), with hex (0, 0) at the origin.
 */

/** Axial hex key formatted as "q,r". */
export type HexKey = string;

/** Axial hex coordinates on a flat-top grid. */
export interface Axial {
  readonly q: number;
  readonly r: number;
}

/** The grid's origin hex key. */
export const ORIGIN: HexKey = "0,0";

/** Formats axial coordinates `(q, r)` as a hex key `"q,r"`. */
export const hexKey = (q: number, r: number): HexKey => `${q},${r}`;

/** Parses a `"q,r"` hex key into axial coordinates. */
export function parseHex(k: HexKey): Axial {
  const [q, r] = k.split(",").map(Number);
  return { q: q ?? 0, r: r ?? 0 };
}

/** Axial hex distance in steps between `a` and `b` (defaults to the grid's origin). */
export function hexDistance(a: HexKey, b: HexKey = ORIGIN): number {
  const A = parseHex(a);
  const B = parseHex(b);
  const dq = A.q - B.q;
  const dr = A.r - B.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

/** World `[x, z]` centre of a hex in metres for circumradius `size`. */
export function hexCentre(k: HexKey, size: number): [number, number] {
  const { q, r } = parseHex(k);
  return [size * 1.5 * q, size * Math.sqrt(3) * (r + q / 2)];
}

/** Compass bearing of a hex from the grid's origin: 0 north (−z), clockwise, degrees `[0, 360)`. */
export function hexBearing(k: HexKey): number {
  const [x, z] = hexCentre(k, 1);
  return ((Math.atan2(x, -z) * 180) / Math.PI + 360) % 360;
}

/** Rounds a world `(x, z)` point in metres to its containing flat-top hex for circumradius `size`. */
export function hexAt(x: number, z: number, size: number): Axial {
  const fq = ((2 / 3) * x) / size;
  const fr = (-x / 3 + (Math.sqrt(3) / 3) * z) / size;
  const fs = -fq - fr;
  let q = Math.round(fq);
  let r = Math.round(fr);
  const s = Math.round(fs);
  const dq = Math.abs(q - fq);
  const dr = Math.abs(r - fr);
  const ds = Math.abs(s - fs);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return { q, r };
}
