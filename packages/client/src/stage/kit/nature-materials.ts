import * as THREE from "three";
import { needles } from "./textures.ts";

/* The land's own materials: trees, bare ground and far ridges. Named, so one place retunes them all. */
function std(name: string, opts: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial(opts);
  m.name = name;
  return m;
}

export const M = {
  terrain: std("terrain", { color: 0x2a2e33, roughness: 1.0, metalness: 0.0 }),
  mountain: std("mountain", { color: 0x454b54, roughness: 1.0, metalness: 0.0, flatShading: true }),
  foliage: std("foliage", { color: 0x232a26, map: needles(), roughness: 1.0, metalness: 0.0, flatShading: true }),
  trunk: std("trunk", { color: 0x221e1a, roughness: 1.0, metalness: 0.0 }),
};

/** Slightly varied foliage tints so the forest isn't one flat mass. */
export const FOLIAGE_VARIANTS = [0x232a26, 0x1e2622, 0x2a312b, 0x1a211d].map((color, i) => {
  const m = M.foliage.clone();
  m.name = `foliage-${i}`;
  m.color = new THREE.Color(color);
  return m;
});
