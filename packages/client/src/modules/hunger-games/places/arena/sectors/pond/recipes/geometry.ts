import * as THREE from "three";
import { defineRecipe } from "../../../../../../../assets/recipe.ts";
import { paintGeometry } from "../../../../../../../stage/kit/land/recipes/land.ts";
import { hexLattice } from "../../../../../../../stage/kit/land/recipes/lattice.ts";
import { blend, makeNoise, smooth } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import { bakeSurroundData } from "../../../../../../../stage/kit/land/recipes/still-water.ts";
import { waterGeometry } from "../../../../../../../stage/kit/land/recipes/water.ts";
import { range, rng } from "../../../../../../../stage/kit/rng.ts";
import { sectorFrame, type FrameHex } from "../../../../../board/recipes/sector-frame.ts";
import { collectSectorPlots } from "../../../../../board/recipes/sector-plots.ts";
import { CLEAR, hexInset } from "../../../../../board/recipes/slots.ts";
import { packGeometry, type BakedMeshData } from "../../recipes/meshes.ts";
import {
  POND_MATERIAL_NAMES,
  resolveMere,
  type PondFireflyHexData,
  type PondGeometryArgs,
  type PondGeometryResult,
  type PondMaterialKey,
  type PondSwimmerData,
} from "./config.ts";
import type { PondLie } from "./land-spec.ts";
import { makePondLand } from "./land.ts";
import { createPondStoneMask, K, makePondPainters } from "./paint.ts";
import { makePondPlacement } from "./placement.ts";
import { makePondPlants } from "./plants.ts";
import { makePondRocks } from "./rocks.ts";
import { scatterGroundCover } from "./scatter.ts";
import { placeTreesAndLogs } from "./trees.ts";
import { verifyPondBins } from "./verify.ts";

/**
 * Bake recipe for the six-hex woodland pond sector's static geometry and surround reflection map (ADR 31).
 */

const SURROUND_BOX: readonly [number, number, number, number] = [-21.5, -47.5, 19.5, -6.5];

function roundWater<T extends { readonly x: number; readonly z: number; readonly radius: number; readonly level: number }>(
  list: readonly T[],
  depthAt: (p: T, x: number, z: number) => number,
): THREE.BufferGeometry {
  const Wt = { position: [] as number[], depth: [] as number[], flow: [] as number[], froth: [] as number[], index: [] as number[] };
  const RINGS = [0.35, 0.6, 0.8, 0.95, 1.12];
  const AROUND = 20;
  for (const p of list) {
    const base = Wt.depth.length;
    Wt.position.push(p.x, p.level, p.z);
    Wt.depth.push(depthAt(p, p.x, p.z));
    Wt.flow.push(0, 0);
    Wt.froth.push(0);
    RINGS.forEach((ring, j) => {
      for (let q = 0; q < AROUND; q++) {
        const a = (q / AROUND) * 6.2832;
        const x = p.x + Math.cos(a) * p.radius * 1.3 * ring;
        const z = p.z + Math.sin(a) * p.radius * 1.3 * ring;
        Wt.position.push(x, p.level, z);
        Wt.depth.push(depthAt(p, x, z));
        Wt.flow.push(0, 0);
        Wt.froth.push(0);
        const here = base + 1 + j * AROUND + q;
        const next = base + 1 + j * AROUND + ((q + 1) % AROUND);
        if (j === 0) Wt.index.push(base, next, here);
        else Wt.index.push(here - AROUND, next - AROUND, here, next - AROUND, next, here);
      }
    });
  }
  const normals: number[] = [];
  for (let i = 0; i < Wt.depth.length; i++) normals.push(0, 1, 0);
  return waterGeometry({ ...Wt, normal: normals });
}

