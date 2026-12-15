import * as THREE from "three";
import { lerp } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import type { SurroundDataBaker } from "../../../../../../../stage/kit/land/recipes/still-water.ts";
import type { DeciduousClearanceKind } from "../../../../../../../stage/kit/nature/recipes/deciduous.ts";
import type { PondTiles } from "../../../../../../../stage/kit/recipes/pond-atlas.ts";
import { stand, type PlotLayer } from "../../../../../board/recipes/plots.ts";
import type { FrameHex, SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { SectorPlotCollector } from "../../../../../board/recipes/sector-plots.ts";
import { hexInset } from "../../../../../board/recipes/slots.ts";
import type { MereConfig, PondMaterialKey } from "./config.ts";
import type { PondLand } from "./land-spec.ts";

/**
 * Spatial predicates, sightline corridors, rim-spot finder, geometry stamping, and mirror baking helpers for pond props.
 */

/** Cached standing position of a sector slot for occlusion and trespass checks. */
export interface ShelfSpot {
  readonly x: number;
  readonly z: number;
  readonly y: number;
  readonly name: string;
  readonly hex: FrameHex;
}

/** Placement transform and material options for stamping foliage geometry. */
export interface GrowOptions {
  readonly y?: number;
  readonly turn?: number;
  readonly scale?: number;
  readonly lean?: readonly [number, number];
  readonly tint?: readonly [number, number, number] | null;
  readonly layer?: PlotLayer;
  readonly reach?: number;
  readonly shadow?: boolean;
  readonly material?: PondMaterialKey;
}

/** Inputs required to initialize shared placement, sightline, and trespass helpers. */
export interface PondPlacementInputs {
  readonly O: MereConfig;
  readonly F: SectorFrame;
  readonly size: number;
  readonly clear: number;
  readonly land: PondLand;
  readonly things: SectorPlotCollector<PondMaterialKey>;
  readonly tiles: PondTiles;
  readonly surround: SurroundDataBaker;
  readonly r: () => number;
}

/** Shared placement context passed across rock, tree, plant, scatter, and verify builders. */
export interface PondPlacement {
  readonly r: () => number;
  readonly rseed: () => number;
  readonly clear: number;
  readonly HEAD: number;
  readonly column: number;
  readonly EYE: readonly [number, number, number];
  readonly shelves: readonly ShelfSpot[];
  readonly said2: { depth: number; shore: number; rock: number };
  readonly found: { way: number; over: number };
  inSector(x: number, z: number): boolean;
  onBoard(x: number, z: number): boolean;
  somewhere(h: FrameHex): [number, number];
  slope(x: number, z: number, e?: number): number;
  lie(x: number, z: number): { depth: number; shore: number; rock: number };
  may(x: number, z: number, reach?: number, opts?: { readonly wade?: number }): boolean;
  stays(what: string, x: number, z: number, reach: number, opts?: { readonly over?: number }): boolean;
  hides(x: number, z: number, half?: number, top?: number): boolean;
  offView(x: number, z: number): number;
  sightRoom(x: number, z: number): number;
  lowEnough(x: number, z: number, top: number): boolean;
  tintOf(g: THREE.BufferGeometry, t: readonly [number, number, number] | null): THREE.BufferGeometry;
  asLeaf(g: THREE.BufferGeometry): THREE.BufferGeometry;
  grow(shape: THREE.BufferGeometry, x: number, z: number, opts?: GrowOptions): ReturnType<SectorPlotCollector<PondMaterialKey>["add"]>;
  mirrored(geometry: THREE.BufferGeometry, colour: readonly [number, number, number], opts?: { readonly every?: number; readonly radius?: number }): void;
  openAt(x: number, y: number, z: number, what?: DeciduousClearanceKind): number;
  trespass(geometry: THREE.BufferGeometry, head?: number): { way: number; over: number };
  rimSpots(insets: readonly number[]): { x: number; z: number; room: number }[];
}

/** Builds all placement rules, sightline checks, trespass detectors, and rim-spot queries. */
export function makePondPlacement({ O, F, size, clear, land, things, tiles, surround, r }: PondPlacementInputs): PondPlacement {
  const { S, away, hexAt } = F;
  const { RIM, FOREIGN } = F.edges;
  const height = land.height;
  const W = land.level;

  const rseed = (): number => Math.floor(r() * 1e6);
  const inSector = (x: number, z: number): boolean => !!hexAt(x, z);
  const somewhere = (h: FrameHex): [number, number] => {
    const a = r() * 6.28;
    const d = S * 0.97 * Math.sqrt(r());
    return [h.c[0] + Math.cos(a) * d, h.c[1] + Math.sin(a) * d];
  };
  const slope = (x: number, z: number, e = 0.2): number => Math.hypot(height(x + e, z) - height(x - e, z), height(x, z + e) - height(x, z - e)) / (2 * e);

  const onBoard = (x: number, z: number): boolean => {
    const [wx, wz] = F.toWorld(x, z);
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
  };

  const said2 = { depth: 0, shore: 0, rock: 0 };
  const lie = (x: number, z: number) => {
    const s = land.sample(x, z);
    said2.depth = s.depth;
    said2.shore = s.shore;
    said2.rock = s.rock;
    return said2;
  };
  const may = (x: number, z: number, reach = 0, { wade = 0 } = {}): boolean => {
    const h = hexAt(x, z);
    if (!h || hexInset(x - h.c[0], z - h.c[1], S) < 0.05) return false;
    if (F.podRoom(x, z) < reach || away(FOREIGN, x, z) < reach + 0.12) return false;
    if (h.role !== "landmark") return things.room(x, z) >= reach + 0.03 && land.puddleAt(x, z) <= 0;
    if (away(RIM, x, z) < 0.4 + reach * 0.5) return false;
    const s = lie(x, z);
    return s.depth <= wade && slope(x, z, 0.12 + reach * 0.5) < 0.8;
  };
  const stays = (what: string, x: number, z: number, reach: number, { over = reach } = {}): boolean => {
    let ok = true;
    if (things.room(x, z) < reach) { console.warn(`pond: ${what} at ${x.toFixed(1)}, ${z.toFixed(1)} reaches ${(reach - things.room(x, z)).toFixed(2)} m into a slot's clear disc`); ok = false; }
    if (F.podRoom(x, z) < Math.min(reach, 0.5) - 0.2) { console.warn(`pond: ${what} at ${x.toFixed(1)}, ${z.toFixed(1)} stands on a pod's place`); ok = false; }
    if (away(FOREIGN, x, z) < over + 0.1) { console.warn(`pond: ${what} at ${x.toFixed(1)}, ${z.toFixed(1)} reaches over another sector's line`); ok = false; }
    return ok;
  };

  const HEAD = 1.25;
  const column = (clear - 0.06) ** 2;
  const shelves: ShelfSpot[] = F.spots.map((s) => ({ x: s.x, z: s.z, y: land.standing(s.x, s.z), name: `${s.hex.name}.S${s.slot}`, hex: s.hex }));
  const EYE: [number, number, number] = [0.6, 0.55, -4.7];
  const hides = (x: number, z: number, half = 0.55, top = 9): boolean => {
    for (const s of shelves) {
      if (s.hex.role !== "landmark") continue;
      const dx = EYE[0] - s.x;
      const dz = EYE[2] - s.z;
      const len = Math.hypot(dx, dz);
      const t = ((x - s.x) * dx + (z - s.z) * dz) / len;
      if (t < 0.5 || t > 9 || Math.abs((x - s.x) * dz - (z - s.z) * dx) / len > half) continue;
      if (top > lerp(s.y + 0.25, EYE[1], t / len)) return true;
    }
    return false;
  };
  const views = O.views.to.map(([x, z]) => {
    const dx = x - EYE[0];
    const dz = z - EYE[2];
    const len = Math.hypot(dx, dz);
    return { dx: dx / len, dz: dz / len, len };
  });
  const offView = (x: number, z: number): number => {
    let least = Infinity;
    for (const v of views) {
      const t = (x - EYE[0]) * v.dx + (z - EYE[2]) * v.dz;
      if (t < 10 || t > v.len + 0.5) continue;
      least = Math.min(least, Math.abs((x - EYE[0]) * v.dz - (z - EYE[2]) * v.dx) - O.views.wide * t);
    }
    return least;
  };

  const FAN = 96;
  const fanFrom = -1.25;
  const fanStep = 2.5 / FAN;
  const nearWater = new Float32Array(FAN + 1).fill(Infinity);
  for (let i = 0; i <= FAN; i++) {
    const a = fanFrom + i * fanStep;
    const dx = Math.sin(a), dz = -Math.cos(a);
    for (let d = 14; d < 46; d += 0.2) {
      if (land.sample(EYE[0] + dx * d, EYE[2] + dz * d).depth > 0.01) { nearWater[i] = d; break; }
    }
  }
  const sightRoom = (x: number, z: number): number => {
    const dx = x - EYE[0];
    const dz = z - EYE[2];
    const d = Math.hypot(dx, dz);
    const i = Math.round((Math.atan2(dx, -dz) - fanFrom) / fanStep);
    let near = Infinity;
    for (let j = Math.max(0, i - 1); j <= Math.min(FAN, i + 1); j++) near = Math.min(near, nearWater[j] as number);
    return d > near - 0.3 ? Infinity : EYE[1] - (EYE[1] - W) * (d / near) - 0.012;
  };
  const lowEnough = (x: number, z: number, top: number): boolean => top <= sightRoom(x, z) || r() < O.views.keep;

  const tintOf = (g: THREE.BufferGeometry, t: readonly [number, number, number] | null): THREE.BufferGeometry => {
    if (t) {
      const c = g.attributes.color as THREE.BufferAttribute;
      for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * t[0], c.getY(i) * t[1], c.getZ(i) * t[2]);
    }
    return g;
  };
  const asLeaf = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
    const n = g.attributes.position!.count;
    const uv = new Float32Array(n * 2);
    const u = (tiles.plain[0] + tiles.plain[2]) / 2;
    const v = (tiles.plain[1] + tiles.plain[3]) / 2;
    for (let i = 0; i < n; i++) {
      uv[i * 2] = u;
      uv[i * 2 + 1] = v;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", g.attributes.position!);
    out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    out.setAttribute("aBend", g.attributes.aBend!);
    out.setAttribute("color", g.attributes.color!);
    out.setAttribute("normal", g.attributes.normal!);
    if (g.index) out.setIndex(g.index);
    return out;
  };
  const grow = (
    shape: THREE.BufferGeometry,
    x: number,
    z: number,
    { y = height(x, z), turn = r() * 6.28, scale = 1, lean = [0, 0] as readonly [number, number], tint = null as readonly [number, number, number] | null, layer = "minor" as PlotLayer, reach = 0, shadow = true, material = "leaf" as PondMaterialKey }: GrowOptions = {},
  ) => things.add(x, z, material, tintOf(stand(shape, { at: [x, y, z], turn, lean, scale }), tint), { layer, reach, shadow });
  const mirrored = (geometry: THREE.BufferGeometry, colour: readonly [number, number, number], { every = 3, radius = 0.32 } = {}): void => {
    const p = geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i += every) {
      const y = p.getY(i) - W;
      if (y > 0.05) surround.stamp(p.getX(i), p.getZ(i), radius, y, colour);
    }
  };

  const openAt = (x: number, y: number, z: number, what: DeciduousClearanceKind = "bunch"): number => {
    const bunch = what === "bunch";
    if (what === "limb") {
      if (!inSector(x, z)) return onBoard(x, z) || away(FOREIGN, x, z) < 0.6 ? 0 : 1;
      return away(FOREIGN, x, z) < 0.6 || (things.room(x, z) < 0.1 && y - land.standing(x, z) < 2.6) ? 0 : 1;
    }
    if (!inSector(x, z)) return !onBoard(x, z) && away(FOREIGN, x, z) > (bunch ? 1.7 : 1.0) ? 1 : 0;
    if (away(FOREIGN, x, z) < (bunch ? 1.6 : 0.95)) return 0;
    const room = things.room(x, z);
    if (what === "leaf") return room < -0.2 ? 0 : 1;
    if (what === "strand") return room < 0.3 ? 0 : 1;
    return room < 0.6 ? 0 : room < 1.2 ? 0.6 : 1;
  };
  const found = { way: 0, over: 0 };
  const trespass = (geometry: THREE.BufferGeometry, head = HEAD) => {
    const p = geometry.attributes.position as THREE.BufferAttribute;
    found.way = 0;
    found.over = 0;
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
        if (dx * dx + dz * dz < column) {
          if (p.getY(i) - s.y < head) found.way++;
          break;
        }
      }
    }
    return found;
  };

  const alongRim = RIM.map((seg) => {
    const len = Math.hypot(seg[2] - seg[0], seg[3] - seg[1]);
    const tx = (seg[2] - seg[0]) / len;
    const tz = (seg[3] - seg[1]) / len;
    const side = inSector(seg[0] + tx * len * 0.5 - tz * 0.5, seg[1] + tz * len * 0.5 + tx * 0.5) ? 1 : -1;
    const nx = -tz * side;
    const nz = tx * side;
    return { len, at: (s: number, inset: number): [number, number] => [seg[0] + tx * s + nx * inset, seg[1] + tz * s + nz * inset] };
  });
  const rimSpots = (insets: readonly number[]) => {
    const spots: { x: number; z: number; room: number }[] = [];
    for (const edge of alongRim) {
      for (let s = 0.5; s < edge.len - 0.4; s += 0.45) {
        for (const inset of insets) {
          const [x, z] = edge.at(s, inset);
          if (inSector(x, z)) spots.push({ x, z, room: Math.min(things.room(x, z) - 0.2, F.podRoom(x, z) - 0.3, away(FOREIGN, x, z) - 3.0) + 0.35 * r() });
        }
      }
    }
    return spots.sort((a, b) => b.room - a.room);
  };

  return {
    r, rseed, clear, HEAD, column, EYE, shelves, said2, found,
    inSector, onBoard, somewhere, slope, lie, may, stays, hides, offView, sightRoom, lowEnough,
    tintOf, asLeaf, grow, mirrored, openAt, trespass, rimSpots,
  };
}
