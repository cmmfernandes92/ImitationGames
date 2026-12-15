import * as THREE from "three";
import { defineRecipe } from "../../../../../../../assets/recipe.ts";
import { paintGeometry, type PaintOut, type PaintPoint } from "../../../../../../../stage/kit/land/recipes/land.ts";
import { hexLattice } from "../../../../../../../stage/kit/land/recipes/lattice.ts";
import { blend, makeNoise, smooth } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import { cragShape } from "../../../../../../../stage/kit/nature/recipes/crag.ts";
import { rockShape, type RockOptions } from "../../../../../../../stage/kit/nature/recipes/rock.ts";
import { tuftShape } from "../../../../../../../stage/kit/nature/recipes/tuft.ts";
import { range, rng } from "../../../../../../../stage/kit/rng.ts";
import { stand, type PlotLayer } from "../../../../../board/recipes/plots.ts";
import { sectorFrame, type FrameHex } from "../../../../../board/recipes/sector-frame.ts";
import { collectSectorPlots } from "../../../../../board/recipes/sector-plots.ts";
import { CLEAR, hexInset } from "../../../../../board/recipes/slots.ts";
import { packGeometry, type BakedMeshData } from "../../recipes/meshes.ts";
import {
  MOUNTAINS_MATERIAL_NAMES,
  resolveRange,
  type MountainsGeometryArgs,
  type MountainsGeometryResult,
  type MountainsMaterialKey,
} from "./config.ts";
import { makeMountainsLand } from "./land.ts";
import { createMountainsStoneMask, createSpill } from "./masks.ts";
import type { MountainsLie } from "./types.ts";

/**
 * Bake recipe for the six-hex mountains sector's static geometry (ADR 31): faceted massif terrain, scree-foot terrain,
 * crags, boulders, scattered rocks, dry grass tufts, and heightfield rule checks.
 */

