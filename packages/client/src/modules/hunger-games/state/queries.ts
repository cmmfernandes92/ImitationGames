import type { SeatId } from "@ig/core/domain";
import type { PodKind, SectorId } from "@ig/hunger-games/contract";
import { CORNUCOPIA } from "../board.ts";
import { QUIET, type HeldAside, type HungerGamesScreen, type Night, type ShownOf, type Tribute } from "./types.ts";

/**
 * Pure screen-state transition helpers, night-resolution utilities, and derived queries for Hunger Games state.
 */

/** Returns a shallow copy of `record` omitting `key`. */
export const without = <V>(record: Readonly<Record<string, V>>, key: string): Record<string, V> => {
  const { [key]: _, ...rest } = record;
  return rest;
};

/** Increments the closed pod count on `hex` by `n`. */
export const addPods = (pods: Readonly<Record<string, number>>, hex: string, n: number): Record<string, number> => ({
  ...pods,
  [hex]: (pods[hex] ?? 0) + n,
});

/** Updates one tribute's record if present in `state`. */
export function tribute(state: HungerGamesScreen, id: SeatId, change: Partial<Tribute>): HungerGamesScreen {
  const t = state.tributes[id];
  return t ? { ...state, tributes: { ...state.tributes, [id]: { ...t, ...change } } } : state;
}

/** The state without one half-held split event. */
export function unsplit(state: HungerGamesScreen, part: keyof HungerGamesScreen["split"]): HungerGamesScreen {
  const { [part]: _, ...rest } = state.split;
  return { ...state, split: rest };
}

/** Removes `kind` from a tribute's currently readied `out` items. */
export const putAway = (state: HungerGamesScreen, id: SeatId, kind: PodKind): HungerGamesScreen => ({
  ...state,
  out: { ...state.out, [id]: (state.out[id] ?? []).filter((k) => k !== kind) },
});

/** Appends a night event to the held `night` queue, optionally marking the Gamemakers' room visible. */
export function hold<K extends Exclude<keyof Night, "room">>(
  state: HungerGamesScreen,
  what: K,
  value: Night[K][number],
  room = state.night.room,
): HungerGamesScreen {
  return { ...state, night: { ...state.night, [what]: [...state.night[what], value], room } };
}

/** For how many nights each sector has been closing, as the arena shows it. */
export const fogNights = (state: HungerGamesScreen): Partial<Record<SectorId, number>> =>
  Object.fromEntries(Object.entries(state.closing).map(([id, first]) => [id, Math.max(0, state.nights - first + 1)]));

/** The state with the held moves made: every tribute stands where it went. */
export function settled(state: HungerGamesScreen): HungerGamesScreen {
  if (!state.moves.length) return state;
  let s: HungerGamesScreen = { ...state, moves: [] };
  for (const m of state.moves) s = tribute(s, m.seat, m.to);
  return s;
}

/** The night's hunger, shown: the cards take it all at once. */
export function hungered(state: HungerGamesScreen): HungerGamesScreen {
  let s = state;
  for (const e of state.night.hunger) s = tribute(s, e.tribute, { food: e.foodAfter, hearts: e.heartsAfter });
  return { ...s, night: { ...s.night, hunger: [] } };
}

/** Applies a single `damaged` event to a tribute's hearts. */
export const hurtBy = (state: HungerGamesScreen, e: ShownOf<"damaged">): HungerGamesScreen => tribute(state, e.tribute, { hearts: e.heartsAfter });
/** Marks `seat` dead with zero hearts and clears its readied items. */
export const diedBy = (state: HungerGamesScreen, seat: SeatId): HungerGamesScreen => ({ ...tribute(state, seat, { alive: false, hearts: 0 }), out: without(state.out, seat) });

/** What is left of a dead tribute's things becomes pods: on its hex, and as a heap where it fell. */
export function droppedBy(state: HungerGamesScreen, e: ShownOf<"items_dropped">): HungerGamesScreen {
  const t = state.tributes[e.tribute];
  if (!t) return state;
  const n = e.items.length;
  return {
    ...tribute(state, t.id, { items: [] }),
    pods: addPods(state.pods, e.hex, n),
    heaps: n ? { ...state.heaps, [t.id]: { hex: e.hex, slot: t.slot, count: n } } : state.heaps,
    fallen: without(state.fallen, t.id),
  };
}

/** True while the night holds something the arena hasn't shown. */
export const holding = (state: HungerGamesScreen): boolean =>
  (["hunger", "hurts", "deaths", "drops", "stirs", "leaves", "closed"] as const).some((k) => state.night[k].length > 0);

/** Everything the night held, shown. */
export function afterNight(state: HungerGamesScreen): HungerGamesScreen {
  let s = hungered(state);
  for (const e of s.night.hurts) s = hurtBy(s, e);
  for (const d of s.night.deaths) s = diedBy(s, d.tribute);
  for (const e of s.night.drops) s = droppedBy(s, e);
  return { ...s, nights: Math.max(s.nights, s.day), night: QUIET };
}

const WEAPONS: readonly PodKind[] = ["spear", "knife", "bow"]; // strongest first

/**
 * What a tribute takes out with its orders: the items it will use, and, if it attacks, its strongest weapon (the
 * orders don't say which will strike: the engine picks at the resolution).
 */
export function readied(e: ShownOf<"orders_submitted">, state: HungerGamesScreen): PodKind[] {
  const held = (state.tributes[e.tribute]?.items ?? []).map((i) => i.kind);
  const out = e.itemUses.map((use) => use.split(":")[0] as PodKind).filter((kind) => held.includes(kind));
  const weapon = e.action.startsWith("attack:") ? WEAPONS.find((w) => held.includes(w)) : undefined;
  return [...new Set(weapon ? [weapon, ...out] : out)];
}

/** Where a drawn pod lay: a pile's hex, a landmark's hex, or the Cornucopia's. */
export const drawnFrom = (e: ShownOf<"drew">): string | null =>
  e.source === "pile" ? e.hex : e.place === "Cornucopia" ? CORNUCOPIA : e.place === e.hex ? e.hex : null;

/** A tribute's name, or its seat id while the episode hasn't named it. */
export const nameOf = (state: HungerGamesScreen, seat: SeatId): string => state.tributes[seat]?.name ?? seat;
/** Seat ids of all living tributes in turn order. */
export const alive = (state: HungerGamesScreen): SeatId[] => state.order.filter((id) => state.tributes[id]?.alive);
/** Who is alive on any of these hexes. */
export const standing = (state: HungerGamesScreen, hexes: readonly string[]): SeatId[] => alive(state).filter((id) => hexes.includes(state.tributes[id]?.hex ?? ""));

/** Removes the given aired asides from `state`. */
export function dropAsides(state: HungerGamesScreen, aired: readonly HeldAside[]): HungerGamesScreen {
  if (!aired.length) return state;
  const done = new Set(aired);
  const asides = state.asides.filter((a) => !done.has(a));
  return asides.length === state.asides.length ? state : { ...state, asides };
}
