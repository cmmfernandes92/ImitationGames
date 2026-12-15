import * as THREE from "three";
import { defineRecipe } from "../../../../../../../assets/recipe.ts";
import { paintGeometry } from "../../../../../../../stage/kit/land/recipes/land.ts";
import { hexLattice } from "../../../../../../../stage/kit/land/recipes/lattice.ts";
import { makeNoise } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import { range, rng } from "../../../../../../../stage/kit/rng.ts";
import { sectorFrame, type FrameHex } from "../../../../../board/recipes/sector-frame.ts";
import { collectSectorPlots } from "../../../../../board/recipes/sector-plots.ts";
import { CLEAR, hexInset } from "../../../../../board/recipes/slots.ts";
import { packGeometry, type BakedMeshData } from "../../recipes/meshes.ts";
import {
  resolveRuin,
  RUINS_MATERIAL_NAMES,
  type RuinsGeometryArgs,
  type RuinsGeometryResult,
  type RuinsMaterialKey,
  type RuinsShaftHexData,
  type RuinsWormHexData,
} from "./config.ts";
import { buildFootprint, checkLaidBlocks } from "./footprint.ts";
import { populateGrowth } from "./growth.ts";
import { populateIvy } from "./ivy.ts";
import type { RuinsLie } from "./land-spec.ts";
import { makeRuinsLand } from "./land.ts";
import { createRuinsGroundPaint, createRuinsStoneMask, createRuinsStonePaint } from "./paint.ts";
import { drawStonework, placeFallenBlocks } from "./rubble.ts";
import { buildStructures } from "./structures.ts";
import { buildTerracing } from "./terracing.ts";

/**
 * Bake recipe for the six-hex ruins sector's static geometry (ADR 31): standing and fallen limestone masonry,
 * terrain, dry grass tufts, climbing ivy, creepers, inner footprint slice for Capitol stone, and air anchors.
 */

