import { runEpisode } from "@ig/core/application";
import type { Seat, SeatId } from "@ig/core/domain";
import type { Agent, Host } from "@ig/core/ports";
import { createMemoryEventStore } from "@ig/adapters/memory-event-store";
import { townHall } from "../src/index.ts";
import { scriptedTownHallAgents } from "../src/scripted.ts";

export const SEATS: readonly Seat[] = [
  ["haiku", "Claude Haiku"],
  ["terra", "GPT Terra"],
  ["hydrogen", "Gemini Hydrogen"],
].map(([id, name]) => ({ seatId: id as string, contestantId: id as string, displayName: name as string, agentKind: "scripted" }));

/** An agent that always says the same, for exact tests. */
export const saying = (text: string, mentions: string[] = []): Agent => ({ act: async () => ({ speak: undefined, text, mentions }) });

export async function play(options: { seed?: string; config?: unknown; host?: Host; agents?: Record<SeatId, Agent>; episodeId?: string } = {}) {
  const seed = options.seed ?? "hall";
  return runEpisode({
    module: townHall,
    episodeId: options.episodeId ?? `th-${seed}`,
    seed,
    config: options.config ?? {},
    seats: SEATS,
    agents: options.agents ?? scriptedTownHallAgents(SEATS, seed),
    store: createMemoryEventStore(),
    clock: { now: () => "2026-12-05T12:00:00.000Z" },
    ...(options.host ? { host: options.host } : {}),
  });
}

export const AFTERMATH = {
  kind: "aftermath",
  hostName: "The host",
  match: {
    episodeId: "ww-1",
    game: "Werewolf",
    records: { haiku: "--- Round 1 ---\nYou were a wolf.", terra: "--- Round 1 ---\nYou were the seer.", hydrogen: "--- Round 1 ---\nYou were a villager." },
  },
};
