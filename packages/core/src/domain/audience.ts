import type { SeatId } from "./ids.ts";

/** Who may see an event during play (ADR 5). Visibility is per event, never per field. */
export interface Audience {
  readonly seats: "all" | readonly SeatId[];
  readonly spectator: boolean;
}

export const everyone: Audience = { seats: "all", spectator: true };

export function onlySeats(seats: readonly SeatId[], options: { spectator: boolean }): Audience {
  return { seats: [...seats], spectator: options.spectator };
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