/** Pure ruins geometry builder wrapped as an ADR 31 bake recipe (`arena.ruins-geometry`). */
export const ruinsGeometry = defineRecipe("arena.ruins-geometry", (args?: RuinsGeometryArgs): RuinsGeometryResult => {
  if (!args) throw new Error("arena.ruins-geometry: arguments are required");
  const O = resolveRuin(args.biome);
  const seed = args.seed;
  const r = rng(seed * 61 + 17);
  const N = makeNoise(seed);
  const F = sectorFrame({ axis: args.axis, size: args.size, hexes: args.hexes });
  const { S, k, away, hexAt, point, world } = F;
  const { FOREIGN } = F.edges;
  const clear = CLEAR / k;
  const land = makeRuinsLand(F, O as RuinsLie, seed, clear);
  const height = land.height;
  const ruin3 = F.role("landmark");
  const way = F.role("middle");
  const inner = F.role("inner")[0] as FrameHex;

  const things = collectSectorPlots<RuinsMaterialKey>({
    hexes: F.hexes.map((h) => ({ key: h.key, centre: h.c })),
    size: S,
    clear,
  });
  const rseed = (): number => Math.floor(r() * 1e6);
  const somewhere = (h: FrameHex): [number, number] => {
    const a = r() * 6.28;
    const d = S * 0.97 * Math.sqrt(r());
    return [h.c[0] + Math.cos(a) * d, h.c[1] + Math.sin(a) * d];
  };
  for (const w of land.check()) console.warn(`ruins: ${w}`);

  // ---------- stonework, footprint, fallen blocks, and validation ----------
  const store = buildStructures({ O, frame: F, land, rseed });
  buildTerracing({ O, frame: F, land, N, things, store, r, rseed });
  const footprint = buildFootprint({ frame: F, land, things, store });
  const loose = placeFallenBlocks({ O, frame: F, land, things, store, footprint, r, rseed });
  checkLaidBlocks({ frame: F, land, store, shelves: footprint.shelves, clear });

  const stonePaint = createRuinsStonePaint({ O, land, N, store, r });
  const groundPaint = createRuinsGroundPaint({ O, frame: F, N, dustAt: footprint.dustAt, isFlagged: footprint.isFlagged });

  const meshes: BakedMeshData<RuinsMaterialKey>[] = [];

  // ---------- standing stonework meshes (before ground meshes and plot groups) ----------
  drawStonework({ frame: F, store, loose, stonePaint, seed, meshes, things, rseed });

  // ---------- landmark & middle terrain meshes ----------
  for (const h of [...ruin3, ...way]) {
    const lattice = hexLattice(S, O.cells[h.role as "landmark" | "middle"]);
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
    paintGeometry(geometry, groundPaint, lattice.inset);
    meshes.push({
      hex: h.key,
      layer: "ground",
      group: null,
      slot: null,
      material: "ground",
      name: `ruins-land ${h.key}`,
      castShadow: h.role === "landmark",
      receiveShadow: true,
      renderOrder: 0,
      ...packGeometry(geometry),
    });
  }

  const stoneAt = createRuinsStoneMask(F, O, N);

  // ---------- growth & ivy ----------
  populateGrowth({ O, frame: F, land, N, things, store, footprint, loose, stonePaint, ruin3, way, inner, stoneAt, r, rseed, somewhere });
  populateIvy({ O, frame: F, land, N, things, store, footprint, ivyTiles: args.ivyTiles, clear, rseed });

  for (const bin of things.merge((key) => RUINS_MATERIAL_NAMES[key])) {
    meshes.push({
      hex: bin.hex,
      layer: bin.layer,
      group: bin.group,
      slot: bin.slot,
      material: bin.material,
      name: `${bin.group} ${RUINS_MATERIAL_NAMES[bin.material]}`,
      castShadow: bin.shadow,
      receiveShadow: true,
      renderOrder: 0,
      ...packGeometry(bin.geometry),
    });
  }

  // ---------- atmospheric anchor spots & haze drift check (exact RNG order) ----------
  const A = O.air;
  const spotsIn = (h: FrameHex, n: number, low: number, high: number): [number, number, number][] => {
    const out: [number, number, number][] = [];
    for (let tries = 0; out.length < n && tries < n * 30; tries++) {
      const [x, z] = somewhere(h);
      if (hexInset(x - h.c[0], z - h.c[1], S) > 0.9 && away(FOREIGN, x, z) > 2.2) out.push(world(x, height(x, z) + range(r, low, high), z));
    }
    return out;
  };

  const shafts: RuinsShaftHexData[] = [];
  const worms: RuinsWormHexData[] = [];
  for (const h of F.hexes) {
    const beams: { foot: [number, number, number]; length: number }[] = [];
    for (const s of A.shafts) {
      const [x, z] = point(s.at);
      if (hexAt(x, z) !== h) continue;
      for (let i = 0; i < s.count; i++) beams.push({ foot: [x + range(r, -s.wide, s.wide), range(r, s.y[0], s.y[1]), z], length: s.length });
    }
    if (beams.length) {
      shafts.push({
        hex: h.key,
        spots: beams.map((b) => b.foot),
        length: beams.reduce((m, b) => m + b.length, 0) / beams.length,
      });
    }
    spotsIn(h, A.emptySpots[h.role] ?? 0, 0.3, 3.2);
    const wormCount = A.worms[h.role];
    if (wormCount) {
      worms.push({ hex: h.key, spots: spotsIn(h, wormCount, 0.08, 0.5) });
    }
  }

  // Haze drift check
  {
    const [wx, wz] = [O.wind[0], O.wind[2]];
    let strays = 0;
    const spreadX = 1.5 * k;
    const half = A.haze.size[1] * k * 0.35 + spreadX;
    for (const [x, z] of A.haze.spots) {
      const atW = world(x, 1, z);
      for (let t = 0.1; t <= 0.7501; t += 0.1) {
        const age = t * A.haze.life;
        const px = atW[0] + wx * 0.5 * age * (0.35 + 0.65 * t);
        const pz = atW[2] + wz * 0.5 * age * (0.35 + 0.65 * t);
        for (const [ox, oz] of [[half, 0], [-half, 0], [0, half], [0, -half]] as const) {
          const [lx, lz] = F.toLocal(px + ox, pz + oz);
          if (!hexAt(lx, lz) && land.onBoard(lx, lz)) strays++;
        }
      }
    }
    if (strays) console.warn(`ruins: haze drifts over another sector (${strays} places along its drift)`);
  }

  const innerFootprint = footprint.sliceInner(inner.c[0], inner.c[1], S + 0.5);

  return { meshes, innerFootprint, shafts, worms };
});
