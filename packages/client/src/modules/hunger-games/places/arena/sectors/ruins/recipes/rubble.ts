import type { PaintOut } from "../../../../../../../stage/kit/land/recipes/land.ts";
import { masonryGeometry, tumbledBlock, type MasonryBlock, type MasonryPaintPoint } from "../../../../../../../stage/kit/nature/recipes/masonry.ts";
import { range, type Random } from "../../../../../../../stage/kit/rng.ts";
import type { PlotLayer } from "../../../../../board/recipes/plots.ts";
import type { SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { SectorPlotCollector } from "../../../../../board/recipes/sector-plots.ts";
import { packGeometry, type BakedMeshData } from "../../recipes/meshes.ts";
import type { RuinConfig, RuinsMaterialKey } from "./config.ts";
import type { RuinsFootprint } from "./footprint.ts";
import type { RuinsLand } from "./land-spec.ts";
import type { StoneworkStore } from "./structures.ts";

/**
 * Fallen masonry blocks (authored, scattered near broken courses, rubble heaps, and shelf debris)
 * and mesh emission for both standing and fallen stonework.
 */

/** One fallen block placed on the ground alongside its position and heap flag. */
export interface LooseBlock {
  readonly block: MasonryBlock;
  readonly x: number;
  readonly z: number;
  heap?: boolean;
}

/** Places authored, loose-course, break-heap, and landmark-slot fallen blocks. */
export function placeFallenBlocks({
  O, frame, land, things, store, footprint, r, rseed,
}: {
  readonly O: RuinConfig;
  readonly frame: SectorFrame;
  readonly land: RuinsLand;
  readonly things: SectorPlotCollector<RuinsMaterialKey>;
  readonly store: StoneworkStore;
  readonly footprint: RuinsFootprint;
  readonly r: Random;
  readonly rseed: () => number;
}): LooseBlock[] {
  const M = O.stonework;
  const { hexAt, point } = frame;
  const { height } = land;
  const { laid, meta, metaOf } = store;
  const { may, shelves } = footprint;

  const loose: LooseBlock[] = [];
  const fell = (x: number, z: number, size: readonly [number, number, number], sink = 0.3): boolean => {
    if (!may(x, z, Math.hypot(size[0], size[2]) / 2) || land.onFlight(x, z)) return false;
    const b = tumbledBlock({ at: [x, height(x, z), z], size, seed: rseed(), sink, wear: M.wear * 1.5, cell: 0.36 });
    meta.set(b, { layer: "major", what: "a fallen block" });
    loose.push({ block: b, x, z });
    return true;
  };

  for (const b of O.fallen.blocks) {
    const [x, z] = point(b.at);
    if (!fell(x, z, b.size)) console.warn(`ruins: the fallen block at ${x.toFixed(1)}, ${z.toFixed(1)} may not lie there (a pod's place, the stonework, another sector's line)`);
  }

  for (const b of laid.filter((one) => one.loose && metaOf(one).layer === "major" && one.kind === "ashlar")) {
    if (r() > O.fallen.near) continue;
    const cx = (b.p[0][0] + b.p[6][0]) / 2;
    const cz = (b.p[0][2] + b.p[6][2]) / 2;
    const side = r() < 0.5 ? -1 : 1;
    const far = range(r, 0.7, 2.0) + 0.12 * (b.p[4][1] - height(cx, cz));
    const x = cx + (b.face?.[0] ?? 1) * side * far + range(r, -0.7, 0.7);
    const z = cz + (b.face?.[1] ?? 0) * side * far + range(r, -0.7, 0.7);
    const h = hexAt(x, z);
    if (!h || (h.role !== "landmark" && things.room(x, z) < 0.6)) continue;
    fell(x, z, [range(r, 0.6, 1.1), range(r, 0.38, 0.5), range(r, 0.5, 0.75)], range(r, 0.25, 0.5));
  }

  {
    const tops = laid
      .filter((b) => metaOf(b).layer === "major" && b.kind === "ashlar")
      .map((b) => ({ b, x: (b.p[0][0] + b.p[6][0]) / 2, z: (b.p[0][2] + b.p[6][2]) / 2, y: b.p[4][1] }));
    const breaks: ((typeof tops)[number] & { over: number })[] = [];
    for (const t of tops) {
      if (!t.b.loose) continue;
      let over = 0;
      for (const o of tops) if (metaOf(o.b).what === metaOf(t.b).what && o.y > t.y && (o.x - t.x) ** 2 + (o.z - t.z) ** 2 < 1.7 * 1.7) over = Math.max(over, o.y - t.y);
      if (over > 1.3) breaks.push({ ...t, over });
    }
    breaks.sort((a, b) => b.over - a.over);
    const heaps: typeof breaks = [];
    for (const bk of breaks) {
      if (heaps.length < O.fallen.heaps && !heaps.some((h) => (h.x - bk.x) ** 2 + (h.z - bk.z) ** 2 < 2.4 * 2.4)) heaps.push(bk);
    }
    for (const bk of heaps) {
      const n = 3 + Math.floor(r() * 3);
      const faceVec = bk.b.face ?? [1, 0];
      for (let i = 0; i < n; i++) {
        const side = r() < 0.5 ? -1 : 1;
        const far = range(r, 0.55, 1.7);
        const along = range(r, -1.1, 1.1);
        const x = bk.x + faceVec[0] * side * far - faceVec[1] * along;
        const z = bk.z + faceVec[1] * side * far + faceVec[0] * along;
        const h = hexAt(x, z);
        if (!h || (h.role !== "landmark" && things.room(x, z) < 0.6)) continue;
        if (fell(x, z, [range(r, 0.55, 1.05), range(r, 0.36, 0.5), range(r, 0.45, 0.72)], range(r, 0.2, 0.5))) loose[loose.length - 1]!.heap = true;
      }
    }
  }

  for (const s of shelves) {
    if (s.hex.role !== "landmark") continue;
    const n = O.fallen.slot[0] + Math.floor(r() * (O.fallen.slot[1] - O.fallen.slot[0] + 1));
    for (let i = 0; i < n; i++) {
      const a = r() * 6.28;
      const d = range(r, 0.25, 0.75);
      fell(s.x + Math.cos(a) * d, s.z + Math.sin(a) * d, [range(r, 0.4, 0.7), range(r, 0.3, 0.42), range(r, 0.35, 0.5)], range(r, 0.3, 0.5));
    }
  }

  return loose;
}

/** Converts standing stonework into baked per-hex meshes and adds fallen blocks into the sector plot collector. */
export function drawStonework({
  frame, store, loose, stonePaint, seed, meshes, things, rseed,
}: {
  readonly frame: SectorFrame;
  readonly store: StoneworkStore;
  readonly loose: readonly LooseBlock[];
  readonly stonePaint: (out: PaintOut, at: Readonly<MasonryPaintPoint>) => void;
  readonly seed: number;
  readonly meshes: BakedMeshData<RuinsMaterialKey>[];
  readonly things: SectorPlotCollector<RuinsMaterialKey>;
  readonly rseed: () => number;
}): void {
  const { hexAt } = frame;
  const { laid, metaOf } = store;

  const bins = new Map<string, MasonryBlock[]>();
  for (const b of laid) {
    const h = hexAt((b.p[0][0] + b.p[6][0]) / 2, (b.p[0][2] + b.p[6][2]) / 2) ?? hexAt(b.p[0][0], b.p[0][2]) ?? hexAt(b.p[6][0], b.p[6][2]);
    if (!h) continue;
    const id = `${h.key}|${metaOf(b).layer}`;
    let list = bins.get(id);
    if (!list) {
      list = [];
      bins.set(id, list);
    }
    list.push(b);
  }
  for (const [id, blocks] of bins) {
    const [key, layer] = id.split("|") as [string, "ground" | PlotLayer];
    const geometry = masonryGeometry(blocks, stonePaint, { seed: seed + blocks.length });
    meshes.push({
      hex: key,
      layer,
      group: null,
      slot: null,
      material: "stone",
      name: `ruins-stonework ${key} ${layer}`,
      castShadow: true,
      receiveShadow: true,
      renderOrder: 0,
      ...packGeometry(geometry),
    });
  }
  for (const { block, x, z } of loose) things.add(x, z, "stone", masonryGeometry([block], stonePaint, { seed: rseed() }), { layer: "major", reach: (block.reach ?? 0.5) * 0.7 });
}
