import * as THREE from "three";
import { defineRecipe } from "../../../../../../../assets/recipe.ts";
import { paintGeometry, type PaintOut, type PaintPoint } from "../../../../../../../stage/kit/land/recipes/land.ts";
import { hexLattice } from "../../../../../../../stage/kit/land/recipes/lattice.ts";
import { blend, clamp01, makeNoise, smooth } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import { bakeUnderlight, type Lamp } from "../../../../../../../stage/kit/land/recipes/underlight.ts";
import { cragShape } from "../../../../../../../stage/kit/nature/recipes/crag.ts";
import { fissureShape } from "../../../../../../../stage/kit/nature/recipes/fissure.ts";
import { rockShape } from "../../../../../../../stage/kit/nature/recipes/rock.ts";
import { ventShape } from "../../../../../../../stage/kit/nature/recipes/vent.ts";
import { range, rng } from "../../../../../../../stage/kit/rng.ts";
import { stand, type PlotLayer } from "../../../../../board/recipes/plots.ts";
import { sectorFrame, type FrameHex } from "../../../../../board/recipes/sector-frame.ts";
import { collectSectorPlots } from "../../../../../board/recipes/sector-plots.ts";
import { CLEAR, hexInset } from "../../../../../board/recipes/slots.ts";
import { packGeometry } from "../../recipes/meshes.ts";
import type { CauldronConfig } from "./config.ts";
import { makeLagoonLand } from "./land.ts";
import { createBreathed, createInnerMasks, resolveCauldron, type SmallVent } from "./masks.ts";
import type {
  LagoonBreathData,
  LagoonGeometryArgs,
  LagoonGeometryResult,
  LagoonLand,
  LagoonLie,
  LagoonMaterialKey,
  LagoonMeshData,
  LagoonSample,
} from "./types.ts";
import { buildHexWaterAndFallsGeometry, SAMPLE_STRIDE } from "./water.ts";

/**
 * Bake recipe for the six-hex sulphur lagoon sector's static geometry (ADR 31): terrain, water, cascading falls,
 * baked night underlight, crags, vents, scattered stones/flakes, fissures, rule checks, and steam emission points.
 */

/** Material names matching `lagoon/index.ts`, used for merged plot mesh names. */
export const LAGOON_MATERIAL_NAMES: Readonly<Record<LagoonMaterialKey, string>> = {
  ground: "lagoon-ground",
  stone: "lagoon-rock",
  water: "lagoon-water",
  cascade: "lagoon-falls",
  cracked: "lagoon-fissure",
};

function collectUnderlightLamps(
  pool3: readonly FrameHex[],
  S: number,
  O: CauldronConfig,
  land: LagoonLand,
): Lamp[] {
  const lamps: Lamp[] = [];
  const U = O.underlight;
  const box = pool3.reduce<[number, number, number, number]>(
    (b, h) => [Math.min(b[0], h.c[0] - S), Math.max(b[1], h.c[0] + S), Math.min(b[2], h.c[1] - S), Math.max(b[3], h.c[1] + S)],
    [Infinity, -Infinity, Infinity, -Infinity],
  );
  for (let z = box[2]; z <= box[3]; z += U.every) {
    for (let x = box[0] + (Math.round((z - box[2]) / U.every) % 2) * U.every * 0.5; x <= box[1]; x += U.every) {
      const s = land.sample(x, z);
      if (s.depth > 0.04) lamps.push({ x, y: s.level + 0.03, z, power: 0.3 * U.every * U.every * (0.3 + 0.7 * (1 - Math.exp(-s.depth * 1.9))) });
    }
  }
  return lamps;
}

