import * as THREE from "three";
import { DepthTap, FocusPass } from "./passes.ts";

export { DepthTap, FocusPass } from "./passes.ts";

/** How a focus closes the picture in. */
export interface FocusDials {
  /** How much what is not a subject blurs, 0–1 (default 1; 0: it only darkens, and the blur costs nothing). */
  readonly blur?: number;
  /** How dark it goes, 0–1 (default 0.75). */
  readonly dim?: number;
  /** 1: the dark is the same all over; 0 (default): deeper towards the frame's edges. */
  readonly flat?: number;
  /** How far beyond a subject the blur is full, frame heights (default: the focus's own). */
  readonly outer?: number;
  /** Seconds before a fresh focus begins, for a camera still on its way (default 0). A change of subject while in focus does not wait. */
  readonly after?: number;
}

export interface FocusOptions {
  /** A subject's radius, metres: the picture stays sharp that far round its point. */
  readonly subject?: number;
  /** The most of the frame's height a subject keeps sharp round it (so a subject near the lens does not keep the whole frame sharp). */
  readonly reach?: number;
  /** How far beyond a subject the blur is full, frame heights. */
  readonly outer?: number;
  /** Seconds the focus takes to close in, and to ease back out. */
  readonly easeIn?: number;
  readonly easeOut?: number;
}

export interface FocusControl {
  /** Goes in the composer straight after the scene's render. */
  readonly tap: DepthTap;
  /** Goes in the composer before the bloom. */
  readonly pass: FocusPass;
  /** Applies a place's focus style on entry without rebuilding the passes. */
  configure(options: FocusOptions): void;
  /**
   * Closes in on up to two world points, read every frame (kept, not copied: a subject that moves is followed), or
   * eases back to normal (null or none).
   */
  set(points: readonly THREE.Vector3[] | null, dials?: FocusDials): void;
  /** Eases the focus and sets the pass for this frame. `dt`: seconds. The camera's matrices must be this frame's. */
  update(dt: number): void;
  /** Drops the focus at once, with no easing out (a new cast). */
  clear(): void;
  dispose(): void;
}

/** The least `outer` the shader is given: its edges must differ. */
const OUTER_LEAST = 1e-4;

/** A focus with its depth tap and pass, for one camera: the picture closes in on its subjects. */
export function makeFocus(camera: THREE.PerspectiveCamera, options: FocusOptions = {}): FocusControl {
  let subject = options.subject ?? 0.6;
  let reach = options.reach ?? 0.24;
  let outer = options.outer ?? 0.42;
  let easeIn = options.easeIn ?? 0.9;
  let easeOut = options.easeOut ?? 0.5;
  const tap = new DepthTap(), pass = new FocusPass(camera, tap, { outer });
  const u = pass.uniforms;
  const points = [new THREE.Vector3(), new THREE.Vector3()], seen = new THREE.Vector3();
  let count = 0, on = false, amount = 0, wait = 0;
  let blur = 1, dim = 0.75, flat = 0, spread = outer;

  return {
    tap,
    pass,
    configure(next) {
      if (next.subject !== undefined) subject = next.subject;
      if (next.reach !== undefined) reach = next.reach;
      if (next.outer !== undefined) {
        outer = next.outer;
        if (!on) {
          spread = Math.max(OUTER_LEAST, outer);
          u.uOuter.value = spread;
        }
      }
      if (next.easeIn !== undefined) easeIn = next.easeIn;
      if (next.easeOut !== undefined) easeOut = next.easeOut;
    },
    set(list, { blur: b = 1, dim: d = 0.75, flat: f = 0, outer: o, after = 0 } = {}) {
      if (!list?.length) {
        on = false;
        return;
      }
      count = Math.min(2, list.length);
      for (let i = 0; i < count; i++) points[i] = list[i]!;
      // a change of subject while in focus keeps the picture closed; only a fresh focus waits for the camera
      if (!on) wait = after;
      on = true;
      blur = b;
      dim = d;
      flat = f;
      spread = Math.max(OUTER_LEAST, o ?? outer);
    },
    update(dt) {
      if (on && wait > 0) wait -= dt;
      const goal = on && wait <= 0 ? 1 : 0;
      amount += (goal - amount) * (1 - Math.exp((-dt / (on ? easeIn : easeOut)) * 3));
      if (!on && amount < 0.002) amount = 0;
      pass.enabled = amount > 0;
      if (!pass.enabled) return;
      u.uAmount.value = amount;
      u.uBlur.value = blur;
      u.uDim.value = dim;
      u.uFlat.value = flat;
      u.uOuter.value = spread;
      const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
      [u.uA.value, u.uB.value].forEach((v, i) => {
        if (i >= count) {
          v.set(0, 0, 0, 0);
          return;
        }
        const depth = Math.max(0.1, -seen.copy(points[i]!).applyMatrix4(camera.matrixWorldInverse).z);
        seen.copy(points[i]!).project(camera);
        // (a subject the camera is very close to must not keep the whole frame sharp)
        v.set(seen.x * 0.5 + 0.5, seen.y * 0.5 + 0.5, Math.min(reach, (subject / depth / tan) * 0.5), depth);
      });
    },
    clear() {
      on = false;
      amount = 0;
      pass.enabled = false;
    },
    dispose() {
      pass.dispose();
    },
  };
}
