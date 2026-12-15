import type { HungerGamesConfig, SectorId, Terrain } from "./config.ts";
import { SECTOR_IDS } from "./config.ts";

/**
 * The arena (HG1-BOARD-1): 37 hexes in axial coordinates, flat-top, north up. A hex's key "q,r" is for
 * the engine and for telling hexes apart; players are told places by name (placeLabel, moveWords).
 */

export interface Cell {
  readonly key: string;
  readonly q: number;
  readonly r: number;
  /** Steps from the Cornucopia: 0 for the Cornucopia, then 1 (by it), 2 (middle), 3 (outer ring). */
  readonly ring: number;
  readonly sector: SectorId | null;
  readonly terrain: Terrain;
  /** The landmark this hex belongs to ("the forest's outer ring"), if any. */
  readonly landmark: string | null;
}

export interface Board {
  readonly cells: ReadonlyMap<string, Cell>;
  /** Every hex key, in a fixed order. */
  readonly keys: readonly string[];
  readonly landmarkHexes: ReadonlyMap<string, readonly string[]>;
  readonly sectorHexes: ReadonlyMap<SectorId, readonly string[]>;
}

export const SECTORS: readonly SectorId[] = SECTOR_IDS;

/** The sectors are named by what they are, as in the 3D arena; there are no other place names. */
export const SECTOR_NAMES: Readonly<Record<SectorId, string>> = {
  N: "the forest",
  NE: "the mountains",
  SE: "the lagoon",
  S: "the jungle",
  SW: "the ruins",
  NW: "the pond",
};

/** "The forest": a name at the start of a sentence. */
export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
/** "the forest's", "the mountains'". */
export const possessive = (name: string): string => `${name}${name.endsWith("s") ? "'" : "'s"}`;
/** A landmark's name: its sector's outer ring. */
export const landmarkName = (sector: SectorId): string => `${possessive(SECTOR_NAMES[sector])} outer ring`;

/** The six steps, by the compass word a move id uses. */
export const DIRS = [
  { name: "north", dq: 0, dr: -1 },
  { name: "northeast", dq: 1, dr: -1 },
  { name: "southeast", dq: 1, dr: 0 },
  { name: "south", dq: 0, dr: 1 },
  { name: "southwest", dq: -1, dr: 1 },
  { name: "northwest", dq: -1, dr: 0 },
] as const;

export const CORNUCOPIA = "0,0";
export const key = (q: number, r: number): string => `${q},${r}`;

export function parse(k: string): { q: number; r: number } {
  const [q, r] = k.split(",").map(Number);
  return { q: q ?? 0, r: r ?? 0 };
}

