import type { EpisodeEvent, EventEnvelope, EventPosition, Seat, SeatId } from "@ig/core/domain";
import type { WerewolfEvent } from "./events.ts";
import type { RoleId } from "./roles.ts";

export const PHASES = ["night", "dawn", "day-discussion", "vote", "last-words"] as const;
export type PhaseId = (typeof PHASES)[number];

export interface UtteranceRecord {
  readonly speaker: SeatId;
  readonly mentions: readonly SeatId[];
}

/** Werewolf v1 state. Only `apply` builds it, from events (ADR 3). */
export interface WerewolfState {
  readonly seatOrder: readonly SeatId[];
  readonly roles: Readonly<Record<SeatId, RoleId>>;
  readonly alive: Readonly<Record<SeatId, boolean>>;
  readonly position: EventPosition | null;
  /** Seats the seer has already checked. */
  readonly checked: readonly SeatId[];
  /** Resolved at dawn (WW1-NIGHT-5). */
  readonly pendingKill: SeatId | null;
  readonly exiledThisRound: SeatId | null;
  /** The current day discussion's utterances, for the floor. */
  readonly discussion: readonly UtteranceRecord[];
}

export function initialState(seats: readonly Seat[]): WerewolfState {
  return {
    seatOrder: seats.map((s) => s.seatId),
    roles: {},
    alive: Object.fromEntries(seats.map((s) => [s.seatId, true])),
    position: null,
    checked: [],
    pendingKill: null,
    exiledThisRound: null,
    discussion: [],
  };
}

export function apply(state: WerewolfState, envelope: EventEnvelope<EpisodeEvent<WerewolfEvent>>): WerewolfState {
  const event = envelope.event;
  switch (event.type) {
    case "phase_started": {
      const position = { round: event.round, phase: event.phase };
      if (event.phase === "night") return { ...state, position, exiledThisRound: null };
      if (event.phase === "day-discussion") return { ...state, position, discussion: [] };
      return { ...state, position };
    }
    case "role_assigned":
      return { ...state, roles: { ...state.roles, [event.seat]: event.role } };
    case "wolf_choice":
      return { ...state, pendingKill: event.target };
    case "seer_check":
      return { ...state, checked: [...state.checked, event.target] };
    case "death":
      return {
        ...state,
        alive: { ...state.alive, [event.seat]: false },
        pendingKill: event.cause === "night" ? null : state.pendingKill,
      };
    case "vote_result":
      return { ...state, exiledThisRound: event.exiled };
    case "speech_form":
      return { ...state, discussion: [...state.discussion, { speaker: event.seat, mentions: event.mentions }] };
    default:
      return state;
  }
}

export function livingSeats(state: WerewolfState): SeatId[] {
  return state.seatOrder.filter((seat) => state.alive[seat]);
}

export function livingWithRole(state: WerewolfState, role: RoleId): SeatId[] {
  return livingSeats(state).filter((seat) => state.roles[seat] === role);
}

export function livingNonWolves(state: WerewolfState): SeatId[] {
  return livingSeats(state).filter((seat) => state.roles[seat] !== "wolf");
}

export function allRolesDealt(state: WerewolfState): boolean {
  return state.seatOrder.every((seat) => state.roles[seat] !== undefined);
}
