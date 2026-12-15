import type { SeatId } from "@ig/core/domain";
import type { Item } from "./types.ts";

/**
 * A briefing (glossary): what a tribute knows when it is asked something, and what it may answer.
 * The engine works it out from the whole state and records it as an event only that tribute sees,
 * so the prompt kit and the scripted agent read the same facts, and nothing else.
 */

/** What one tribute knows of itself and the arena right now (rules section 3, "what a tribute knows"). */
export interface TributeView {
  readonly me: {
    readonly id: SeatId;
    readonly name: string;
    readonly hearts: number;
    readonly food: number;
    readonly items: readonly Item[];
    readonly hex: string;
    /** Its slot on that hex (0 = centre, 1–6 = ring). */
    readonly slot: number;
    readonly kills: number;
    readonly damageDealt: number;
    /** Days in a row it has ended at its current place (it knows where it has been). */
    readonly campDays: number;
    /** The traps it believes are still set: its own, minus any it sprang itself. */
    readonly traps: readonly { readonly hex: string; readonly where: string; readonly day: number }[];
  };
  readonly day: number;
  /** What is at its hex, in words. */
  readonly here: string;
  readonly sightRange: number;
  readonly visibleHexes: readonly string[];
  /** Tributes in sight, each with its slot: a view only ever holds the slots of orbs it can see. */
  readonly seen: readonly {
    readonly id: SeatId;
    readonly name: string;
    readonly hex: string;
    readonly slot: number;
    readonly where: string;
    readonly sameHex: boolean;
    readonly distance: number;
    /** Only when the config shows hearts in sight. */
    readonly hearts?: number;
  }[];
  /** Piles on hexes in sight. */
  readonly piles: readonly { readonly hex: string; readonly where: string; readonly count: number }[];
  readonly public: {
    readonly sectors: readonly { readonly id: string; readonly name: string; readonly status: string; readonly front: number | null }[];
    readonly feastRestockDay: number | null;
    /** Places with muttations; level 0 = stirring (announced, not yet struck). */
    readonly muttations: readonly { readonly place: string; readonly label: string; readonly level: number }[];
    readonly sky: readonly { readonly day: number; readonly faces: readonly string[] }[];
    /** Pods left in each stock: the Cornucopia's ("Cornucopia"), and each landmark hex's (its key). */
    readonly loot: readonly { readonly place: string; readonly where: string; readonly count: number }[];
    /** Everyone not yet shown in the sky. */
    readonly notInSky: readonly string[];
  };
}

export interface MoveOption {
  readonly id: string;
  readonly to: string;
  readonly label: string;
  /** Action ids allowed with this move. */
  readonly actions: readonly string[];
}

export interface ActionOption {
  readonly id: string;
  readonly label: string;
}

export interface ItemUseOption {
  readonly id: string;
  readonly itemId: string;
  readonly label: string;
}

/** Every legal order for one tribute today (HG1-ORDERS-1..3). */
export interface LegalOrders {
  readonly day1: boolean;
  readonly moves: readonly MoveOption[];
  readonly actions: readonly ActionOption[];
  readonly itemUses: readonly ItemUseOption[];
}

/** HG1-SPOILS-1: the killer's choice of one pod from its victim. Ids: "decline", "take:<itemId>" or "take:<itemId>:drop:<ownItemId>". */
export interface LootOption {
  readonly id: string;
  readonly label: string;
}

export interface LegalLoot {
  readonly victim: SeatId;
  readonly victimItems: readonly Item[];
  readonly options: readonly LootOption[];
}

/** Where a tribute is in a conversation when it is asked to talk. */
export interface TalkTurn {
  readonly members: readonly SeatId[];
  /** Its message number in this conversation, from 1. */
  readonly round: number;
  readonly rounds: number;
  /** Who it may whisper to: the members on its hex. */
  readonly whisperTo: readonly SeatId[];
}
