import * as THREE from "three";

/** Two-sided vertex-coloured material for grass tufts. */
export const tuftMaterial = (name = "tuft"): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ name, vertexColors: true, side: THREE.DoubleSide, roughness: 0.85, metalness: 0 });
