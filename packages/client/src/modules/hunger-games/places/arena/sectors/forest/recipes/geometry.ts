import * as THREE from "three";
import { defineRecipe } from "../../../../../../../assets/recipe.ts";
import { paintGeometry } from "../../../../../../../stage/kit/land/recipes/land.ts";
import { hexLattice } from "../../../../../../../stage/kit/land/recipes/lattice.ts";
import { makeNoise } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import { range, rng } from "../../../../../../../stage/kit/rng.ts";
import { collectSectorPlots } from "../../../../../board/recipes/sector-plots.ts";
import { hexInset } from "../../../../../board/recipes/slots.ts";
import { packGeometry, type BakedMeshData } from "../../recipes/meshes.ts";
import { buildBrookMeshes, buildForestBrook } from "./brook.ts";
import {
  DESIGN,
  FOREST_MATERIAL_NAMES,
  resolveWood,
  type ForestGeometryArgs,
  type ForestGeometryResult,
  type ForestHexSpots,
  type ForestMaterialKey,
  type ForestPineRoot,
} from "./config.ts";
import { buildForestFrame, somewhere, type LocalHex } from "./layout.ts";
import { populateForestFeatures } from "./features.ts";
import { buildForestTerrain, createForestStoneMask, planGreatPines, validateSectorGround } from "./terrain.ts";
import { populateForestUndergrowth } from "./undergrowth.ts";

/**
 * Bake recipe for the six-hex forest sector's static geometry (ADR 31): terrain, cascading brook ribbons,
 * conifers, saplings, fallen giant, boulders, crags, undergrowth, inner moss cushions, and atmospheric spots.
 */

