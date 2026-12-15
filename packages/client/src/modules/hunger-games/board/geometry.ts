import type { SectorId } from "@ig/hunger-games/contract";
import { CORNUCOPIA, DIRECTIONS, distance, hexCentre, key, parse, SECTORS, type Direction } from "../board.ts";
import type { HexRole } from "./recipes/sector-frame.ts";
import { CLEAR, type RingSlot } from "./recipes/slots.ts";

/**
 * Full-size arena board geometry: the 37 hexes, their centres, roles, edges, and inward links, mirroring the
 * engine's board rules on top of `board.ts` and `board/slots.ts`. Points are `[x, z]` in metres (x east, z south).
 */

export { CORNUCOPIA, distance, key, parse, SECTORS };
export { hexCentre as centreOf };

/** Compass label for each sector, used on maps and debug overlays. */
export const SECTOR_COMPASS_NAMES: Readonly<Record<SectorId, string>> = {
  N: "North",
  NE: "Northeast",
  SE: "Southeast",
  S: "South",
  SW: "Southwest",
  NW: "Northwest",
};

/** Compass bearing of each sector's midline in degrees clockwise from north. */
export const SECTOR_AXIS: Readonly<Record<SectorId, number>> = {
  N: 0,
  NE: 60,
  SE: 120,
  S: 180,
  SW: 240,
  NW: 300,
};

/** Ring number to arena role name. */
export type { HexRole };

export const ROLES: Readonly<Record<1 | 2 | 3, Exclude<HexRole, "cornucopia">>> = {
  1: "inner",
  2: "middle",
  3: "landmark",
};

/** Radius in metres of the clear disc around each slot's centre where props make way for an orb. */
export { CLEAR };

/** Neighbour step with the ring slot facing that edge. */
export interface BoardDir {
  readonly name: Direction;
  readonly dq: number;
  readonly dr: number;
  readonly slot: RingSlot;
}

const DIR_SLOTS: Readonly<Record<Direction, RingSlot>> = {
  north: 2,
  northeast: 1,
  southeast: 6,
  south: 5,
  southwest: 4,
  northwest: 3,
};

/** The six axial neighbour steps in engine order, paired with the facing ring slot. */
export const DIRS: readonly BoardDir[] = DIRECTIONS.map((d) => ({ ...d, slot: DIR_SLOTS[d.name] }));

/** One edge of a board hex, pointing toward the neighbour across ring slot `slot`. */
export interface HexEdge {
  readonly slot: RingSlot;
  readonly dir: Direction;
  readonly key: string | null;
  readonly ring: number | null;
  readonly sector: SectorId | null;
  readonly role: HexRole | null;
}

/** Full-size arena hex entry returned by `boardHexes`. */
export interface BoardHex {
  readonly key: string;
  readonly q: number;
  readonly r: number;
  readonly ring: number;
  readonly sector: SectorId | null;
  readonly role: HexRole;
  readonly centre: [number, number];
  /** Unit `[x, z]` vector pointing from this hex's centre toward the Cornucopia. */
  readonly toCornucopia: [number, number];
  /** The inward-facing edge (null on the Cornucopia hex). */
  inward: { readonly slot: RingSlot; readonly key: string } | null;
  /** Six edges sorted by ring slot `1..6`. */
  edges: HexEdge[];
}

/** Compass bearing of hex `k` from the Cornucopia in degrees clockwise from north `[0, 360)`. */
export function bearing(k: string): number {
  const [x, z] = hexCentre(k, 1);
  return ((Math.atan2(x, -z) * 180) / Math.PI + 360) % 360;
}

/** Builds all hexes of a radius-`R` arena board with circumradius `size` (metres). */
export function boardHexes(size: number, R = 3): BoardHex[] {
  const cells = new Map<string, BoardHex>();
  for (let q = -R; q <= R; q++) {
    for (let r = -R; r <= R; r++) {
      if (Math.abs(q + r) > R) continue;
      const k = key(q, r);
      const ring = distance(k, CORNUCOPIA);
      const sector = ring === 0 ? null : (SECTORS[Math.floor(((bearing(k) + 30 + 1e-6) % 360) / 60) % 6] ?? null);
      const centre = hexCentre(k, size);
      const len = Math.hypot(centre[0], centre[1]) || 1;
      const role: HexRole = ring === 0 ? "cornucopia" : (ROLES[ring as 1 | 2 | 3] ?? "landmark");
      cells.set(k, {
        key: k,
        q,
        r,
        ring,
        sector,
        role,
        centre,
        toCornucopia: [-centre[0] / len, -centre[1] / len],
        inward: null,
        edges: [],
      });
    }
  }
  for (const c of cells.values()) {
    c.edges = DIRS.map((d): HexEdge => {
      const n = cells.get(key(c.q + d.dq, c.r + d.dr));
      return {
        slot: d.slot,
        dir: d.name,
        key: n?.key ?? null,
        ring: n?.ring ?? null,
        sector: n?.sector ?? null,
        role: n?.role ?? null,
      };
    }).sort((a, b) => a.slot - b.slot);
    if (c.ring === 0) {
      c.inward = null;
      continue;
    }
    const nearer = c.edges.filter((e): e is HexEdge & { readonly key: string } => e.key !== null && e.ring === c.ring - 1);
    const pick = nearer.find((e) => e.sector === c.sector || e.ring === 0) ?? nearer[0];
    if (pick) c.inward = { slot: pick.slot, key: pick.key };
  }
  return [...cells.values()];
}

/** Returns the hexes of sector `id`, outer ring first and ascending bearing within each ring. */
export function sectorHexes(hexes: readonly BoardHex[], id: SectorId): BoardHex[] {
  return hexes.filter((h) => h.sector === id).sort((a, b) => b.ring - a.ring || bearing(a.key) - bearing(b.key));
}
