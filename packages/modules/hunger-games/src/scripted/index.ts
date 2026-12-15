import { createScriptedAgent } from "@ig/core/application";
import { createRng, type Seat, type SeatId } from "@ig/core/domain";
import type { Agent } from "@ig/core/ports";
import type { HungerGamesConfig } from "../domain/config.ts";
import { hungerGamesScript } from "./strategy.ts";

export { hungerGamesScript } from "./strategy.ts";

/** The scripted test cast: six tributes. */
export const SCRIPTED_TRIBUTES: readonly Seat[] = [1, 2, 3, 4, 5, 6].map((n) => ({
  seatId: `scripted${n}`,
  contestantId: `scripted${n}`,
  displayName: `Scripted ${n}`,
  agentKind: "scripted",
}));

/** One scripted agent per seat, each with its own RNG stream so answers don't depend on timing. */
export function scriptedAgents(seats: readonly Seat[], seed: string, config: HungerGamesConfig): Record<SeatId, Agent> {
  const script = hungerGamesScript(config);
  return Object.fromEntries(seats.map((seat) => [seat.seatId, createScriptedAgent(script, createRng(`${seed}/agent/${seat.seatId}`))]));
}
