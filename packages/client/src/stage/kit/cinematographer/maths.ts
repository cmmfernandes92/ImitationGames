import * as THREE from "three";

/** A new vector. */
export const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
export const TAU = Math.PI * 2;
export const rad = THREE.MathUtils.degToRad;
export const deg = THREE.MathUtils.radToDeg;
export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
/** Eases 0–1 in and out (smoothstep). */
export const smooth = (x: number): number => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
/** An angle brought into −π to π, radians. */
export const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** True for a list (`Array.isArray` alone does not narrow a readonly one). */
export const isMany = <T, U>(x: T | readonly U[]): x is readonly U[] => Array.isArray(x);
/** One, many or none, as a list without the empty ones. */
export function list<T extends object>(x: T | readonly (T | null | undefined)[] | null | undefined): T[] {
  if (x && isMany(x)) return x.filter((v): v is T => Boolean(v));
  return x ? [x] : [];
}
/** The angle between two vectors on the ground plan, radians. */
export const flatAngle = (a: THREE.Vector3, b: THREE.Vector3): number => {
  const la = Math.hypot(a.x, a.z), lb = Math.hypot(b.x, b.z);
  if (la < 1e-6 || lb < 1e-6) return 0;
  return Math.acos(Math.max(-1, Math.min(1, (a.x * b.x + a.z * b.z) / (la * lb))));
};

/** A line on the ground plan: from (x, z), along (dx, dz), `l` long. */
export interface GroundLine {
  readonly x: number;
  readonly z: number;
  readonly dx: number;
  readonly dz: number;
  readonly l: number;
}
/** Which side of a line a point is on (its sign), and how far, metres. */
export const sideOf = (L: GroundLine, p: THREE.Vector3): number => ((p.x - L.x) * L.dz - (p.z - L.z) * L.dx) / L.l;
