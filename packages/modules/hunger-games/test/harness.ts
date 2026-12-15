import { runEpisode } from "@ig/core/application";
import type { EpisodeEvent, EventEnvelope, Request, Seat, SeatId, SeatView } from "@ig/core/domain";
import type { Agent, RequestTelemetry } from "@ig/core/ports";
import { createMemoryEventStore } from "@ig/adapters/memory-event-store";
import { hungerGames, parseConfig, type HungerGamesEvent, type HungerGamesOutcome } from "../src/index.ts";
import { SCRIPTED_TRIBUTES, scriptedAgents } from "../src/scripted/index.ts";

export const SEATS = SCRIPTED_TRIBUTES;
export const SEAT_IDS = SEATS.map((s) => s.seatId);

export interface Asked {
  readonly seat: SeatId;
  readonly request: Request;
  readonly view: SeatView;
}

/** One scripted match, recording every request and the view it was asked with. */
export async function play(options: { seed?: string; config?: unknown; seats?: readonly Seat[]; agents?: Record<SeatId, Agent> } = {}) {
  const seed = options.seed ?? "test";
  const seats = options.seats ?? SEATS;
  const config = parseConfig(options.config ?? {});
  const scripted = options.agents ?? scriptedAgents(seats, seed, config);
  const asked: Asked[] = [];
  const telemetry: RequestTelemetry[] = [];
  const agents: Record<SeatId, Agent> = Object.fromEntries(
    seats.map((seat) => [
      seat.seatId,
      {
        act(view, request, opts) {
          asked.push({ seat: seat.seatId, request, view });
          return (scripted[seat.seatId] as Agent).act(view, request, opts);
        },
      } satisfies Agent,
    ]),
  );
  const result = await runEpisode({
    module: hungerGames,
    episodeId: `ep-${seed}`,
    seed,
    config: options.config ?? {},
    seats,
    agents,
    store: createMemoryEventStore(),
    clock: { now: () => "2026-11-29T12:00:00.000Z" },
    telemetry: { recordRequest: (entry) => telemetry.push(entry), recordModelCall: () => {} },
    safetyLimit: config.maxDays + 1,
  });
  return {
    events: result.events,
    ending: result.ending,
    outcome: result.ending.kind === "outcome" ? (result.ending.outcome as HungerGamesOutcome) : undefined,
    state: result.state,
    error: result.error,
    asked,
    telemetry,
  };
}

export type Ev<T extends string> = Extract<EpisodeEvent<HungerGamesEvent>, { type: T }>;

export function ofType<T extends EpisodeEvent<HungerGamesEvent>["type"]>(
  events: readonly EventEnvelope<EpisodeEvent<HungerGamesEvent>>[],
  type: T,
): (EventEnvelope<Ev<T>> & { event: Ev<T> })[] {
  return events.filter((e) => e.event.type === type) as never;
}
