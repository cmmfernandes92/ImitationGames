import * as THREE from "three";
import { Profile, Shell } from "../../../../stage/kit/plates.ts";
import type { Random } from "../../../../stage/kit/rng.ts";

/**
 * Dimensional constants and procedural geometry builders (body/lid shells, front slit, and outer halo) for loot pods.
 */

/** Outer capsule radius in design units. */
export const R = 0.32;
/** Seated y-position of the closed lid in design units. */
export const SEAT = 0.672;
/** Vertical travel of the lid when fully open in design units. */
export const LIFT = 0.17;
/** Half-angle of the glowing front slit in radians. */
export const SLIT = 0.68;
/** Texture tile scale for patinated bronze maps. */
export const TILE = 0.42;
/** Interior well radius and floor height in design units. */
export const WELL = { radius: 0.256, floor: 0.5 } as const;

/** Pair of plate and core geometries built by a `Shell`. */
export interface ShellGeometry {
  readonly plates: THREE.BufferGeometry;
  readonly core: THREE.BufferGeometry;
}

/** Builds the plated bronze body and domed lid shell geometries in deterministic RNG order. */
export function buildPodShells(r: Random): { readonly body: ShellGeometry; readonly lid: ShellGeometry } {
  const quarter = Math.PI / 2;
  const eighth = Math.PI / 4;

  // Body profile: foot, belt, four wall plates (front divided in three), rim and interior well.
  const B = new Profile(0, 0);
  const base = B.to(0.19, 0);
  const bowl = B.curve((t) => [0.19 + 0.125 * Math.sin(t * quarter), 0.155 * (1 - Math.cos(t * quarter))], 10);
  B.to(0.325, 0.158);
  B.to(0.325, 0.18);
  const wall0 = B.to(R, 0.184);
  const wall1 = B.to(R, 0.65);
  B.to(R - 0.006, 0.656);
  const rim = B.to(0.262, 0.656);
  B.to(WELL.radius, 0.65);
  B.to(WELL.radius, WELL.floor);
  const floor = B.to(0, WELL.floor);
  const up = (y: number): number => wall0 + (y - 0.184);

  const body = new Shell(B, r);
  body.plate(0, base, 0, Math.PI * 2, { low: false, uv: "planar" });
  body.ring(base, bowl, 8, { phase: -eighth / 2 });
  body.plate(bowl, wall0, 0, Math.PI * 2, { low: false, high: false, tone: 1.25 });
  for (const [y0, y1] of [[0.184, 0.4], [0.4, 0.476], [0.476, 0.65]] as const) body.plate(up(y0), up(y1), -eighth, eighth);
  for (let k = 1; k < 4; k++) body.plate(wall0, wall1, -eighth + quarter * k, eighth + quarter * k);
  body.plate(wall1, rim, 0, Math.PI * 2, { low: false, high: false, tone: 1.35, uv: "planar" });
  body.core(0, rim);
  body.core(rim, floor, 0);

  // Lid profile: lower band, two dome rings of eight plates, and crown cap.
  const dome = (t: number): readonly [number, number] => [R * Math.cos(t) ** 0.72, 0.082 + (1 - SEAT - 0.082) * Math.sin(t)];
  const L = new Profile(0, 0.006);
  const under = L.to(0.32, 0.006);
  L.to(0.326, 0.012);
  L.to(0.326, 0.076);
  const spring = L.to(R, 0.082);
  const first = L.curve((k) => dome(k * 0.45), 5);
  const second = L.curve((k) => dome(0.45 + k * (1.33 - 0.45)), 9);
  const top = L.curve((k) => dome(1.33 + k * (quarter - 1.33)), 5);

  const lidShell = new Shell(L, r);
  lidShell.ring(under, spring, 8, { phase: -eighth / 2 });
  lidShell.ring(spring, first, 8, { phase: -eighth / 2 });
  lidShell.ring(first, second, 8, { phase: -eighth / 2 });
  lidShell.plate(second, top, 0, Math.PI * 2, { high: false, uv: "planar" });
  lidShell.core(0, under, 0);
  lidShell.core(under, top);

  return { body: body.geometry(), lid: lidShell.geometry() };
}

/** Builds the vertex-lit glowing front slit strip geometry. */
export function buildSlitGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const n = 28;
  const rad = 0.272;
  const y0 = 0.656;
  const y1 = SEAT + 0.004;
  const at = (i: number, ring: number, y: number): [number, number, number] => {
    const a = -SLIT + (2 * SLIT * i) / n;
    return [Math.sin(a) * ring, y, Math.cos(a) * ring];
  };
  const lit = (i: number): number => {
    const k = 1 - Math.abs((2 * i) / n - 1) ** 3;
    return k * k;
  };
  for (let i = 0; i < n; i++) {
    const quads = [
      [at(i, rad, y0), at(i + 1, rad, y0), at(i + 1, rad, y1), at(i, rad, y1)],
      [at(i, rad, y1), at(i + 1, rad, y1), at(i + 1, 0.258, y1), at(i, 0.258, y1)],
    ] as const;
    for (const [a, b, c, d] of quads) {
      for (const [p, k] of [[a, lit(i)], [b, lit(i + 1)], [c, lit(i + 1)], [a, lit(i)], [c, lit(i + 1)], [d, lit(i)]] as const) {
        pos.push(p[0], p[1], p[2]);
        col.push(k, k, k);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Builds the curved outer slit halo ribbon geometry. */
export function buildHaloGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const n = 32;
  const rad = R + 0.008;
  const reach = 0.085;
  const arc = SLIT * 1.25;
  const mid = (0.652 + SEAT + 0.01) / 2;
  for (let i = 0; i < n; i++) {
    const corner = (k: number, v: number): void => {
      const a = -arc + (2 * arc * (i + k)) / n;
      pos.push(Math.sin(a) * rad, mid + v * reach, Math.cos(a) * rad);
      uv.push((2 * (i + k)) / n - 1, v);
    };
    corner(0, -1);
    corner(1, -1);
    corner(1, 1);
    corner(0, -1);
    corner(1, 1);
    corner(0, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
