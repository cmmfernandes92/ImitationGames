import * as THREE from "three";
import { veinedMarble, type MarbleOptions } from "../../../../stage/kit/textures.ts";

/**
 * Shared Capitol-issue item materials (ivory and black-gold veined marble, oxblood lacquer, satin gold, thin glass,
 * backlit vial liquid, dark lens glass, and interior shadow). Share one set across items and dispose it once.
 */

export type ItemMaterialName = "cream" | "dark" | "wine" | "gold" | "shadow" | "glass" | "liquid" | "lens";

export interface ItemColors {
  readonly cream?: readonly [number, number, number];
  readonly creamVein?: readonly [number, number, number];
  readonly dark?: readonly [number, number, number];
  readonly leaf?: readonly [number, number, number];
  readonly wine?: readonly [number, number, number];
  readonly wineVein?: readonly [number, number, number];
  readonly gold?: THREE.ColorRepresentation;
  readonly shadow?: THREE.ColorRepresentation;
  readonly liquid?: THREE.ColorRepresentation;
  readonly glow?: THREE.ColorRepresentation;
  readonly lens?: THREE.ColorRepresentation;
}

export interface ItemMaterials extends Readonly<Record<ItemMaterialName, THREE.Material>> {
  readonly cream: THREE.MeshStandardMaterial;
  readonly dark: THREE.MeshPhysicalMaterial;
  readonly wine: THREE.MeshPhysicalMaterial;
  readonly gold: THREE.MeshStandardMaterial;
  readonly shadow: THREE.MeshStandardMaterial;
  readonly glass: THREE.MeshPhysicalMaterial;
  readonly liquid: THREE.MeshStandardMaterial;
  readonly lens: THREE.MeshPhysicalMaterial;
  dispose(): void;
}

/** Default Capitol-issue item material colours (marble tints in sRGB 0..255). */
export const ITEM_COLORS = {
  cream: [198, 172, 132] as readonly [number, number, number],
  creamVein: [150, 108, 54] as readonly [number, number, number],
  dark: [21, 16, 13] as readonly [number, number, number],
  leaf: [226, 170, 74] as readonly [number, number, number],
  wine: [56, 18, 18] as readonly [number, number, number],
  wineVein: [22, 5, 7] as readonly [number, number, number],
  gold: "#b98c4a",
  shadow: "#0c0907",
  liquid: "#260504",
  glow: "#c2360c",
  lens: "#2a1a0c",
} as const;

/** Builds the shared set of materials used by Hunger Games items. */
export function itemMaterials({ seed = 1, colors = {} }: { readonly seed?: number; readonly colors?: ItemColors } = {}): ItemMaterials {
  const C = { ...ITEM_COLORS, ...colors };
  const textures: THREE.Texture[] = [];
  const stone = (options: MarbleOptions) => {
    const t = veinedMarble(options);
    for (const x of Object.values(t)) {
      x.anisotropy = 8;
      textures.push(x);
    }
    return t;
  };
  const cream = stone({ seed: 41 + seed, tint: C.cream, vein: C.creamVein, veins: 0.9, figure: [4, 9], cloud: 0.15, run: 0.1, fine: 0.3, line: [0.016, 0.024] });
  const dark = stone({ seed: 53 + seed, tint: C.dark, vein: C.leaf, veins: 1, figure: [3, 8], cloud: 0.7, leaf: true, run: 0.12, fine: 0.5, line: [0.014, 0.026] });
  const wine = stone({ size: 256, seed: 67 + seed, tint: C.wine, vein: C.wineVein, veins: 0, figure: [4, 9], cloud: 0.22 });
  const polished = { vertexColors: true, roughness: 1, metalness: 1, bumpScale: 0.6 };
  const figure = (t: ReturnType<typeof veinedMarble>) => ({ map: t.map, roughnessMap: t.orm, metalnessMap: t.orm, bumpMap: t.bump });

  const glass = new THREE.MeshPhysicalMaterial({
    name: "item-glass",
    vertexColors: true,
    color: "#f4efe6",
    roughness: 0.05,
    metalness: 0,
    transparent: true,
    opacity: 0.07,
    depthWrite: false,
  });
  glass.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", /* glsl */ `
      float glassEdge = 1.0 - abs(dot(normalize(vViewPosition), normal));
      float glassShine = dot(reflectedLight.directSpecular + reflectedLight.indirectSpecular, vec3(0.3333));
      diffuseColor.a = clamp(diffuseColor.a + 0.5 * glassEdge * glassEdge * glassEdge * glassEdge + glassShine, 0.0, 1.0);
      #include <opaque_fragment>`);
  };

  const liquid = new THREE.MeshStandardMaterial({
    name: "item-liquid",
    vertexColors: true,
    color: C.liquid,
    roughness: 0.3,
    metalness: 0,
    emissive: C.glow,
    emissiveIntensity: 0.3,
  });
  liquid.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", /* glsl */ `
      #include <emissivemap_fragment>
      float liquidDepth = abs(dot(normalize(vViewPosition), normal));
      totalEmissiveRadiance *= liquidDepth * liquidDepth * liquidDepth;`);
  };

  const set = {
    cream: new THREE.MeshStandardMaterial({ name: "item-cream", ...polished, ...figure(cream) }),
    dark: new THREE.MeshPhysicalMaterial({ name: "item-dark", ...polished, ...figure(dark), roughness: 1.4, specularIntensity: 0.3 }),
    wine: new THREE.MeshPhysicalMaterial({ name: "item-wine", vertexColors: true, map: wine.map, bumpMap: wine.bump, bumpScale: 0.5, roughness: 0.45, metalness: 0, specularIntensity: 0.35 }),
    gold: new THREE.MeshStandardMaterial({ name: "item-gold", vertexColors: true, color: C.gold, roughness: 0.27, metalness: 1 }),
    shadow: new THREE.MeshStandardMaterial({ name: "item-shadow", vertexColors: true, color: C.shadow, roughness: 0.95, metalness: 0 }),
    glass,
    liquid,
    lens: new THREE.MeshPhysicalMaterial({ name: "item-lens", vertexColors: true, color: C.lens, roughness: 0.03, metalness: 0.9, clearcoat: 1, clearcoatRoughness: 0.04 }),
  };
  return {
    ...set,
    dispose() {
      for (const m of Object.values(set)) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
