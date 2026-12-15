import * as THREE from "three";
import { defineRecipe } from "../../../../../../../assets/recipe.ts";
import { paintGeometry } from "../../../../../../../stage/kit/land/recipes/land.ts";
import { hexLattice } from "../../../../../../../stage/kit/land/recipes/lattice.ts";
import { lerp, makeNoise } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import { waterGeometry } from "../../../../../../../stage/kit/land/recipes/water.ts";
import { range, rng } from "../../../../../../../stage/kit/rng.ts";
import { sectorFrame, type FrameHex } from "../../../../../board/recipes/sector-frame.ts";
import { collectSectorPlots } from "../../../../../board/recipes/sector-plots.ts";
import { CLEAR, hexInset } from "../../../../../board/recipes/slots.ts";
import { packGeometry, type BakedMeshData } from "../../recipes/meshes.ts";
import { auditJungleBins } from "./audit.ts";
import {
  JUNGLE_MATERIAL_NAMES,
  resolveMaw,
  type JungleBreathData,
  type JungleGeometryArgs,
  type JungleGeometryResult,
  type JungleHeavePoint,
  type JungleHexSpots,
  type JungleMaterialKey,
} from "./config.ts";
import type { JungleLie } from "./land-types.ts";
import { makeJungleLand } from "./land.ts";
import { buildLianasAndFlowers } from "./lianas.ts";
import { buildMidstorey } from "./midstorey.ts";
import { createJungleStoneMask, makeJunglePainters } from "./paint.ts";
import { isOnArenaBoard, makeJunglePlacement, placeBouldersAndCreekRocks } from "./placement.ts";
import { buildGreatTreesAndRoots, makeBarkTools, planJungleTrees } from "./trees.ts";
import { populateUndergrowth } from "./undergrowth.ts";

/**
 * Bake recipe for the six-hex broadleaf jungle sector's static geometry (ADR 31).
 */

