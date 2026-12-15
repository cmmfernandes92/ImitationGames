import { blockPoints, type MasonryBlock } from "../../../../../../../stage/kit/nature/recipes/masonry.ts";
import type { FrameHex, SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { SectorPlotCollector } from "../../../../../board/recipes/sector-plots.ts";
import { hexInset } from "../../../../../board/recipes/slots.ts";
import type { RuinsInnerFootprintData, RuinsMaterialKey } from "./config.ts";
import type { RuinsLand } from "./land-spec.ts";
import type { StoneworkStore } from "./structures.ts";

/**
 * Spatial occupancy grid for laid stonework, flag/dust queries, rain-shedding ledges, and rule checks.
 */

/** Slot spot augmented with local terrain height and display name. */
export interface RuinsShelf {
  readonly hex: FrameHex;
  readonly slot: number;
  readonly x: number;
  readonly z: number;
  readonly y: number;
  readonly name: string;
}

/** Occupancy queries and shelf locations derived from laid stonework. */
export interface RuinsFootprint {
  isFlagged(x: number, z: number): boolean;
  onFlag(x: number, z: number, grow?: number): boolean;
  isBuilt(x: number, z: number): boolean;
  dustAt(x: number, z: number): number;
  may(x: number, z: number, reach?: number): boolean;
  sliceInner(cx: number, cz: number, radius: number): RuinsInnerFootprintData;
  readonly shelves: readonly RuinsShelf[];
}

/** Builds a lightweight `isFlagged`/`dustAt` sampler from a baked inner-hex footprint slice. */
export function createInnerFootprintSampler(data: RuinsInnerFootprintData): {
  isFlagged(x: number, z: number): boolean;
  dustAt(x: number, z: number): number;
} {
  const { grid, gx0, gz0, i0, j0, w, h, flagged, dusty } = data;
  const idx = (x: number, z: number): number => {
    const i = Math.floor((x - gx0) / grid) - i0;
    const j = Math.floor((z - gz0) / grid) - j0;
    return i < 0 || j < 0 || i >= w || j >= h ? -1 : j * w + i;
  };
  return {
    isFlagged(x, z) {
      const c = idx(x, z);
      return c >= 0 && flagged[c] === 1;
    },
    dustAt(x, z) {
      const c = idx(x, z);
      return c >= 0 ? (dusty[c] as number) : 0;
    },
  };
}

/** Builds the stonework occupancy grid, computes rain-shedding ledges, and exposes placement queries. */
export function buildFootprint({
  frame, land, things, store,
}: {
  readonly frame: SectorFrame;
  readonly land: RuinsLand;
  readonly things: SectorPlotCollector<RuinsMaterialKey>;
  readonly store: StoneworkStore;
}): RuinsFootprint {
  const { S, away, hexAt } = frame;
  const { RIM, FOREIGN } = frame.edges;
  const { height } = land;
  const { laid, metaOf } = store;

  const GRID = 0.2;
  const gx0 = -20;
  const gz0 = -47;
  const gw = Math.ceil(40 / GRID);
  const gh = Math.ceil(42 / GRID);
  const flagged = new Uint8Array(gw * gh);
  const built = new Uint8Array(gw * gh);
  const dusty = new Float32Array(gw * gh);
  const cellOf = (x: number, z: number): number => {
    const i = Math.floor((x - gx0) / GRID);
    const j = Math.floor((z - gz0) / GRID);
    return i < 0 || j < 0 || i >= gw || j >= gh ? -1 : j * gw + i;
  };
  for (const b of laid) {
    if (b.kind === "flag") {
      const xs = b.p.slice(4).map((p) => p[0]);
      const zs = b.p.slice(4).map((p) => p[2]);
      for (let x = Math.min(...xs); x <= Math.max(...xs); x += GRID * 0.5) {
        for (let z = Math.min(...zs); z <= Math.max(...zs); z += GRID * 0.5) {
          const c = cellOf(x, z);
          if (c >= 0) flagged[c] = 1;
        }
      }
    } else {
      for (const p of blockPoints(b)) {
        const c = cellOf(p[0], p[2]);
        if (c >= 0) built[c] = 1;
      }
    }
  }
  for (let j = 2; j < gh - 2; j++) {
    for (let i = 2; i < gw - 2; i++) {
      let most = 0;
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) if (built[(j + dj) * gw + i + di]) most = Math.max(most, 1 - Math.hypot(di, dj) / 3);
      dusty[j * gw + i] = most;
    }
  }
  const isFlagged = (x: number, z: number): boolean => {
    const c = cellOf(x, z);
    return c >= 0 && flagged[c] === 1;
  };
  const flagsBy = new Map<string, [number, number, number][][]>();
  const near1 = (x: number, z: number): string => `${Math.floor(x)},${Math.floor(z)}`;
  for (const b of laid) {
    if (b.kind !== "flag") continue;
    const q = b.p.slice(4);
    const seen = new Set<string>();
    for (const p of q) {
      const k1 = near1(p[0], p[2]);
      if (!seen.has(k1)) {
        seen.add(k1);
        let list = flagsBy.get(k1);
        if (!list) {
          list = [];
          flagsBy.set(k1, list);
        }
        list.push(q);
      }
    }
  }
  const onFlag = (x: number, z: number, grow = 0.03): boolean => {
    for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      for (const q of flagsBy.get(near1(x + dx * 0.6, z + dz * 0.6)) ?? []) {
        let inside = true;
        let sign = 0;
        for (let i = 0; i < 4 && inside; i++) {
          const a = q[i] as [number, number, number];
          const b = q[(i + 1) % 4] as [number, number, number];
          const c = q[(i + 2) % 4] as [number, number, number];
          const len = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
          const cross = ((b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0])) / len;
          if (!sign) sign = Math.sign((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0])) || 1;
          if (cross * sign < -grow) inside = false;
        }
        if (inside) return true;
      }
    }
    return false;
  };

  // rain-shedding ledges
  {
    const ledges = laid
      .filter((b) => b.string)
      .map((b) => ({
        y: Math.min(b.p[0][1], b.p[1][1]),
        x0: Math.min(...b.p.map((q) => q[0])) - 0.15,
        x1: Math.max(...b.p.map((q) => q[0])) + 0.15,
        z0: Math.min(...b.p.map((q) => q[2])) - 0.15,
        z1: Math.max(...b.p.map((q) => q[2])) + 0.15,
      }));
    for (const b of laid) {
      if (b.string || b.kind === "flag" || b.kind === "step") continue;
      const cx = (b.p[0][0] + b.p[6][0]) / 2;
      const cz = (b.p[0][2] + b.p[6][2]) / 2;
      const top = Math.max(b.p[4][1], b.p[6][1]);
      let best = Infinity;
      for (const l of ledges) if (l.y > top - 0.12 && l.y < top + 2.6 && l.y < best && cx > l.x0 && cx < l.x1 && cz > l.z0 && cz < l.z1) best = l.y;
      if (best < Infinity) metaOf(b).ledge = best;
    }
  }

  const isBuilt = (x: number, z: number): boolean => {
    const c = cellOf(x, z);
    return c >= 0 && built[c] === 1;
  };
  const dustAt = (x: number, z: number): number => {
    const c = cellOf(x, z);
    return c >= 0 ? (dusty[c] as number) : 0;
  };
  const may = (x: number, z: number, reach = 0): boolean => {
    const h = hexAt(x, z);
    if (!h || hexInset(x - h.c[0], z - h.c[1], S) < 0.05) return false;
    if (frame.podRoom(x, z) < reach || away(FOREIGN, x, z) < reach + 0.15 || isBuilt(x, z)) return false;
    if (h.role === "landmark") return away(RIM, x, z) > 0.8 + reach;
    return things.room(x, z) >= reach + 0.03;
  };
  const sliceInner = (cx: number, cz: number, radius: number): RuinsInnerFootprintData => {
    const i0 = Math.max(0, Math.floor((cx - radius - gx0) / GRID));
    const i1 = Math.min(gw - 1, Math.floor((cx + radius - gx0) / GRID));
    const j0 = Math.max(0, Math.floor((cz - radius - gz0) / GRID));
    const j1 = Math.min(gh - 1, Math.floor((cz + radius - gz0) / GRID));
    const w = Math.max(0, i1 - i0 + 1);
    const h = Math.max(0, j1 - j0 + 1);
    const subFlagged = new Uint8Array(w * h);
    const subDusty = new Float32Array(w * h);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const src = (j0 + j) * gw + (i0 + i);
        subFlagged[j * w + i] = flagged[src] as number;
        subDusty[j * w + i] = dusty[src] as number;
      }
    }
    return { grid: GRID, gx0, gz0, i0, j0, w, h, flagged: subFlagged, dusty: subDusty };
  };
  const shelves: RuinsShelf[] = frame.spots.map((s) => ({ ...s, y: height(s.x, s.z), name: `${s.hex.name}.S${s.slot}` }));

  return { isFlagged, onFlag, isBuilt, dustAt, may, sliceInner, shelves };
}