/** Pure lagoon geometry builder wrapped as an ADR 31 bake recipe (`arena.lagoon-geometry`). */
export const lagoonGeometry = defineRecipe("arena.lagoon-geometry", (args?: LagoonGeometryArgs): LagoonGeometryResult => {
  if (!args) throw new Error("arena.lagoon-geometry: arguments are required");
  const O = resolveCauldron(args.biome);
  const C = O.colors;
  const W = O.level;
  const STEP = O.step;
  const seed = args.seed;
  const r = rng(seed * 59 + 3);
  const N = makeNoise(seed);
  const F = sectorFrame({ axis: args.axis, size: args.size, hexes: args.hexes });
  const { S, k, away, hexAt, point } = F;
  const { RIM, FOREIGN, OPEN } = F.edges;
  const clear = CLEAR / k;
  const land = makeLagoonLand(F, O as LagoonLie, seed, clear);
  const height = land.height;

  const pool3 = F.role("landmark");
  const flats = F.role("middle");
  const inner = F.role("inner")[0] as FrameHex;
  const smallVents: SmallVent[] = O.middle.vents.map((v) => ({ ...v, p: point(v.at) }));
  const fissures = [...O.middle.fissures, ...O.inner.fissures];
  const breathed = createBreathed(smallVents, fissures);
  const { stoneAt, toCrack } = createInnerMasks(F, O, N);

  const lamps = collectUnderlightLamps(pool3, S, O, land);
  const meshes: LagoonMeshData[] = [];
  const breaths: LagoonBreathData[] = [];

  // ---- Terrain, water, and cascades ----
  let said: Float32Array | null = null;
  let at = 0;
  const f = { depth: -1, shore: -9, step: 0, tread: 0, lip: 0, riser: 0, built: 0, flow: 0, rise: 0, mouth: 0, ring: 9, boil: 0, rim: 0, spring: -1 };
  const keep = (s: LagoonSample, into: Float32Array, i: number): void => {
    into.set([s.depth, s.shore, s.step, s.tread, s.lip, s.riser, s.built, s.flow, s.rise, s.mouth, s.ring, s.boil, s.rim, s.spring], i * SAMPLE_STRIDE);
  };
  const read = (i: number): void => {
    const arr = said as Float32Array;
    const o = i * SAMPLE_STRIDE;
    f.depth = arr[o] as number; f.shore = arr[o + 1] as number; f.step = arr[o + 2] as number; f.tread = arr[o + 3] as number;
    f.lip = arr[o + 4] as number; f.riser = arr[o + 5] as number; f.built = arr[o + 6] as number; f.flow = arr[o + 7] as number;
    f.rise = arr[o + 8] as number; f.mouth = arr[o + 9] as number; f.ring = arr[o + 10] as number; f.boil = arr[o + 11] as number;
    f.rim = arr[o + 12] as number; f.spring = arr[o + 13] as number;
  };
  const paint = (out: PaintOut, { x, z }: Readonly<PaintPoint>): void => {
    const h = hexAt(x, z);
    const inPool = h?.role === "landmark";
    if (said) read(at++);
    const settled = smooth(0, 1.2, away(FOREIGN, x, z));
    const n = N.fbm(x * 0.8, z * 0.8, 3) * settled;
    const fine = N.fbm(x * 2.6 + 7, z * 2.6, 3);
    const patch = smooth(-0.3, 0.2, N.fbm(x * 0.9 - 4, z * 0.9 + 9, 3));
    const wet = inPool ? f.shore : -(1.2 + away(OPEN, x, z));
    const near = inPool ? Math.exp(-Math.abs(wet + 0.1) / 0.45) : 0;
    const depth = inPool ? Math.max(0, f.depth) : 0;
    const under = smooth(0, 0.1, depth);
    const sunk = smooth(0.12, 0.7, depth);
    const cone = inPool ? smooth(0.02, 0.25, f.rise) : 0;
    const stepped = inPool && f.step >= 1 ? 1 : 0;
    const sinter = inPool ? Math.max(stepped, smooth(0.25 * STEP, 0.9 * STEP, f.built), cone) : 0;
    blend(out.base, C.earth, C.sinter, sinter);
    for (let i = 0; i < 3; i++) out.base[i] = (out.base[i] as number) * (1 + 0.3 * n);
    if (under > 0) {
      blend(out.over, C.shelf, C.silt, sunk);
      blend(out.base, out.base, out.over, under);
    }
    const bloom = smooth(0.12, 0.4, N.fbm(x * 0.6 + 3, z * 0.6 + 11, 3)) * 0.7 * (1 - near) * settled * (inPool ? 1 : smooth(13, 3, -wet) * 0.8 + 0.12);
    const salt = Math.max(bloom, f.lip * (inPool ? 1 : 0), stepped * (1 - f.flow) * 0.4 * smooth(-0.2, 0.3, fine));
    const damp = inPool ? Math.max(smooth(-1.6, -0.2, f.shore), f.flow) * sinter : 0;
    const old = N.fbm(x * 2.2 + 13, z * 2.2, 2);
    const streak = smooth(0.15, 0.45, N.fbm(x * 0.3 + 40, z * 1.5, 3)) * Math.exp(-Math.max(0, -wet) / (inPool ? 2.4 : 5.5)) * 0.75 * (1 - near) * settled;
    const vented = inPool ? 0 : breathed(x, z);
    const skirt = smooth(0.04, 0.4, f.rise) * (1 - 0.75 * smooth(0.5, 1.4, f.rise)) * (0.55 + 0.6 * patch);
    const yellow = clamp01(Math.max(patch * (0.3 + 1.2 * near), skirt, smooth(0.12, 0.5, f.mouth) * 1.2, stepped * 0.5 * patch * (0.4 + f.riser), damp * (0.25 + 0.6 * patch), streak * 1.5 - bloom, vented * (0.5 + 0.7 * patch)) - under * 0.6);
    const ringed = f.spring >= 0 ? smooth(0.78, 1.0, f.ring) * smooth(1.75, 1.15, f.ring) : 0;
    const rust = clamp01(Math.max(f.riser * (0.18 + 0.82 * f.flow) * (0.45 + 0.8 * smooth(-0.1, 0.4, old)), damp * 0.4 * smooth(0.05, 0.5, N.fbm(x * 1.3 + 80, z * 1.3, 2)), ringed * (0.7 + 0.5 * fine)));
    blend(out.over, C.crust, C.salt, clamp01(salt * 1.3));
    blend(out.over, out.over, C.sulphur, yellow * (1 - 0.7 * f.lip));
    blend(out.over, out.over, C.rust, rust);
    if (f.spring >= 0) blend(out.over, out.over, C.sulphur, 0.85 * smooth(0.55, 0.8, f.ring) * smooth(1.08, 0.9, f.ring));
    {
      const chalk = 0.84 + 0.2 * N.fbm(x * 1.7 + 90, z * 1.7, 2) + 0.08 * fine;
      for (let i = 0; i < 3; i++) out.over[i] = (out.over[i] as number) * chalk;
    }
    out.mix = clamp01(near * (0.62 + 0.9 * fine) + cone * 1.3 + sinter * (0.6 + 0.75 * fine) + f.lip + ringed + Math.max(salt, streak) + vented * (0.6 + 0.8 * fine)) * (1 - 0.5 * under * (1 - f.lip)) * (0.35 + 0.65 * settled);
    if (f.mouth > 0.5) {
      blend(out.base, out.base, C.dark, smooth(0.5, 0.85, f.mouth));
      out.mix *= smooth(0.8, 0.5, f.mouth);
    }
  };

  const boils = land.boils;
  for (const h of [...pool3, ...flats]) {
    const inPool = h.role === "landmark";
    const lattice = hexLattice(S, O.cells[h.role as "landmark" | "middle"]);
    const n = lattice.count;
    const position = new Float32Array(n * 3);
    const pool = new Int16Array(n);
    const level = new Float32Array(n);
    said = new Float32Array(n * SAMPLE_STRIDE);
    for (let i = 0; i < n; i++) {
      const x = h.c[0] + (lattice.x[i] as number);
      const z = h.c[1] + (lattice.z[i] as number);
      const s = land.sample(x, z);
      position.set([x, s.y, z], i * 3);
      keep(s, said, i);
      pool[i] = s.pool;
      level[i] = s.level;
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
    bakeUnderlight(geometry, lamps, { wrap: O.underlight.wrap, dark: (i) => (pool[i] as number) >= 0 && (level[i] as number) > (position[i * 3 + 1] as number) });
    meshes.push({
      hex: h.key,
      layer: "ground",
      group: null,
      slot: null,
      material: "ground",
      name: `lagoon-land ${h.key}`,
      castShadow: inPool,
      receiveShadow: true,
      renderOrder: 0,
      ...packGeometry(geometry),
    });

    if (inPool) {
      const { water, falls } = buildHexWaterAndFallsGeometry({ h, lattice, position, normal, pool, level, said, boils, O, N });
      if (water) {
        meshes.push({
          hex: h.key,
          layer: "ground",
          group: null,
          slot: null,
          material: "water",
          name: `lagoon-water ${h.key}`,
          castShadow: false,
          receiveShadow: true,
          renderOrder: 1,
          ...packGeometry(water),
        });
      }
      if (falls) {
        meshes.push({
          hex: h.key,
          layer: "ground",
          group: null,
          slot: null,
          material: "cascade",
          name: `lagoon-falls ${h.key}`,
          castShadow: false,
          receiveShadow: true,
          renderOrder: 2,
          ...packGeometry(falls),
        });
      }
    }
    said = null;
  }

  // ---- Props (exact RNG draw order) ----
  const things = collectSectorPlots<LagoonMaterialKey>({
    hexes: F.hexes.map((h) => ({ key: h.key, centre: h.c })),
    size: S,
    clear,
  });
  const slope = (x: number, z: number, e = 0.2): number => Math.hypot(height(x + e, z) - height(x - e, z), height(x, z + e) - height(x, z - e)) / (2 * e);
  const lampsAt = (x: number, z: number): readonly Lamp[] => (hexAt(x, z)?.role === "landmark" ? lamps : []);
  const underlight1 = (geometry: THREE.BufferGeometry, x: number, z: number): THREE.BufferGeometry => bakeUnderlight(geometry, lampsAt(x, z), { wrap: O.underlight.wrap });

  const said2 = { depth: 0, rise: 0, spring: 9, step: 0, flow: 0 };
  const lie = (x: number, z: number) => {
    const s = land.sample(x, z);
    said2.depth = s.depth;
    said2.rise = s.rise;
    said2.spring = s.ring;
    said2.step = s.step;
    said2.flow = s.flow;
    return said2;
  };
  const may = (x: number, z: number, reach = 0, { wade = 0.06 } = {}): boolean => {
    const h = hexAt(x, z);
    if (!h || hexInset(x - h.c[0], z - h.c[1], S) < 0.05) return false;
    if (F.podRoom(x, z) < reach || away(FOREIGN, x, z) < reach + 0.12 || away(RIM, x, z) < reach + 0.35) return false;
    if (h.role !== "landmark") return things.room(x, z) >= reach + 0.03;
    const s = lie(x, z);
    return s.depth <= wade && s.rise < 0.03 && s.spring > 1.25 && slope(x, z, 0.12 + reach) < 0.55;
  };
  const stays = (what: string, x: number, z: number, reach: number): void => {
    if (things.room(x, z) < reach) console.warn(`lagoon: ${what} at ${x.toFixed(1)}, ${z.toFixed(1)} reaches ${(reach - things.room(x, z)).toFixed(2)} m into a slot's clear disc`);
    if (F.podRoom(x, z) < reach - 0.2) console.warn(`lagoon: ${what} at ${x.toFixed(1)}, ${z.toFixed(1)} stands on a pod's place`);
    if (away(FOREIGN, x, z) < reach + 0.1) console.warn(`lagoon: ${what} at ${x.toFixed(1)}, ${z.toFixed(1)} reaches over another sector's line`);
  };
  const rockPaint = (dust: { readonly wet: number; readonly top: number }) => (out: PaintOut, { x, y, z, up }: Readonly<PaintPoint>): void => {
    const n = N.fbm(x * 1.4 + y, z * 1.4 - y, 2);
    for (let i = 0; i < 3; i++) out.base[i] = (C.rock[i] as number) * (1 + 0.35 * n);
    blend(out.over, C.crust, C.sulphur, smooth(-0.1, 0.4, N.fbm(x * 0.9 + 2, z * 0.9, 2)));
    out.mix = smooth(0.34, 0.02, y - W) * (0.55 + 0.7 * n) * dust.wet + dust.top * Math.max(0, up) * smooth(0.1, 0.5, n + 0.25 * dust.top);
  };
  const flakePaint = (yellow: number) => (out: PaintOut, { x, y, z }: Readonly<PaintPoint>): void => {
    const n = N.fbm(x * 2.1 + y, z * 2.1, 2);
    blend(out.base, C.sinter, C.crust, 0.5);
    blend(out.over, C.salt, C.sulphur, clamp01(yellow + 0.35 * n));
    out.mix = 0.62 + 0.5 * n;
  };
  type QuarryKind = 1 | 2 | 3 | "flake";
  const quarry: Record<QuarryKind, THREE.BufferGeometry[]> = { 1: [], 2: [], 3: [], flake: [] };
  const QUARRY: Record<QuarryKind, number> = { 1: 8, 2: 16, 3: 10, flake: 10 };
  const quarried = (kind: QuarryKind): THREE.BufferGeometry => {
    const pile = quarry[kind];
    if (pile.length >= QUARRY[kind]) return pile[Math.floor(r() * pile.length)] as THREE.BufferGeometry;
    pile.push(
      kind === "flake"
        ? rockShape({ seed: Math.floor(r() * 1e6), detail: 1, cuts: 7 + Math.floor(r() * 4), keep: [0.5, 0.8], rough: 0.08 })
        : rockShape({ seed: Math.floor(r() * 1e6), detail: kind, cuts: 7 + Math.floor(r() * 5) }),
    );
    return pile[pile.length - 1] as THREE.BufferGeometry;
  };
  const addRock = (
    x: number,
    z: number,
    across: number,
    { layer = "minor", squat = 1, top = 0.16, reach = across * 0.6 }: { layer?: PlotLayer; squat?: number; top?: number; reach?: number } = {},
  ) => {
    const g = quarried(across > 0.5 ? 3 : across > 0.14 ? 2 : 1);
    const y = height(x, z);
    const stood = stand(g, {
      at: [x, y - across * 0.08, z],
      turn: r() * 6.28,
      lean: [range(r, -0.15, 0.15), range(r, -0.15, 0.15)],
      scale: [across * range(r, 0.8, 1.25), across * squat * range(r, 0.75, 1.15), across * range(r, 0.8, 1.25)],
    });
    return things.add(x, z, "stone", underlight1(paintGeometry(stood, rockPaint({ wet: y < W + 0.2 ? 1 : 0, top })), x, z), { layer, reach });
  };
  const addFlake = (
    x: number,
    z: number,
    across: number,
    { layer = "minor", yellow = r() < 0.4 ? 0.7 : 0.05 }: { layer?: PlotLayer; yellow?: number } = {},
  ) => {
    const stood = stand(quarried("flake"), {
      at: [x, height(x, z) - across * 0.02, z],
      turn: r() * 6.28,
      lean: [range(r, -0.2, 0.2), range(r, -0.2, 0.2)],
      scale: [across * range(r, 0.8, 1.3), across * range(r, 0.1, 0.2), across * range(r, 0.8, 1.3)],
    });
    return things.add(x, z, "ground", underlight1(paintGeometry(stood, flakePaint(yellow)), x, z), { layer, reach: across * 0.6 });
  };

  for (const c of O.crags) {
    const [x, z] = point(c.at);
    const shape = cragShape({ seed: Math.floor(r() * 1e6), radius: c.radius, height: c.height, summits: 3, crease: 0.7, ragged: 0.3 });
    stays("a crag", x, z, c.radius * 0.95);
    const y = height(x, z);
    things.add(x, z, "stone", underlight1(paintGeometry(stand(shape, { at: [x, Math.min(y, 0) - 0.03, z], turn: r() * 6.28 }), rockPaint({ wet: y < W + 0.25 ? 1 : 0.5, top: 0.2 })), x, z), { layer: "major", reach: 0 });
    shape.dispose();
    for (let i = 0; i < c.stones; i++) {
      const a = r() * 6.28;
      const d = c.radius * range(r, 0.85, 1.5);
      const sx = x + Math.cos(a) * d;
      const sz = z + Math.sin(a) * d;
      const across = c.radius * range(r, 0.14, 0.4);
      if (may(sx, sz, across * 0.6, { wade: 0.3 })) addRock(sx, sz, across, { squat: 0.9 });
    }
  }
  for (const v of smallVents) {
    const [x, z] = v.p;
    const made = ventShape({ seed: Math.floor(r() * 1e6), radius: v.radius, height: v.height, ribs: 7, mouth: 0.1, throat: 0.42 });
    const y = height(x, z);
    stays("a small vent", x, z, v.radius);
    const mouth = made.mouth;
    const top = made.top;
    things.add(x, z, "ground", underlight1(paintGeometry(stand(made.geometry, { at: [x, y, z] }), (out, p) => {
      const d = Math.hypot(p.x - x - mouth[0], p.z - z - mouth[2]) / v.radius;
      const hi = (p.y - y) / top;
      const n = N.fbm(p.x * 2.3, p.z * 2.3 + 5, 2);
      blend(out.base, C.sinter, C.dark, smooth(0.12, 0.04, d));
      blend(out.over, C.crust, C.sulphur, clamp01(Math.max(smooth(0.5, 0.15, hi) * (0.6 + 0.6 * n), smooth(0.34, 0.16, d) * 1.2)));
      out.mix = clamp01(0.8 + 0.5 * n) * smooth(0.04, 0.1, d);
    }), x, z), { layer: "major", reach: 0 });
    made.geometry.dispose();
    breaths.push({ hexKey: hexAt(x, z)?.key ?? null, kind: "plume", x: x + mouth[0], y: y + mouth[1], z: z + mouth[2], strength: v.steam });
  }

  const somewhere = (h: FrameHex): [number, number] => {
    const a = r() * 6.28;
    const d = S * 0.97 * Math.sqrt(r());
    return [h.c[0] + Math.cos(a) * d, h.c[1] + Math.sin(a) * d];
  };
  const size = (): number => range(r, 0.04, 0.2) * (r() < 0.08 ? 2.2 : 1);
  for (const h of pool3) {
    const Q = O.landmark;
    for (let made = 0, tries = 0; made < Q.stones && tries < Q.stones * 20; tries++) {
      const [x, z] = somewhere(h);
      const across = size();
      if (hexAt(x, z) !== h || !may(x, z, across * 0.6, { wade: 0.12 }) || things.room(x, z) < across * 0.6) continue;
      if (said2.step >= 1 && (said2.flow > 0.5 || r() < 0.7)) continue;
      addRock(x, z, across);
      made++;
    }
    for (let made = 0, tries = 0; made < Q.flakes && tries < Q.flakes * 20; tries++) {
      const [x, z] = somewhere(h);
      const across = range(r, 0.08, 0.3);
      if (hexAt(x, z) !== h || !may(x, z, across * 0.6, { wade: 0.01 }) || things.room(x, z) < across * 0.6) continue;
      const shore = land.sample(x, z).shore;
      if (r() > Math.exp(-Math.abs(shore + 0.5) / 0.9) + (said2.step >= 1 && said2.flow < 0.5 ? 0.5 : 0.04)) continue;
      addFlake(x, z, across);
      made++;
    }
  }
  for (const s of land.shelves) {
    const Q = O.landmark.slot;
    if (land.sample(s.x, s.z).depth > 0) continue;
    const stones = Q.stones[0] + Math.floor(r() * (Q.stones[1] - Q.stones[0] + 1));
    const flakes = Q.flakes[0] + Math.floor(r() * (Q.flakes[1] - Q.flakes[0] + 1));
    for (let i = 0; i < stones; i++) {
      const a = r() * 6.28;
      const d = range(r, 0.1, 0.7);
      const across = range(r, 0.06, 0.2) * (i === 0 && r() < 0.35 ? 1.6 : 1);
      if (may(s.x + Math.cos(a) * d, s.z + Math.sin(a) * d, 0)) addRock(s.x + Math.cos(a) * d, s.z + Math.sin(a) * d, across);
    }
    for (let i = 0; i < flakes; i++) {
      const a = r() * 6.28;
      const d = range(r, 0.1, 0.75);
      if (may(s.x + Math.cos(a) * d, s.z + Math.sin(a) * d, 0)) addFlake(s.x + Math.cos(a) * d, s.z + Math.sin(a) * d, range(r, 0.1, 0.26));
    }
  }
  for (const h of flats) {
    const Q = O.middle;
    for (let made = 0, tries = 0; made < Q.stones && tries < Q.stones * 20; tries++) {
      const [x, z] = somewhere(h);
      const across = size();
      if (hexAt(x, z) !== h || !may(x, z, across * 0.6) || r() > 0.25 + 0.75 * smooth(9, 1, away(OPEN, x, z))) continue;
      addRock(x, z, across);
      made++;
    }
    for (let made = 0, tries = 0; made < Q.flakes && tries < Q.flakes * 30; tries++) {
      const [x, z] = somewhere(h);
      const across = range(r, 0.07, 0.24);
      if (hexAt(x, z) !== h || !may(x, z, across * 0.6) || r() > 0.12 + breathed(x, z) + 0.5 * smooth(6, 0.5, away(OPEN, x, z))) continue;
      addFlake(x, z, across);
      made++;
    }
  }
  {
    const Q = O.inner;
    const lying = (x: number, z: number): boolean => stoneAt(x, z) < 0.6 || toCrack(x, z) < 0.45;
    for (let made = 0, tries = 0; made < Q.flakes && tries < 1500; tries++) {
      const [x, z] = somewhere(inner);
      const across = range(r, 0.08, 0.2);
      if (hexAt(x, z) === inner && may(x, z, across) && lying(x, z)) { addFlake(x, z, across); made++; }
    }
    for (let made = 0, tries = 0; made < Q.pebbles && tries < 2500; tries++) {
      const [x, z] = somewhere(inner);
      const across = range(r, 0.03, 0.07);
      if (hexAt(x, z) === inner && may(x, z, across) && (stoneAt(x, z) < 0.8 || toCrack(x, z) < 0.6)) { addRock(x, z, across, { top: 0.5 }); made++; }
    }
  }

  for (const bin of things.merge((key) => LAGOON_MATERIAL_NAMES[key])) {
    meshes.push({
      hex: bin.hex,
      layer: bin.layer,
      group: bin.group,
      slot: bin.slot,
      material: bin.material,
      name: `${bin.group} ${LAGOON_MATERIAL_NAMES[bin.material]}`,
      castShadow: bin.shadow,
      receiveShadow: true,
      renderOrder: 0,
      ...packGeometry(bin.geometry),
    });
  }
  for (const pile of Object.values(quarry)) for (const g of pile) g.dispose();

  // ---- Fissures ----
  for (const [role, paths] of [["middle", O.middle.fissures], ["inner", O.inner.fissures]] as const) {
    paths.forEach((path, i) => {
      const p0 = path[0] as [number, number];
      const p1 = path[1] as [number, number];
      const h = hexAt((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2) as FrameHex;
      for (const [x, z] of path) {
        if (things.room(x, z) < 0.15) console.warn(`lagoon: a fissure at ${x.toFixed(1)}, ${z.toFixed(1)} runs into a slot's clear disc`);
        if (F.podRoom(x, z) < 0.1) console.warn(`lagoon: a fissure at ${x.toFixed(1)}, ${z.toFixed(1)} runs over a pod's place`);
        if (away(FOREIGN, x, z) < 0.5) console.warn(`lagoon: a fissure at ${x.toFixed(1)}, ${z.toFixed(1)} reaches another sector's line`);
      }
      const made = fissureShape({
        path, heightAt: height, seed: seed + 40 + i + (role === "inner" ? 20 : 0),
        width: role === "inner" ? [0.012, 0.03] : [0.02, 0.055],
        stain: role === "inner" ? 0.07 : 0.16,
        colors: { crack: C.dark, lip: C.sulphur, stain: C.crust },
      });
      meshes.push({
        hex: h.key,
        layer: "minor",
        group: null,
        slot: null,
        material: "cracked",
        name: `lagoon-fissure ${h.key} ${i}`,
        castShadow: false,
        receiveShadow: true,
        renderOrder: 1,
        ...packGeometry(made.geometry),
      });
      made.points.forEach((p, j) => {
        if (j % O.steam.thread.every === 1) breaths.push({ hexKey: h.key, kind: "thread", x: p[0], y: p[1], z: p[2], strength: role === "inner" ? 0.7 : 1 });
      });
    });
  }

  // ---- Remaining steam emission points (landmark vents, springs, pool haze) ----
  for (const v of land.vents) breaths.push({ hexKey: hexAt(v.x, v.z)?.key ?? null, kind: "plume", x: v.x, y: v.y, z: v.z, strength: v.steam });
  for (const s of land.springs) breaths.push({ hexKey: hexAt(s.x, s.z)?.key ?? null, kind: "wisp", x: s.x, y: s.level, z: s.z, strength: s.radius });
  for (const [atRef, radius] of O.pool.rounds) {
    const [x, z] = point(atRef);
    breaths.push({ hexKey: hexAt(x, z)?.key ?? null, kind: "haze", x, y: W, z, strength: radius });
  }

  // ---- Rule checks (run when geometry is baked, not on every load) ----
  for (const w of land.check()) console.warn(`lagoon: ${w}`);

  return { meshes, breaths };
});
