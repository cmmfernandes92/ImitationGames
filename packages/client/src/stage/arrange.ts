import * as THREE from "three";
import type { AnyEffect } from "../director/beat.ts";
import type { Place } from "./place.ts";

/** Frame metadata needed to settle a place out of sight before compiling and drawing it. */
export interface ArrangeFrame {
  readonly time: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Offscreen place arranger owned by the shared stage, so no place is shown before it is whole (ADR 34). Never touches
 * the live scene, passes, exposure or camera.
 */
export interface PlaceArranger {
  /** Prepares `place` with `effects` offscreen; replaces any arrangement already under way. */
  arrange(place: Place<AnyEffect>, effects: readonly AnyEffect[], frame: ArrangeFrame): void;
  /** Cancels any arrangement under way so it can never mark itself done. */
  cancel(): void;
  /** True once the last `arrange` has finished compiling and drawing offscreen. */
  readonly arranged: boolean;
}

/**
 * Arranges a place out of sight using its own offscreen camera and `readBuffer`, so the live stage loop can keep
 * drawing the current place untouched until `show()` switches.
 */
export function createArranger({
  renderer,
  readBuffer,
  defaultClip,
  keepShaders,
}: {
  readonly renderer: THREE.WebGLRenderer;
  readonly readBuffer: () => THREE.WebGLRenderTarget;
  readonly defaultClip: readonly [number, number];
  readonly keepShaders: () => void;
}): PlaceArranger {
  const probe = new THREE.PerspectiveCamera(40, 1, ...defaultClip);
  let ticket = 0;
  let arranged = false;

  async function finish(
    mine: number,
    place: Place<AnyEffect>,
    compiled: Promise<THREE.Object3D> | undefined,
    syncError: unknown,
  ): Promise<void> {
    if (syncError !== undefined) {
      console.error("stage arrange compile failed:", syncError);
    } else if (compiled) {
      try {
        await compiled;
      } catch (error) {
        console.error("stage arrange compile failed:", error);
      }
    }
    if (mine !== ticket) return;
    keepShaders();

    const target = readBuffer();
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    try {
      place.scene.updateMatrixWorld();
      renderer.render(place.scene, probe);
    } finally {
      renderer.setRenderTarget(was);
    }
    renderer.shadowMap.needsUpdate = true;
    keepShaders();
    arranged = true;
  }

  return {
    arrange(place, effects, { time, width, height }) {
      const mine = ++ticket;
      arranged = false;

      place.set(effects);

      const [near, far] = place.home.clip ?? defaultClip;
      probe.fov = place.home.fov;
      probe.aspect = width / Math.max(1, height);
      probe.near = near;
      probe.far = far;
      probe.updateProjectionMatrix();
      probe.position.copy(place.home.position);
      probe.lookAt(place.home.target);
      probe.updateMatrixWorld();
      place.update({ dt: 0, time, camera: probe, height });

      let compiled: Promise<THREE.Object3D> | undefined;
      let syncError: unknown;
      const was = renderer.getRenderTarget();
      renderer.setRenderTarget(readBuffer());
      try {
        compiled = renderer.compileAsync(place.scene, probe);
      } catch (error) {
        syncError = error;
      } finally {
        renderer.setRenderTarget(was);
      }

      void finish(mine, place, compiled, syncError);
    },
    cancel() {
      ticket++;
      arranged = false;
    },
    get arranged() {
      return arranged;
    },
  };
}