/** Pure jungle geometry builder wrapped as an ADR 31 bake recipe (`arena.jungle-geometry`). */
export const jungleGeometry = defineRecipe("arena.jungle-geometry", (args?: JungleGeometryArgs): JungleGeometryResult => {
  if (!args) throw new Error("arena.jungle-geometry: arguments are required");
  const O = resolveMaw(args.biome);
  const seed = args.seed;
  const r = rng(seed * 83 + 11);
  const N = makeNoise(seed);
  const F = sectorFrame({ axis: args.axis, size: args.size, hexes: args.hexes });
  const { S, k, away, hexAt, world } = F;
  const { RIM, FOREIGN, STONE } = F.edges;
  const clear = CLEAR / k;
  const land = makeJungleLand(F, O as JungleLie, seed, clear);
  const height = land.height;
  const jungle = F.role("landmark");
  const edge = F.role("middle");
  const inner = F.role("inner")[0] as FrameHex;

  const things = collectSectorPlots<JungleMaterialKey>({
    hexes: F.hexes.map((h) => ({ key: h.key, centre: h.c })),
    size: S,
    clear,
  });

  const { trees, alongRim } = planJungleTrees(O, F, land, things, seed, r);
  const heave: JungleHeavePoint[] = trees.map((t) => ({ x: t.x, z: t.z, girth: t.girth }));
  land.setHeave(heave);
  for (const w of land.check()) console.warn(`jungle: ${w}`);

  const painters = makeJunglePainters({ O, N, F, land });
  const meshes: BakedMeshData<JungleMaterialKey>[] = [];

  // ---------- terrain ----------
  for (const h of [...jungle, ...edge]) {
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
    paintGeometry(geometry, painters.paint, lattice.inset);
    meshes.push({
      hex: h.key,
      layer: "ground",
      group: null,
      slot: null,
      material: "floor",
      name: `jungle-land ${h.key}`,
      castShadow: h.role === "landmark",
      receiveShadow: true,
      renderOrder: 0,
      ...packGeometry(geometry),
    });
  }

  // ---------- inner moss cushions (exact RNG order) ----------
  const [creepSoil, creepMoss] = O.inner.creep;
  const cushions: [number, number, number][] = [];
  for (let tries = 0; cushions.length < O.inner.cushions && tries < 400; tries++) {
    const a = r() * 6.28;
    const d = S * 0.8 * Math.sqrt(r());
    const at = F.toWorld(inner.c[0] + Math.cos(a) * d, inner.c[1] + Math.sin(a) * d);
    const axis: 0 | 1 = r() < 0.5 ? 0 : 1;
    const origin = args.paving?.origin?.[axis] ?? 0;
    const tile = args.paving?.tile ?? 1.2;
    at[axis] = origin + Math.round((at[axis] - origin) / tile) * tile;
    const [x, z] = F.toLocal(at[0], at[1]);
    const inFrom = away(STONE, x, z);
    if (hexAt(x, z) === inner && inFrom > creepSoil && inFrom < creepMoss - 1.5 && away(FOREIGN, x, z) > 2 && things.room(x, z) > 0.4) {
      cushions.push([x, z, range(r, 0.24, 0.46)]);
    }
  }
  const { stoneAt } = createJungleStoneMask(F, O, N, cushions);

  // ---------- creek ribbons & middle puddles ----------
  {
    const creek = land.creek;
    const ACROSS = [-1, -0.6, 0, 0.6, 1];
    const runs: [FrameHex, number, number][] = [];
    for (let i = 0; i <= creek.count; i++) {
      if ((creek.wide[i] as number) < 0.02) continue;
      const h = hexAt(creek.x[i] as number, creek.z[i] as number) as FrameHex;
      const run = runs[runs.length - 1];
      if (run && run[0] === h) run[2] = i;
      else runs.push([h, run ? i - 1 : i, i]);
    }
    for (const [h, first, last] of runs) {
      const W = { position: [] as number[], depth: [] as number[], flow: [] as number[], froth: [] as number[], index: [] as number[] };
      for (let i = first; i <= last; i++) {
        const a = Math.max(0, i - 1);
        const b = Math.min(creek.count, i + 1);
        const tx = (creek.x[b] as number) - (creek.x[a] as number);
        const tz = (creek.z[b] as number) - (creek.z[a] as number);
        const len = Math.hypot(tx, tz);
        const half = (creek.wide[i] as number) / 2 + 0.14;
        const dx = tx / len;
        const dz = tz / len;
        for (const side of ACROSS) {
          W.position.push((creek.x[i] as number) - dz * half * side, creek.surf[i] as number, (creek.z[i] as number) + dx * half * side);
          W.depth.push(lerp((creek.deep[i] as number) + 0.02, -0.03, side * side));
          W.flow.push(dx * (creek.speed[i] as number), dz * (creek.speed[i] as number));
          W.froth.push(creek.froth[i] as number);
        }
        if (i > first) {
          const q = (i - first - 1) * 5;
          for (let s = 0; s < 4; s++) W.index.push(q + s, q + s + 1, q + s + 5, q + s + 1, q + s + 6, q + s + 5);
        }
      }
      const geometry = waterGeometry(W);
      meshes.push({
        hex: h.key,
        layer: "ground",
        group: null,
        slot: null,
        material: "water",
        name: `jungle-creek ${h.key}`,
        castShadow: false,
        receiveShadow: true,
        renderOrder: 1,
        ...packGeometry(geometry),
      });
    }
    for (const h of edge) {
      const W = { position: [] as number[], depth: [] as number[], flow: [] as number[], froth: [] as number[], index: [] as number[] };
      const RINGS = [0.35, 0.6, 0.8, 0.95, 1.12];
      const AROUND = 20;
      for (const p of land.puddles) {
        if (hexAt(p.x, p.z) !== h) continue;
        const base = W.depth.length;
        W.position.push(p.x, p.level, p.z);
        W.depth.push((p.level - height(p.x, p.z)) * 7);
        W.flow.push(0, 0);
        W.froth.push(0);
        RINGS.forEach((f, j) => {
          for (let q = 0; q < AROUND; q++) {
            const a = (q / AROUND) * 6.2832;
            const x = p.x + Math.cos(a) * p.radius * 1.3 * f;
            const z = p.z + Math.sin(a) * p.radius * 1.3 * f;
            W.position.push(x, p.level, z);
            W.depth.push((p.level - height(x, z)) * 7);
            W.flow.push(0, 0);
            W.froth.push(0);
            const here = base + 1 + j * AROUND + q;
            const next = base + 1 + j * AROUND + ((q + 1) % AROUND);
            if (j === 0) W.index.push(base, next, here);
            else W.index.push(here - AROUND, next - AROUND, here, next - AROUND, next, here);
          }
        });
      }
      if (!W.index.length) continue;
      const geometry = waterGeometry(W);
      meshes.push({
        hex: h.key,
        layer: "ground",
        group: null,
        slot: null,
        material: "still",
        name: `jungle-puddles ${h.key}`,
        castShadow: false,
        receiveShadow: true,
        renderOrder: 1,
        ...packGeometry(geometry),
      });
    }
  }

  // ---------- rocks, great trees, lianas, midstorey, undergrowth ----------
  const place = makeJunglePlacement(O, F, land, things, painters, r, clear, args.size);
  placeBouldersAndCreekRocks(O, F, land, things, place, r);

  const barkTools = makeBarkTools(O, N, F, things, place);
  buildGreatTreesAndRoots(F, land, things, args.tiles, place, barkTools, trees, r);

  const lianas = buildLianasAndFlowers(O, F, land, things, args.tiles, painters, place, trees, seed, r);
  const pools = buildMidstorey(O, F, land, things, args.tiles, painters, place, barkTools, lianas, jungle, trees, alongRim, seed, r);
  populateUndergrowth(O, N, F, land, things, args.tiles, painters, place, pools, trees, jungle, edge, inner, stoneAt, r);

  const bins = things.merge((key) => JUNGLE_MATERIAL_NAMES[key]);
  auditJungleBins(F, bins, place);
  pools.dispose();
  place.disposeQuarry();

  for (const bin of bins) {
    meshes.push({
      hex: bin.hex,
      layer: bin.layer,
      group: bin.group,
      slot: bin.slot,
      material: bin.material,
      name: `${bin.group} ${JUNGLE_MATERIAL_NAMES[bin.material]}`,
      castShadow: bin.shadow,
      receiveShadow: true,
      renderOrder: 0,
      ...packGeometry(bin.geometry),
    });
  }
  for (const throatMesh of lianas.throatMeshes) meshes.push(throatMesh);

  // ---------- atmospheric anchor spots & mist drift check (exact RNG order) ----------
  const M = O.mist;
  const creek = land.creek;
  const spotsIn = (h: FrameHex, n: number, low: number, high: number, ok: (x: number, z: number) => boolean = () => true): [number, number, number][] => {
    const out: [number, number, number][] = [];
    for (let tries = 0; out.length < n && tries < n * 30; tries++) {
      const [x, z] = place.somewhere(h);
      if (hexInset(x - h.c[0], z - h.c[1], S) > 0.9 && away(FOREIGN, x, z) > 1.2 && ok(x, z)) {
        out.push([x, Math.max(land.standing(x, z), 0) + range(r, low, high), z]);
      }
    }
    return out;
  };

  const breaths: JungleBreathData[] = [];
  for (let i = 6, last = -1e9; i <= creek.count; i++) {
    if ((i - last) * creek.stride >= M.every && (creek.wide[i] as number) > 0.3) {
      last = i;
      const x = creek.x[i] as number;
      const z = creek.z[i] as number;
      breaths.push({ hex: hexAt(x, z)?.key ?? null, kind: "creek", x, y: (creek.surf[i] as number) + 0.3, z, wide: 0.6 + (creek.wide[i] as number) * 0.5 });
    }
  }
  breaths.push({ hex: hexAt(creek.pool.x, creek.pool.z)?.key ?? null, kind: "creek", x: creek.pool.x, y: creek.pool.level + 0.35, z: creek.pool.z, wide: 1.2 });
  for (const h of jungle) {
    for (const [x, y, z] of spotsIn(h, M.haze.spots, M.haze.lift[0], M.haze.lift[1], (px, pz) => land.depth(px, pz) > 4.6 && away(FOREIGN, px, pz) > 7)) {
      breaths.push({ hex: h.key, kind: "haze", x, y, z, wide: 1.8 });
    }
  }

  const shafts: JungleHexSpots[] = [];
  const fireflies: JungleHexSpots[] = [];
  for (const h of F.hexes) {
    const Q = (O as Record<string, unknown>)[h.role] as { readonly shafts?: number; readonly fireflies?: number; readonly emptySpots?: number };
    if (Q.shafts) {
      shafts.push({
        hex: h.key,
        spots: spotsIn(h, Q.shafts, -0.3, -0.3, (x, z) => land.depth(x, z) > 2.6 && away(RIM, x, z) > 4.5 && away(FOREIGN, x, z) > 6),
      });
    }
    if (Q.fireflies) {
      fireflies.push({ hex: h.key, spots: spotsIn(h, Q.fireflies, 0.25, 1.8) });
    }
    if (Q.emptySpots) spotsIn(h, Q.emptySpots, 0.3, 2.4);
  }

  {
    const [wx, wz] = [O.wind[0], O.wind[2]];
    let strays = 0;
    for (const b of breaths) {
      const Q = M[b.kind];
      const atW = world(b.x, b.y, b.z);
      const spreadX = b.wide * k;
      const bend = b.kind === "creek" ? 0.25 : 0.4;
      const half = Q.size[1] * k * 0.35 + spreadX;
      for (let t = 0.1; t <= 0.7501; t += 0.1) {
        const age = t * Q.life;
        const x = atW[0] + wx * bend * age * (0.35 + 0.65 * t);
        const z = atW[2] + wz * bend * age * (0.35 + 0.65 * t);
        for (const [ox, oz] of [[half, 0], [-half, 0], [0, half], [0, -half]] as const) {
          const [lx, lz] = F.toLocal(x + ox, z + oz);
          if (!hexAt(lx, lz) && isOnArenaBoard(x + ox, z + oz, args.size)) strays++;
        }
      }
    }
    if (strays) console.warn(`jungle: mist drifts over another sector (${strays} places along its drift)`);
  }

  return {
    meshes,
    heave,
    cushions,
    throats: lianas.throats,
    breaths,
    shafts,
    fireflies,
  };
});
