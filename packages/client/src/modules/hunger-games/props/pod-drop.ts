import * as THREE from "three";
import { makeParachute, type Parachute, type ParachuteOptions } from "./parachute.ts";
import { makePod, type Pod, type PodOptions } from "./pod.ts";

/**
 * Sponsor pod descending under its parachute: combines `makePod` and `makeParachute` with coupled pendulum sway.
 * Origin sits under the pod's foot when hanging plumb.
 */

export interface PodDropOptions {
  /** Pod height in metres. */
  readonly size?: number;
  readonly seed?: number;
  /** Pendulum sway amplitude multiplier (0 = still, 1 = default). */
  readonly sway?: number;
  /** Canopy radius in multiples of pod height. */
  readonly canopy?: number;
  readonly pod?: PodOptions;
  readonly parachute?: ParachuteOptions;
}

export interface PodDrop {
  readonly group: THREE.Group;
  readonly pod: Pod;
  readonly parachute: Parachute;
  readonly mount: "air";
  readonly stage: { readonly light: "day"; readonly bg: "sky" };
  /** Total height from pod foot to canopy crown (metres). */
  readonly height: number;
  update(dt: number): void;
  dispose(): void;
}

/** Builds a loot pod hanging from its silver-foil parachute. */
export function makePodDrop({
  size = 0.9,
  seed = 1,
  sway = 1,
  canopy = 1.55,
  pod: podOptions = {},
  parachute: chuteOptions = {},
}: PodDropOptions = {}): PodDrop {
  const pod = makePod({ size, seed, ...podOptions });
  const chute = makeParachute({ radius: size * canopy, seed, ...chuteOptions });

  const group = new THREE.Group();
  group.name = "pod-drop";
  const rig = new THREE.Group();
  rig.position.y = size + chute.centre;
  const load = new THREE.Group();
  load.position.y = -chute.centre;
  chute.group.position.y = -chute.centre;
  pod.group.position.y = -size * 1.004;
  load.add(pod.group);
  rig.add(chute.group, load);
  group.add(rig);

  let t = seed * 1.7;
  return {
    group,
    pod,
    parachute: chute,
    mount: "air",
    stage: { light: "day", bg: "sky" },
    height: size + chute.top,
    update(dt) {
      t += dt;
      rig.rotation.z = sway * 0.06 * Math.sin(t * 0.9);
      rig.rotation.x = sway * 0.045 * Math.sin(t * 0.7 + 1.3);
      load.rotation.z = sway * 0.09 * Math.sin(t * 0.9 - 0.9);
      load.rotation.x = sway * 0.07 * Math.sin(t * 0.7 + 0.4);
      load.rotation.y += dt * 0.12 * sway;
      pod.update(dt);
      chute.update(dt);
    },
    dispose() {
      pod.dispose();
      chute.dispose();
    },
  };
}
