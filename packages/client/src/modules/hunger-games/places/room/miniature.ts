import * as THREE from "three";
import type { Look } from "../../../../cast/looks.ts";
import { FLOAT, makeOrb, type Orb } from "../../../../stage/kit/orb.ts";

/**
 * Tabletop tribute playing piece: a small still orb (same stone and slit eyes as the tribute's full orb) mounted
 * on a hexagonal dark-stone foot, with origin under the foot.
 */

export type MiniatureLook = Pick<Look, "stone" | "eyes">;

export interface MiniatureOptions {
  /** Miniature orb radius in metres. */
  readonly radius?: number;
  readonly seed?: number;
}

export interface Miniature {
  readonly group: THREE.Group;
  readonly orb: Orb;
  /** Foot base radius in metres. */
  readonly foot: number;
  /** Crown position in group coordinates (metres). */
  readonly top: THREE.Vector3;
  setLook(spec: MiniatureLook): void;
  update(dt: number): void;
  dispose(): void;
}

const STILL = { ...FLOAT, bob: 0, drift: 0, jitter: 0, wobble: 0 } as const;

/** Builds a tabletop tribute miniature with the stone and eyes of `look`. */
export function makeMiniature(look: MiniatureLook, { radius = 0.036, seed = 1 }: MiniatureOptions = {}): Miniature {
  const footHeight = radius * 0.4;
  const footRadius = radius * 1.12;
  const group = new THREE.Group();
  group.name = "miniature";
  const footMat = new THREE.MeshStandardMaterial({ name: "miniature-foot", color: 0x2c2926, roughness: 0.85, flatShading: true });
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(footRadius * 0.92, footRadius, footHeight, 6), footMat);
  foot.position.y = footHeight / 2;
  foot.castShadow = foot.receiveShadow = true;
  const orb = makeOrb({
    stone: look.stone,
    eyes: look.eyes,
    radius,
    seed,
    shadow: false,
    light: false,
    float: { ...STILL, height: footHeight - radius * 0.12 },
  });
  orb.body.castShadow = true;
  group.add(foot, orb.group);
  return {
    group,
    orb,
    foot: footRadius,
    top: new THREE.Vector3(0, footHeight + radius * 1.9, 0),
    setLook(spec) {
      orb.setStone(spec.stone);
      orb.setEyes(spec.eyes);
    },
    update(dt) { orb.update(dt); },
    dispose() {
      foot.geometry.dispose();
      footMat.dispose();
      orb.dispose();
    },
  };
}
