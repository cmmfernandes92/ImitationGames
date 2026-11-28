import * as THREE from "three";
import { stoneMat } from "./builder.ts";
import { cobbledStone, hewnStone, weatheredStone, weave } from "./textures.ts";

/* ------------------------------------------------------------------ *
 * A place's materials, from recipes.
 *
 * The defaults are a weathered dark grey-brown stone, low in colour,
 * so the lights bring the warmth. A layout may override any recipe
 * field by name ("materials": { "slab": { "tint": [..] } }), which is
 * how another place gets its own stone or cloth, and may bring whole
 * recipes of its own (any override that names a `kind`).
 * ------------------------------------------------------------------ */

type Rgb = readonly [number, number, number];

export type Recipe =
  | { readonly kind: "hewn"; readonly rows: number; readonly tint: Rgb; readonly seed: number; readonly tile: number; readonly bump?: number; readonly rough?: number }
  | { readonly kind: "weathered"; readonly tint: Rgb; readonly seed: number; readonly grain: "v" | "h"; readonly contrast?: number; readonly dust?: number; readonly pits?: number; readonly tile: number; readonly bump?: number; readonly rough?: number }
  | { readonly kind: "cobbled"; readonly cells: number; readonly tint: Rgb; readonly seed: number; readonly tile: number; readonly bump?: number; readonly rough?: number; readonly joint?: number; readonly spread?: number; readonly grit?: number }
  | { readonly kind: "cloth"; readonly color: string; readonly weave: string; readonly pitch: number; readonly rough?: number }
  | { readonly kind: "plain"; readonly color: string; readonly rough?: number; readonly metal?: number; readonly tone?: boolean }
  | { readonly kind: "glow"; readonly color?: string; readonly emissive: string; readonly intensity: number };

/** A layout's changes to the recipes: fields laid over a recipe by name, or a whole new recipe. */
export type RecipeOverrides = Readonly<Record<string, Partial<Record<string, unknown>>>>;

export const RECIPES = {
  // stone: `kind` picks the texture, `tile` its size in metres
  wall: { kind: "hewn", rows: 7, tint: [54, 51, 48], seed: 3, tile: 3.2 },
  slab: { kind: "weathered", tint: [70, 66, 62], seed: 5, grain: "v", contrast: 1.2, pits: 0.7, tile: 1.6, bump: 2.5 },
  hewn: { kind: "weathered", tint: [74, 70, 65], seed: 8, grain: "h", pits: 0.7, tile: 1.8, bump: 2.5 },
  beam: { kind: "weathered", tint: [58, 55, 51], seed: 12, grain: "h", dust: 1.3, tile: 1.8, bump: 2.5 },
  floor: { kind: "weathered", tint: [60, 58, 56], seed: 21, grain: "h", contrast: 0.9, dust: 0.6, pits: 0.5, tile: 1.8, bump: 1.6, rough: 0.6 },
  soot: { kind: "hewn", rows: 5, tint: [30, 26, 24], seed: 33, tile: 1.6, bump: 1.0 },
  // set with small stones: `cells` stones across a tile
  cobble: { kind: "cobbled", cells: 12, tint: [96, 80, 64], seed: 7, tile: 1.6, bump: 2.2 },
  // cloth and wood: a woven map under a colour
  wood: { kind: "cloth", color: "#3a2c22", weave: "#7a6a5c", pitch: 9, rough: 0.85 },
  blanket: { kind: "cloth", color: "#4a3a32", weave: "#6e5a4c", pitch: 4 },
  linen: { kind: "cloth", color: "#6a6058", weave: "#8a8076", pitch: 6 },
  // plain
  grout: { kind: "plain", color: "#0d0c0b", tone: true },
  iron: { kind: "plain", color: "#161514", rough: 0.7, metal: 0.7 },
  clay: { kind: "plain", color: "#3e342c", rough: 0.8 },
  wax: { kind: "plain", color: "#cbb898", rough: 0.6 },
  log: { kind: "plain", color: "#1a120c" },
  herb: { kind: "plain", color: "#3a3d24", rough: 0.95 },
  glass: { kind: "plain", color: "#0c1410", rough: 0.25, metal: 0.2 },
  // lit from within
  lanternGlass: { kind: "glow", emissive: "#ffa04a", intensity: 4 },
  ember: { kind: "glow", color: "#120a06", emissive: "#ff5a14", intensity: 1.6 },
} satisfies Record<string, Recipe>;

