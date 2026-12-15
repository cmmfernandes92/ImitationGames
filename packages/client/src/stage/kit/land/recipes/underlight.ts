import * as THREE from "three";

/**
 * Pure vertex-baking half of `underlight.ts` (ADR 31): works out each point's underlight from static lamps
 * and keeps it in the `aGlow` attribute.
 */

/** A glow's place, in the geometry's own coordinates, and its power. */
export interface Lamp { readonly x: number; readonly y: number; readonly z: number; readonly power: number }

/** How underlight is worked out. */
export interface UnderlightOptions {
  /** How far round the corner, 0–1. */
  readonly wrap?: number;
  /** Metres: no point is nearer a lamp than this. */
  readonly soft?: number;
  /** Metres: a lamp farther off is left out. */
  readonly reach?: number;
  /** True for a point that takes none (under water). */
  readonly dark?: ((i: number) => boolean) | null;
}

/**
 * Works out each point's underlight and keeps it as `aGlow`. With no lamps every point is dark: things that share a
 * material must all carry the attribute to be merged. Returns the geometry.
 */
export function bakeUnderlight(geometry: THREE.BufferGeometry, lamps: readonly Lamp[] = [], { wrap = 0.3, soft = 0.35, reach = 9, dark = null }: UnderlightOptions = {}): THREE.BufferGeometry {
  const pos = geometry.getAttribute("position"), nor = geometry.getAttribute("normal"), n = pos.count, glow = new Float32Array(n);
  if (lamps.length) {
    const soft2 = soft * soft, reach2 = reach * reach;
    for (let i = 0; i < n; i++) {
      if (dark?.(i)) continue;
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
      let sum = 0;
      for (const l of lamps) {
        const dx = l.x - x, dy = l.y - y, dz = l.z - z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > reach2) continue;
        const facing = ((nx * dx + ny * dy + nz * dz) / Math.sqrt(d2 + 1e-6) + wrap) / (1 + wrap);
        if (facing > 0) sum += (l.power * facing * (1 - d2 / reach2)) / (d2 + soft2);
      }
      glow[i] = sum;
    }
  }
  geometry.setAttribute("aGlow", new THREE.BufferAttribute(glow, 1));
  return geometry;
}
