import { lerp, type Noise } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import type { TileRect } from "../../../../../../../stage/kit/nature/recipes/foliage.ts";
import { ivyAlong, ivyOn } from "../../../../../../../stage/kit/nature/recipes/ivy.ts";
import type { Random } from "../../../../../../../stage/kit/rng.ts";
import type { SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { SectorPlotCollector } from "../../../../../board/recipes/sector-plots.ts";
import type { RuinConfig, RuinsMaterialKey } from "./config.ts";
import type { RuinsFootprint } from "./footprint.ts";
import type { RuinsLand } from "./land-spec.ts";
import type { StoneworkStore } from "./structures.ts";

/**
 * Climbing ivy on standing ruins stonework and ground-running creepers along paths.
 */

/** Populates climbing ivy patches on standing stonework and ground creepers along authored paths. */
export function populateIvy({
  O, frame, land, N, things, store, footprint, ivyTiles, clear, rseed,
}: {
  readonly O: RuinConfig;
  readonly frame: SectorFrame;
  readonly land: RuinsLand;
  readonly N: Noise;
  readonly things: SectorPlotCollector<RuinsMaterialKey>;
  readonly store: StoneworkStore;
  readonly footprint: RuinsFootprint;
  readonly ivyTiles: readonly TileRect[];
  readonly clear: number;
  readonly rseed: () => number;
}): void {
  const C = O.colors;
  const { away, hexAt, point } = frame;
  const { RIM, FOREIGN } = frame.edges;
  const { height } = land;
  const { laid } = store;
  const { shelves } = footprint;

  const tintOf = (kind: "ivy" | "creeper" | "gold") => (rr: Random): [number, number, number] => {
    const [a, b] = C[kind] ?? C.ivy;
    const t = rr() ** 1.6;
    const v = 0.8 + 0.4 * rr();
    return [lerp(a[0], b[0], t) * v, lerp(a[1], b[1], t) * v, lerp(a[2], b[2], t) * v];
  };
  const column = (clear + 0.02) ** 2;
  const allow = (x: number, _y: number, z: number, half: number): boolean => {
    const h = hexAt(x, z);
    if (!h || away(FOREIGN, x, z) < half + 0.12 || (away(RIM, x, z) < half && !land.onBoard(x, z)) || frame.podRoom(x, z) < half) return false;
    for (const s of shelves) if (s.hex === h && (x - s.x) ** 2 + (z - s.z) ** 2 < column + half * half + 2 * half * clear) return false;
    return true;
  };
  const standing = laid.filter((b) => b.kind !== "flag" && b.kind !== "step");
  for (const v of O.ivy) {
    const [x, z] = point(v.at);
    const g = ivyOn(standing, {
      at: [x, z], reach: v.reach, climb: v.climb, ground: () => v.base ?? height(x, z),
      tiles: ivyTiles, tint: tintOf(v.kind), density: v.density ?? 20,
      size: v.kind === "ivy" ? [0.26, 0.42] : [0.24, 0.38], allow, seed: rseed(),
    });
    if (!g) { console.warn(`ruins: the ${v.kind} at ${x.toFixed(1)}, ${z.toFixed(1)} found no stone to climb`); continue; }
    things.add(x, z, "leaf", g, { layer: "minor", reach: -9, shadow: true });
  }
  for (const c of O.creepers) {
    const fine: [number, number, number][] = [];
    for (let i = 0; i < c.path.length - 1; i++) {
      const p0 = c.path[i] as [number, number];
      const p1 = c.path[i + 1] as [number, number];
      for (let s = 0; s < 6; s++) {
        const t = s / 6;
        const x = lerp(p0[0], p1[0], t);
        const z = lerp(p0[1], p1[1], t);
        const w = 0.1 * N.fbm(x * 3 + i, z * 3, 2);
        fine.push([x + w, height(x + w, z - w), z - w]);
      }
    }
    for (const [x, , z] of fine) if (things.room(x, z) < 0.25) console.warn(`ruins: a creeper at ${x.toFixed(1)}, ${z.toFixed(1)} runs into a slot's clear disc`);
    const g = ivyAlong({ path: fine, width: 0.22, tiles: ivyTiles, tint: tintOf(c.kind), allow, seed: rseed() });
    const mid = fine[Math.floor(fine.length / 2)] as [number, number, number];
    if (g) things.add(mid[0], mid[2], "leaf", g, { layer: "minor", reach: -9, shadow: false });
  }
}
