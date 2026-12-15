import { LOOKS } from "../../cast/looks.ts";
import { merge, type Loose } from "../../stage/kit/recipes/layout-util.ts";
import { buildBoard, CORNUCOPIA } from "./board.ts";
import { ARENA_DEFAULTS, TERRAINS } from "./layout/defaults.ts";
import type { ArenaLayout, ArenaLayoutSource, ResolvedArenaTribute } from "./layout/types.ts";

/**
 * Typed layout data, defaults, terrain stone mapping, resolution and validation for the Gamemakers' arena room
 * (hall, table, hex board, miniatures, dome, lighting and post-processing).
 */

export {
  SECTOR_COLOURS,
  type ArenaHallSpec,
  type ArenaLayout,
  type ArenaLayoutSource,
  type ArenaTableSpec,
  type ArenaTributeSpec,
  type ResolvedArenaTribute,
  type SectorSpec,
  type TerrainKind,
} from "./layout/types.ts";
export { ARENA_DEFAULTS, TERRAINS } from "./layout/defaults.ts";

/** Resolves a partial arena layout against `ARENA_DEFAULTS` and validates tributes and terrain keys. */
export function resolveArena(source: ArenaLayoutSource = {}): ArenaLayout {
  const L = merge(structuredClone(ARENA_DEFAULTS), structuredClone(source) as Loose<ArenaLayout>) as ArenaLayout;
  const board = buildBoard(L.board.radius);
  const seen = new Set<string>();
  const tributes: ResolvedArenaTribute[] = (source.tributes ?? L.tributes).map((t, i) => {
    const r: ResolvedArenaTribute = { ...t, id: t.id ?? `t${i + 1}` };
    if (!r.look && !(r.character in LOOKS)) throw new Error(`arena "${L.name}": unknown character "${r.character}"`);
    if (!board.cells.has(r.hex)) throw new Error(`arena "${L.name}": ${r.id} is on "${r.hex}", which is not a hex of a radius-${L.board.radius} board`);
    if (seen.has(r.id)) throw new Error(`arena "${L.name}": the id "${r.id}" is used twice`);
    seen.add(r.id);
    return r;
  });
  for (const [hex, terrain] of Object.entries(L.board.terrain)) {
    if (!board.cells.has(hex)) throw new Error(`arena "${L.name}": terrain is given for "${hex}", which is not a hex`);
    if (!(terrain in TERRAINS)) throw new Error(`arena "${L.name}": unknown terrain "${terrain}"`);
  }
  return { ...L, tributes };
}

/** Returns non-fatal warnings for a resolved arena layout (overcrowded hexes, slot overhang, tight hall clearances). */
export function checkArena(L: ArenaLayout): string[] {
  const warn: string[] = [];
  const count: Record<string, number> = {};
  for (const t of L.tributes) count[t.hex] = (count[t.hex] ?? 0) + 1;
  for (const [hex, n] of Object.entries(count)) {
    const room = hex === CORNUCOPIA ? 6 : 7;
    if (n > room) warn.push(`hex ${hex}: ${n} miniatures, but only ${room} slots`);
  }
  if (L.tributes.length > 6) warn.push(`${L.tributes.length} tributes: the game seats 2 to 6`);
  const apothem = L.board.hex * (Math.sqrt(3) / 2);
  if (L.board.slotReach * apothem + L.miniature.radius * 1.12 > apothem) warn.push("board.slotReach: a miniature in a ring slot would stand over the edge of its hex");
  if (L.hall.nave / 2 < L.board.hex * (2 * L.board.radius + 1) + 2) warn.push("hall.nave: the piers stand close to the table");
  if (L.hall.ends[2] + L.hall.pier.width > L.hall.nave / 2 + L.hall.pier.proud - 0.6) warn.push("hall.ends: the end walls have no room for their outer bays");
  return warn;
}
