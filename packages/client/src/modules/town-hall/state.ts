import type { CoreEvent, EventEnvelope, FloorEvent, Seat, SeatId } from "@ig/core/domain";
import type { TownHallEvent, TownHallKind } from "@ig/town-hall/contract";

/** Every event a town hall's feed can carry. */
export type Shown = TownHallEvent | CoreEvent | FloorEvent;

/** What the screen has presented of a town hall so far: the client's own small fold (ADR 24). */
export interface HallScreen {
  readonly seats: readonly Seat[];
  readonly kind: TownHallKind | undefined;
  readonly hostName: string;
  /** Who has the floor, if anyone. */
  readonly floor: SeatId | null;
  readonly closed: boolean;
}

export function initialHall(): HallScreen {
  return { seats: [], kind: undefined, hostName: "The host", floor: null, closed: false };
}

export function applyToHall(state: HallScreen, envelope: EventEnvelope): HallScreen {
  const event = envelope.event as Shown;
  switch (event.type) {
    case "episode_started":
      return { ...initialHall(), seats: event.seats };
    case "town_hall_opened":
      return { ...state, kind: event.kind, hostName: event.hostName };
    case "floor_granted":
      return { ...state, floor: event.seat };
    case "host_spoke":
      return { ...state, floor: null };
    case "town_hall_closed":
      return { ...state, floor: null, closed: true };
    default:
      return state;
  }
}
