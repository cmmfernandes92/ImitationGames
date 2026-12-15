import type * as THREE from "three";
import { paintGeometry } from "../../../../../../../stage/kit/land/recipes/land.ts";
import { smooth } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import { rockShape } from "../../../../../../../stage/kit/nature/recipes/rock.ts";
import { range } from "../../../../../../../stage/kit/rng.ts";
import { stand, type PlotLayer } from "../../../../../board/recipes/plots.ts";
import type { FrameHex, SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { SectorPlotCollector } from "../../../../../board/recipes/sector-plots.ts";
import { hexInset } from "../../../../../board/recipes/slots.ts";
import type { JungleMaterialKey, MawConfig } from "./config.ts";
import type { JungleLand } from "./land-types.ts";
import type { JunglePainters } from "./paint.ts";

/**
 * Placement clearance checks, trespass testing, settling, leaf tinting, and rock quarrying.
 */

/** Minimum orb head-clearance height in design metres. */
export const HEAD = 1.25;

/** Geometry/material entry passed into `settle`. */
export type SettlePart = readonly [JungleMaterialKey, THREE.BufferGeometry] | readonly [JungleMaterialKey, THREE.BufferGeometry, { readonly shadow?: boolean }];

/** Options for `settle` attempts. */
export interface SettleOptions {
  readonly tries?: number | undefined;
  readonly quiet?: boolean | undefined;
  readonly head?: number | undefined;
  readonly layer?: PlotLayer | undefined;
}

/** Slot shelf position used for clear-disc trespass and audit checks. */
export interface JungleShelf {
  readonly x: number;
  readonly z: number;
  readonly y: number;
  readonly name: string;
  readonly hex: FrameHex;
}

/** Mutable trespass counters returned by `trespass`. */
export interface TrespassResult {
  way: number;
  over: number;
  above: number;
}

/** Shared placement, clearance, trespass, foliage-grow, and rock-quarry helpers. */
export interface JunglePlacement {
  readonly column: number;
  readonly shelves: readonly JungleShelf[];
  readonly found: TrespassResult;
  inSector(x: number, z: number): boolean;
  onBoard(x: number, z: number): boolean;
  rseed(): number;
  somewhere(h: FrameHex): [number, number];
  may(x: number, z: number, reach?: number, opts?: { readonly wetGap?: number }): boolean;
  stays(what: string, x: number, z: number, reach: number, opts?: { readonly over?: number }): void;
  trespass(geometry: THREE.BufferGeometry, head?: number): TrespassResult;
  settle(what: string, x: number, z: number, make: (n: number) => readonly SettlePart[], opts?: SettleOptions): boolean;
  tintOf(g: THREE.BufferGeometry, t: readonly [number, number, number] | null): THREE.BufferGeometry;
  grow(
    shape: THREE.BufferGeometry,
    x: number,
    z: number,
    opts?: {
      readonly y?: number;
      readonly turn?: number;
      readonly scale?: number;
      readonly lean?: readonly [number, number];
      readonly tint?: readonly [number, number, number] | null;
      readonly layer?: PlotLayer;
      readonly reach?: number;
      readonly shadow?: boolean;
    },
  ): void;
  quarried(kind: 2 | 3): THREE.BufferGeometry;
  addRock(x: number, z: number, across: number, opts?: { readonly layer?: PlotLayer; readonly sink?: number; readonly squat?: number }): void;
  disposeQuarry(): void;
}

/** Tests whether a world-space point falls within the radius-3 arena hex board. */
export function isOnArenaBoard(wx: number, wz: number, size: number): boolean {
  const fq = ((2 / 3) * wx) / size;
  const fr = (-wx / 3 + (Math.sqrt(3) / 3) * wz) / size;
  const fs = -fq - fr;
  let q = Math.round(fq);
  let rr = Math.round(fr);
  const s = Math.round(fs);
  const dq = Math.abs(q - fq);
  const dr = Math.abs(rr - fr);
  const ds = Math.abs(s - fs);
  if (dq > dr && dq > ds) q = -rr - s;
  else if (dr > ds) rr = -q - s;
  return Math.max(Math.abs(q), Math.abs(rr), Math.abs(q + rr)) <= 3;
}

/** Creates the jungle placement, trespass, foliage-grow, and rock-quarry helper bundle. */
export function makeJunglePlacement(
  O: MawConfig,
  F: SectorFrame,
  land: JungleLand,
  things: SectorPlotCollector<JungleMaterialKey>,
  painters: JunglePainters,
  r: () => number,
  clear: number,
  boardSize: number,
): JunglePlacement {
  const { S, away, hexAt } = F;
  const { RIM, FOREIGN } = F.edges;
  const height = land.height;

  const rseed = (): number => Math.floor(r() * 1e6);
  const inSector = (x: number, z: number): boolean => !!hexAt(x, z);
  const somewhere = (h: FrameHex): [number, number] => {
    const a = r() * 6.28;
    const d = S * 0.97 * Math.sqrt(r());
    return [h.c[0] + Math.cos(a) * d, h.c[1] + Math.sin(a) * d];
  };
  const may = (x: number, z: number, reach = 0, { wetGap = 0.1 } = {}): boolean => {
    const h = hexAt(x, z);
    if (!h || hexInset(x - h.c[0], z - h.c[1], S) < 0.05) return false;
    if (F.podRoom(x, z) < reach || away(FOREIGN, x, z) < reach + 0.12) return false;
    if (h.role === "landmark") return away(RIM, x, z) > 0.45 + reach * 0.5 && land.dry(x, z, wetGap + reach * 0.4);
    if (h.role === "middle" && land.puddleAt(x, z) > 0) return false;
    return things.room(x, z) >= reach + 0.03;
  };
  const stays = (what: string, x: number, z: number, reach: number, { over = reach } = {}): void => {
    if (things.room(x, z) < reach) console.warn(`jungle: ${what} at ${x.toFixed(1)}, ${z.toFixed(1)} reaches ${(reach - things.room(x, z)).toFixed(2)} m into a slot's clear disc`);
    if (F.podRoom(x, z) < Math.min(reach, 0.5) - 0.2) console.warn(`jungle: ${what} at ${x.toFixed(1)}, ${z.toFixed(1)} stands on a pod's place`);
    if (away(FOREIGN, x, z) < over + 0.1) console.warn(`jungle: ${what} at ${x.toFixed(1)}, ${z.toFixed(1)} reaches over another sector's line`);
  };
  const column = (clear - 0.06) ** 2;
  const shelves: JungleShelf[] = F.spots.map((s) => ({ x: s.x, z: s.z, y: land.standing(s.x, s.z), name: `${s.hex.name}.S${s.slot}`, hex: s.hex }));
  const onBoard = (x: number, z: number): boolean => {
    const [wx, wz] = F.toWorld(x, z);
    return isOnArenaBoard(wx, wz, boardSize);
  };
  const found: TrespassResult = { way: 0, over: 0, above: 0 };
  const trespass = (geometry: THREE.BufferGeometry, head = HEAD): TrespassResult => {
    const p = geometry.attributes.position as THREE.BufferAttribute;
    found.way = 0;
    found.over = 0;
    found.above = 0;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      if (!inSector(x, z)) {
        if (onBoard(x, z)) found.over++;
        continue;
      }
      for (const s of shelves) {
        const dx = x - s.x;
        const dz = z - s.z;
        const q = dx * dx + dz * dz;
        if (q < column) {
          if (p.getY(i) - s.y < head) found.way++;
          else if (q < 0.42 * 0.42) found.above++;
          break;
        }
      }
    }
    return found;
  };
  const settle = (
    what: string,
    x: number,
    z: number,
    make: (n: number) => readonly SettlePart[],
    { tries = 8, quiet = false, head = HEAD, layer = "major" }: SettleOptions = {},
  ): boolean => {
    for (let n = 0; n < tries; n++) {
      const ps = make(n);
      if (ps.every(([material, g]) => { const t = trespass(g, head); return !t.way && !t.over && (material !== "leaf" || t.above <= 6); })) {
        for (const [material, g, o] of ps) things.add(x, z, material, g, { layer, reach: 0, ...o });
        return true;
      }
      for (const [, g] of ps) g.dispose();
    }
    if (!quiet) console.warn(`jungle: ${what} at ${x.toFixed(1)}, ${z.toFixed(1)} could not be stood clear of the slots' middles and the other sectors: it was left out`);
    return false;
  };
  const tintOf = (g: THREE.BufferGeometry, t: readonly [number, number, number] | null): THREE.BufferGeometry => {
    if (t) {
      const c = g.attributes.color as THREE.BufferAttribute;
      for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * t[0], c.getY(i) * t[1], c.getZ(i) * t[2]);
    }
    return g;
  };
  const grow: JunglePlacement["grow"] = (
    shape,
    x,
    z,
    { y = height(x, z), turn = r() * 6.28, scale = 1, lean = [0, 0] as const, tint = null, layer = "minor", reach = 0, shadow = true } = {},
  ) => {
    things.add(x, z, "leaf", tintOf(stand(shape, { at: [x, y, z], turn, lean, scale }), tint), { layer, reach, shadow });
  };

  const rockPaint = painters.mossy(O.colors.rock, (_y, up) => 0.25 + 0.85 * smooth(-0.2, 0.6, up));
  const quarry: Record<2 | 3, THREE.BufferGeometry[]> = { 2: [], 3: [] };
  const quarried = (kind: 2 | 3): THREE.BufferGeometry => {
    const pile = quarry[kind];
    if (pile.length < (kind === 3 ? 10 : 14)) {
      pile.push(rockShape({ seed: rseed(), detail: kind, cuts: kind === 3 ? 12 + Math.floor(r() * 4) : 7 + Math.floor(r() * 4), keep: [0.55, 0.88], rough: kind === 3 ? 0.12 : 0.16 }));
    }
    return pile[Math.floor(r() * pile.length)] as THREE.BufferGeometry;
  };
  const addRock: JunglePlacement["addRock"] = (x, z, across, { layer = "minor", sink = 0.12, squat = 1 } = {}) => {
    const stood = stand(quarried(across > 0.45 ? 3 : 2), {
      at: [x, height(x, z) - across * sink, z],
      turn: r() * 6.28,
      lean: [range(r, -0.15, 0.15), range(r, -0.15, 0.15)],
      scale: [across * range(r, 0.9, 1.3), across * squat * range(r, 0.6, 0.9), across * range(r, 0.9, 1.3)],
    });
    things.add(x, z, "stone", paintGeometry(stood, rockPaint), { layer, reach: across * 0.8 });
  };

  return {
    column,
    shelves,
    found,
    inSector,
    onBoard,
    rseed,
    somewhere,
    may,
    stays,
    trespass,
    settle,
    tintOf,
    grow,
    quarried,
    addRock,
    disposeQuarry() {
      for (const g of [...quarry[2], ...quarry[3]]) g.dispose();
    },
  };
}

