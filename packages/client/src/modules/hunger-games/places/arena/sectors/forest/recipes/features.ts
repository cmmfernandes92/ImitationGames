import { paintGeometry, type PaintOut, type PaintPoint } from "../../../../../../../stage/kit/land/recipes/land.ts";
import { blend, clamp01, lerp, smooth, type Noise } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import { coniferShape } from "../../../../../../../stage/kit/nature/recipes/conifer.ts";
import { cragShape } from "../../../../../../../stage/kit/nature/recipes/crag.ts";
import { logShape, stumpShape } from "../../../../../../../stage/kit/nature/recipes/log.ts";
import { rockShape, type RockOptions } from "../../../../../../../stage/kit/nature/recipes/rock.ts";
import { range, type Random } from "../../../../../../../stage/kit/rng.ts";
import { stand, type PlotLayer } from "../../../../../board/recipes/plots.ts";
import type { SectorPlotCollector } from "../../../../../board/recipes/sector-plots.ts";
import { hexInset } from "../../../../../board/recipes/slots.ts";
import type { ForestBrook } from "./brook.ts";
import { DESIGN, type ForestMaterialKey, type WoodConfig } from "./config.ts";
import type { ForestFrame } from "./layout.ts";
import type { ForestPlan, ForestTerrain, PineSpec } from "./terrain.ts";

/** Boulders, crags, brook stones, great pines, saplings, fallen giant, logs, and stumps. */

export interface ForestFeatureContext {
  readonly options: WoodConfig;
  readonly seed: number;
  readonly r: Random;
  readonly N: Noise;
  readonly layout: ForestFrame;
  readonly brook: ForestBrook;
  readonly plan: ForestPlan;
  readonly terrain: ForestTerrain;
  readonly things: SectorPlotCollector<ForestMaterialKey>;
}

export interface AddRockOptions {
  layer?: PlotLayer;
  shape?: RockOptions;
  sink?: number;
}

export interface ForestFeatureTools {
  may(x: number, z: number, reach?: number, opts?: { wetGap?: number }): boolean;
  addRock(x: number, z: number, across: number, opts?: AddRockOptions): { readonly hex: string; readonly slot: number | null } | null;
}

