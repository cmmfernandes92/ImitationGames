import * as THREE from "three";

/**
 * Material half of `fissure.ts` (ADR 31). Shape builder (`fissureShape`) lives in `recipes/fissure.ts`.
 */

/** Vertex-coloured transparent ground-overlay material for fissures, polygon-offset above terrain. */
export function fissureMaterial(name = "fissure"): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    name, vertexColors: true, transparent: true, depthWrite: false, roughness: 0.9, metalness: 0,
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
}
