import { onlySeats, type Audience, type SeatId } from "@ig/core/domain";

/**
 * These tributes and the spectator: the audience of most arena events (the spectator sees every event but the
 * briefings and private reasoning). What a tribute saw, said or did in the arena opens to every tribute once the
 * match is over (HG1-END-4, ADR 27); the briefings, asides and spectator-only events never do.
 */
export const seenBy = (seats: readonly SeatId[]): Audience => onlySeats([...new Set(seats)], { spectator: true, opensAfterEpisode: true });
