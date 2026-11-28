import * as THREE from "three";
import { range, rng } from "../../../../stage/kit/rng.ts";
import { makeMountainRange, makeTerrain } from "../../../../stage/kit/terrain.ts";
import { makeForest, makeTree } from "../../../../stage/kit/trees.ts";

/* ------------------------------------------------------------------ *
 * The dead wood where the wolves meet: a clearing among bare trees, a
 * few ancient ones framing it, dark ridges behind. No village in
 * sight, and nothing watching.
 * ------------------------------------------------------------------ */

export const WOOD = {
  seed: 13,
  forest: { inner: 22, outer: 150, count: 300, understoryInner: 20, understory: 200 },
  /** Oversized dead trees framing the clearing. */
  elders: 5,
};

const shadows = (root: THREE.Object3D) =>
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
  });

export function buildWood(cfg = WOOD) {
  const r = rng(cfg.seed);
  const group = new THREE.Group();
  group.name = "wood";

  const terrain = makeTerrain();
  terrain.position.y = 0; // the land meets the floor and the trees' feet
  group.add(terrain);

  // dead wood only: bare canopy, deadwood and saplings beneath
  const forest = makeForest(r, { ...cfg.forest, canopyMix: () => ({ bare: 1 }), understoryMix: () => ({ deadwood: 0.7, sapling: 0.15, scrub: 0.15 }) });
  shadows(forest);
  group.add(forest);

  // a few ancient trees just outside the circle, to frame the clearing
  for (let i = 0; i < cfg.elders; i++) {
    const t = makeTree(r, "bare");
    const a = ((i + 0.5) / cfg.elders) * Math.PI * 2 + range(r, -0.4, 0.4); // off-axis: keep the opening view clear
    const d = range(r, 10.5, 12.5);
    t.position.set(Math.sin(a) * d, 0, Math.cos(a) * d);
    t.scale.setScalar(range(r, 1.4, 1.8));
    shadows(t);
    group.add(t);
  }

  const mountains = makeMountainRange(rng(5));
  mountains.traverse((o) => {
    if (o instanceof THREE.Mesh) (o.material as THREE.MeshStandardMaterial).color.multiplyScalar(0.45);
  });
  group.add(mountains);

  return { group, focus: new THREE.Vector3(0, 2.2, 0) };
}
