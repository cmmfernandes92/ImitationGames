import * as THREE from "three";
import { needles } from "./textures.ts";

/* The land's own materials: trees, bare ground and far ridges. Named, so one place retunes them all. */
function std(name: string, opts: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial(opts);
  m.name = name;
  return m;
}

export interface NatureMaterials {
  readonly terrain: THREE.MeshStandardMaterial;
  readonly mountain: THREE.MeshStandardMaterial;
  readonly foliage: THREE.MeshStandardMaterial;
  readonly trunk: THREE.MeshStandardMaterial;
  /** Slightly varied foliage tints, so a forest isn't one flat mass. */
  readonly foliageVariants: readonly THREE.MeshStandardMaterial[];
}

let made: NatureMaterials | undefined;

/**
 * The land's materials, made the first time a place asks (not when this module loads, which would be before the
 * asset store is ready). Places share them; a height fog clones whatever another place's fog has patched.
 */
export function natureMaterials(): NatureMaterials {
  if (made) return made;
  const foliage = std("foliage", { color: 0x232a26, map: needles(), roughness: 1.0, metalness: 0.0, flatShading: true });
  made = {
    terrain: std("terrain", { color: 0x2a2e33, roughness: 1.0, metalness: 0.0 }),
    mountain: std("mountain", { color: 0x454b54, roughness: 1.0, metalness: 0.0, flatShading: true }),
    foliage,
    trunk: std("trunk", { color: 0x221e1a, roughness: 1.0, metalness: 0.0 }),
    foliageVariants: [0x232a26, 0x1e2622, 0x2a312b, 0x1a211d].map((color, i) => {
      const m = foliage.clone();
      m.name = `foliage-${i}`;
      m.color = new THREE.Color(color);
      return m;
    }),
  };
  return made;
}
