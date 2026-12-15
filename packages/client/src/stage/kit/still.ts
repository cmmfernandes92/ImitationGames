import type * as THREE from "three";

/**
 * Marks everything under `root` as standing still, so three stops working out where each part is on every frame.
 * Whatever moves on its own says so with `userData.moves`, and is left alone with all it holds. `root` can still be
 * moved as a whole: call its `updateMatrix` after, and set `matrixWorldNeedsUpdate`.
 */
export function standStill(root: THREE.Object3D): void {
  if (root.userData.moves) return;
  root.updateMatrix();
  root.matrixAutoUpdate = false;
  root.matrixWorldNeedsUpdate = true;
  for (const child of root.children) standStill(child);
}
