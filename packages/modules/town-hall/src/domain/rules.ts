import { everyone, onlySeats, type Emission, type Ending, type EventPosition, type Seat, type SeatId } from "@ig/core/domain";
import type { TownHallConfig } from "./config.ts";
import type { TownHallEvent } from "./events.ts";
import type { TownHallState } from "./state.ts";

/** Everything said in a town hall reaches every seat and the audience (TH-SPEAK-1), so it needs no opening after the episode. */
const publicOpen = everyone;

/**
 * The opening event, then (an aftermath) each seat's record of its match, to that seat only (TH-KIND-2). Checks
 * the config against the seats, which `parseConfig` can't see.
 */
export function setup(config: TownHallConfig, seats: readonly Seat[]): readonly Emission<TownHallEvent>[] {
  const ids = seats.map((s) => s.seatId);
  const listening = [...new Set(config.listening)];
  const unknownListening = listening.filter((s) => !ids.includes(s));
  if (unknownListening.length) {
    throw new Error(`listening seats must be present: unknown ${unknownListening.join(", ")} (seats: ${ids.join(", ")})`);
  }
  const listeningSet = new Set(listening);
  const speakingIds = ids.filter((s) => !listeningSet.has(s));
  let order: readonly SeatId[];
  if (config.order) {
    if (
      config.order.length !== speakingIds.length ||
      new Set(config.order).size !== speakingIds.length ||
      !config.order.every((s) => speakingIds.includes(s))
    ) {
      throw new Error(`the in-turn order must hold every ${listening.length ? "speaking " : ""}seat once: ${config.order.join(", ")} for ${speakingIds.join(", ")}`);
    }
    order = [...config.order, ...listening];
  } else {
    order = ids;
  }
  const records = config.match?.records;
  if (records) {
    const missing = ids.filter((s) => !records[s]);
    if (missing.length) throw new Error(`no record of the match for ${missing.join(", ")}`);
  }
  const budget = budgetFor(config, speakingIds.length);
  const opened: Emission<TownHallEvent> = {
    event: {
      type: "town_hall_opened",
      kind: config.kind,
      hostName: config.hostName,
      floor: config.floor,
      ...(config.then ? { then: config.then } : {}),
      order,
      ...(listening.length ? { listening } : {}),
      budget,
      words: config.words,
      ...(config.match ? { match: { episodeId: config.match.episodeId, game: config.match.game } } : {}),
      bodies: Object.fromEntries(ids.flatMap((s) => (config.bodies[s] ? [[s, config.bodies[s]]] : []))),
    },
    audience: publicOpen,
  };
  const linked: Emission<TownHallEvent>[] = records
    ? ids.map((seat) => ({
        event: { type: "linked_record", seat, matchId: config.match!.episodeId, text: records[seat]! },
        // The seat's own already; the screen never shows it.
        audience: onlySeats([seat], { spectator: false }),
      }))
    : [];
  return [opened, ...linked];
}

/**
 * Turns of speech in all (TH-BUDGET-1): the config's; else one per seat, or two per seat when everyone speaks in turn
 * and then the host gives the floor, so the in-turn round leaves room for it.
 */
export const budgetFor = (config: TownHallConfig, seats: number): number => config.budget ?? (config.floor === "in-turn" && config.then === "moderated" ? 2 * seats : seats);

/** One phase, `hall`, in round 1; nothing after it closes. */
export function nextPhase(state: TownHallState): EventPosition | null {
  return state.closed ? null : { round: 1, phase: "hall" };
}

/** Every speaking seat may be asked; a listening seat is present but never speaks (TH-LISTEN-1). */
export const isActive = (state: TownHallState, seat: SeatId): boolean => state.seats.includes(seat) && !state.listening.has(seat);

/** Closed once `town_hall_closed` is in (TH-END-1). */
export function checkEnd(state: TownHallState): Ending<never> | null {
  return state.closed ? { kind: "closed", reason: "the town hall closed" } : null;
}

export const closing = (): readonly Emission<TownHallEvent>[] => [];

/** The audience every public town hall event takes. */
export const PUBLIC = publicOpen;
