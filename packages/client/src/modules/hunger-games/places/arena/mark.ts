import * as THREE from "three";
import { centreOf } from "../../board/geometry.ts";
import type { ArenaField } from "./field/types.ts";

/**
 * Glowing ground-draped outline inside a hex, lit in a tribute's accent colour to show where it intends to move.
 */

/** Controller for transient marked-hex outlines in the arena. */
export interface HexMarks {
  show(hex: string, colour: THREE.ColorRepresentation, seconds?: number): void;
  clear(): void;
  update(dt: number): void;
  dispose(): void;
}

interface LiveMark {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  t: number;
  left: number;
}

const INSET = 0.9;
const WIDTH = 0.3;
const GAIN = 5;
const FADE = 0.7;

/** Creates the arena's hex-outline mark manager attached under `parent`. */
export function makeMarks({ field, parent }: { readonly field: ArenaField; readonly parent: THREE.Object3D }): HexMarks {
  const S = field.layout.hex.size;
  let live: LiveMark[] = [];

  /** A band round the hex, draped on the ground. */
  function band(hex: string): THREE.BufferGeometry {
    const [cx, cz] = centreOf(hex, S);
    const pos: number[] = [];
    const index: number[] = [];
    const corner = (i: number, r: number): [number, number] => [cx + Math.cos((i * Math.PI) / 3) * r, cz + Math.sin((i * Math.PI) / 3) * r];
    const outer = S * INSET;
    const inner = outer - (WIDTH * 2) / Math.sqrt(3);
    let n = 0;
    for (let i = 0; i < 6; i++) {
      const [ax, az] = corner(i, outer);
      const [bx, bz] = corner(i + 1, outer);
      const [ix, iz] = corner(i, inner);
      const [jx, jz] = corner(i + 1, inner);
      const steps = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.3));
      for (let s = 0; s <= steps; s++) {
        const k = s / steps;
        for (const [x, z] of [
          [ax + (bx - ax) * k, az + (bz - az) * k],
          [ix + (jx - ix) * k, iz + (jz - iz) * k],
        ] as const) {
          pos.push(x, field.heightAt(x, z) + 0.06, z);
        }
        if (s > 0) {
          const a = n + (s - 1) * 2;
          index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
      n += (steps + 1) * 2;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geometry.setIndex(index);
    return geometry;
  }

  return {
    show(hex, colour, seconds = 4) {
      for (const m of live) m.left = Math.min(m.left, FADE);
      const material = new THREE.MeshBasicMaterial({
        color: new THREE.Color(colour).multiplyScalar(GAIN),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const mesh = new THREE.Mesh(band(hex), material);
      mesh.renderOrder = 5;
      parent.add(mesh);
      live.push({ mesh, t: 0, left: Math.max(FADE * 2, seconds) });
    },
    clear() {
      for (const m of live) {
        parent.remove(m.mesh);
        m.mesh.geometry.dispose();
        m.mesh.material.dispose();
      }
      live = [];
    },
    update(dt) {
      live = live.filter((m) => {
        m.t += dt;
        m.left -= dt;
        if (m.left <= 0) {
          parent.remove(m.mesh);
          m.mesh.geometry.dispose();
          m.mesh.material.dispose();
          return false;
        }
        const up = Math.min(1, m.t / FADE);
        const down = Math.min(1, m.left / FADE);
        m.mesh.material.opacity = Math.min(up, down) * (0.75 + 0.25 * Math.sin(m.t * 2.4));
        return true;
      });
    },
    dispose() {
      this.clear();
    },
  };
}
