import * as THREE from "three";

/** What an hour's light makes of something white and soft hanging in the air (steam, mist, cloud). */

/** As much of an hour as its light on the air needs. */
export interface HourLight {
  readonly sun: { readonly color: THREE.ColorRepresentation; readonly intensity: number };
  readonly hemi: { readonly sky: THREE.ColorRepresentation; readonly intensity: number };
  readonly sky: { readonly stars?: number };
}

/** The sun's colour and the sky's together, kept under white so that it never burns out. Written into `out`. */
export function airLight(hour: HourLight, out = new THREE.Color()): THREE.Color {
  const sky = new THREE.Color();
  out.set(hour.sun.color).lerp(sky.set(0xffffff), 0.45).multiplyScalar(hour.sun.intensity * 0.17).add(sky.set(hour.hemi.sky).multiplyScalar(hour.hemi.intensity * 1.2));
  const most = Math.max(out.r, out.g, out.b);
  return most > 0.95 ? out.multiplyScalar(0.95 / most) : out;
}

/** 0 by day, 1 at night: the hour's stars. */
export const nightOf = (hour: HourLight): number => Math.min(1, Math.max(0, hour.sky.stars ?? 0));