/** Warns if any laid stonework block encroaches on a slot clear disc, pod, or neighbouring sector. */
export function checkLaidBlocks({
  frame, land, store, shelves, clear,
}: {
  readonly frame: SectorFrame;
  readonly land: RuinsLand;
  readonly store: StoneworkStore;
  readonly shelves: readonly RuinsShelf[];
  readonly clear: number;
}): void {
  const { hexAt } = frame;
  const { height } = land;
  const { laid, metaOf } = store;

  const broke = new Map<string, { disc: number; pod: number; over: number; where: readonly [number, number, number] }>();
  const note = (b: MasonryBlock, kind: "disc" | "pod" | "over", where: readonly [number, number, number]): void => {
    const what = metaOf(b).what;
    const e = broke.get(what) ?? { disc: 0, pod: 0, over: 0, where };
    e[kind]++;
    broke.set(what, e);
  };
  const reach2 = (clear - 0.02) ** 2;
  for (const b of laid) {
    for (const p of blockPoints(b)) {
      const h = hexAt(p[0], p[2]);
      if (!h) {
        if (land.onBoard(p[0], p[2])) note(b, "over", p);
        continue;
      }
      if (b.kind === "flag") continue;
      for (const s of shelves) if (s.hex === h && (p[0] - s.x) ** 2 + (p[2] - s.z) ** 2 < reach2 && p[1] > s.y - 0.05) { note(b, "disc", p); break; }
      if (frame.podRoom(p[0], p[2]) < -0.06 && p[1] > height(p[0], p[2]) + 0.02) note(b, "pod", p);
    }
  }
  for (const [what, e] of broke) {
    const at = `${e.where[0].toFixed(1)}, ${e.where[2].toFixed(1)}`;
    if (e.disc) console.warn(`ruins: ${what} stands in a slot's clear disc (${e.disc} points of it, one at ${at})`);
    if (e.pod) console.warn(`ruins: ${what} stands on a pod's place (${e.pod} points of it, one at ${at})`);
    if (e.over) console.warn(`ruins: ${what} reaches over another sector's line (${e.over} points of it, one at ${at})`);
  }
}
