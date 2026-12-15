import * as THREE from "three";
import { veinedMarble, type CrackledMaps, type MarbleOptions } from "../../../../../stage/kit/textures.ts";
import type { HornPartName } from "./types.ts";

/** Resolved colour inputs for building the horn's procedural marble and gold materials. */
export interface HornMaterialColors {
  readonly white: readonly [number, number, number];
  readonly dark: readonly [number, number, number];
  readonly gold: THREE.ColorRepresentation;
  readonly leaf: readonly [number, number, number];
  readonly vein: readonly [number, number, number];
  readonly lamp: THREE.ColorRepresentation;
}

/** Built materials, lamp colour, and texture cleanup for the Cornucopia horn. */
export interface HornMaterialSet {
  readonly mats: Record<HornPartName, THREE.MeshStandardMaterial>;
  readonly lampColor: THREE.Color;
  dispose(): void;
}

/** Builds the white marble, dark leaf-veined marble, gold ridge, and interior lining materials. */
export function buildHornMaterials(seed: number, colors: HornMaterialColors): HornMaterialSet {
  const marble = (tint: readonly [number, number, number], veinColor: readonly [number, number, number], o: MarbleOptions): CrackledMaps => {
    const t = veinedMarble({ seed: 23 + seed + (o.leaf ? 9 : 0), tint, vein: veinColor, ...o });
    for (const x of Object.values(t)) x.anisotropy = 8;
    return t;
  };
  const whiteTex = marble(colors.white, colors.vein, { veins: 0.55, figure: [4, 10], cloud: 0.2 });
  const darkTex = marble(colors.dark, colors.leaf, { veins: 1, figure: [7, 19], cloud: 0.7, leaf: true });
  const stone = (name: string, t: CrackledMaps): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial({ name, map: t.map, roughnessMap: t.orm, metalnessMap: t.orm, roughness: 1, metalness: 1, bumpMap: t.bump, bumpScale: 0.5 });
  const lampColor = new THREE.Color(colors.lamp);
  const mats: Record<HornPartName, THREE.MeshStandardMaterial> = {
    white: stone("horn-white", whiteTex),
    dark: stone("horn-dark", darkTex),
    gold: new THREE.MeshStandardMaterial({ name: "horn-gold", color: colors.gold, roughness: 0.27, metalness: 1 }),
    lining: new THREE.MeshStandardMaterial({ name: "horn-lining", color: colors.gold, vertexColors: true, roughness: 0.34, metalness: 1, emissive: lampColor, emissiveIntensity: 0 }),
  };

  return {
    mats,
    lampColor,
    dispose() {
      for (const m of Object.values(mats)) m.dispose();
      for (const t of [...Object.values(whiteTex), ...Object.values(darkTex)]) t.dispose();
    },
  };
}
