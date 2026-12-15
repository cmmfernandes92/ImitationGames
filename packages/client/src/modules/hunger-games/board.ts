import type { SectorId } from "@ig/hunger-games/contract";
import type { Direction } from "./board/recipes/slots.ts";

/**
 * The arena's board as the screen needs it: hex keys, steps, rings and sectors. It repeats the engine's
 * geometry (the client imports only the module's types, ADR 24); a test holds the two together.
 */

/** The Cornucopia's hex. */
export const CORNUCOPIA = "0,0";
/** Hexes out from the Cornucopia to the edge. */
export const RADIUS = 3;

export const SECTORS: readonly SectorId[] = ["N", "NE", "SE", "S", "SW", "NW"];

/** Each sector by what it is, as the engine names it. */
export const SECTOR_NAMES: Readonly<Record<SectorId, string>> = {
  N: "the forest",
  NE: "the mountains",
  SE: "the lagoon",
  S: "the jungle",
  SW: "the ruins",
  NW: "the pond",
};

/** The six steps, by the compass word a move uses. */
export const DIRECTIONS = [
  { name: "north", dq: 0, dr: -1 },
  { name: "northeast", dq: 1, dr: -1 },
  { name: "southeast", dq: 1, dr: 0 },
  { name: "south", dq: 0, dr: 1 },
  { name: "southwest", dq: -1, dr: 1 },
  { name: "northwest", dq: -1, dr: 0 },
] as const;

export type { Direction };

export const key = (q: number, r: number): string => `${q},${r}`;

export function parse(hex: string): { readonly q: number; readonly r: number } {
  const [q, r] = hex.split(",").map(Number);
  return { q: q ?? 0, r: r ?? 0 };
}

export const isDirection = (word: string): word is Direction => DIRECTIONS.some((d) => d.name === word);

/** The hex one step from `hex` the way named. */
export function neighbour(hex: string, way: Direction): string {
  const step = DIRECTIONS.find((d) => d.name === way) ?? DIRECTIONS[0];
  const { q, r } = parse(hex);
  return key(q + step.dq, r + step.dr);
}

