import type { SeatId } from "@ig/core/domain";
import type { PodKind, SectorId, Weapon } from "@ig/hunger-games/contract";
import type { Beat } from "../../director/beat.ts";

/** Where a tribute stands: a hex and one of its slots. */
export interface Spot {
  readonly hex: string;
  readonly slot: number;
}

export interface Move {
  readonly seat: SeatId;
  readonly from: Spot;
  readonly to: Spot;
}

/**
 * Where the camera goes. The moments (aside, talk, whisper, orders, two) are filmed by the cinematographer;
 * the rest are framings the arena and the Gamemakers' room know by name.
 */
export type HungerGamesShot =
  | { readonly name: "aside"; readonly seat: SeatId }
  | { readonly name: "talk"; readonly speaker: SeatId; readonly listeners: readonly SeatId[]; readonly near: readonly SeatId[] }
  | { readonly name: "whisper"; readonly from: SeatId; readonly to: SeatId }
  | { readonly name: "orders"; readonly seat: SeatId; readonly toward: SeatId | { readonly hex: string } }
  | { readonly name: "two"; readonly a: SeatId; readonly b: SeatId }
  | { readonly name: "arena" }
  | { readonly name: "horn" | "ring"; readonly seats: readonly SeatId[] }
  | { readonly name: "seat"; readonly seat: SeatId; readonly near?: boolean; readonly off?: boolean }
  | { readonly name: "drop" | "swarm" | "choke"; readonly seat: SeatId }
  | { readonly name: "draw"; readonly seat: SeatId; readonly hex?: string | null }
  | { readonly name: "aim"; readonly seat: SeatId; readonly at: SeatId }
  | { readonly name: "incoming"; readonly seat: SeatId; readonly from: SeatId }
  | { readonly name: "duel"; readonly seats: readonly [SeatId, SeatId] }
  | { readonly name: "room" }
  | { readonly name: "closing" | "send"; readonly hexes: readonly string[] };

/** A tribute's numbers after a change, for its card. */
export interface Numbers {
  readonly food: number;
  readonly hearts: number;
}

/**
 * A change a beat makes to its place, and to the tributes' cards. Effects that change a tribute's numbers carry
 * them, so the cards change with the picture.
 */
export type HungerGamesEffect =
  // the day
  | { readonly type: "clock"; readonly day: number; readonly phase: string }
  | { readonly type: "light"; readonly name: string }
  // the orbs
  | { readonly type: "speak"; readonly seat: SeatId | null; readonly to?: readonly SeatId[] }
  | { readonly type: "whisper"; readonly seat: SeatId; readonly to: SeatId }
  | { readonly type: "look"; readonly seat: SeatId; readonly at: SeatId | "camera" }
  /** The orb turns the way it will go (a compass word), or back to rest (null). */
  | { readonly type: "turn"; readonly seat: SeatId; readonly toward: string | null }
  | { readonly type: "travel"; readonly moves: readonly Move[] }
  | { readonly type: "mark"; readonly seat: SeatId; readonly hex: string; readonly seconds: number }
  | { readonly type: "out"; readonly seat: SeatId }
  // items
  /** What each listed tribute has out beside its orb from now on; an empty list puts everything away. */
  | { readonly type: "ready"; readonly seats: Readonly<Record<SeatId, readonly PodKind[]>> }
  | ({ readonly type: "use"; readonly seat: SeatId; readonly kind: PodKind; readonly bring?: boolean } & Partial<Numbers>)
  | { readonly type: "drop"; readonly seat: SeatId; readonly kind: PodKind }
  | { readonly type: "open"; readonly seat: SeatId; readonly kind: PodKind; readonly used: boolean; readonly food: number }
  | { readonly type: "pods"; readonly hex: string; readonly count: number }
  | ({ readonly type: "draw"; readonly seat: SeatId; readonly hex: string | null; readonly kind: PodKind; readonly disposition: "used" | "kept" | "left" } & Numbers)
  | { readonly type: "fall"; readonly seat: SeatId; readonly kinds: readonly PodKind[] }
  /** The killer takes one of the dead's things; `dropped`: one of its own it lets go into the pile to make room. */
  | { readonly type: "take"; readonly seat: SeatId; readonly from: SeatId; readonly kind: PodKind; readonly dropped: PodKind | null }
  | { readonly type: "pile"; readonly seat: SeatId; readonly hex: string; readonly slot: number; readonly count: number }
  | { readonly type: "search"; readonly seat: SeatId }
  // harm
  | { readonly type: "aim"; readonly seat: SeatId; readonly at: SeatId }
  | { readonly type: "strike"; readonly seat: SeatId; readonly at: SeatId; readonly weapon: Weapon; readonly hit: boolean; readonly hearts: number | null }
  | { readonly type: "swing"; readonly seat: SeatId; readonly at: SeatId; readonly weapon: Weapon }
  | { readonly type: "trap" | "hurt" | "choke" | "rest"; readonly seat: SeatId; readonly hearts: number }
  | { readonly type: "card"; readonly seat: SeatId; readonly numbers: Partial<Numbers> }
  | { readonly type: "hunger"; readonly tributes: Readonly<Record<SeatId, Numbers>> }
  // the Gamemakers
  | { readonly type: "close" | "mutts"; readonly hexes: readonly string[] }
  | { readonly type: "fog"; readonly nights: Readonly<Partial<Record<SectorId, number>>> }
  | { readonly type: "leave"; readonly seats: readonly SeatId[]; readonly hexes: readonly string[] }
  | { readonly type: "swarm" | "sting"; readonly seats: readonly SeatId[] };

/** One step of what the screen does (glossary: beat), with the Hunger Games' own effects and shots. */
export type HungerGamesBeat = Beat<HungerGamesEffect, HungerGamesShot>;
