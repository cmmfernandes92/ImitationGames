import type * as THREE from "three";
import { paintGeometry, type PaintOut, type PaintPoint } from "../../../../../../stage/kit/land/recipes/land.ts";
import { blend, clamp01, smooth, type Noise, type Rgb } from "../../../../../../stage/kit/land/recipes/noise.ts";
import { sway } from "../../../../../../stage/kit/land/sway.ts";
import { frondTexture } from "../../../../../../stage/kit/nature/fern.ts";
import { fernShape } from "../../../../../../stage/kit/nature/recipes/fern.ts";
import { boughTexture } from "../../../../../../stage/kit/nature/pine.ts";
import { pineShape } from "../../../../../../stage/kit/nature/recipes/pine.ts";
import { rockShape, type RockOptions } from "../../../../../../stage/kit/nature/recipes/rock.ts";
import { leafMaterial } from "../../../../../../stage/kit/nature/strip.ts";
import { tuftMaterial } from "../../../../../../stage/kit/nature/tuft.ts";
import { tuftShape } from "../../../../../../stage/kit/nature/recipes/tuft.ts";
import { range, type Random } from "../../../../../../stage/kit/rng.ts";
import { stand, type HexPlots } from "../../../../board/recipes/plots.ts";
import { hexInset } from "../../../../board/recipes/slots.ts";
import { DESIGN, type ForestBiomeOptions } from "./recipes/config.ts";
import type { ForestTerrain } from "./terrain.ts";

/** Boulders, stones, pines, ferns, and grass tufts placed onto the single-hex forest plots. */

export interface ForestPropContext {
  readonly options: ForestBiomeOptions;
  readonly seed: number;
  readonly alphaToCoverage: boolean;
  readonly r: Random;
  readonly N: Noise;
  readonly terrain: ForestTerrain;
  readonly last: number;
  readonly plots: HexPlots;
  readonly clock: { value: number };
  readonly stone: THREE.Material;
  readonly wood: THREE.Material;
  readonly somewhere: () => [number, number];
}

export interface ForestPropMaterials {
  readonly needles: THREE.MeshStandardMaterial;
  readonly fernLeaf: THREE.MeshStandardMaterial;
  readonly grass: THREE.MeshStandardMaterial;
}

