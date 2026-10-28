import { createScriptedAgent } from "@ig/core/application";
import { createRng, type Seat, type SeatId } from "@ig/core/domain";
import type { Agent } from "@ig/core/ports";
import { werewolfScript } from "./strategy.ts";

export { werewolfScript } from "./strategy.ts";
export { readView, type Knowledge } from "./knowledge.ts";

/** The scripted test cast: eight famous wolves, whatever roles the deal gives them. */
export const FAMOUS_WOLVES: readonly Seat[] = [
  ["akela", "Akela"],
  ["fenrir", "Fenrir"],
  ["lupin", "Lupin"],
  ["white-fang", "White Fang"],
  ["ghost", "Ghost"],
  ["skoll", "Sköll"],
  ["hati", "Hati"],
  ["lobo", "Lobo"],
].map(([id, name]) => ({ seatId: id as string, contestantId: id as string, displayName: name as string, agentKind: "scripted" }));

/** One scripted agent per seat, each with its own RNG stream so answers don't depend on timing. */
export function scriptedAgents(seats: readonly Seat[], seed: string): Record<SeatId, Agent> {
  return Object.fromEntries(
    seats.map((seat) => [seat.seatId, createScriptedAgent(werewolfScript, createRng(`${seed}/agent/${seat.seatId}`))]),
  );
}
