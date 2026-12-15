import * as THREE from "three";
import type { JackerMaterials, TrackerJackerColors } from "./types.ts";

/** Creates fresh per-wasp stone, gold, eye, and translucent wing materials. */
export function createJackerMaterials({
  stone = "#3f3a35",
  gold = "#b97f24",
  eyes = "#ff8a0a",
  wing = "#f1d7a3",
}: TrackerJackerColors = {}): JackerMaterials {
  const STONE = new THREE.Color(stone);
  const GOLD = new THREE.Color(gold);
  const DEEP = GOLD.clone().multiplyScalar(0.7);
  const WHITE = new THREE.Color(1, 1, 1);

  const mat = new THREE.MeshStandardMaterial({ name: "jacker-stone", vertexColors: true, flatShading: true, roughness: 0.8, metalness: 0.1 });
  const goldMat = new THREE.MeshStandardMaterial({ name: "jacker-gold", vertexColors: true, flatShading: true, roughness: 0.36, metalness: 0.85 });
  const eyeColor = new THREE.Color(eyes);
  const eyeMat = new THREE.MeshBasicMaterial({ name: "jacker-eyes", vertexColors: true });
  const membrane = (opacity: number): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial({
      name: "jacker-wing",
      color: wing,
      vertexColors: true,
      transparent: true,
      opacity,
      roughness: 0.22,
      metalness: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      emissive: new THREE.Color(wing).multiplyScalar(0.35),
      emissiveIntensity: 0.3,
    });
  const veinMat = new THREE.MeshStandardMaterial({ name: "jacker-veins", color: gold, roughness: 0.35, metalness: 0.85, side: THREE.DoubleSide });
  const wingMat = membrane(0.4);
  const ghostMat = membrane(0);
  const ghostVeins = veinMat.clone();
  ghostVeins.transparent = true;
  ghostVeins.depthWrite = false;

  return {
    STONE,
    GOLD,
    DEEP,
    WHITE,
    eyeColor,
    mat,
    goldMat,
    eyeMat,
    veinMat,
    wingMat,
    ghostMat,
    ghostVeins,
    all: [mat, goldMat, eyeMat, wingMat, ghostMat, veinMat, ghostVeins],
  };
}