/** Pure forest geometry builder wrapped as an ADR 31 bake recipe (`arena.forest-geometry`). */
export const forestGeometry = defineRecipe("arena.forest-geometry", (args?: ForestGeometryArgs): ForestGeometryResult => {
  if (!args) throw new Error("arena.forest-geometry: arguments are required");
  const O = resolveWood(args.biome);
  const seed = args.seed;
  const r = rng(seed * 71 + 5);
  const N = makeNoise(seed);

  const layout = buildForestFrame(args);
  const brook = buildForestBrook(O, N);
  const things = collectSectorPlots<ForestMaterialKey>({
    hexes: layout.hexes.map((h) => ({ key: h.key, centre: h.c })),
    size: DESIGN,
    clear: layout.clear,
  });
  const plan = planGreatPines(O, layout, brook, things, r);
  const terrain = buildForestTerrain(O, N, layout, brook, plan);
  const { height, standing, paint } = terrain;

  const meshes: BakedMeshData<ForestMaterialKey>[] = [];

  // ---------- landmark and middle terrain meshes ----------
  for (const h of [...layout.wood, ...layout.edge]) {
    const lattice = hexLattice(DESIGN, O.cells[h.role as "landmark" | "middle"]);
    const n = lattice.count;
    const position = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const x = h.c[0] + (lattice.x[i] as number);
      const z = h.c[1] + (lattice.z[i] as number);
      position.set([x, height(x, z), z], i * 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
    geometry.setIndex(new THREE.BufferAttribute(lattice.triangles, 1));
    geometry.computeVertexNormals();
    const normal = geometry.attributes.normal as THREE.BufferAttribute;
    const e = 0.06;
    for (let i = 0; i < n; i++) {
      if ((lattice.inset[i] as number) > 1e-4) continue;
      const x = position[i * 3] as number;
      const z = position[i * 3 + 2] as number;
      const nx = height(x - e, z) - height(x + e, z);
      const nz = height(x, z - e) - height(x, z + e);
      const len = Math.hypot(nx, 2 * e, nz);
      normal.setXYZ(i, nx / len, (2 * e) / len, nz / len);
    }
    paintGeometry(geometry, paint, lattice.inset);
    meshes.push({
      hex: h.key,
      layer: "ground",
      group: null,
      slot: null,
      material: "floor",
      name: `forest-land ${h.key}`,
      castShadow: h.role === "landmark",
      receiveShadow: true,
      renderOrder: 0,
      ...packGeometry(geometry),
    });
  }

  // ---------- inner moss cushions (exact RNG order before features/undergrowth) ----------
  const [creepSoil, creepMoss] = O.inner.creep;
  const cushions: [number, number, number][] = [];
  for (let tries = 0; cushions.length < O.inner.cushions && tries < 400; tries++) {
    const a = r() * 6.28;
    const d = DESIGN * 0.8 * Math.sqrt(r());
    const at = layout.toWorld(layout.inner.c[0] + Math.cos(a) * d, layout.inner.c[1] + Math.sin(a) * d);
    const axis: 0 | 1 = r() < 0.5 ? 0 : 1;
    const origin = args.paving?.origin?.[axis] ?? 0;
    const tile = args.paving?.tile ?? 1.2;
    at[axis] = origin + Math.round((at[axis] - origin) / tile) * tile;
    const [x, z] = layout.toLocal(at[0], at[1]);
    const inFrom = layout.away(layout.STONE, x, z);
    if (layout.hexAt(x, z) === layout.inner && inFrom > creepSoil && inFrom < creepMoss - 1.5 && layout.away(layout.FOREIGN, x, z) > 2 && things.room(x, z) > 0.4) {
      cushions.push([x, z, range(r, 0.26, 0.5)]);
    }
  }
  const { stoneAt } = createForestStoneMask(layout, O, N, cushions);

  // ---------- brook water ribbons ----------
  buildBrookMeshes(brook, layout, meshes);

  // ---------- features and undergrowth ----------
  const features = populateForestFeatures({ options: O, seed, r, N, layout, brook, plan, terrain, things });
  populateForestUndergrowth({ options: O, seed, r, layout, brook, plan, terrain, features, things, stoneAt });

  for (const bin of things.merge((key) => FOREST_MATERIAL_NAMES[key])) {
    meshes.push({
      hex: bin.hex,
      layer: bin.layer,
      group: bin.group,
      slot: bin.slot,
      material: bin.material,
      name: `${bin.group} ${FOREST_MATERIAL_NAMES[bin.material]}`,
      castShadow: bin.shadow,
      receiveShadow: true,
      renderOrder: 0,
      ...packGeometry(bin.geometry),
    });
  }

  // ---------- atmospheric shaft and firefly spots (exact RNG order) ----------
  const spotsIn = (h: LocalHex, n: number, low: number, high: number, ok: (x: number, z: number) => boolean = () => true): [number, number, number][] => {
    const out: [number, number, number][] = [];
    for (let tries = 0; out.length < n && tries < n * 30; tries++) {
      const [x, z] = somewhere(h, r);
      if (hexInset(x - h.c[0], z - h.c[1], DESIGN) > 0.9 && layout.away(layout.FOREIGN, x, z) > 1.2 && ok(x, z)) {
        out.push([x, Math.max(standing(x, z), 0) + range(r, low, high), z]);
      }
    }
    return out;
  };

  const shafts: ForestHexSpots[] = [];
  const fireflies: ForestHexSpots[] = [];
  for (const h of layout.hexes) {
    const Q = (O as Record<string, unknown>)[h.role] as { readonly shafts?: number; readonly fireflies?: number; readonly emptySpots?: number };
    if (Q.shafts) {
      shafts.push({
        hex: h.key,
        spots: spotsIn(h, Q.shafts, -0.3, -0.3, (x, z) => layout.depth(x, z) > 3 && layout.away(layout.RIM, x, z) > 5.5 && layout.away(layout.FOREIGN, x, z) > 6.5),
      });
    }
    if (Q.fireflies) {
      fireflies.push({ hex: h.key, spots: spotsIn(h, Q.fireflies, 0.25, 1.5) });
    }
    if (Q.emptySpots) spotsIn(h, Q.emptySpots, 0.3, 1.9);
  }

  validateSectorGround(layout, terrain);

  const pineRoots: ForestPineRoot[] = plan.pines.map((p) => ({ x: p.x, z: p.z, girth: p.girth }));

  return { meshes, pineRoots, cushions, shafts, fireflies };
});