/** Pure pond geometry and surround-map builder wrapped as an ADR 31 bake recipe (`arena.pond-geometry`). */
export const pondGeometry = defineRecipe("arena.pond-geometry", (args?: PondGeometryArgs): PondGeometryResult => {
  if (!args) throw new Error("arena.pond-geometry: arguments are required");
  const O = resolveMere(args.biome);
  const C = O.colors;
  const seed = args.seed;
  const r = rng(seed * 101 + 7);
  const N = makeNoise(seed);
  const F = sectorFrame({ axis: args.axis, size: args.size, hexes: args.hexes });
  const { S, k, away, hexAt, point, world } = F;
  const { FOREIGN, STONE } = F.edges;
  const clear = CLEAR / k;
  const land = makePondLand(F, O as PondLie, seed, clear);
  const height = land.height;
  const W = land.level;
  const pond3 = F.role("landmark");
  const meadow = F.role("middle");
  const inner = F.role("inner")[0] as FrameHex;

  const things = collectSectorPlots<PondMaterialKey>({
    hexes: F.hexes.map((h) => ({ key: h.key, centre: h.c })),
    size: S,
    clear,
  });
  for (const w of land.check()) console.warn(`pond: ${w}`);

  const painters = makePondPainters(O, F, N, W);
  const surround = bakeSurroundData({ box: SURROUND_BOX, size: O.mirror.size, top: O.mirror.top });
  const meshes: BakedMeshData<PondMaterialKey>[] = [];

  // ---------- terrain, water, and puddles ----------
  for (const h of [...pond3, ...meadow]) {
    const inPond = h.role === "landmark";
    const lattice = hexLattice(S, O.cells[h.role as "landmark" | "middle"]);
    const n = lattice.count;
    const position = new Float32Array(n * 3);
    const depth = new Float32Array(n);
    const samples = new Float32Array(n * K);
    for (let i = 0; i < n; i++) {
      const x = h.c[0] + (lattice.x[i] as number);
      const z = h.c[1] + (lattice.z[i] as number);
      const s = land.sample(x, z);
      position.set([x, s.y, z], i * 3);
      painters.keep(s, samples, i);
      depth[i] = inPond ? (s.shore > -O.pool.beach[0] - 0.05 ? W - s.y : -0.05) : -1;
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
    painters.setSamples(samples);
    paintGeometry(geometry, painters.paint, lattice.inset);
    painters.setSamples(null);
    meshes.push({
      hex: h.key,
      layer: "ground",
      group: null,
      slot: null,
      material: "ground",
      name: `pond-land ${h.key}`,
      castShadow: inPond,
      receiveShadow: true,
      renderOrder: 0,
      ...packGeometry(geometry),
    });

    if (inPond) {
      const Wt = { position: [] as number[], depth: [] as number[], flow: [] as number[], froth: [] as number[], index: [] as number[] };
      const seen = new Map<number, number>();
      const tri = lattice.triangles;
      const use = (i: number): number => {
        let v = seen.get(i);
        if (v === undefined) {
          v = Wt.depth.length;
          seen.set(i, v);
          Wt.position.push(position[i * 3] as number, W, position[i * 3 + 2] as number);
          Wt.depth.push(Math.max(depth[i] as number, -0.05));
          Wt.flow.push(0, 0);
          Wt.froth.push(0);
        }
        return v;
      };
      for (let t = 0; t < tri.length; t += 3) {
        const a = tri[t] as number;
        const b = tri[t + 1] as number;
        const c = tri[t + 2] as number;
        if (Math.max(depth[a] as number, depth[b] as number, depth[c] as number) > 0) Wt.index.push(use(a), use(b), use(c));
      }
      if (Wt.index.length) {
        const normals: number[] = [];
        for (let i = 0; i < Wt.depth.length; i++) normals.push(0, 1, 0);
        const wg = waterGeometry({ ...Wt, normal: normals });
        meshes.push({
          hex: h.key,
          layer: "ground",
          group: null,
          slot: null,
          material: "water",
          name: `pond-water ${h.key}`,
          castShadow: false,
          receiveShadow: true,
          renderOrder: 1,
          ...packGeometry(wg),
        });
      }
    }
  }

  for (const h of meadow) {
    const mine = land.puddles.filter((p) => hexAt(p.x, p.z) === h);
    if (!mine.length) continue;
    const geometry = roundWater(mine, (p, x, z) => (p.level - height(x, z)) * 2.5);
    meshes.push({
      hex: h.key,
      layer: "ground",
      group: null,
      slot: null,
      material: "water",
      name: `pond-puddles ${h.key}`,
      castShadow: false,
      receiveShadow: true,
      renderOrder: 1,
      ...packGeometry(geometry),
    });
  }

  // ---------- inner moss cushions (exact RNG order before rocks/trees/plants/scatter) ----------
  const [creepSoil, creepMoss] = O.inner.creep;
  const cushions: [number, number, number][] = [];
  for (let tries = 0; cushions.length < O.inner.cushions && tries < 400; tries++) {
    const a = r() * 6.28;
    const d = S * 0.8 * Math.sqrt(r());
    const spot = F.toWorld(inner.c[0] + Math.cos(a) * d, inner.c[1] + Math.sin(a) * d);
    const axis: 0 | 1 = r() < 0.5 ? 0 : 1;
    const origin = args.paving?.origin?.[axis] ?? 0;
    const tile = args.paving?.tile ?? 1.2;
    spot[axis] = origin + Math.round((spot[axis] - origin) / tile) * tile;
    const [x, z] = F.toLocal(spot[0], spot[1]);
    const inFrom = away(STONE, x, z);
    if (hexAt(x, z) === inner && inFrom > creepSoil && inFrom < creepMoss - 1 && away(FOREIGN, x, z) > 2 && things.room(x, z) > 0.4) {
      cushions.push([x, z, range(r, 0.2, 0.4)]);
    }
  }
  const { stoneAt } = createPondStoneMask(F, O, N, cushions);

  // Inner film geometry (built now so warnings fire in original order, pushed AFTER plots so it attaches after Capitol stone)
  const filmMesh = (() => {
    const films = O.inner.films.map((q) => {
      const [x, z] = point(q.at);
      return { x, z, radius: q.radius, level: 0.004 };
    });
    for (const q of films) {
      if (hexAt(q.x, q.z) !== inner || things.room(q.x, q.z) < q.radius * 1.3 || F.podRoom(q.x, q.z) < q.radius * 1.3 || away(FOREIGN, q.x, q.z) < q.radius * 1.3 + 0.8) {
        console.warn(`pond: the film of water at ${q.x.toFixed(1)}, ${q.z.toFixed(1)} lies where it may not (a slot's clear disc, a pod's place, another sector's line)`);
      }
    }
    const geometry = roundWater(films, (q, x, z) => 0.16 * smooth(1.25, 0.45, (Math.hypot(x - q.x, z - q.z) / q.radius) * (1 + 0.35 * N.fbm(x * 1.6, z * 1.6, 2))) - 0.006);
    return {
      hex: inner.key,
      layer: "ground" as const,
      group: null,
      slot: null,
      material: "still" as const,
      name: `pond-film ${inner.key}`,
      castShadow: false,
      receiveShadow: true,
      renderOrder: 1,
      ...packGeometry(geometry),
    };
  })();

  // ---------- rocks, trees, flora, and scatter ----------
  const place = makePondPlacement({ O, F, size: args.size, clear, land, things, tiles: args.tiles, surround, r });
  const rocks = makePondRocks({ O, F, land, things, painters, place });
  const trees = placeTreesAndLogs({ O, F, N, seed, land, things, tiles: args.tiles, painters, place });
  const plants = makePondPlants({ O, F, seed, land, things, tiles: args.tiles, painters, place, trees });
  scatterGroundCover({ O, F, N, land, pond3, meadow, inner, things, painters, place, rocks, trees, plants, stoneAt });

  const bins = things.merge((key) => POND_MATERIAL_NAMES[key]);
  plants.dispose();
  rocks.dispose();

  verifyPondBins({ F, bins, place });

  for (const bin of bins) {
    meshes.push({
      hex: bin.hex,
      layer: bin.layer,
      group: bin.group,
      slot: bin.slot,
      material: bin.material,
      name: `${bin.group} ${POND_MATERIAL_NAMES[bin.material]}`,
      castShadow: bin.shadow,
      receiveShadow: true,
      renderOrder: 0,
      ...packGeometry(bin.geometry),
    });
  }

  // Trailing direct mesh: attaches to inner.ground after onBeforePlots adds pond-capitol-stone.
  meshes.push(filmMesh);

  // ---------- surround reflection map ----------
  {
    const c: [number, number, number] = [0, 0, 0];
    surround.land(land.height, (x, z, out) => {
      const s = land.sample(x, z);
      blend(c, C.far.bank, C.far.rock, s.rock);
      out[0] = c[0];
      out[1] = c[1];
      out[2] = c[2];
    }, W);
  }
  const surroundData = surround.commit();

  // ---------- fish rounds, fireflies, and mist drift check (exact RNG order) ----------
  const swimmers: PondSwimmerData[] = [];
  for (const [where, wide, count] of O.fish) {
    const [cx, cz] = point(where);
    for (let i = 0; i < count; i++) {
      let rx = wide[0] * range(r, 0.6, 1);
      let rz = wide[1] * range(r, 0.6, 1);
      let ok = false;
      let least = 9;
      for (let shrink = 0; shrink < 6 && !ok; shrink++) {
        ok = true;
        least = 9;
        for (let q = 0; q < 16; q++) {
          const a = q * 0.3927;
          const x = cx + Math.cos(a) * rx * 1.2;
          const z = cz + Math.sin(a) * rz * 1.2;
          const s = place.lie(x, z);
          least = Math.min(least, s.depth);
          if (s.depth < 0.3 || things.room(x, z) < 0.12 || s.rock > 0.05) { ok = false; break; }
        }
        if (!ok) { rx *= 0.8; rz *= 0.8; }
      }
      if (!ok) { console.warn(`pond: a fish's round at ${cx.toFixed(1)}, ${cz.toFixed(1)} does not fit in the deep there`); continue; }
      swimmers.push({
        hex: hexAt(cx, cz)?.key ?? null,
        at: [cx, W - Math.min(0.34, least * 0.55) - 0.04 * i, cz],
        radius: [rx, rz],
        size: range(r, 0.2, 0.3),
        tint: r() < 0.25 ? [1, 0.95, 0.85] : [1, range(r, 0.7, 1), range(r, 0.55, 0.9)],
      });
    }
  }

  const fireflies: PondFireflyHexData[] = [];
  for (const h of F.hexes) {
    const Q = ((O as Record<string, unknown>)[h.role] ?? {}) as { readonly fireflies?: number };
    if (!Q.fireflies) continue;
    const spots: [number, number, number][] = [];
    for (let tries = 0; spots.length < Q.fireflies && tries < Q.fireflies * 40; tries++) {
      const [x, z] = place.somewhere(h);
      if (hexInset(x - h.c[0], z - h.c[1], S) > 0.9 && away(FOREIGN, x, z) > 1.6) {
        spots.push([x, Math.max(land.standing(x, z), 0) + range(r, 0.25, 1.7), z]);
      }
    }
    fireflies.push({ hex: h.key, spots });
  }

  // Mist drift check
  {
    const M = O.mist;
    const [wx, wz] = [O.wind[0], O.wind[2]];
    const onBoardW = (x: number, z: number): boolean => {
      const [lx, lz] = F.toLocal(x, z);
      return place.onBoard(lx, lz);
    };
    let strays = 0;
    for (const c of land.rounds) {
      const atW = world(c.x, W + M.lift, c.z);
      const spreadX = c.r * 0.7 * k;
      const half = M.size[1] * k * 0.35 + spreadX;
      for (let t = 0.1; t <= 0.7501; t += 0.1) {
        const age = t * M.life;
        const x = atW[0] + wx * 0.5 * age * (0.35 + 0.65 * t);
        const z = atW[2] + wz * 0.5 * age * (0.35 + 0.65 * t);
        for (const [ox, oz] of [[half, 0], [-half, 0], [0, half], [0, -half]] as const) {
          const [lx, lz] = F.toLocal(x + ox, z + oz);
          if (!hexAt(lx, lz) && onBoardW(x + ox, z + oz)) strays++;
        }
      }
    }
    if (strays) console.warn(`pond: mist drifts over another sector (${strays} places along its drift)`);
  }

  return {
    meshes,
    cushions,
    surround: {
      data: surroundData,
      width: surround.width,
      height: surround.height,
      box: surround.box,
      top: surround.top,
    },
    swimmers,
    fireflies,
  };
});
