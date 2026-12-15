import type { RequestId, SeatId } from "@ig/core/domain";
import type { FloorMode, TownHallKind } from "./config.ts";

/** The floor's conversation id in every town hall: the whole episode is one conversation. */
export const CONVERSATION = "hall";

/**
 * The town hall's own events. The shared floor events (`floor_granted`, `floor_policy_changed`) come from the
 * core. What each audience sees, and what opens after the episode: docs/social/town-hall/design.md.
 */
export type TownHallEvent =
  /** The setup, for every reader: the kind, who hosts, how the floor works, who is present (TH-KIND-1). */
  | {
      readonly type: "town_hall_opened";
      readonly kind: TownHallKind;
      readonly hostName: string;
      readonly floor: FloorMode;
      readonly then?: "moderated";
      readonly order: readonly SeatId[];
      /** Seats present that listen only and never speak (TH-LISTEN-1). Omitted when empty. */
      readonly listening?: readonly SeatId[];
      readonly budget: number;
      readonly words: { readonly asked: number; readonly cut: number };
      readonly match?: { readonly episodeId: string; readonly game: string };
      readonly bodies: Readonly<Record<SeatId, string>>;
    }
  /** An aftermath: one seat's record of its match, to that seat only (TH-KIND-2). */
  | { readonly type: "linked_record"; readonly seat: SeatId; readonly matchId: string; readonly text: string }
  /** The host speaks. `shown`: an image it showed (only the converted first gathering has one). */
  | { readonly type: "host_spoke"; readonly text: string; readonly shown?: { readonly file: string; readonly description: string } }
  /** A line about the place, sent automatically rather than spoken (only converted consent sessions have them). */
  | { readonly type: "cue"; readonly text: string }
  /**
   * A seat's turn to speak (TH-SPEAK-1, TH-SPEAK-2, TH-WORDS-1). `silent`: it chose to say nothing. `failed`: its
   * answer didn't come through. `cut`: the text was cut, and how many words it had.
   */
  | {
      readonly type: "utterance";
      readonly seat: SeatId;
      readonly requestId: RequestId;
      readonly text: string;
      readonly mentions: readonly SeatId[];
      readonly silent?: true;
      readonly failed?: true;
      readonly cut?: { readonly words: number };
    }
  /** The town hall ends (TH-END-1). */
  | { readonly type: "town_hall_closed"; readonly by: "host" | "budget" | "turns" };
