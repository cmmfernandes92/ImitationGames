import type * as THREE from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { paintGeometry } from "../../../../../../../stage/kit/land/recipes/land.ts";
import { rockShape } from "../../../../../../../stage/kit/nature/recipes/rock.ts";
import { range } from "../../../../../../../stage/kit/rng.ts";
import { stand, type PlotLayer } from "../../../../../board/recipes/plots.ts";
import type { SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { SectorPlotCollector } from "../../../../../board/recipes/sector-plots.ts";
import type { MereConfig, PondMaterialKey } from "./config.ts";
import type { PondLand } from "./land-spec.ts";
import type { PondPainters } from "./paint.ts";
import type { PondPlacement } from "./placement.ts";

/**
 * Builds the rock quarry pool, places shoreline boulders and rocky-slot collars, and exposes rock/cushion stamps for scatter.
 */

/** Optional overrides when stamping an individual rock from the quarry. */
export interface AddRockOptions {
  readonly layer?: PlotLayer;
  readonly sink?: number;
  readonly squat?: number;
  readonly y?: number;
  readonly reach?: number;
}

/** Inputs for initializing the rock quarry and placing shoreline boulders. */
export interface PondRocksInputs {
  readonly O: MereConfig;
  readonly F: SectorFrame;
  readonly land: PondLand;
  readonly things: SectorPlotCollector<PondMaterialKey>;
  readonly painters: PondPainters;
  readonly place: PondPlacement;
}

/** Handles for adding rocks/moss cushions during scatter and disposing quarry prototypes. */
export interface PondRocks {
  addRock(x: number, z: number, across: number, opts?: AddRockOptions): ReturnType<SectorPlotCollector<PondMaterialKey>["add"]>;
  addCushion(x: number, z: number, across: number): ReturnType<SectorPlotCollector<PondMaterialKey>["add"]>;
  dispose(): void;
}

/** Places shoreline boulders and rock-slot skirts, returning rock/cushion placers backed by a shared quarry. */
export function makePondRocks({ O, F, land, things, painters, place }: PondRocksInputs): PondRocks {
  const C = O.colors;
  const { point } = F;
  const height = land.height;
  const W = land.level;
  const { rockPaint, cushionPaint } = painters;
  const { r, rseed, clear, may, stays, hides, offView, mirrored } = place;

  const worn = (detail: number, cuts: number): THREE.BufferGeometry => {
    const g = rockShape({ seed: rseed(), detail, cuts, keep: [0.7, 0.95], rough: 0.2 });
    g.deleteAttribute("normal");
    const round = mergeVertices(g, 1e-4);
    round.computeVertexNormals();
    g.dispose();
    return round;
  };
  const quarry: Record<1 | 2 | 3, THREE.BufferGeometry[]> = { 1: [], 2: [], 3: [] };
  const QUARRY: Record<1 | 2 | 3, number> = { 1: 8, 2: 12, 3: 10 };
  const quarried = (kind: 1 | 2 | 3): THREE.BufferGeometry => {
    const pile = quarry[kind];
    if (pile.length < QUARRY[kind]) pile.push(worn(kind, kind === 3 ? 9 + Math.floor(r() * 4) : 6 + Math.floor(r() * 4)));
    return pile[Math.floor(r() * pile.length)] as THREE.BufferGeometry;
  };

  const addRock = (x: number, z: number, across: number, { layer = "minor" as PlotLayer, sink = 0.14, squat = 1, y = height(x, z), reach = across * 0.6 }: AddRockOptions = {}) => {
    const stood = stand(quarried(across > 0.5 ? 3 : across > 0.24 ? 2 : 1), {
      at: [x, y - across * sink, z],
      turn: r() * 6.28,
      lean: [range(r, -0.14, 0.14), range(r, -0.14, 0.14)],
      scale: [across * range(r, 0.9, 1.3), across * squat * range(r, 0.6, 0.9), across * range(r, 0.9, 1.3)],
    });
    if (across > 0.3) mirrored(stood, C.far.rock, { every: 5, radius: Math.max(0.15, across * 0.2) });
    return things.add(x, z, "stone", paintGeometry(stood, rockPaint(y)), { layer, reach });
  };

  const addCushion = (x: number, z: number, across: number) =>
    things.add(x, z, "stone", paintGeometry(stand(quarried(across > 0.5 ? 2 : 1), { at: [x, height(x, z) - across * 0.04, z], turn: r() * 6.28, scale: [across * range(r, 0.9, 1.4), across * range(r, 0.22, 0.34), across * range(r, 0.9, 1.4)] }), cushionPaint), { layer: "minor", reach: across * 0.6, shadow: false });

  for (const [where, size] of O.boulders) {
    const [x, z] = point(where);
    const y = height(x, z);
    if (!stays("a boulder", x, z, size * 0.62)) continue;
    const wet = y < W;
    const tall = wet ? Math.max(size * 0.55, W - y + size * 0.22) : size * 0.75;
    if (hides(x, z, 0.2 + size * 0.3, y - size * 0.12 + tall)) console.warn(`pond: the boulder at ${x.toFixed(1)}, ${z.toFixed(1)} stands between a slot's middle and the Cornucopia`);
    if (offView(x, z) < size * 0.35) console.warn(`pond: the boulder at ${x.toFixed(1)}, ${z.toFixed(1)} stands in a way kept open to the eye`);
    const stood = stand(quarried(3), { at: [x, y - size * 0.12, z], turn: r() * 6.28, lean: [range(r, -0.1, 0.1), range(r, -0.1, 0.1)], scale: [size * range(r, 0.95, 1.25), tall / 0.6, size * range(r, 0.95, 1.25)] });
    mirrored(stood, C.far.rock, { every: 4, radius: Math.max(0.16, size * 0.22) });
    things.add(x, z, "stone", paintGeometry(stood, rockPaint(y)), { layer: "major", reach: 0 });
    for (let i = 0, n = 2 + Math.floor(r() * 3); i < n; i++) {
      const a = r() * 6.28;
      const d = size * range(r, 0.55, 0.95);
      const sx = x + Math.cos(a) * d;
      const sz = z + Math.sin(a) * d;
      const across = size * range(r, 0.16, 0.4);
      if (may(sx, sz, across * 0.6, { wade: 0.5 }) && things.room(sx, sz) > across * 0.6) addRock(sx, sz, across);
    }
  }

  for (const s of land.places.filter((p) => p.kind === "rock")) {
    for (let i = 0; i < 7; i++) {
      const a = r() * 6.28;
      const d = clear + range(r, 0.3, 0.75);
      const x = s.x + Math.cos(a) * d;
      const z = s.z + Math.sin(a) * d;
      const across = range(r, 0.22, 0.6);
      if (things.room(x, z) > across * 0.62 && F.podRoom(x, z) > across * 0.6 && !hides(x, z, 0.3, W + across * 0.5)) {
        addRock(x, z, across, { layer: across > 0.42 ? "major" : "minor", y: Math.min(height(x, z), W - 0.02), squat: 1.1, reach: 0 });
      }
    }
  }

  return {
    addRock,
    addCushion,
    dispose() {
      for (const g of [...quarry[1], ...quarry[2], ...quarry[3]]) g.dispose();
    },
  };
}
