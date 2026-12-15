import * as THREE from "three";
import type { ArenaLayout } from "../../../layout.ts";
import type { HallReach } from "../hall.ts";
import type { ArenaRoom, ArenaShot } from "./types.ts";

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const rad = THREE.MathUtils.degToRad;

/** Camera home settings, preset shots, and invisible nave collider fence for the room. */
export interface RoomCameraRig {
  readonly home: ArenaRoom["home"];
  readonly shots: ArenaRoom["shots"];
}

/** Builds the room's home camera view, nave collider fence, and named camera shots. */
export function buildRoomCamera(params: {
  readonly layout: ArenaLayout;
  readonly walls: HallReach;
  readonly top: number;
  readonly ground: number;
  readonly reach: number;
  readonly domeRadius: number;
  readonly scene: THREE.Scene;
}): RoomCameraRig {
  const { layout: L, walls, top, ground, reach, domeRadius, scene } = params;
  const S = L.board.hex;
  const centre = V(0, ground, 0);
  const homePosition = L.camera.home?.position ?? [0, top + 2.6, 8.5];
  const homeTarget = L.camera.home?.target ?? [0, top + 0.7, 0];
  const posV = V(homePosition[0], homePosition[1], homePosition[2]);
  const tgtV = V(homeTarget[0], homeTarget[1], homeTarget[2]);

  const fence = new THREE.Group();
  fence.name = "camera-fence";
  fence.visible = false;
  {
    const half = L.hall.nave / 2 - 1.0;
    const z0 = walls.back + 1.9;
    const z1 = walls.front - 0.6;
    const h = walls.top;
    const box = new THREE.BoxGeometry(1, 1, 1);
    const none = new THREE.MeshBasicMaterial();
    const slabs: readonly (readonly [number, number, number, number])[] = [
      [-half - 0.5, (z0 + z1) / 2, 1, z1 - z0 + 2],
      [half + 0.5, (z0 + z1) / 2, 1, z1 - z0 + 2],
      [0, z0 - 0.5, 2 * half + 2, 1],
      [0, z1 + 0.5, 2 * half + 2, 1],
    ];
    for (const [x, z, sx, sz] of slabs) {
      const w = new THREE.Mesh(box, none);
      w.position.set(x, h / 2, z);
      w.scale.set(sx, h, sz);
      fence.add(w);
    }
  }
  scene.add(fence);

  const home: ArenaRoom["home"] = {
    position: posV,
    target: tgtV,
    fov: L.camera.fov,
    limits: { minDistance: 1.2, maxDistance: posV.distanceTo(tgtV) + 0.6, minPolarAngle: 0.2, maxPolarAngle: 1.5, colliderMeshes: fence.children, ...L.camera.limits },
  };

  const lens = Math.tan(rad(20)) / Math.tan(rad(L.camera.fov / 2));
  const shots: ArenaRoom["shots"] = {
    board: (): ArenaShot => ({ position: V(0, ground + reach * 2.9 * lens, 0.05), target: centre.clone(), time: 1.2 }),
    cornucopia: (): ArenaShot => {
      const mouth = V(-1, 0, 0.55).applyAxisAngle(V(0, 1, 0), rad(L.cornucopia.turn)).normalize();
      return {
        position: centre.clone().add(V(0, S * 0.35, 0)).addScaledVector(mouth.multiplyScalar(S * 4.2).add(V(0, S * 1.15, 0)), lens),
        target: centre.clone().add(V(0, S * 0.35, 0)),
        time: 1.1,
      };
    },
    dome: (): ArenaShot => ({ position: V(0.9, top + 0.55, 6.6), target: V(0, top + domeRadius * 0.74, 0), time: 1.3 }),
  };

  return { home, shots };
}
