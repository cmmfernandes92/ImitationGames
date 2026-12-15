import type { EpisodeEvent, EventEnvelope, FloorPolicyName, Seat, SeatId } from "@ig/core/domain";
import type { FloorMode, TownHallKind } from "./config.ts";
import type { TownHallEvent } from "./events.ts";

/** A town hall as the fold of its events. */
export interface TownHallState {
  readonly seats: readonly SeatId[];
  readonly kind: TownHallKind | undefined;
  readonly hostName: string;
  /** The floor policy now: moderated, or round-robin while everyone speaks in turn. */
  readonly policy: FloorPolicyName;
  readonly then: "moderated" | undefined;
  /** The in-turn speaking order (listening seats excluded, TH-LISTEN-1). */
  readonly order: readonly SeatId[];
  /** Seats present that never speak (TH-LISTEN-1). */
  readonly listening: ReadonlySet<SeatId>;
  readonly budget: number;
  /** Seats that have spoken in turn (TH-FLOOR-2). */
  readonly spoken: ReadonlySet<SeatId>;
  readonly utterances: number;
  readonly closed: boolean;
}

export const policyOf = (floor: FloorMode): FloorPolicyName => (floor === "in-turn" ? "round-robin" : "moderated");

export function initialState(seats: readonly Seat[]): TownHallState {
  return {
    seats: seats.map((s) => s.seatId),
    kind: undefined,
    hostName: "",
    policy: "moderated",
    then: undefined,
    order: seats.map((s) => s.seatId),
    listening: new Set(),
    budget: 0,
    spoken: new Set(),
    utterances: 0,
    closed: false,
  };
}

export function apply(state: TownHallState, envelope: EventEnvelope<EpisodeEvent<TownHallEvent>>): TownHallState {
  const event = envelope.event;
  switch (event.type) {
    case "town_hall_opened": {
      const listening = new Set(event.listening ?? []);
      return {
        ...state,
        kind: event.kind,
        hostName: event.hostName,
        policy: policyOf(event.floor),
        then: event.then,
        order: event.order.filter((s) => !listening.has(s)),
        listening,
        budget: event.budget,
      };
    }
    case "floor_policy_changed":
      return { ...state, policy: event.to };
    case "utterance":
      return { ...state, utterances: state.utterances + 1, spoken: new Set([...state.spoken, event.seat]) };
    case "town_hall_closed":
      return { ...state, closed: true };
    default:
      return state;
  }
}