/** Places landmark boulders, cascade boulders, and creekside pebbles in deterministic RNG order. */
export function placeBouldersAndCreekRocks(
  O: MawConfig,
  F: SectorFrame,
  land: JungleLand,
  things: SectorPlotCollector<JungleMaterialKey>,
  place: JunglePlacement,
  r: () => number,
): void {
  const creek = land.creek;
  for (const b of O.boulders) {
    place.stays("a boulder", b.at[0], b.at[1], b.size * 0.8);
    place.addRock(b.at[0], b.at[1], b.size, { layer: "major", sink: 0.18 });
  }
  const beside = (i: number, off: number): [number, number] => {
    const a = Math.max(0, i - 1);
    const b = Math.min(creek.count, i + 1);
    const dx = (creek.x[b] as number) - (creek.x[a] as number);
    const dz = (creek.z[b] as number) - (creek.z[a] as number);
    const len = Math.hypot(dx, dz);
    return [(creek.x[i] as number) - (dz / len) * off, (creek.z[i] as number) + (dx / len) * off];
  };
  for (const f of [...creek.falls, ...creek.falls, ...creek.falls]) {
    const i = Math.min(creek.count, f + Math.floor(r() * 4) - 1);
    const across = range(r, 0.26, 0.55);
    const [x, z] = beside(i, (r() < 0.5 ? -1 : 1) * (creek.wide[i] as number) * range(r, 0.4, 0.85));
    if (F.podRoom(x, z) > across * 0.6 && things.room(x, z) > across * 0.8) place.addRock(x, z, across, { layer: across > 0.42 ? "major" : "minor" });
  }
  for (let i = 4; i < creek.count; i += 2 + Math.floor(r() * 5)) {
    const across = range(r, 0.08, 0.26);
    const [x, z] = beside(i, (r() < 0.5 ? -1 : 1) * ((creek.wide[i] as number) / 2 + range(r, -0.12, 0.3)));
    if (F.podRoom(x, z) > 0.2 && things.room(x, z) > across * 0.8) place.addRock(x, z, across);
  }
}
