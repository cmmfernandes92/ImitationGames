import type { RequestId, SeatId } from "@ig/core/domain";
import type { LegalLoot, LegalOrders, TalkTurn, TributeView } from "./briefing.ts";
import type { HungerGamesConfig, SectorId } from "./config.ts";
import type { DeathCause, Item, OrdersDecision, Weapon } from "./types.ts";

/**
 * Every Hunger Games event. Who sees each one, and whether it opens after the match (ADR 27), is chosen where
 * it is emitted (ADR 5) and listed in docs/games/hunger-games/domain-model.md. The spectator sees every event
 * but the briefings.
 */
export type HungerGamesEvent =
  // ---- setup
  /** The match's rules, for the fold and the screen. Spectator only: stock contents are hidden from tributes. */
  | { readonly type: "arena_opened"; readonly config: HungerGamesConfig }
  /** HG1-SETUP-1, HG1-SLOT-1: where a tribute starts. */
  | { readonly type: "placed"; readonly tribute: SeatId; readonly hex: string; readonly slot: number }
  /** HG1-SETUP-2: a stock: the Cornucopia's ("Cornucopia") or one landmark hex's (its key). */
  | { readonly type: "stock_seeded"; readonly place: string; readonly items: readonly Item[] }
  /** HG1-SETUP-3: pods put on the ground of a hex. */
  | { readonly type: "pile_added"; readonly hex: string; readonly items: readonly Item[]; readonly reason: string }

  // ---- morning
  /** HG1-MORNING-1: the feast's pods join the Cornucopia's stock (spectator only: what is inside is hidden). */
  | { readonly type: "cornucopia_restocked"; readonly items: readonly Item[] }
  /** HG1-MORNING-1: everyone learns the feast restocked the Cornucopia, and with how many pods. */
  | { readonly type: "feast_held"; readonly pods: number }
  /** HG1-MORNING-2: the sponsor parachute. */
  | { readonly type: "sponsor_food"; readonly tribute: SeatId; readonly why: "kill" | "attack" }
  /** HG1-MORNING-2: what the parachute did for its tribute: eaten, kept or lost. Only that tribute (and the spectator) sees it. */
  | { readonly type: "parachute_opened"; readonly tribute: SeatId; readonly item: Item; readonly why: "kill" | "attack"; readonly disposition: "used" | "kept" | "lost"; readonly foodAfter: number }
  /** HG1-SIGHT-1: what one tribute sees, from where, in the morning or at dusk. */
  | {
      readonly type: "sighting";
      readonly tribute: SeatId;
      readonly from: string;
      readonly range: number;
      readonly seen: readonly { readonly tribute: SeatId; readonly hex: string }[];
      readonly piles: readonly { readonly hex: string; readonly count: number }[];
      readonly note: string;
    }

  // ---- talk
  /** HG1-TALK-1: everyone in sight of nobody: no conversation today. */
  | { readonly type: "no_conversations" }
  | { readonly type: "conversation"; readonly conversationId: string; readonly members: readonly SeatId[] }
  /** HG1-TALK-3: a tribute speaking from concealment can now be seen by these listeners. */
  | { readonly type: "revealed"; readonly tribute: SeatId; readonly to: readonly SeatId[] }
  | { readonly type: "speech"; readonly conversationId: string; readonly requestId: RequestId; readonly speaker: SeatId; readonly text: string; readonly listeners: readonly SeatId[] }
  /** HG1-TALK-2: nobody else learns during the match that a whisper happened. */
  | { readonly type: "whisper"; readonly conversationId: string; readonly requestId: RequestId; readonly speaker: SeatId; readonly to: SeatId; readonly text: string }

  // ---- briefings: that tribute only, never the spectator
  | { readonly type: "talk_briefing"; readonly tribute: SeatId; readonly view: TributeView; readonly turn: TalkTurn }
  | { readonly type: "orders_briefing"; readonly tribute: SeatId; readonly view: TributeView; readonly legal: LegalOrders }
  | { readonly type: "loot_briefing"; readonly tribute: SeatId; readonly view: TributeView; readonly legal: LegalLoot }

  // ---- orders
  /**
   * HG1-ORDERS-1: one tribute's orders, as carried out. `summary` is the orders in words; `fallback`: the safe
   * default after an answer that stayed invalid (HG1-ORDERS-4), not the tribute's choice.
   */
  | ({ readonly type: "orders_submitted"; readonly requestId: RequestId; readonly tribute: SeatId; readonly summary: string; readonly fallback: boolean } & OrdersDecision)

  // ---- resolution
  | { readonly type: "item_used"; readonly tribute: SeatId; readonly item: Item; readonly foodAfter: number; readonly heartsAfter: number }
  | { readonly type: "trap_set"; readonly tribute: SeatId; readonly item: Item; readonly hex: string }
  | { readonly type: "spyglass_used"; readonly tribute: SeatId; readonly item: Item }
  | { readonly type: "item_given"; readonly from: SeatId; readonly to: SeatId; readonly item: Item }
  | { readonly type: "gift_failed"; readonly from: SeatId; readonly to: SeatId; readonly item: Item; readonly reason: string }
  | { readonly type: "item_dropped"; readonly tribute: SeatId; readonly item: Item; readonly hex: string }
  /** HG1-RES-3, HG1-SLOT-1. */
  | { readonly type: "moved"; readonly tribute: SeatId; readonly from: string; readonly to: string; readonly slot: number }
  /** HG1-RES-4: which trap sprang, and whose it was (spectator only during the match: neither the victim nor the setter learns the other). */
  | { readonly type: "trap_sprung"; readonly trapId: string; readonly setter: SeatId; readonly victim: SeatId; readonly hex: string }
  /** HG1-RES-4: what the trap did to its victim. */
  | { readonly type: "trap_triggered"; readonly victim: SeatId; readonly hex: string; readonly damage: number; readonly heartsAfter: number }
  /** HG1-RES-5: one attack, in strike order (`order` from 1). */
  | {
      readonly type: "strike";
      readonly order: number;
      readonly attacker: SeatId;
      readonly target: SeatId;
      readonly weapon: Weapon;
      readonly outcome: "hit" | "missed" | "hiding" | "attacker dead" | "trapped" | "target dead";
      /** Hearts a hit removed (0 for anything but a hit). */
      readonly damage: number;
    }
  /** HG1-RES-6: what a hit left its target with. Only the target (and the spectator) learns its hearts. */
  | { readonly type: "struck"; readonly tribute: SeatId; readonly attacker: SeatId; readonly weapon: Weapon; readonly damage: number; readonly heartsAfter: number; readonly armour: boolean }
  /** HG1-WITNESS-1: a death, as whoever saw it fall saw it: who, where, and the killer of an attack. */
  | { readonly type: "died"; readonly tribute: SeatId; readonly hex: string; readonly killer: SeatId | null }
  /** Why a tribute died (spectator only: a witness sees it fall, not how a trap or the Gamemaker did it). */
  | {
      readonly type: "death_cause";
      readonly tribute: SeatId;
      readonly cause: DeathCause;
      readonly killer: SeatId | null;
      /** The weapon for an attack death. */
      readonly weapon: string | null;
      /** Who set the trap, for a trap death. */
      readonly setter: SeatId | null;
      /** The cause in words, for the audience and the logs. */
      readonly causeText: string;
    }
  /** HG1-SPOILS-1. `dropped`: an item of the killer's dropped into the victim's pile to make room. */
  | {
      readonly type: "pod_taken";
      readonly requestId: RequestId;
      readonly killer: SeatId;
      readonly victim: SeatId;
      readonly item: Item;
      readonly dropped: Item | null;
      readonly hex: string;
      readonly disposition: "used" | "kept";
    }
  /** HG1-SPOILS-1: food or medicine taken as spoils and used at once: the killer's own food and hearts. */
  | { readonly type: "pod_used"; readonly tribute: SeatId; readonly item: Item; readonly foodAfter: number; readonly heartsAfter: number }
  /** `fallback`: the killer took nothing because its answer stayed invalid. */
  | { readonly type: "pod_declined"; readonly requestId: RequestId; readonly killer: SeatId; readonly victim: SeatId; readonly fallback: boolean }
  /** A dead tribute's items fall as a pile: what they are (spectator only: pods are closed). */
  | { readonly type: "items_dropped"; readonly tribute: SeatId; readonly hex: string; readonly items: readonly Item[] }
  /** A dead tribute's pile, as the death's witnesses see it: how many pods. */
  | { readonly type: "pile_fell"; readonly tribute: SeatId; readonly hex: string; readonly pods: number }
  /** HG1-RES-8: one pod opened. `place`: the stock's place, or "" for a pile on plains. */
  | {
      readonly type: "drew";
      readonly tribute: SeatId;
      readonly source: "pile" | "stock";
      readonly place: string;
      readonly hex: string;
      readonly item: Item;
      readonly disposition: "used" | "kept" | "left";
      readonly foodAfter: number;
      readonly heartsAfter: number;
    }
  | { readonly type: "scavenged_nothing"; readonly tribute: SeatId; readonly hex: string; readonly place: string | null }
  /** HG1-RES-9. */
  | { readonly type: "healed"; readonly tribute: SeatId; readonly heartsAfter: number; readonly starving: boolean }

  // ---- night
  /** HG1-NIGHT-1: days in a row a tribute has ended at one place (spectator only). */
  | { readonly type: "camp_count"; readonly tribute: SeatId; readonly place: string; readonly count: number }
  /** HG1-NIGHT-2. */
  | { readonly type: "hunger"; readonly tribute: SeatId; readonly foodAfter: number; readonly heartsAfter: number }
  | { readonly type: "damaged"; readonly tribute: SeatId; readonly amount: number; readonly cause: DeathCause; readonly heartsAfter: number; readonly note: string }
  /** HG1-NIGHT-4: one ring of a sector closes (3 = its outer hexes, then 2, then 1, the hex by the Cornucopia). */
  | { readonly type: "hexes_closed"; readonly sector: SectorId; readonly ring: number; readonly hexes: readonly string[] }
  | { readonly type: "sector_closed"; readonly sector: SectorId }
  | { readonly type: "feast_announced"; readonly restockDay: number }
  | { readonly type: "muttations_stir"; readonly place: string; readonly label: string }
  | { readonly type: "muttations_attack"; readonly place: string; readonly label: string; readonly damage: number }
  | { readonly type: "muttations_leave"; readonly place: string; readonly label: string }
  /** Why the Gamemaker did what it did tonight, in words (spectator only). */
  | { readonly type: "gamemaker_note"; readonly text: string }
  /** HG1-NIGHT-8: the faces of everyone who died today. */
  | { readonly type: "night_sky"; readonly faces: readonly SeatId[] }

  // ---- the end
  /** HG1-END-2: the tie rule brings the victor back. */
  | { readonly type: "revived"; readonly tribute: SeatId; readonly heartsAfter: number; readonly reason: string }
  /**
   * HG1-END-1..3: how the match ended. `day-cap` is a rules bug: the match is aborted, and `winner` is only the
   * tie rule's pick among the living, kept for the record.
   */
  | { readonly type: "game_over"; readonly ending: GameEnding; readonly winner: SeatId | null; readonly reason: string };

export type GameEnding = "last alive" | "tie rule" | "day cap";

export type HungerGamesEventType = HungerGamesEvent["type"];
