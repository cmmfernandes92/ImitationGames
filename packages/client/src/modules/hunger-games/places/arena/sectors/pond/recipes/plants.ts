import type * as THREE from "three";
import { paintGeometry } from "../../../../../../../stage/kit/land/recipes/land.ts";
import { deciduousShape } from "../../../../../../../stage/kit/nature/recipes/deciduous.ts";
import { fernShape } from "../../../../../../../stage/kit/nature/recipes/fern.ts";
import { retile } from "../../../../../../../stage/kit/nature/recipes/foliage.ts";
import { heatherShape } from "../../../../../../../stage/kit/nature/recipes/heather.ts";
import { litterShape } from "../../../../../../../stage/kit/nature/recipes/litter.ts";
import { cattailShape, rushShape } from "../../../../../../../stage/kit/nature/recipes/reed.ts";
import { tuftShape } from "../../../../../../../stage/kit/nature/recipes/tuft.ts";
import { lilyRaft } from "../../../../../../../stage/kit/nature/recipes/waterlily.ts";
import type { PondTiles } from "../../../../../../../stage/kit/recipes/pond-atlas.ts";
import { range } from "../../../../../../../stage/kit/rng.ts";
import { stand, type PlotLayer } from "../../../../../board/recipes/plots.ts";
import type { SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { SectorPlotCollector } from "../../../../../board/recipes/sector-plots.ts";
import type { MereConfig, PondMaterialKey } from "./config.ts";
import type { PondLand } from "./land-spec.ts";
import type { PondPainters } from "./paint.ts";
import type { PondPlacement } from "./placement.ts";
import type { TreeState } from "./trees.ts";

/**
 * Builds plant prototype pools, places rim scrub, cattails, and water-lily rafts, and exposes flora stamps for scatter.
 */

/** Inputs for creating plant prototypes and placing scrub, cattails, and water lilies. */
export interface PondPlantsInputs {
  readonly O: MereConfig;
  readonly F: SectorFrame;
  readonly seed: number;
  readonly land: PondLand;
  readonly things: SectorPlotCollector<PondMaterialKey>;
  readonly tiles: PondTiles;
  readonly painters: PondPainters;
  readonly place: PondPlacement;
  readonly trees: readonly TreeState[];
}

/** Handles for scattering small flora and shrubs and disposing shared prototype geometries. */
export interface PondPlants {
  readonly bushes: [number, number][];
  addFern(x: number, z: number, scale?: number): ReturnType<SectorPlotCollector<PondMaterialKey>["add"]>;
  addHeather(x: number, z: number, scale?: number): ReturnType<SectorPlotCollector<PondMaterialKey>["add"]>;
  addTuft(x: number, z: number, scale?: number): ReturnType<SectorPlotCollector<PondMaterialKey>["add"]> | null;
  addRush(x: number, z: number, scale?: number, y?: number): ReturnType<SectorPlotCollector<PondMaterialKey>["add"]>;
  addLitter(x: number, z: number, count: number, spread: number): void;
  addBush(x: number, z: number, tall: number, layer?: PlotLayer): boolean;
  dispose(): void;
}

/** Builds flora prototypes and places rim scrub, shoreline cattails, and floating water-lily rafts. */
export function makePondPlants({ O, F, seed, land, things, tiles, painters, place, trees }: PondPlantsInputs): PondPlants {
  const C = O.colors;
  const { away, point } = F;
  const { RIM, FOREIGN, LINES } = F.edges;
  const height = land.height;
  const W = land.level;
  const { barkPaint } = painters;
  const { r, rseed, clear, HEAD, found, inSector, onBoard, lie, hides, offView, sightRoom, tintOf, asLeaf, grow, mirrored, openAt, trespass, rimSpots } = place;

  const fernKinds = Array.from({ length: 6 }, (_, i) => retile(fernShape({ seed: seed + i, fronds: 8 + (i % 4), length: 0.8, width: 0.3, droop: 0.8 + 0.12 * i }), tiles.frond));
  const heatherKinds = Array.from({ length: 6 }, (_, i) => heatherShape({ tiles, seed: seed + 60 + i, sprigs: 14 + (i % 3) * 4, height: [0.2, 0.4], spread: 0.22 + 0.04 * (i % 3), pale: 0.15 + 0.12 * (i % 3) }));
  const cattailKinds = Array.from({ length: 7 }, (_, i) => cattailShape({ tiles, seed: seed + 80 + i, blades: 16 + (i % 3) * 5, height: [1.3 + 0.12 * (i % 4), 2.0 + 0.14 * (i % 4)], heads: 2 + (i % 3) }));
  const rushKinds = Array.from({ length: 6 }, (_, i) => rushShape({ tiles, seed: seed + 100 + i, blades: 20 + (i % 3) * 6, height: [0.3, 0.55 + 0.1 * (i % 3)], flowers: 0.2 + 0.1 * (i % 3) }));
  const tuftKinds = Array.from({ length: 9 }, (_, i) => asLeaf(tuftShape({ seed: seed + 120 + i, blades: 12 + (i % 3) * 5, height: 0.14 + 0.05 * (i % 4), spread: 0.09 + 0.03 * (i % 3), width: 0.012, root: [0.04, 0.075, 0.018], tip: i % 4 === 3 ? [0.4, 0.4, 0.13] : [0.17 + 0.03 * (i % 3), 0.33, 0.07] })));

  const any = <T>(list: readonly T[]): T => list[Math.floor(r() * list.length)] as T;
  const greens = (): [number, number, number] => {
    const g = range(r, 0.74, 1.12);
    return [g * range(r, 0.9, 1.12), g, g * range(r, 0.8, 1)];
  };
  const addFern = (x: number, z: number, scale = range(r, 0.6, 1.25)) => grow(any(fernKinds), x, z, { y: height(x, z) - 0.02, scale, tint: greens(), reach: 0.8 * scale });
  const addHeather = (x: number, z: number, scale = range(r, 0.8, 1.5)) => grow(any(heatherKinds), x, z, { scale, tint: [range(r, 0.85, 1.1), range(r, 0.85, 1.05), range(r, 0.85, 1.1)], reach: 0.32 * scale });
  const addTuft = (x: number, z: number, scale = range(r, 0.7, 1.5)) => {
    const room = sightRoom(x, z) / 0.26;
    if (room < scale) {
      if (r() > O.views.keep) {
        if (room < 0.25) return null;
        scale = Math.min(scale, room);
      }
    }
    return grow(any(tuftKinds), x, z, { y: height(x, z) - 0.01, scale, reach: 0.2 * scale, shadow: false });
  };
  const addRush = (x: number, z: number, scale = range(r, 0.8, 1.4), y = Math.max(height(x, z), W - 0.25)) => grow(any(rushKinds), x, z, { y, scale, tint: greens(), reach: 0.3 * scale });
  const addLitter = (x: number, z: number, count: number, spread: number): void => {
    const shape = litterShape({ seed: rseed(), count, spread, size: [0.1, 0.19] });
    const uv = shape.attributes.uv as THREE.BufferAttribute;
    const t = tiles.litter;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, t[0] + (t[2] - t[0]) * uv.getX(i), t[1] + (t[3] - t[1]) * uv.getY(i));
    things.add(x, z, "fallen", stand(shape, { at: [x, height(x, z) + 0.004, z], turn: r() * 6.28 }), { reach: spread, shadow: false });
    shape.dispose();
  };

  // scrub along the rim
  const bushes: [number, number][] = [];
  const addBush = (x: number, z: number, tall: number, layer: PlotLayer = "major"): boolean => {
    const Q = O.scrub.make;
    const foot = height(x, z);
    const big = tall / 2.4;
    const made = deciduousShape({
      tiles, ...Q, seed: rseed(), height: tall, girth: Q.girth * big,
      crown: { ...Q.crown, radius: Q.crown.radius * big, size: [Q.crown.size[0] * (0.75 + 0.25 * big), Q.crown.size[1] * (0.75 + 0.25 * big)] },
      tint: () => { const g = range(r, 0.78, 1.1); return [g * range(r, 0.92, 1.1), g, g * 0.8]; },
      open: (px, py, pz, what) => {
        const X = x + px;
        const Z = z + pz;
        if (what === "limb") return openAt(X, foot + py, Z, "limb");
        if (!inSector(X, Z)) return onBoard(X, Z) || away(FOREIGN, X, Z) < 1.0 ? 0 : 1;
        return away(FOREIGN, X, Z) < 1.1 || things.room(X, Z) < (what === "bunch" ? 0.62 : 0.36) ? 0 : 1;
      },
    });
    const spot = { at: [x, foot, z] as [number, number, number] };
    const wood = stand(made.trunk, spot);
    const leaves = stand(made.crown, spot);
    made.trunk.dispose();
    made.crown.dispose();
    if (trespass(leaves, HEAD).way || found.over || trespass(wood, 2.2).way || found.over) {
      wood.dispose();
      leaves.dispose();
      return false;
    }
    mirrored(leaves, C.far.scrub, { every: 3, radius: 0.34 });
    things.add(x, z, "bark", paintGeometry(wood, barkPaint("alder", foot)), { layer, reach: 0, shadow: false });
    things.add(x, z, "leaf", leaves, { layer, reach: 0 });
    bushes.push([x, z]);
    return true;
  };
  {
    const Q = O.scrub;
    for (const s of rimSpots(Q.inset)) {
      if (s.room < Q.room) break;
      if (!land.dry(s.x, s.z, 0.3) || bushes.some((b) => Math.hypot(b[0] - s.x, b[1] - s.z) < Q.apart) || trees.some((t) => Math.hypot(t.x - s.x, t.z - s.z) < 0.8)) continue;
      addBush(s.x, s.z, range(r, Q.size[0], Q.size[1]));
    }
  }

  // cattails
  for (const [where, wide, clumps] of O.reeds) {
    const [cx, cz] = point(where);
    for (let n = 0, tries = 0; n < clumps && tries < clumps * 14; tries++) {
      const a = r() * 6.28;
      const d = wide * Math.sqrt(r());
      const x = cx + Math.cos(a) * d;
      const z = cz + Math.sin(a) * d;
      const s = lie(x, z);
      if (!inSector(x, z) || things.room(x, z) < 0.34 || F.podRoom(x, z) < 0.3 || away(FOREIGN, x, z) < 1.3 || away(RIM, x, z) < 0.8 || s.depth > 0.42 || s.rock > 0.2 || s.shore < -0.9 || offView(x, z) < 0.3) continue;
      const scale = range(r, 0.85, 1.2);
      if (things.room(x, z) < 0.5 * scale || hides(x, z, 0.6, Math.max(height(x, z), W) + 1.9 * scale)) continue;
      const stood = tintOf(stand(any(cattailKinds), { at: [x, Math.max(height(x, z), W - 0.42), z], turn: r() * 6.28, scale }), greens());
      if (trespass(stood, HEAD).way || found.over) { stood.dispose(); continue; }
      mirrored(stood, C.far.reed, { every: 9, radius: 0.22 });
      things.add(x, z, "leaf", stood, { layer: "major", reach: 0 });
      n++;
    }
  }

  // water lilies
  const floats = (x: number, z: number, reach: number): boolean => {
    const s = lie(x, z);
    return s.depth > 0.06 && s.rock < 0.05 && F.podRoom(x, z) > reach + 0.1 && away(LINES, x, z) > reach + 0.07;
  };
  for (const s of land.places.filter((p) => p.kind === "wade")) {
    const Q = O.lilies.place;
    if (s.name === "A.S4" || s.name === "W.S6") continue;
    const raft = lilyRaft({
      tiles, seed: rseed(), radius: Q.radius,
      pads: Q.pads[0] + Math.floor(r() * (Q.pads[1] - Q.pads[0] + 1)),
      flowers: Q.flowers[0] + Math.floor(r() * (Q.flowers[1] - Q.flowers[0] + 1)),
      buds: 1,
      allow: (x, z, reach) => floats(s.x + x, s.z + z, reach) && Math.hypot(x, z) + reach < clear + 0.05,
    });
    if (raft.attributes.position!.count) things.add(s.x, s.z, "pad", stand(raft, { at: [s.x, W, s.z] }), { layer: "minor", reach: 0.1, shadow: true });
    raft.dispose();
  }
  for (const [where, wide, pads, flowers] of O.lilies.rafts) {
    const [x, z] = point(where);
    const raft = lilyRaft({
      tiles, seed: rseed(), radius: wide, pads, flowers, buds: 1 + Math.floor(r() * 2),
      allow: (px, pz, reach) => floats(x + px, z + pz, reach) && things.room(x + px, z + pz) > reach + 0.03,
    });
    if (raft.attributes.position!.count) things.add(x, z, "pad", stand(raft, { at: [x, W, z] }), { layer: "minor", reach: -clear, shadow: true });
    raft.dispose();
  }

  return {
    bushes,
    addFern,
    addHeather,
    addTuft,
    addRush,
    addLitter,
    addBush,
    dispose() {
      for (const g of [...fernKinds, ...heatherKinds, ...cattailKinds, ...rushKinds, ...tuftKinds]) g.dispose();
    },
  };
}
