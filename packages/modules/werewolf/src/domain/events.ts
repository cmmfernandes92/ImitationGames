import type { RequestId, SeatId } from "@ig/core/domain";
import type { RoleId, Team } from "./roles.ts";

/** A vote's target: a seat, or "nobody" for no exile (WW1-VOTE-1). */
export type VoteTarget = SeatId | "nobody";

export type SpeechIntent = "accuse" | "defend" | "claim" | "question" | "agree" | "other";

/** Which granting rule gave a seat its confessional (ADR 23; the rules are in confessional-rules.ts). */
export type ConfessionalReason = "wolf" | "jester" | "hidden-seer" | "hidden-doctor" | "false-claim";

/** Werewolf v1's own events. Each fact with a different audience is its own event (ADR 5). */

export type WerewolfEvent =
  | { readonly type: "role_assigned"; readonly seat: SeatId; readonly role: RoleId; readonly team: Team }
  | { readonly type: "wolf_pack"; readonly wolves: readonly SeatId[] }
  /** WW1-JESTER-2: on the first night the jester tells the audience how it plans to play. The jester and the spectator only. */
  | { readonly type: "jester_plan"; readonly seat: SeatId; readonly requestId: RequestId; readonly text: string }
  | { readonly type: "wolf_message"; readonly seat: SeatId; readonly requestId: RequestId; readonly text: string }
  | { readonly type: "wolf_pick"; readonly seat: SeatId; readonly requestId: RequestId; readonly target: SeatId }
  | { readonly type: "wolf_choice"; readonly target: SeatId; readonly tieBreak: boolean }
  | { readonly type: "seer_check"; readonly seer: SeatId; readonly requestId: RequestId; readonly target: SeatId }
  | { readonly type: "seer_result"; readonly seer: SeatId; readonly target: SeatId; readonly isWolf: boolean }
  | { readonly type: "doctor_protect"; readonly doctor: SeatId; readonly requestId: RequestId; readonly target: SeatId }
  /** The wolves' choice was the protected player: the spectator learns who was saved. */
  | { readonly type: "kill_prevented"; readonly target: SeatId; readonly doctor: SeatId }
  /** Dawn with no death, announced to everyone without saying why. */
  | { readonly type: "no_night_death" }
  /** WW1-END-4: a death reveals the dead player's team to everyone, never their role. */
  | { readonly type: "death"; readonly seat: SeatId; readonly cause: "night" | "exile"; readonly team: Team }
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
      readonly target: VoteTarget;
      readonly text: string;
    }
  /** Counts and ties may include the vote for nobody ("nobody"); `exiled` is always a seat or null. */
  | {
      readonly type: "vote_result";
      readonly counts: readonly { readonly target: VoteTarget; readonly votes: number }[];
      readonly exiled: SeatId | null;
      readonly tied: readonly VoteTarget[];
    }
  | { readonly type: "last_words"; readonly seat: SeatId; readonly requestId: RequestId; readonly text: string }
  /**
   * A seat's confessional (ADR 23): its private word to the audience, right before its speech in
   * the day discussion. Seen by that seat and the spectator only. `reason` is the granting rule.
   */
  | { readonly type: "confessional"; readonly seat: SeatId; readonly requestId: RequestId; readonly text: string; readonly reason: ConfessionalReason }
  | { readonly type: "roles_revealed"; readonly roles: Readonly<Record<SeatId, RoleId>> };