/** The spines of a row of books: a set of plain materials. */
const BOOKS = { colors: ["#4a2a22", "#2c3426", "#3c3226", "#22283a", "#5a4630"], rough: 0.85 } as const;

function make(name: string, o: Recipe): THREE.MeshStandardMaterial {
  switch (o.kind) {
    case "hewn":
      return stoneMat(name, hewnStone({ rows: o.rows, tint: o.tint, seed: o.seed }), o.tile, { tone: true, ...(o.bump !== undefined ? { bump: o.bump } : {}), ...(o.rough !== undefined ? { rough: o.rough } : {}) });
    case "weathered":
      return stoneMat(
        name,
        weatheredStone({ tint: o.tint, seed: o.seed, grain: o.grain, ...(o.contrast !== undefined ? { contrast: o.contrast } : {}), ...(o.dust !== undefined ? { dust: o.dust } : {}), ...(o.pits !== undefined ? { pits: o.pits } : {}) }),
        o.tile,
        { tone: true, ...(o.bump !== undefined ? { bump: o.bump } : {}), ...(o.rough !== undefined ? { rough: o.rough } : {}) },
      );
    case "cobbled":
      return stoneMat(
        name,
        cobbledStone({ cells: o.cells, tint: o.tint, seed: o.seed, ...(o.joint !== undefined ? { joint: o.joint } : {}), ...(o.spread !== undefined ? { spread: o.spread } : {}), ...(o.grit !== undefined ? { grit: o.grit } : {}) }),
        o.tile,
        { tone: true, ...(o.bump !== undefined ? { bump: o.bump } : {}), ...(o.rough !== undefined ? { rough: o.rough } : {}) },
      );
    case "cloth":
      return new THREE.MeshStandardMaterial({ name, color: o.color, map: weave({ tint: o.weave, pitch: o.pitch }), roughness: o.rough ?? 1 });
    case "plain":
      return new THREE.MeshStandardMaterial({ name, color: o.color, roughness: o.rough ?? 1, metalness: o.metal ?? 0, vertexColors: !!o.tone });
    case "glow":
      return new THREE.MeshStandardMaterial({ name, color: o.color ?? "#000000", emissive: o.emissive, emissiveIntensity: o.intensity, roughness: 1 });
  }
}

export type MaterialName = keyof typeof RECIPES;

/** A place's materials by name, plus the ones only it brings, the books and the hanging cloth. */
export type Materials = Readonly<Record<MaterialName, THREE.MeshStandardMaterial>> & {
  /** Recipes a layout brought of its own, by the name it gave them. */
  readonly own: Readonly<Record<string, THREE.MeshStandardMaterial>>;
  readonly books: readonly THREE.MeshStandardMaterial[];
  /** Hanging cloth, seen from both sides. */
  readonly cloak: THREE.MeshStandardMaterial;
  /** Any material by name, the layout's own included. Throws on a name nobody defined. */
  named(name: string): THREE.MeshStandardMaterial;
  dispose(): void;
};

export function makeMaterials(overrides: RecipeOverrides = {}): Materials {
  const base = {} as Record<MaterialName, THREE.MeshStandardMaterial>;
  for (const name of Object.keys(RECIPES) as MaterialName[]) base[name] = make(name, { ...RECIPES[name], ...overrides[name] } as Recipe);
  // a place's own materials: any override that names a new recipe whole (it has a `kind`)
  const own: Record<string, THREE.MeshStandardMaterial> = {};
  for (const [name, o] of Object.entries(overrides)) if (!(name in RECIPES) && typeof o.kind === "string") own[name] = make(name, o as unknown as Recipe);
  const books = BOOKS.colors.map((color, i) => new THREE.MeshStandardMaterial({ name: `books-${i}`, color, roughness: BOOKS.rough }));
  const cloak = base.blanket.clone();
  cloak.name = "cloak";
  cloak.side = THREE.DoubleSide;
  const all = [...Object.values(base), ...Object.values(own), ...books, cloak];
  return {
    ...base,
    own,
    books,
    cloak,
    named(name) {
      const found = (base as Record<string, THREE.MeshStandardMaterial | undefined>)[name] ?? own[name];
      if (!found) throw new Error(`no material called "${name}"`);
      return found;
    },
    dispose() {
      for (const m of all) {
        for (const t of [m.map, m.bumpMap, m.roughnessMap]) t?.dispose();
        m.dispose();
      }
    },
  };
}
