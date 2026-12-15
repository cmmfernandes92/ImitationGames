import { onlySeats, spectatorOnly, type Emission, type Ending, type EventPosition, type Rng, type Seat, type SeatId } from "@ig/core/domain";
import { CORNUCOPIA, boardFor, distance, landmarkName } from "./board.ts";
import type { HungerGamesConfig } from "./config.ts";
import type { HungerGamesEvent } from "./events.ts";
import { makeItems } from "./random.ts";
import { placeArrivals } from "./slots.ts";
import { configOf, type HungerGamesState, type PhaseId } from "./state.ts";

/** How a match ends: the victor, how it was decided, and why. */
export interface HungerGamesOutcome {
  readonly ending: "last alive" | "tie rule";
  readonly winner: SeatId;
  readonly reason: string;
}

/** HG1-SETUP-1..3: the arena opens, every tribute is placed, the stocks are dealt and the starting hexes get their piles. */
export function setup(config: HungerGamesConfig, seats: readonly Seat[], rng: Rng): Emission<HungerGamesEvent>[] {
  const board = boardFor(config);
  const ring1 = board.keys.filter((k) => distance(k, CORNUCOPIA) === 1);
  if (seats.length < 2 || seats.length > ring1.length) throw new Error(`a match needs 2–${ring1.length} tributes, not ${seats.length}`);
  const out: Emission<HungerGamesEvent>[] = [{ event: { type: "arena_opened", config }, audience: spectatorOnly }];
  let nextItemId = 1;
  const items = (spec: HungerGamesConfig["cornucopiaStock"]) => {
    const made = makeItems(rng, spec, nextItemId);
    nextItemId += made.length;
    return made;
  };

  // HG1-SETUP-1: each tribute starts alone on a random hex by the Cornucopia, so each takes its centre slot.
  const starts = rng.shuffle(ring1);
  const startOf = (i: number) => starts[i] as string;
  const slots = placeArrivals({}, seats.map((seat, i) => ({ id: seat.seatId, to: startOf(i), from: null })));
  seats.forEach((seat, i) => {
    // Opens after the match, like everything a tribute saw (HG1-END-4).
    out.push({ event: { type: "placed", tribute: seat.seatId, hex: startOf(i), slot: slots[seat.seatId] ?? 0 }, audience: onlySeats([seat.seatId], { spectator: true, opensAfterEpisode: true }) });
  });

  // HG1-SETUP-2: the Cornucopia's stock, then each landmark's, dealt across its hexes one pod to each in turn.
  out.push({ event: { type: "stock_seeded", place: "Cornucopia", items: items(config.cornucopiaStock) }, audience: spectatorOnly });
  for (const lm of config.landmarks) {
    const hexes = board.landmarkHexes.get(landmarkName(lm.sector)) ?? [];
    const dealt = items(config.landmarkStocks[lm.sector] ?? {});
    hexes.forEach((hex, i) => {
      out.push({ event: { type: "stock_seeded", place: hex, items: dealt.filter((_, j) => j % hexes.length === i) }, audience: spectatorOnly });
    });
  }

  // HG1-SETUP-3: each starting hex holds one random minor item, and the configured food, as piles.
  for (const hex of ring1) {
    const kind = rng.pick(config.minorItems);
    out.push({ event: { type: "pile_added", hex, items: items({ [kind]: 1 }), reason: "minor item" }, audience: spectatorOnly });
    if (config.ringFood) out.push({ event: { type: "pile_added", hex, items: items({ food: config.ringFood }), reason: "food" }, audience: spectatorOnly });
  }
  return out;
}

/** HG1-DAY-1: morning, talk (not on day 1 unless the config asks), orders, resolution, night; then the next morning. */
export function nextPhase(s: HungerGamesState): EventPosition | null {
  if (s.over) return null;
  const at = (phase: PhaseId, round = s.day): EventPosition => ({ round, phase });
  switch (s.phase) {
    case "setup":
    case "night":
      return at("morning", s.day + 1);
    case "morning":
      return s.day > 1 || configOf(s).talkOnDay1 ? at("talk") : at("orders");
    case "talk":
      return at("orders");
    case "orders":
      return at("resolution");
    case "resolution":
      return at("night");
  }
}

/** The dead are never asked anything. */
export function isActive(s: HungerGamesState, seat: SeatId): boolean {
  return !s.over && s.tributes[seat]?.alive === true;
}

/** HG1-END-1..3: the match ends when `game_over` is recorded. Reaching the day cap is a rules bug, so it aborts. */
export function checkEnd(s: HungerGamesState): Ending<HungerGamesOutcome> | null {
  const over = s.over;
  if (!over) return null;
  if (over.ending === "day cap" || over.winner === null) return { kind: "aborted", reason: over.reason };
  return { kind: "outcome", outcome: { ending: over.ending, winner: over.winner, reason: over.reason } };
}

export function closing(): readonly Emission<HungerGamesEvent>[] {
  return [];
}
