import * as THREE from "three";
import { V, rad, wrap } from "./maths.ts";
import type { Round } from "./world.ts";

/** The part of the picture the subjects keep to, as shares of it: under the cards (`top`), over the words (`bottom`), off the sides. */
export interface Band {
  readonly top: number;
  readonly bottom: number;
  readonly side: number;
}
export const BAND: Band = { top: 0.17, bottom: 0.68, side: 0.05 };

/** Where something falls in the picture: shares from the top left, its radius as a share of the height (`r`) and of the width (`rx`). */
export interface Projected {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly rx: number;
  readonly behind: boolean;
}

/** The camera a cinematographer looks through while it judges: the stage camera's lens, never moved itself. */
export interface Lens {
  readonly camera: THREE.PerspectiveCamera;
  /** The vertical field of view, radians. */
  fovV(): number;
  /** Takes the stage camera's field of view and shape. */
  match(camera: { readonly fov: number; readonly aspect: number }): void;
  /**
   * Where to look from `p` to have `items` evenly in the picture, set at the band's middle. `turn`: the camera
   * turned that much to its right, radians, so that they sit to the left of the middle (under 0: to its right).
   */
  aimAt(p: THREE.Vector3, items: readonly Round[], out?: THREE.Vector3, turn?: number): THREE.Vector3;
  /** Where each item falls in the picture from `p` looking at `aim`. */
  project(p: THREE.Vector3, aim: THREE.Vector3, items: readonly Round[]): Projected[];
  /** The same, for one item. */
  projectOne(p: THREE.Vector3, aim: THREE.Vector3, item: Round): Projected;
  /** Points the lens from `p` at `aim`, for an unprojection. */
  point(p: THREE.Vector3, aim: THREE.Vector3): void;
  /** Whole in the picture, its middle in the band, and not much of it under the cards or in the words. */
  whole(s: Projected): boolean;
  /** Somewhere in the picture, at least its middle. */
  seen(s: Projected): boolean;
}

export function createLens(band: Band): Lens {
  const camera = new THREE.PerspectiveCamera();
  const fovV = () => rad(camera.fov);
  const middle = () => (band.top + band.bottom) / 2;
  const _v = V();
  // the camera last asked about: the lens is only set when it has moved (the same camera is asked about many things in turn)
  const _at: [number, number, number, number, number, number] = [NaN, 0, 0, 0, 0, 0];

  function project(p: THREE.Vector3, aim: THREE.Vector3, items: readonly Round[]): Projected[] {
    if (_at[0] !== p.x || _at[1] !== p.y || _at[2] !== p.z || _at[3] !== aim.x || _at[4] !== aim.y || _at[5] !== aim.z) {
      camera.position.copy(p);
      camera.lookAt(aim);
      camera.updateMatrixWorld();
      _at[0] = p.x;
      _at[1] = p.y;
      _at[2] = p.z;
      _at[3] = aim.x;
      _at[4] = aim.y;
      _at[5] = aim.z;
    }
    const k = Math.tan(fovV() / 2);
    return items.map((it) => {
      const dist = Math.max(1e-3, p.distanceTo(it.at));
      _v.copy(it.at).applyMatrix4(camera.matrixWorldInverse);
      const behind = _v.z > -0.05;
      _v.applyMatrix4(camera.projectionMatrix);
      const r = Math.tan(Math.asin(Math.min(0.95, it.radius / dist))) / k / 2;
      return { x: (_v.x + 1) / 2, y: (1 - _v.y) / 2, r, rx: r / camera.aspect, behind };
    });
  }

  return {
    camera,
    fovV,
    match(stage) {
      camera.fov = stage.fov;
      camera.aspect = stage.aspect;
      camera.near = 0.05;
      camera.far = 1000;
      camera.updateProjectionMatrix();
      _at[0] = NaN;
    },
    aimAt(p, items, out = V(), turn = 0) {
      let base: number | null = null, lo = Infinity, hi = -Infinity, low = Infinity, high = -Infinity, far = 0;
      for (const it of items) {
        const d = it.at.clone().sub(p), l = Math.max(1e-3, d.length()), r = Math.asin(Math.min(0.95, it.radius / l));
        const yaw0 = Math.atan2(d.x, d.z), pitch = Math.asin(d.y / l);
        base ??= yaw0;
        const yaw = base + wrap(yaw0 - base);
        lo = Math.min(lo, yaw - r);
        hi = Math.max(hi, yaw + r);
        low = Math.min(low, pitch - r);
        high = Math.max(high, pitch + r);
        far += l;
      }
      const yaw = (lo + hi) / 2 - turn, pitch = (low + high) / 2 - (0.5 - middle()) * fovV();
      return out.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(far / items.length).add(p);
    },
    project,
    // (one item in, one out)
    projectOne: (p, aim, item) => project(p, aim, [item])[0]!,
    point(p, aim) {
      camera.position.copy(p);
      camera.lookAt(aim);
      camera.updateMatrixWorld();
      _at[0] = NaN;
    },
    whole: (s) =>
      !s.behind && s.x - s.rx >= band.side && s.x + s.rx <= 1 - band.side && s.y >= band.top && s.y <= band.bottom && s.y - s.r >= 0.03 && s.y + s.r <= band.bottom + 0.1,
    seen: (s) => !s.behind && s.x > 0.02 && s.x < 0.98 && s.y > 0.02 && s.y < 0.85,
  };
}
