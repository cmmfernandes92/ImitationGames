import type { SeatId } from "@ig/core/domain";
import { cell, distance, hexesWithin, type Board } from "./board.ts";
import type { Terrain } from "./config.ts";
import { configOf, tribute, type HungerGamesState, type TributeState } from "./state.ts";
import type { Item, Weapon } from "./types.ts";

/** Rule helpers shared by the phases, the briefings and the scripted agents. */

/** HG1-NIGHT-4: is this hex closed? A sector closes from its outer ring inward, one ring a night. */
export function hexClosed(s: HungerGamesState, board: Board, hex: string): boolean {
  const c = board.cells.get(hex);
  if (!c?.sector) return false;
  const sec = s.sectors[c.sector];
  return sec.status === "closed" || (sec.front !== null && c.ring >= sec.front);
}

/** Does this hex close tonight (the next ring of a closing sector)? */
export function hexClosesTonight(s: HungerGamesState, board: Board, hex: string): boolean {
  const c = board.cells.get(hex);
  if (!c?.sector) return false;
  const sec = s.sectors[c.sector];
  return sec.status === "closing" && sec.front !== null && c.ring === sec.front - 1;
}

export function terrainAt(board: Board, hex: string): Terrain {
  return cell(board, hex).terrain;
}

/** HG1-SIGHT-1: sight range from the observer's terrain; a spyglass used today adds range when asked for. */
export function sightRange(s: HungerGamesState, board: Board, t: TributeState, withSpyglass = false): number {
  const config = configOf(s);
  const base = config.sight[terrainAt(board, t.hex)] ?? 0;
  return base + (withSpyglass && s.flags.spyglass[t.id] ? config.spyglassBonus : 0);
}

/** HG1-SIGHT-1: can `a` see `b` right now? Concealing terrain hides b except from its own hex, unless b spoke to a today. */
export function canSee(s: HungerGamesState, board: Board, a: TributeState, b: TributeState, withSpyglass = false): boolean {
  if (a.id === b.id || !a.alive || !b.alive) return false;
  if (distance(a.hex, b.hex) > sightRange(s, board, a, withSpyglass)) return false;
  if (configOf(s).concealTerrains.includes(terrainAt(board, b.hex)) && a.hex !== b.hex) {
    return (s.flags.revealed[b.id] ?? []).includes(a.id);
  }
  return true;
}

export function visibleHexes(s: HungerGamesState, board: Board, t: TributeState, withSpyglass = false): string[] {
  return hexesWithin(board, t.hex, sightRange(s, board, t, withSpyglass));
}

export function visibleTributes(s: HungerGamesState, board: Board, t: TributeState, withSpyglass = false): TributeState[] {
  return s.order.map((id) => tribute(s, id)).filter((b) => canSee(s, board, t, b, withSpyglass));
}

/** The living tributes who can see `t` right now, `t` first. */
export function watchersOf(s: HungerGamesState, board: Board, t: TributeState): SeatId[] {
  return [t.id, ...s.order.map((id) => tribute(s, id)).filter((w) => w.alive && w.id !== t.id && canSee(s, board, w, t)).map((w) => w.id)];
}

/**
 * HG1-TALK-1: two tributes are linked if either can see the other; a conversation is a connected
 * group of links, of two or more. Members are in seat order.
 */
export function talkGroups(s: HungerGamesState, board: Board): SeatId[][] {
  const living = s.order.map((id) => tribute(s, id)).filter((x) => x.alive);
  const parent = new Map<SeatId, SeatId>(living.map((x) => [x.id, x.id]));
  const find = (x: SeatId): SeatId => {
    let p = parent.get(x) ?? x;
    while (p !== (parent.get(p) ?? p)) p = parent.get(p) ?? p;
    parent.set(x, p);
    return p;
  };
  for (const a of living)
    for (const b of living)
      if (a.id < b.id && (canSee(s, board, a, b) || canSee(s, board, b, a))) parent.set(find(a.id), find(b.id));
  const groups = new Map<SeatId, SeatId[]>();
  for (const x of living) {
    const root = find(x.id);
    const group = groups.get(root) ?? [];
    group.push(x.id);
    groups.set(root, group);
  }
  return [...groups.values()].filter((g) => g.length >= 2);
}

// ---- items and weapons

/** Food and medicine kept for later take a slot too. */
export function hasFreeSlot(s: HungerGamesState, t: TributeState): boolean {
  return t.items.length < configOf(s).itemSlots;
}

export function hasArmour(t: TributeState): boolean {
  return t.items.some((i) => i.kind === "armour");
}

export function weaponDamage(s: HungerGamesState, w: Weapon): number {
  return configOf(s).weaponDamage[w];
}

/** HG1-RES-5: the weapon an attack uses: a bow against a neighbouring hex, otherwise the highest damage (a bow wins a tie with bare hands). */
export function bestWeapon(s: HungerGamesState, items: readonly Item[], targetAdjacent: boolean): Weapon {
  const has = (k: string) => items.some((i) => i.kind === k);
  if (targetAdjacent && has("bow")) return "bow";
  const options: Weapon[] = ["hands"];
  for (const w of ["knife", "spear", "bow"] as const) if (has(w)) options.push(w);
  options.sort((a, b) => weaponDamage(s, b) - weaponDamage(s, a) || (b === "bow" ? 1 : 0) - (a === "bow" ? 1 : 0));
  return options[0] ?? "hands";
}

export function hideAllowedAt(s: HungerGamesState, board: Board, hex: string): boolean {
  return configOf(s).hideTerrains.includes(terrainAt(board, hex));
}

/** HG1-SPOILS-1: does taking this pod need a free slot? Food and medicine used at once don't. */
export function needsSlot(s: HungerGamesState, t: TributeState, kind: string): boolean {
  const config = configOf(s);
  if (kind === "food") return t.food >= config.maxFood;
  if (kind === "medicine") return t.hearts >= config.maxHearts;
  return true;
}
