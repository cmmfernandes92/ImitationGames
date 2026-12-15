import type { SeatId } from "./ids.ts";

/** Who may see an event during play (ADR 5). Visibility is per event, never per field. */
export interface Audience {
  readonly seats: "all" | readonly SeatId[];
  readonly spectator: boolean;
  /**
   * Whether every contestant may see the event once its episode has ended (ADR 27). Closed by default:
   * only a game's private moves are marked; confessionals, asides and developer-only fields never are.
   */
  readonly opensAfterEpisode?: true;
}

export const everyone: Audience = { seats: "all", spectator: true };

export function onlySeats(seats: readonly SeatId[], options: { spectator: boolean; opensAfterEpisode?: true }): Audience {
  return { seats: [...seats], spectator: options.spectator, ...(options.opensAfterEpisode ? { opensAfterEpisode: true as const } : {}) };
}

/** The same audience, opening to every contestant once the episode has ended (ADR 27). */
export function opensAfterEpisode(audience: Audience): Audience {
  return { ...audience, opensAfterEpisode: true };
}

/** A seat's private text, such as its reasoning: that seat only, never the spectator (ADR 7). */
export function privateTo(seat: SeatId): Audience {
  return { seats: [seat], spectator: false };
}

/** An aside to the audience: the spectator only (ADR 8). */
export const spectatorOnly: Audience = { seats: [], spectator: true };

export function seatCanSee(audience: Audience, seat: SeatId): boolean {
  return audience.seats === "all" || audience.seats.includes(seat);
}

export function spectatorCanSee(audience: Audience): boolean {
  return audience.spectator;
}
