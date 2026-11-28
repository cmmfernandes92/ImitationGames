import { createScriptedAgent, runEpisode } from "@ig/core/application";
import { createRng, type EpisodeEvent, type EventEnvelope, type Request, type SeatId, type SeatView } from "@ig/core/domain";
import type { Agent, RequestTelemetry } from "@ig/core/ports";
import { createMemoryEventStore } from "@ig/adapters/memory-event-store";
import { werewolf, type WerewolfEvent, type WerewolfOutcome } from "../src/index.ts";
import { FAMOUS_WOLVES, werewolfScript } from "../src/scripted/index.ts";

export const SEATS = FAMOUS_WOLVES;
export const SEAT_IDS = SEATS.map((s) => s.seatId);

/** Wolves Akela and Fenrir, seer Lupin; everyone else a villager. */
export const PINNED = { pins: { akela: "wolf", fenrir: "wolf", lupin: "seer" } } as const;

/** Per request kind, an answer to use instead of the scripted one. Return undefined to fall back to the script. */
export type Overrides = Partial<Record<string, (view: SeatView, request: Request) => unknown>>;

export interface Asked {
  readonly seat: SeatId;
  readonly request: Request;
  readonly view: SeatView;
}

export async function play(options: { seed?: string; config?: unknown; overrides?: Overrides; episodeId?: string } = {}) {
  const seed = options.seed ?? "test";
  const asked: Asked[] = [];
  const telemetry: RequestTelemetry[] = [];
  const agents: Record<SeatId, Agent> = Object.fromEntries(
    SEATS.map((seat) => {
      const scripted = createScriptedAgent(werewolfScript, createRng(`${seed}/agent/${seat.seatId}`));
      const agent: Agent = {
        async act(view, request) {
          asked.push({ seat: seat.seatId, request, view });
          const override = options.overrides?.[request.kind]?.(view, request);
          return override === undefined ? scripted.act(view, request) : override;
        },
      };
      return [seat.seatId, agent];
    }),
  );
  const result = await runEpisode({
    module: werewolf,
    episodeId: options.episodeId ?? `ep-${seed}`,
    seed,
    config: options.config ?? {},
    seats: SEATS,
    agents,
    store: createMemoryEventStore(),
    clock: { now: () => "2026-10-26T12:00:00.000Z" },
    telemetry: { recordRequest: (entry) => telemetry.push(entry), recordModelCall: () => {} },
  });
  return {
    events: result.events,
    ending: result.ending,
    outcome: result.ending.kind === "outcome" ? (result.ending.outcome as WerewolfOutcome) : undefined,
    asked,
    telemetry,
    error: result.error,
    state: result.state,
  };
}

export type Ev<T extends string> = Extract<EpisodeEvent<WerewolfEvent>, { type: T }>;

export function ofType<T extends EpisodeEvent<WerewolfEvent>["type"]>(
  events: readonly EventEnvelope<EpisodeEvent<WerewolfEvent>>[],
  type: T,
): (EventEnvelope<Ev<T>> & { event: Ev<T> })[] {
  return events.filter((e) => e.event.type === type) as never;
}

export function inRound<T extends EventEnvelope>(events: readonly T[], round: number, phase?: string): T[] {
  return events.filter((e) => e.at.round === round && (phase === undefined || e.at.phase === phase));
}

/** Answers for one seat, falling back to the script for everyone else. */
export function forSeat(seat: SeatId, answer: (request: Request) => unknown) {
  return (view: SeatView, request: Request) => (view.seat === seat ? answer(request) : undefined);
}

/** A night action, vote or speech aimed at one target. */
export const aimAt = (target: SeatId) => ({ reasoning: "test", target, aside: "", text: `I vote ${target}.` });