/** Populates rocks, crags, conifers, and deadwood into `things`, returning placement helpers for undergrowth. */
export function populateForestFeatures(ctx: ForestFeatureContext): ForestFeatureTools {
  const { options: O, seed, r, N, layout, brook, plan, terrain, things } = ctx;
  const S = DESIGN;
  const C = O.colors;
  const R = O.rise;
  const G = O.giant;
  const { away, hexAt, podRoom, FOREIGN, RIM } = layout;
  const { count, falls, wide, dry, beside } = brook;
  const { giant, pines } = plan;
  const { height } = terrain;

  const may = (x: number, z: number, reach = 0, { wetGap = 0.1 } = {}): boolean => {
    const h = hexAt(x, z);
    if (!h || hexInset(x - h.c[0], z - h.c[1], S) < 0.05) return false;
    if (podRoom(x, z) < reach || away(FOREIGN, x, z) < reach + 0.12) return false;
    if (h.role === "landmark") return away(RIM, x, z) > R.sill + R.scarp[1] + 0.2 && dry(x, z, wetGap + reach * 0.5);
    return things.room(x, z) >= reach + 0.03;
  };
  const mossy = (base: readonly [number, number, number], from: (y: number, up: number) => number) =>
    (out: PaintOut, { x, y, z, up }: Readonly<PaintPoint>): void => {
      const n = N.fbm(x * 1.5 + y, z * 1.5 - y, 2);
      for (let i = 0; i < 3; i++) out.base[i] = (base[i] as number) * (1 + 0.3 * n);
      blend(out.over, C.moss, C.mossLit, clamp01(0.45 + 0.8 * N.fbm(x * 0.6 + 8, z * 0.6, 2)));
      out.mix = from(y, up) * (0.55 + 0.7 * n);
    };
  const rockPaint = mossy(C.rock, (_y, up) => smooth(0.15, 0.75, up));
  const addRock = (x: number, z: number, across: number, { layer = "minor", shape = {}, sink = 0.1 }: AddRockOptions = {}) => {
    const g = rockShape({ seed: Math.floor(r() * 1e6), detail: across > 0.45 ? 3 : 2, cuts: 6 + Math.floor(r() * 4), keep: [0.6, 0.9], ...shape });
    const stood = stand(g, {
      at: [x, height(x, z) - across * sink, z],
      turn: r() * 6.28,
      lean: [range(r, -0.15, 0.15), range(r, -0.15, 0.15)],
      scale: [across * range(r, 0.85, 1.25), across * range(r, 0.6, 0.95), across * range(r, 0.85, 1.25)],
    });
    g.dispose();
    return things.add(x, z, "stone", paintGeometry(stood, rockPaint), { layer, reach: across * 0.6 });
  };

  for (const b of O.boulders) addRock(b.at[0], b.at[1], b.size, { layer: "major", shape: { cuts: 14, keep: [0.5, 0.82], rough: 0.1 } });
  for (const c of O.crags) {
    const shape = cragShape({ seed: Math.floor(r() * 1e6), radius: c.radius, height: c.height, summits: 3, crease: 0.9, ragged: 0.26 });
    const g = stand(shape, { at: [c.at[0], height(c.at[0], c.at[1]), c.at[1]], turn: r() * 6.28 });
    shape.dispose();
    things.add(c.at[0], c.at[1], "stone", paintGeometry(g, rockPaint), { layer: "major", reach: 0 });
    for (let i = 0; i < 7; i++) {
      const a = r() * 6.28;
      const d = c.radius * range(r, 1.0, 1.7);
      const x = c.at[0] + Math.cos(a) * d;
      const z = c.at[1] + Math.sin(a) * d;
      const across = c.radius * range(r, 0.14, 0.4);
      if (may(x, z, across * 0.6)) addRock(x, z, across);
    }
  }
  for (const f of [0, 0, 0, 0, ...falls, ...falls, ...falls]) {
    const i = Math.min(count, f + Math.floor(r() * 3));
    const [x, z] = beside(i, (r() < 0.5 ? -1 : 1) * (wide[Math.max(i, 8)] as number) * range(r, 0.45, 0.9), f === 0 ? range(r, 0, 0.4) : 0);
    const across = f === 0 ? range(r, 0.4, 0.66) : range(r, 0.26, 0.52);
    if (podRoom(x, z) > across * 0.6 && things.room(x, z) > across * 0.6) addRock(x, z, across, { layer: across > 0.45 ? "major" : "minor" });
  }
  for (let i = 6; i < count; i += 2 + Math.floor(r() * 4)) {
    const [x, z] = beside(i, (r() < 0.5 ? -1 : 1) * ((wide[i] as number) / 2 + range(r, 0, 0.28)));
    if (podRoom(x, z) > 0.2 && things.room(x, z) > 0.2) addRock(x, z, range(r, 0.08, 0.24));
  }

  const barkPaint = (foot: number) => mossy(C.bark, (y) => 1.1 * smooth(1.9, 0.1, y - foot - 0.2));
  const addPine = (p: PineSpec, layer: PlotLayer = "major"): void => {
    const at: [number, number, number] = [p.x, height(p.x, p.z), p.z];
    const tree = coniferShape({ seed: p.seed, height: Math.max(p.height, 3.2), girth: p.girth, crown: p.crown, reach: p.reach, ...p.make });
    const scale = Math.min(1, p.height / 3.2);
    things.add(p.x, p.z, "bark", paintGeometry(stand(tree.trunk, { at, turn: p.turn, scale }), barkPaint(at[1])), { layer, reach: p.root });
    things.add(p.x, p.z, "needles", stand(tree.boughs, { at, turn: p.turn, scale }), { layer, reach: p.root });
    tree.trunk.dispose();
    tree.boughs.dispose();
  };
  for (const p of pines) addPine(p);
  const young = (x: number, z: number, tall: number): PineSpec => ({
    x, z, height: tall, girth: 0.05 + tall * 0.022, root: 0.3,
    crown: range(r, 0.12, 0.2), reach: 0.5 + tall * 0.19,
    seed: Math.floor(r() * 1e6), turn: r() * 6.28,
    make: { whorl: 0.27, boughs: [5, 7], hang: 0.3, ragged: 0.25 },
  });
  for (const [x, z, tall] of O.saplings) if (may(x, z, 0.3)) addPine(young(x, z, tall));
  for (const [x, z, tall] of O.middle.pines) {
    const p = young(x, z, tall);
    if (may(x, z, p.root) && away(FOREIGN, x, z) > p.reach + 0.15) addPine(p);
  }

  const deadPaint = mossy(C.bark, (_y, up) => smooth(0.2, 0.8, up));
  const clodPaint = (out: PaintOut, at: Readonly<PaintPoint>): void => {
    const n = N.fbm(at.x * 2.1, at.z * 2.1 + at.y, 2);
    for (let i = 0; i < 3; i++) {
      out.base[i] = lerp(C.humus[i] as number, C.earth[i] as number, 0.35 + 0.3 * n);
      out.over[i] = C.moss[i] as number;
    }
    out.mix = 0.5 * smooth(0.5, 0.9, at.up);
  };
  const layLog = (
    from: readonly [number, number],
    to: readonly [number, number],
    { girth, roots = 0, stubs = 5, layer = "major", lie = [height(from[0], from[1]), height(to[0], to[1])], taper = 0.55 }: {
      girth: number; roots?: number; stubs?: number; layer?: PlotLayer; lie?: readonly [number, number]; taper?: number;
    },
  ): void => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const spot = { at: [from[0], lie[0], from[1]] as [number, number, number], turn: Math.atan2(-(to[1] - from[1]), to[0] - from[0]), lean: [0, Math.atan2(lie[1] - lie[0], length)] as [number, number] };
    const shape = logShape({ seed: Math.floor(r() * 1e6), length, girth, taper, roots, stubs });
    const mid: [number, number] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    things.add(mid[0], mid[1], "deadwood", paintGeometry(stand(shape.wood, spot), deadPaint), { layer });
    if (shape.clod) things.add(mid[0], mid[1], "floor", paintGeometry(stand(shape.clod, spot), clodPaint), { layer });
    shape.wood.dispose();
    shape.clod?.dispose();
  };
  layLog(G.butt, G.top, { girth: G.girth, roots: 9, stubs: 8, lie: giant.lie, taper: 0.5 });
  if (O.middle.log) layLog(O.middle.log.from, O.middle.log.to, { girth: O.middle.log.girth, stubs: 2, layer: "minor", taper: 0.7 });
  if (O.middle.stump) {
    const [x, z] = O.middle.stump.at;
    const shape = stumpShape({ seed: seed + 31, girth: O.middle.stump.girth, height: O.middle.stump.height });
    if (may(x, z, O.middle.stump.girth * 2.3)) {
      things.add(x, z, "bark", paintGeometry(stand(shape, { at: [x, height(x, z), z], turn: r() * 6.28 }), mossy(C.bark, (_y, up) => 0.5 + 0.6 * smooth(0.2, 0.8, up))), { layer: "minor", reach: O.middle.stump.girth * 2.3 });
    }
    shape.dispose();
  }
  for (const [x, z, across] of O.middle.rocks) if (may(x, z, across * 0.6)) addRock(x, z, across, { shape: { cuts: 11, keep: [0.5, 0.85] } });

  return { may, addRock };
}