/** Pure mountains geometry builder wrapped as an ADR 31 bake recipe (`arena.mountains-geometry`). */
export const mountainsGeometry = defineRecipe("arena.mountains-geometry", (args?: MountainsGeometryArgs): MountainsGeometryResult => {
  if (!args) throw new Error("arena.mountains-geometry: arguments are required");
  const O = resolveRange(args.biome);
  const C = O.colors;
  const seed = args.seed;
  const r = rng(seed * 53 + 9);
  const N = makeNoise(seed);
  const F = sectorFrame({ axis: args.axis, size: args.size, hexes: args.hexes });
  const { S, k, away, hexAt, point } = F;
  const { RIM, FOREIGN } = F.edges;
  const clear = CLEAR / k;
  const land = makeMountainsLand(F, O as MountainsLie, seed, clear);
  const height = land.height;

  const range3 = F.role("landmark");
  const foot = F.role("middle");
  const inner = F.role("inner")[0] as FrameHex;
  const spill = createSpill(F, O, N);
  const stoneAt = createMountainsStoneMask(F, O, N);

  const meshes: BakedMeshData<MountainsMaterialKey>[] = [];

  // ---------- terrain ----------
  let said: Float32Array | null = null;
  let at = 0;
  const snowAt = (x: number, y: number, z: number, up: number, nx: number, nz: number, f: { hollow: number; gully: number; ridge: number; ledge: number }): number => {
    if (y < O.snow.least) return 0;
    const Q = O.snow;
    const sun = land.toSun;
    const run = Math.hypot(sun[0], sun[2]);
    const turned = 0.5 - (0.5 * (nx * sun[0] + nz * sun[2])) / run;
    const fine = N.fbm(x * 3.1, z * 3.1 + 5, 2);
    const patch = N.fbm(x * 0.7 + 3, z * 0.7, 2);
    const lying = smooth(
      Q.line - Q.band[0],
      Q.line + Q.band[1],
      y + Q.turned * (turned - 0.5) + Q.shadow * land.shade(x, z, y) + Q.hollow * f.hollow + Q.gully * f.gully - Q.ridge * f.ridge
        + Q.level * (up - 0.6) + 0.5 * fine + Q.patchy * N.fbm(x * 0.95 + 9, z * 0.95 - 4, 2) - Q.scoured * f.ledge * smooth(-0.25, 0.3, patch),
    );
    return lying * smooth(0.32 - 0.14 * f.gully, 0.66 - 0.14 * f.gully, up) * smooth(O.snow.least, O.snow.least + 0.6, y);
  };
  const fold = { rock: 0, scree: 0, ridge: 0, hollow: 0, ledge: 0, wall: 0, gully: 0 };
  const paint = (out: PaintOut, { x, y, z, up, nx, nz }: Readonly<PaintPoint>): void => {
    const h = hexAt(x, z);
    const inRange = h?.role === "landmark";
    const settled = smooth(0, 1.1, away(FOREIGN, x, z));
    const n = N.fbm(x * 0.8, z * 0.8, 3) * settled;
    const fine = N.fbm(x * 3.1, z * 3.1 + 5, 2);
    let f: { rock: number; scree: number; ridge: number; hollow: number; ledge: number; wall: number; gully: number } = fold;
    if (said) {
      const i = at++ * 7;
      f.rock = said[i] as number;
      f.scree = said[i + 1] as number;
      f.ridge = said[i + 2] as number;
      f.hollow = said[i + 3] as number;
      f.ledge = said[i + 4] as number;
      f.wall = said[i + 5] as number;
      f.gully = said[i + 6] as number;
    } else if (inRange) {
      f = land.massif(x, z);
    } else {
      f.rock = f.scree = f.ridge = f.hollow = f.ledge = f.wall = f.gully = 0;
    }
    const rocky = inRange ? Math.max(smooth(0.93, 0.62, up), f.rock) : 0;
    blend(out.base, C.earth, C.rock, rocky);
    if (inRange) {
      blend(out.base, out.base, C.high, rocky * smooth(3, 9, y + 2 * n));
      blend(out.base, out.base, C.scree, 0.8 * f.scree * (1 - 0.5 * f.ledge));
    }
    for (let i = 0; i < 3; i++) out.base[i] = (out.base[i] as number) * (1 + 0.3 * n + 0.2 * fine * rocky - 0.16 * f.wall);
    const snow = inRange ? snowAt(x, y, z, up, nx, nz, f) : 0;
    if (snow > 0.001) {
      out.over[0] = C.snow[0];
      out.over[1] = C.snow[1];
      out.over[2] = C.snow[2];
      out.mix = snow;
    } else {
      const lit = 1 + 0.22 * N.fbm(x * 1.3 + 40, z * 1.3, 2);
      out.over[0] = C.scree[0] * lit;
      out.over[1] = C.scree[1] * lit;
      out.over[2] = C.scree[2] * lit;
      out.mix = spill(x, z) * (0.62 + 0.5 * fine) * smooth(1.3, 0.5, y) * (1 - 0.6 * rocky);
    }
  };

  for (const h of [...range3, ...foot]) {
    const inRange = h.role === "landmark";
    const lattice = hexLattice(S, O.cells[h.role as "landmark" | "middle"]);
    const n = lattice.count;
    const position = new Float32Array(n * 3);
    said = new Float32Array(n * 7);
    for (let i = 0; i < n; i++) {
      const x = h.c[0] + (lattice.x[i] as number);
      const z = h.c[1] + (lattice.z[i] as number);
      const f = land.sample(x, z);
      position.set([x, f.y, z], i * 3);
      said.set([f.rock, f.scree, f.ridge, f.hollow, f.ledge, f.wall, f.gully], i * 7);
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
    at = 0;
    paintGeometry(geometry, paint, lattice.inset);
    said = null;
    meshes.push({
      hex: h.key,
      layer: "ground",
      group: null,
      slot: null,
      material: inRange ? "rock" : "plain",
      name: `mountains-land ${h.key}`,
      castShadow: inRange,
      receiveShadow: true,
      renderOrder: 0,
      ...packGeometry(geometry),
    });
  }

  // ---------- props (exact RNG draw order) ----------
  const things = collectSectorPlots<MountainsMaterialKey>({
    hexes: F.hexes.map((h) => ({ key: h.key, centre: h.c })),
    size: S,
    clear,
  });
  const slope = (x: number, z: number, e = 0.25): number => Math.hypot(height(x + e, z) - height(x - e, z), height(x, z + e) - height(x, z - e)) / (2 * e);

  const may = (x: number, z: number, reach = 0): boolean => {
    const h = hexAt(x, z);
    if (!h || hexInset(x - h.c[0], z - h.c[1], S) < 0.05) return false;
    if (F.podRoom(x, z) < reach || away(FOREIGN, x, z) < reach + 0.12 || away(RIM, x, z) < reach + 0.4) return false;
    return h.role === "landmark" || things.room(x, z) >= reach + 0.03;
  };
  const stays = (what: string, x: number, z: number, reach: number): void => {
    if (things.room(x, z) < reach) console.warn(`mountains: ${what} at ${x.toFixed(1)}, ${z.toFixed(1)} reaches ${(reach - things.room(x, z)).toFixed(2)} m into a slot's clear disc`);
    if (F.podRoom(x, z) < reach - 0.2) console.warn(`mountains: ${what} at ${x.toFixed(1)}, ${z.toFixed(1)} stands on a pod's place`);
    if (away(FOREIGN, x, z) < reach + 0.1) console.warn(`mountains: ${what} at ${x.toFixed(1)}, ${z.toFixed(1)} reaches over another sector's line`);
  };
  const snowy = O.snow.line - 2.2;
  const rockPaint = (pale: number) => (out: PaintOut, { x, y, z, up }: Readonly<PaintPoint>): void => {
    const n = N.fbm(x * 1.6 + y, z * 1.6 - y, 2);
    blend(out.base, C.rock, C.scree, pale);
    for (let i = 0; i < 3; i++) {
      out.base[i] = (out.base[i] as number) * (1 + 0.3 * n);
      out.over[i] = C.snow[i] as number;
    }
    out.mix = y + 2 < snowy ? 0 : 0.6 * smooth(0.55, 0.95, up) * smooth(0.1, 0.5, N.fbm(x * 0.9 + 4, z * 0.9, 2)) * smooth(snowy, snowy + 1.6, y + 2 * land.shade(x, z, y));
  };
  type QuarryKind = 1 | 2 | 3 | "block";
  const quarry: Record<QuarryKind, THREE.BufferGeometry[]> = { 1: [], 2: [], 3: [], block: [] };
  const QUARRY: Record<QuarryKind, number> = { 1: 8, 2: 18, 3: 10, block: Infinity };
  const quarried = (kind: QuarryKind, shape?: RockOptions): THREE.BufferGeometry => {
    const pile = quarry[kind];
    if (pile.length >= QUARRY[kind]) return pile[Math.floor(r() * pile.length)] as THREE.BufferGeometry;
    pile.push(rockShape({ seed: Math.floor(r() * 1e6), detail: kind === "block" ? 3 : kind, cuts: 9 + Math.floor(r() * 6), keep: [0.45, 0.8], rough: 0.1, ...shape }));
    return pile[pile.length - 1] as THREE.BufferGeometry;
  };
  const addRock = (
    x: number,
    z: number,
    across: number,
    { layer = "minor", block = null, sink = 0.07, lean = 0.2, pale = r() * 0.8, reach = across * 0.6 }: {
      layer?: PlotLayer; block?: RockOptions | null; sink?: number; lean?: number; pale?: number; reach?: number;
    } = {},
  ) => {
    const g = block ? quarried("block", block) : quarried(across > 0.45 ? 3 : across > 0.12 ? 2 : 1);
    const stood = stand(g, {
      at: [x, height(x, z) - across * (sink + 0.25 * Math.min(1, slope(x, z))), z],
      turn: r() * 6.28,
      lean: [range(r, -lean, lean), range(r, -lean, lean)],
      scale: [across * range(r, 0.8, 1.3), across * range(r, 0.6, 1.1), across * range(r, 0.8, 1.3)],
    });
    return things.add(x, z, "rock", paintGeometry(stood, rockPaint(pale)), { layer, reach });
  };
  for (const c of O.crags) {
    const [x, z] = point(c.at);
    const shape = cragShape({ seed: Math.floor(r() * 1e6), radius: c.radius, height: c.height, summits: 4, crease: 0.95, ragged: 0.34 });
    stays("a crag", x, z, c.radius * 0.95);
    things.add(x, z, "rock", paintGeometry(stand(shape, { at: [x, height(x, z) - 0.04, z], turn: r() * 6.28 }), rockPaint(0.15)), { layer: "major", reach: 0 });
    shape.dispose();
    for (let i = 0; i < c.stones; i++) {
      const a = r() * 6.28;
      const d = c.radius * range(r, 0.85, 1.6);
      const sx = x + Math.cos(a) * d;
      const sz = z + Math.sin(a) * d;
      const across = c.radius * range(r, 0.12, 0.4);
      if (may(sx, sz, across * 0.6)) addRock(sx, sz, across);
    }
  }
  for (const b of O.boulders) {
    const [x, z] = point(b.at);
    stays("a boulder", x, z, b.size * 0.6);
    addRock(x, z, b.size, { layer: "major", block: { cuts: 14, keep: [0.5, 0.82] }, sink: 0.1, lean: 0.15, pale: 0.3, reach: 0 });
    for (let i = 0; i < 4; i++) {
      const a = r() * 6.28;
      const d = b.size * range(r, 0.6, 1.2);
      const sx = x + Math.cos(a) * d;
      const sz = z + Math.sin(a) * d;
      const across = b.size * range(r, 0.1, 0.3);
      if (may(sx, sz, across * 0.6)) addRock(sx, sz, across);
    }
  }

  const somewhere = (h: FrameHex): [number, number] => {
    const a = r() * 6.28;
    const d = S * 0.97 * Math.sqrt(r());
    return [h.c[0] + Math.cos(a) * d, h.c[1] + Math.sin(a) * d];
  };
  const size = (): number => range(r, 0.05, 0.2) * (r() < 0.1 ? 2.4 : 1);
  const addTuft = (x: number, z: number, big = 1): void => {
    const shape = tuftShape({ seed: Math.floor(r() * 1e6), blades: 30 + Math.floor(r() * 16), height: range(r, 0.2, 0.42) * big, spread: range(r, 0.2, 0.38) * big, width: 0.016, root: C.root, tip: C.straw });
    things.add(x, z, "grass", stand(shape, { at: [x, height(x, z) - 0.01, z], turn: r() * 6.28 }), { reach: 0.3 * big, shadow: false });
    shape.dispose();
  };
  for (const h of range3) {
    const Q = O.landmark;
    for (let made = 0, tries = 0; made < Q.stones && tries < Q.stones * 16; tries++) {
      const [x, z] = somewhere(h);
      const across = size() * 1.3;
      if (hexAt(x, z) !== h || !may(x, z, across * 0.6) || slope(x, z, 0.2 + across) > 0.62) continue;
      const f = land.massif(x, z);
      if (r() > Math.max(spill(x, z), f.scree, 0.3 * f.ledge, f.rock < 0.5 ? 0.6 : 0.12)) continue;
      addRock(x, z, across);
      made++;
    }
    for (let made = 0, tries = 0; made < Q.tufts && tries < Q.tufts * 30; tries++) {
      const [x, z] = somewhere(h);
      if (hexAt(x, z) !== h || !may(x, z, 0.3) || height(x, z) > 1.6 || slope(x, z) > 0.5 || r() < spill(x, z) * 0.6) continue;
      addTuft(x, z);
      made++;
    }
  }
  for (const s of land.ledges) {
    const Q = O.landmark.ledge;
    const stones = Q.stones[0] + Math.floor(r() * (Q.stones[1] - Q.stones[0] + 1));
    const tufts = s.level < 2 ? Q.tufts[0] + Math.floor(r() * (Q.tufts[1] - Q.tufts[0] + 1)) : 0;
    for (let i = 0; i < stones; i++) {
      const a = r() * 6.28;
      const d = range(r, 0.1, 0.62);
      const across = range(r, 0.06, 0.2) * (i === 0 && r() < 0.4 ? 1.7 : 1);
      addRock(s.x + Math.cos(a) * d, s.z + Math.sin(a) * d, across, { sink: 0.14 });
    }
    for (let i = 0; i < tufts; i++) {
      const a = r() * 6.28;
      const d = range(r, 0.1, 0.7);
      addTuft(s.x + Math.cos(a) * d, s.z + Math.sin(a) * d, 0.8);
    }
  }
  for (const h of foot) {
    const Q = O.middle;
    for (let made = 0, tries = 0; made < Q.stones && tries < Q.stones * 16; tries++) {
      const [x, z] = somewhere(h);
      const lies = spill(x, z);
      const across = size() * (1 + 0.5 * lies);
      if (hexAt(x, z) !== h || !may(x, z, across * 0.6) || r() > 0.14 + lies) continue;
      addRock(x, z, across);
      made++;
    }
    for (let made = 0, tries = 0; made < Q.tufts && tries < Q.tufts * 30; tries++) {
      const [x, z] = somewhere(h);
      if (hexAt(x, z) !== h || !may(x, z, 0.3) || r() < 0.2 + 0.7 * spill(x, z) || r() > 0.55 + 0.9 * N.fbm(x * 0.35 + 5, z * 0.35, 2)) continue;
      addTuft(x, z);
      made++;
    }
  }
  {
    const Q = O.inner;
    const lying = (x: number, z: number): boolean => stoneAt(x, z) < 0.55;
    for (let made = 0, tries = 0; made < Q.stones && tries < 900; tries++) {
      const [x, z] = somewhere(inner);
      const across = range(r, 0.16, 0.32);
      if (hexAt(x, z) === inner && may(x, z, across) && lying(x, z)) { addRock(x, z, across); made++; }
    }
    for (let made = 0, tries = 0; made < Q.pebbles && tries < 1800; tries++) {
      const [x, z] = somewhere(inner);
      const across = range(r, 0.03, 0.07);
      if (hexAt(x, z) === inner && may(x, z, across) && stoneAt(x, z) < 0.8) { addRock(x, z, across, { sink: 0.02 }); made++; }
    }
    for (let made = 0, tries = 0; made < Q.tufts && tries < 900; tries++) {
      const [x, z] = somewhere(inner);
      if (hexAt(x, z) === inner && may(x, z, 0.24) && stoneAt(x, z) < 0.3) { addTuft(x, z, 0.7); made++; }
    }
  }

  for (const bin of things.merge((key) => MOUNTAINS_MATERIAL_NAMES[key])) {
    meshes.push({
      hex: bin.hex,
      layer: bin.layer,
      group: bin.group,
      slot: bin.slot,
      material: bin.material,
      name: `${bin.group} ${MOUNTAINS_MATERIAL_NAMES[bin.material]}`,
      castShadow: bin.shadow,
      receiveShadow: true,
      renderOrder: 0,
      ...packGeometry(bin.geometry),
    });
  }
  for (const pile of Object.values(quarry)) for (const g of pile) g.dispose();

  for (const w of land.check()) console.warn(`mountains: ${w}`);

  return { meshes };
});