/** Steps from the Cornucopia: 0 there, 3 on the outer ring. */
export function ringOf(hex: string): number {
  const { q, r } = parse(hex);
  return (Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2;
}

/** The sector a hex lies in; none for the Cornucopia. A border hex belongs to the clockwise wedge, as in the engine. */
export function sectorOf(hex: string): SectorId | null {
  if (ringOf(hex) === 0) return null;
  const { q, r } = parse(hex);
  const x = 1.5 * q;
  const y = Math.sqrt(3) * (r + q / 2);
  const bearing = ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;
  return SECTORS[Math.floor(((bearing + 30 + 1e-6) % 360) / 60) % 6] ?? null;
}

/** Every hex of the board. */
export const HEXES: readonly string[] = (() => {
  const all: string[] = [];
  for (let q = -RADIUS; q <= RADIUS; q++) for (let r = -RADIUS; r <= RADIUS; r++) if (Math.abs(q + r) <= RADIUS) all.push(key(q, r));
  return all;
})();

/** A sector's outer ring: what its landmark is. */
export const outerRing = (sector: SectorId): string[] => HEXES.filter((hex) => ringOf(hex) === RADIUS && sectorOf(hex) === sector);

/**
 * The hexes of a place as an event names it: "Cornucopia", "hex:q,r", a hex key, or a landmark ("the jungle's
 * outer ring"). An unknown name gives none.
 */
export function placeHexes(place: string): string[] {
  if (place === "Cornucopia") return [CORNUCOPIA];
  if (place.startsWith("hex:")) return [place.slice(4)];
  if (HEXES.includes(place)) return [place];
  const sector = SECTORS.find((id) => place.startsWith(SECTOR_NAMES[id]));
  return sector ? outerRing(sector) : [];
}

/** A 2D `[x, z]` point in the board's ground plane (metres; x east, z south). */
export type BoardPoint = readonly [number, number];

/** One hex cell on the board. */
export interface BoardCell {
  readonly key: string;
  readonly q: number;
  readonly r: number;
  readonly ring: number;
  readonly sector: SectorId | null;
}

/** The hex board built for a given radius. */
export interface Board {
  readonly radius: number;
  readonly keys: readonly string[];
  readonly cells: ReadonlyMap<string, BoardCell>;
}

/** A shared edge between two sectors (or bordering the Cornucopia hex). */
export interface SectorEdge {
  readonly at: [number, number];
  readonly along: [number, number];
  readonly length: number;
}

/** Assigned standing place on the table board. */
export interface AssignedSlot {
  readonly hex: string;
  readonly slot: number;
}

/** Options controlling reserved slots and fill order per hex. */
export interface AssignSlotsOptions {
  readonly taken?: Readonly<Record<string, readonly number[]>>;
  readonly order?: Readonly<Record<string, readonly number[]>>;
}

/** Hex-grid step distance between two axial hex keys. */
export function distance(a: string, b: string): number {
  const A = parse(a);
  const B = parse(b);
  const dq = A.q - B.q;
  const dr = A.r - B.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

/** A hex's centre `[x, z]` in metres for flat-top hexes of circumradius `size`. */
export function hexCentre(k: string, size: number): [number, number] {
  const { q, r } = parse(k);
  return [size * 1.5 * q, size * Math.sqrt(3) * (r + q / 2)];
}

/** Builds a radius-`radius` board of axial hexes, rings and clockwise-border sectors. */
export function buildBoard(radius: number): Board {
  const cells = new Map<string, BoardCell>();
  const keys: string[] = [];
  for (let q = -radius; q <= radius; q++) {
    for (let r = -radius; r <= radius; r++) {
      if (Math.abs(q + r) > radius) continue;
      const k = key(q, r);
      const ring = distance(k, CORNUCOPIA);
      const sector = ring > 0 ? sectorOf(k) : null;
      cells.set(k, { key: k, q, r, ring, sector });
      keys.push(k);
    }
  }
  return { radius, keys, cells };
}

/** Six corners of a flat-top hex about `[cx, cz]` in rising-angle order (`[sin a, cos a]`, as `Builder.prism` expects). */
export function hexOutline([cx, cz]: BoardPoint, size: number): [number, number][] {
  return Array.from({ length: 6 }, (_, i) => {
    const a = ((30 + 60 * i) * Math.PI) / 180;
    return [cx + Math.sin(a) * size, cz + Math.cos(a) * size];
  });
}

/** Edges where two sectors meet (and the border of the Cornucopia hex), each reported once. */
export function sectorEdges(board: Board, size: number): SectorEdge[] {
  const edges: SectorEdge[] = [];
  for (const k of board.keys) {
    const c = board.cells.get(k);
    if (!c) continue;
    const a = hexCentre(k, size);
    for (const d of DIRECTIONS) {
      const nk = key(c.q + d.dq, c.r + d.dr);
      const n = board.cells.get(nk);
      if (!n || n.sector === c.sector || k > nk) continue;
      const b = hexCentre(nk, size);
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const l = Math.hypot(dx, dz);
      edges.push({ at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], along: [-dz / l, dx / l], length: size });
    }
  }
  return edges;
}

/** Seven table-board slot offsets `[x, z]` from a hex's centre: slot 0 centre, slots 1..6 clockwise from north. */
export function hexSlots(size: number, reach = 0.58): [number, number][] {
  const r = size * (Math.sqrt(3) / 2) * reach;
  return [[0, 0], ...Array.from({ length: 6 }, (_, i): [number, number] => {
    const a = (i * Math.PI) / 3;
    return [Math.sin(a) * r, -Math.cos(a) * r];
  })];
}

/** Assigns standing slots on the table board in seat order, respecting reserved `taken` slots and per-hex fill `order`. */
export function assignSlots(
  positions: readonly (readonly [string, string])[],
  { taken = {}, order = {} }: AssignSlotsOptions = {},
): Map<string, AssignedSlot> {
  const used = new Map<string, Set<number>>();
  const out = new Map<string, AssignedSlot>();
  for (const [id, hex] of positions) {
    let mine = used.get(hex);
    if (!mine) {
      mine = new Set(taken[hex] ?? []);
      used.set(hex, mine);
    }
    const slot = [0, ...(order[hex] ?? [1, 2, 3, 4, 5, 6])].find((s) => !mine.has(s));
    if (slot === undefined) throw new Error(`hex ${hex} has no slot left for ${id}`);
    mine.add(slot);
    out.set(id, { hex, slot });
  }
  return out;
}
