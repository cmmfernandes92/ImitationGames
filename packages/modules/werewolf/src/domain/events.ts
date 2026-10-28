import type { RequestId, SeatId } from "@ig/core/domain";
import type { RoleId, Team } from "./roles.ts";

export type SpeechIntent = "accuse" | "defend" | "claim" | "question" | "agree" | "other";

/** Werewolf v1's own events. Each fact with a different audience is its own event (ADR 5). */
export type WerewolfEvent =
  | { readonly type: "role_assigned"; readonly seat: SeatId; readonly role: RoleId; readonly team: Team }
  | { readonly type: "wolf_pack"; readonly wolves: readonly SeatId[] }
  | { readonly type: "wolf_message"; readonly seat: SeatId; readonly requestId: RequestId; readonly text: string }
  | { readonly type: "wolf_pick"; readonly seat: SeatId; readonly requestId: RequestId; readonly target: SeatId }
  | { readonly type: "wolf_choice"; readonly target: SeatId; readonly tieBreak: boolean }
  | { readonly type: "seer_check"; readonly seer: SeatId; readonly requestId: RequestId; readonly target: SeatId }
  | { readonly type: "seer_result"; readonly seer: SeatId; readonly target: SeatId; readonly isWolf: boolean }
  | { readonly type: "death"; readonly seat: SeatId; readonly cause: "night" | "exile" }
  /** The structured part of a speech: for analysis and the floor, never heard by other seats (ADR 8). */
  | {
      readonly type: "speech_form";
      readonly seat: SeatId;
      readonly requestId: RequestId;
      readonly conversationId: string;
      readonly intent: SpeechIntent;
      readonly accusing?: SeatId;
      readonly mentions: readonly SeatId[];
      readonly claimedRole?: RoleId;
    }
  | {
      readonly type: "utterance";
      readonly seat: SeatId;
      readonly requestId: RequestId;
      readonly conversationId: string;
      readonly text: string;
    }
  | {
      readonly type: "vote_revealed";
      readonly voter: SeatId;
      readonly requestId: RequestId;
      readonly target: SeatId;
      readonly text: string;
    }
  | {
      readonly type: "vote_result";
      readonly counts: readonly { readonly target: SeatId; readonly votes: number }[];
      readonly exiled: SeatId | null;
      readonly tied: readonly SeatId[];
    }
  | { readonly type: "last_words"; readonly seat: SeatId; readonly requestId: RequestId; readonly text: string }
  | { readonly type: "roles_revealed"; readonly roles: Readonly<Record<SeatId, RoleId>> };
