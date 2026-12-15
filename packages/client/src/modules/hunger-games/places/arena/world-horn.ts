import * as THREE from "three";
import type { ArenaField } from "./field/types.ts";

/**
 * Cornucopia horn footprint and clearance geometry for arena camera guards and sight-line checks.
 */

/** No camera nearer the horn's outline than this (metres), unless over `HORN_OVER` above its top. */
export const HORN_OFF = 0.75;
/** Vertical clearance above the horn's top before a camera may pass over its footprint (metres). */
export const HORN_OVER = 0.8;

/** Horn boundary and occlusion helper used by `makeArenaWorld`. */
export interface HornGuard {
  readonly hornTop: number;
  readonly mouth: THREE.Vector3;
  clear(p: THREE.Vector3, margin?: number): THREE.Vector3;
  inHorn(x: number, z: number, margin?: number): boolean;
  roof(x: number, z: number): number;
  hornBetween(a: THREE.Vector3, b: THREE.Vector3): boolean;
  hornIn(a: THREE.Vector3, b: THREE.Vector3): boolean;
}

const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** Builds the Cornucopia horn's world-space footprint and clearance queries from `field`. */
export function makeHornGuard(field: ArenaField): HornGuard {
  const horn: [number, number][] = (() => {
    const c = field.cornucopia;
    const cos = Math.cos(c.group.rotation.y);
    const sin = Math.sin(c.group.rotation.y);
    const pts: [number, number][] = c.footprint.map(([x, z]) => [
      x * cos + z * sin + c.group.position.x,
      -x * sin + z * cos + c.group.position.z,
    ]);
    let area = 0;
    pts.forEach(([x, z], i) => {
      const [nx, nz] = pts[(i + 1) % pts.length]!;
      area += x * nz - nx * z;
    });
    return area > 0 ? pts : pts.reverse();
  })();

  const hornBox = new THREE.Box3().setFromObject(field.cornucopia.group);
  const hornTop = hornBox.max.y;
  const mouth = hornBox.getCenter(V()).setY(field.plinth.height + 1.2);

  const clear = (p: THREE.Vector3, margin = 0.55): THREE.Vector3 => {
    let best: { readonly out: number; readonly nx: number; readonly nz: number } | null = null;
    for (let i = 0; i < horn.length; i++) {
      const [ax, az] = horn[i]!;
      const [bx, bz] = horn[(i + 1) % horn.length]!;
      const l = Math.hypot(bx - ax, bz - az) || 1;
      const nx = (bz - az) / l;
      const nz = -(bx - ax) / l;
      const out = (p.x - ax) * nx + (p.z - az) * nz;
      if (out >= margin) return p;
      if (!best || out > best.out) best = { out, nx, nz };
    }
    if (best) {
      p.x += best.nx * (margin - best.out);
      p.z += best.nz * (margin - best.out);
    }
    return p;
  };

  const inHorn = (x: number, z: number, margin = 0): boolean =>
    horn.every(([ax, az], i) => {
      const [bx, bz] = horn[(i + 1) % horn.length]!;
      const l = Math.hypot(bx - ax, bz - az) || 1;
      return (x - ax) * ((bz - az) / l) + (z - az) * (-(bx - ax) / l) < margin;
    });

  const offHorn = (x: number, z: number): number => {
    let far = -Infinity;
    for (let i = 0; i < horn.length; i++) {
      const [ax, az] = horn[i]!;
      const [bx, bz] = horn[(i + 1) % horn.length]!;
      const l = Math.hypot(bx - ax, bz - az) || 1;
      far = Math.max(far, (x - ax) * ((bz - az) / l) + (z - az) * (-(bx - ax) / l));
    }
    return far;
  };

  const roof = (x: number, z: number): number => {
    const k = Math.min(1, Math.max(0, (offHorn(x, z) - HORN_OFF) / 2.4));
    return k >= 1 ? -Infinity : (hornTop + HORN_OVER + 0.1) * (1 - k * k * (3 - 2 * k));
  };

  const hornBetween = (a: THREE.Vector3, b: THREE.Vector3): boolean => {
    for (let i = 1; i < 12; i++) {
      const k = i / 12;
      if (inHorn(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k, 0.2)) return true;
    }
    return false;
  };

  const hornAt = hornBox.getCenter(V());
  const hornWide = Math.hypot(hornBox.max.x - hornBox.min.x, hornBox.max.z - hornBox.min.z) / 2 + 0.3;

  const hornIn = (a: THREE.Vector3, b: THREE.Vector3): boolean => {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((hornAt.x - a.x) * dx + (hornAt.z - a.z) * dz) / l2));
    if (Math.hypot(a.x + dx * t - hornAt.x, a.z + dz * t - hornAt.z) > hornWide) return false;
    for (let i = 1; i < 16; i++) {
      const k = i / 16;
      const y = a.y + (b.y - a.y) * k;
      if (y < hornTop && inHorn(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k, 0.1)) return true;
    }
    return false;
  };

  return { hornTop, mouth, clear, inHorn, roof, hornBetween, hornIn };
}