export function distance(a: string, b: string): number {
  const A = parse(a);
  const B = parse(b);
  const dq = A.q - B.q;
  const dr = A.r - B.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

export function pixel(k: string, size: number): { x: number; y: number } {
  const { q, r } = parse(k);
  return { x: size * 1.5 * q, y: size * Math.sqrt(3) * (r + q / 2) };
}

/** Compass bearing from the centre, 0 = north, clockwise, in degrees. */
function bearing(k: string): number {
  const { x, y } = pixel(k, 1);
  const deg = (Math.atan2(x, -y) * 180) / Math.PI;
  return (deg + 360) % 360;
}

const boards = new WeakMap<HungerGamesConfig, Board>();

/** The board a config describes. Built once per config object; a board is never changed. */
export function boardFor(config: HungerGamesConfig): Board {
  let board = boards.get(config);
  if (!board) boards.set(config, (board = buildBoard(config)));
  return board;
}

export function buildBoard(config: HungerGamesConfig): Board {
  const R = config.boardRadius;
  const cells = new Map<string, Cell & { terrain: Terrain; landmark: string | null }>();
  const keys: string[] = [];
  for (let q = -R; q <= R; q++) {
    for (let r = -R; r <= R; r++) {
      if (Math.abs(q + r) > R) continue;
      const k = key(q, r);
      const ring = distance(k, CORNUCOPIA);
      let sector: SectorId | null = null;
      if (ring > 0) {
        // A sector is the wedge [axis − 30°, axis + 30°); a border hex goes to the clockwise wedge, so each sector
        // keeps its axis hex plus the border hex on its anticlockwise side.
        const index = Math.floor(((bearing(k) + 30 + 1e-6) % 360) / 60) % 6;
        sector = SECTORS[index] ?? null;
      }
      cells.set(k, { key: k, q, r, ring, sector, terrain: ring === 0 ? "cornucopia" : "plains", landmark: null });
      keys.push(k);
    }
  }
  const sectorHexes = new Map<SectorId, string[]>();
  for (const s of SECTORS) sectorHexes.set(s, keys.filter((k) => cells.get(k)?.sector === s));

  const landmarkHexes = new Map<string, string[]>();
  for (const lm of config.landmarks) {
    const hexes = lm.hexKeys ?? landmarkCluster(cells, sectorHexes.get(lm.sector) ?? [], lm.sector, lm.hexes, R);
    for (const k of hexes) {
      const c = cells.get(k);
      if (!c) throw new Error(`landmark of ${lm.sector}: no hex ${k}`);
      c.terrain = lm.terrain;
      c.landmark = landmarkName(lm.sector);
    }
    landmarkHexes.set(landmarkName(lm.sector), hexes);
  }
  return { cells, keys, landmarkHexes, sectorHexes };
}

/** A landmark grows along the outer edge first: outer axis hex, clockwise outer neighbour, anticlockwise outer neighbour, then the middle axis hex. */
function landmarkCluster(cells: ReadonlyMap<string, Cell>, hexes: readonly string[], sector: SectorId, n: number, R: number): string[] {
  const axis = SECTORS.indexOf(sector) * 60;
  const off = (k: string) => {
    let d = bearing(k) - axis;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    return d;
  };
  const ringOf = (k: string) => cells.get(k)?.ring;
  const outer = hexes.filter((k) => ringOf(k) === R);
  const mid = hexes.filter((k) => ringOf(k) === R - 1);
  const picked = [
    outer.find((k) => Math.abs(off(k)) < 1),
    outer.find((k) => off(k) > 1),
    outer.find((k) => off(k) < -1),
    mid.find((k) => Math.abs(off(k)) < 1),
  ];
  return picked.slice(0, n).map((k) => {
    if (!k) throw new Error(`sector ${sector} has no room for a landmark of ${n} hexes`);
    return k;
  });
}

export function cell(board: Board, k: string): Cell {
  const c = board.cells.get(k);
  if (!c) throw new Error(`no hex ${k}`);
  return c;
}

export function neighbours(board: Board, k: string): string[] {
  const { q, r } = parse(k);
  return DIRS.map((d) => key(q + d.dq, r + d.dr)).filter((n) => board.cells.has(n));
}

export function hexesWithin(board: Board, k: string, range: number): string[] {
  return board.keys.filter((x) => distance(k, x) <= range);
}

/** The hexes of one sector. */
export function sectorHexes(board: Board, sector: SectorId): readonly string[] {
  return board.sectorHexes.get(sector) ?? [];
}

/**
 * HG1-LOOT-1: where the stock a tribute on hex `k` draws from is kept. The Cornucopia has its own; a
 * landmark's stock is dealt across its hexes at setup, so each landmark hex keeps its own, named by
 * the hex's key. Plains keep none (only piles).
 */
export function stockPlace(board: Board, k: string): string | null {
  const c = board.cells.get(k);
  if (!c) return null;
  if (c.terrain === "cornucopia") return "Cornucopia";
  return c.landmark ? k : null;
}

/** HG1-NIGHT-1: a place for camping and muttations: a landmark (any of its hexes), the Cornucopia, or, on plains, the single hex. */
export function campPlace(board: Board, k: string): string {
  const c = cell(board, k);
  if (c.terrain === "cornucopia") return "Cornucopia";
  if (c.landmark) return c.landmark;
  return `hex:${k}`;
}

export function campPlaceLabel(place: string): string {
  if (place === "Cornucopia") return "the Cornucopia";
  // A plains place is named by its hex, since plains hexes have no names.
  if (place.startsWith("hex:")) return `the plains at hex ${place.slice(4)}`;
  return place;
}

/** Where a hex is, by name: "the Cornucopia", "the forest, by the Cornucopia", "the forest, middle ring", "the forest's outer ring". */
export function placeLabel(board: Board, k: string): string {
  const c = cell(board, k);
  if (c.terrain === "cornucopia" || !c.sector) return "the Cornucopia";
  if (c.landmark) return c.landmark;
  return `${SECTOR_NAMES[c.sector]}, ${c.ring === 1 ? "by the Cornucopia" : "middle ring"}`;
}

export function hexLabel(board: Board, k: string, withId = false): string {
  const c = cell(board, k);
  const id = withId ? ` [hex ${k}]` : "";
  if (c.terrain === "cornucopia") return `the Cornucopia${id}`;
  return `${placeLabel(board, k)} (${c.terrain})${id}`;
}

/** The compass word of a step from one hex to a neighbour, or null if they aren't neighbours. */
export function directionTo(from: string, to: string): string | null {
  const A = parse(from);
  const B = parse(to);
  return DIRS.find((d) => A.q + d.dq === B.q && A.r + d.dr === B.r)?.name ?? null;
}
