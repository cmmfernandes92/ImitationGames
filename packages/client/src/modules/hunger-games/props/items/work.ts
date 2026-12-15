import * as THREE from "three";
import type { ItemMaterials } from "./materials.ts";
import type { ItemProp, Work } from "./work-core.ts";

/**
 * Procedural geometry builder for Capitol-issue items: gathers per-material triangle buffers with automatic gold
 * framing on stone faces, plus sweep, slab, box, lathe (`turn`), `stack`, `rod`, `along`, `planar`, and `finishItem`.
 */

export { inset, V, Work, type EdgePaint, type ItemProp, type Paint, type PaintSpec, type Point2, type SweepPaint, type TurnPaint } from "./work-core.ts";
export { box, slab, sweep } from "./work-sweep.ts";
export { along, planar, rod, stack, turn, type StackSection } from "./work-turn.ts";

/** Converts a `Work` into a scaled, grounded item group with shadow settings and disposal. */
export function finishItem<E extends Record<string, unknown> = Record<string, never>>(
  name: string,
  W: Work,
  materials: ItemMaterials,
  { size, measure = 1, rest = true, owned = true, extra }: { readonly size: number; readonly measure?: number; readonly rest?: boolean; readonly owned?: boolean; readonly extra?: E },
): ItemProp & E {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.name = name;
  for (const mesh of W.meshes(materials)) {
    mesh.castShadow = !(mesh.material as THREE.Material).transparent;
    mesh.receiveShadow = true;
    body.add(mesh);
  }
  body.scale.setScalar(size / measure);
  group.add(body);
  const drawn = new THREE.Box3().setFromObject(group);
  if (rest) body.position.set(-(drawn.min.x + drawn.max.x) / 2, -drawn.min.y, -(drawn.min.z + drawn.max.z) / 2);
  return {
    group,
    mount: "table",
    size: drawn.getSize(new THREE.Vector3()),
    ...(extra as E),
    dispose() {
      body.traverse((o) => {
        if (o instanceof THREE.Mesh) (o.geometry as THREE.BufferGeometry).dispose();
      });
      if (owned) materials.dispose();
    },
  };
}
