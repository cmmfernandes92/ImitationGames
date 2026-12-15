import type { CoreEvent, EventEnvelope, FloorEvent, RequestId, Seat, SeatId } from "@ig/core/domain";
import type { RoleId, WerewolfEvent } from "@ig/werewolf/contract";

/** Every event a Werewolf episode's feed can carry. */
export type Shown = WerewolfEvent | CoreEvent | FloorEvent;

/**
 * What the screen has presented of a Werewolf episode so far: the client's own small fold (ADR 24).
 * It holds only what this viewer's projection has shown, so it can never know more than the viewer may.
 */
export interface WerewolfScreen {
  readonly seats: readonly Seat[];
  /** Seats that have left play, in the order they left. */
  readonly out: readonly SeatId[];
  /** Roles as far as this viewer has been shown them. */
  readonly roles: Readonly<Record<SeatId, RoleId>>;
  readonly round: number;
  readonly phase: string;
  /** Asides whose action hasn't been presented yet, by request: an aside is shown after its action. */
  readonly asides: Readonly<Record<RequestId, { readonly seat: SeatId; readonly text: string }>>;
  /** A seat that has been exiled but hasn't left the screen yet: it leaves after its last words. */
  readonly leaving: SeatId | null;
  /** Who currently has the floor, mirroring the presenter's `speak` effects, so `settle` gives a place its speaker (ADR 34). */
  readonly speaker: SeatId | null;
  /**
   * True while the seer is inspecting a target (from `seer_check` until `seer_result`), so `settle` wakes the seer's
   * house (ADR 34).
   */
  readonly checking: boolean;
}

export function initialScreen(): WerewolfScreen {
  return { seats: [], out: [], roles: {}, round: 0, phase: "setup", asides: {}, leaving: null, speaker: null, checking: false };
}

export function applyToScreen(state: WerewolfScreen, envelope: EventEnvelope): WerewolfScreen {
  const event = envelope.event as Shown;
  // anything after an exile that isn't on the way to its last words means there were none: the seat has left
  const settled = state.leaving !== null && !beforeLastWords(event) ? { ...state, leaving: null } : state;
  switch (event.type) {
    case "episode_started":
      return { ...initialScreen(), seats: event.seats };
    case "phase_started": {
      const clearSpeaker = event.phase === "vote" || (event.phase === "night" && event.round > 1);
      return { ...settled, round: event.round, phase: event.phase, ...(clearSpeaker && { speaker: null }) };
    }
    case "role_assigned":
      return { ...settled, roles: { ...settled.roles, [event.seat]: event.role } };
    case "roles_revealed":
      return { ...settled, roles: { ...settled.roles, ...event.roles }, speaker: null };
    case "aside":
      return { ...settled, asides: { ...settled.asides, [event.requestId]: { seat: event.seat, text: event.text } } };
    case "wolf_message":
    case "wolf_pick":
    case "jester_plan":
    case "utterance":
      return { ...settled, speaker: event.seat };
    case "vote_revealed":
      return { ...settled, speaker: event.voter };
    case "wolf_choice":
    case "vote_result":
      return { ...settled, speaker: null };
    case "seer_check":
      return { ...settled, checking: true };
    case "seer_result":
      return { ...settled, checking: false };
    case "death":
      return { ...settled, out: [...settled.out, event.seat], leaving: event.cause === "exile" ? event.seat : null, speaker: null };
    case "last_words":
      return { ...state, leaving: null, speaker: null };
    default:
      return settled;
  }
}

/**
 * True for an event that may lie between an exile and the exiled seat's last words: the death itself,
 * the last-words step opening, what the seat thinks before it speaks, and the words. An exiled seat
 * stays on screen through these; any other event means it had no last words.
 */
export function beforeLastWords(event: Shown): boolean {
  switch (event.type) {
    case "death":
    case "last_words":
    case "reasoning":
    case "aside":
      return true;
    case "phase_started":
      return event.phase === "last-words";
    default:
      return false;
  }
}

export const nameOf = (state: WerewolfScreen, seat: SeatId): string => state.seats.find((s) => s.seatId === seat)?.displayName ?? seat;
export const inPlay = (state: WerewolfScreen): SeatId[] => state.seats.map((s) => s.seatId).filter((s) => !state.out.includes(s));
export const withRole = (state: WerewolfScreen, role: RoleId): SeatId[] => state.seats.map((s) => s.seatId).filter((s) => state.roles[s] === role);
