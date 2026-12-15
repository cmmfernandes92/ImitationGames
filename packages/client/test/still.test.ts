import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { standStill } from "../src/stage/kit/still.ts";

describe("standStill", () => {
  const scene = new THREE.Scene(), root = new THREE.Group(), tree = new THREE.Object3D(), sheet = new THREE.Object3D(), leaf = new THREE.Object3D();
  root.position.set(10, 0, 0);
  tree.position.set(1, 2, 3);
  tree.rotation.y = 0.5;
  sheet.userData.moves = true;
  sheet.add(leaf);
  root.add(tree, sheet);
  standStill(root);
  scene.add(root);
  scene.updateMatrixWorld();

  it("puts everything where it stood", () => {
    expect(new THREE.Vector3().setFromMatrixPosition(tree.matrixWorld).toArray()).toEqual([11, 2, 3]);
    expect(new THREE.Euler().setFromRotationMatrix(tree.matrixWorld).y).toBeCloseTo(0.5, 10);
  });

  it("leaves alone what moves, and all it holds", () => {
    sheet.position.y = 4;
    leaf.position.z = 1;
    scene.updateMatrixWorld();
    expect(new THREE.Vector3().setFromMatrixPosition(leaf.matrixWorld).toArray()).toEqual([10, 4, 1]);
    expect(tree.matrixAutoUpdate).toBe(false);
  });

  it("still follows a group moved as a whole", () => {
    root.position.x = 20;
    root.updateMatrix();
    root.matrixWorldNeedsUpdate = true;
    scene.updateMatrixWorld();
    expect(new THREE.Vector3().setFromMatrixPosition(tree.matrixWorld).toArray()).toEqual([21, 2, 3]);
  });
});