/** Populates boulders, brook stones, pines, ferns, and grass tufts into `plots` and returns foliage materials. */
export function populateForestProps(ctx: ForestPropContext): ForestPropMaterials {
  const { options: O, seed, alphaToCoverage, r, N, terrain, last, plots, clock, stone, wood, somewhere } = ctx;
  const { count, pts, falls, wide, height, bareAt, lush, dry } = terrain;
  const S = DESIGN;
  const C = O.colors;

  const mossy = (base: Rgb, from: (y: number, up: number) => number, to: number) =>
    (out: PaintOut, { x, y, z, up }: Readonly<PaintPoint>): void => {
      const n = N.fbm(x * 1.5 + y, z * 1.5 - y, 2);
      for (let i = 0; i < 3; i++) out.base[i] = (base[i] as number) * (1 + 0.3 * n);
      blend(out.over, C.moss, C.mossLit, clamp01(0.45 + 0.8 * N.fbm(x * 0.6 + 8, z * 0.6, 2)));
      out.mix = from(y, up) * (0.55 + 0.7 * n) + to;
    };

  const rockPaint = mossy(C.rock, (_y, up) => smooth(0.15, 0.75, up), 0);
  const addRock = (x: number, z: number, across: number, shape: Partial<RockOptions> = {}): void => {
    const g = rockShape({ seed: Math.floor(r() * 1e6), detail: across > 0.45 ? 3 : 2, cuts: 6 + Math.floor(r() * 4), keep: [0.6, 0.9], ...shape });
    const stood = stand(g, {
      at: [x, height(x, z) - across * 0.1, z],
      turn: r() * 6.28,
      lean: [range(r, -0.15, 0.15), range(r, -0.15, 0.15)],
      scale: [across * range(r, 0.85, 1.25), across * range(r, 0.6, 0.95), across * range(r, 0.85, 1.25)],
    });
    g.dispose();
    plots.add(x, z, stone, paintGeometry(stood, rockPaint));
  };

  for (const b of O.boulders) addRock(b.at[0], b.at[1], b.size, { cuts: 14, keep: [0.5, 0.82], rough: 0.1 });
  for (let i = 0; i < O.stones; i++) {
    const [x, z] = somewhere();
    if (dry(x, z, 0.05)) addRock(x, z, range(r, 0.07, 0.28));
  }
  for (const f of [0, 0, 0, ...falls, ...falls, ...falls]) {
    const i = Math.min(count, f + Math.floor(r() * 3));
    const a = pts[Math.max(0, i - 1)] as THREE.Vector3;
    const b = pts[Math.min(count, i + 1)] as THREE.Vector3;
    const pi = pts[i] as THREE.Vector3;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const off = (r() < 0.5 ? -1 : 1) * (wide[Math.max(i, 8)] as number) * range(r, 0.3, 0.75);
    const x = pi.x - ((b.z - a.z) / len) * off - (f === 0 ? ((b.x - a.x) / len) * range(r, 0, 0.35) : 0);
    const z = pi.z + ((b.x - a.x) / len) * off - (f === 0 ? ((b.z - a.z) / len) * range(r, 0, 0.35) : 0);
    if (hexInset(x, z, S) > 0.2) addRock(x, z, f === 0 ? range(r, 0.4, 0.62) : range(r, 0.2, 0.42));
  }
  for (let i = 6; i <= last; i += 2 + Math.floor(r() * 4)) {
    const a = pts[Math.max(0, i - 1)] as THREE.Vector3;
    const b = pts[Math.min(count, i + 1)] as THREE.Vector3;
    const pi = pts[i] as THREE.Vector3;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const off = (r() < 0.5 ? -1 : 1) * ((wide[i] as number) / 2 + range(r, 0, 0.28));
    const x = pi.x - ((b.z - a.z) / len) * off;
    const z = pi.z + ((b.x - a.x) / len) * off;
    if (hexInset(x, z, S) > 0.2) addRock(x, z, range(r, 0.08, 0.24));
  }

  const needles = sway(leafMaterial("forest-needles", boughTexture(seed), { alphaToCoverage }), clock, { reach: 0.07, pace: 0.9 });
  const barkPaint = mossy(C.bark, (y) => 1.1 * smooth(1.9, 0.1, y - 0.2), 0);
  for (const p of O.pines) {
    const [x, z] = p.at;
    const at: [number, number, number] = [x, height(x, z), z];
    const turn = r() * 6.28;
    const tree = pineShape({ seed: Math.floor(r() * 1e6), height: p.height, girth: p.girth, crown: 0.5, reach: 2.1 + p.girth * 2.2 });
    plots.add(x, z, wood, paintGeometry(stand(tree.trunk, { at, turn }), barkPaint));
    plots.add(x, z, needles, stand(tree.boughs, { at, turn }));
    tree.trunk.dispose();
    tree.boughs.dispose();
  }

  const frond = frondTexture(seed);
  const fernLeaf = sway(leafMaterial("forest-fern", frond, { alphaToCoverage }), clock, { reach: 0.03, pace: 1.5 });
  const kinds = Array.from({ length: 6 }, (_, i) => fernShape({ seed: seed + i, fronds: 8 + (i % 4), length: 0.8, width: 0.3, droop: 0.8 + 0.12 * i }));
  const sheltered = (x: number, z: number): number => Math.max(...[...O.pines, ...O.boulders].map((p) => Math.exp(-((x - p.at[0]) ** 2 + (z - p.at[1]) ** 2) / 2.2)));
  const clumps: [number, number, number][] = [];
  for (let tries = 0; clumps.length < O.clumps && tries < 800; tries++) {
    const [x, z] = somewhere();
    if (dry(x, z, 0.3) && r() < lush(x, z) * (0.25 + sheltered(x, z))) clumps.push([x, z, range(r, 0.7, 1.5)]);
  }
  if (!clumps.length && O.pines[0]) clumps.push([O.pines[0].at[0] + 1, O.pines[0].at[1] + 1, 1]);
  for (let made = 0, tries = 0; made < O.ferns && tries < O.ferns * 30; tries++) {
    const c = clumps[Math.floor(r() * clumps.length)] as [number, number, number];
    const a = r() * 6.28;
    const d = Math.abs(range(r, -1, 1) + range(r, -1, 1)) * 0.75;
    const x = c[0] + Math.cos(a) * d;
    const z = c[1] + Math.sin(a) * d;
    if (!dry(x, z) || bareAt(x, z) > 0.75) continue;
    plots.add(x, z, fernLeaf, stand(kinds[made % kinds.length] as THREE.BufferGeometry, { at: [x, height(x, z) - 0.02, z], turn: r() * 6.28, scale: c[2] * range(r, 0.45, 1.1) * (1 - 0.3 * d) }));
    made++;
  }
  for (const g of kinds) g.dispose();

  const grass = sway(tuftMaterial("forest-tuft"), clock, { reach: 0.025, pace: 1.8 });
  for (let made = 0, tries = 0; made < O.tufts && tries < O.tufts * 20; tries++) {
    const [x, z] = somewhere();
    if (!dry(x, z, 0.1) || r() > 0.15 + lush(x, z)) continue;
    const shape = tuftShape({ seed: Math.floor(r() * 1e6), blades: 10 + Math.floor(r() * 10), height: range(r, 0.08, 0.24), spread: range(r, 0.06, 0.14), width: 0.012, root: C.grassRoot, tip: C.grassTip });
    plots.add(x, z, grass, stand(shape, { at: [x, height(x, z) - 0.01, z], turn: r() * 6.28 }), { shadow: false });
    shape.dispose();
    made++;
  }

  return { needles, fernLeaf, grass };
}
