import type { Request, Rng, SeatView } from "../domain/index.ts";
import type { Agent } from "../ports/index.ts";

/** How a scripted agent answers. Each module supplies its own; it sees only the seat's view. */
export type ScriptStrategy = (view: SeatView, request: Request, rng: Rng) => unknown;

/** A free, instant agent for tests and the walking skeleton. Deterministic for a given RNG. */
export function createScriptedAgent(strategy: ScriptStrategy, rng: Rng): Agent {
  return {
    async act(view, request) {
      return strategy(view, request, rng);
    },
  };
}
