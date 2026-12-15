import { createScriptedAgent } from "@ig/core/application";
import { createRng, type Seat, type SeatId } from "@ig/core/domain";
import type { Agent, Host } from "@ig/core/ports";
import type { HostNext } from "./domain/requests.ts";

/** Scripted speakers for tests and free runs: a short line that names the seat before them, now and then silent. */
export function scriptedTownHallAgents(seats: readonly Seat[], seed: string): Record<SeatId, Agent> {
  return Object.fromEntries(
    seats.map((seat, i) => {
      const other = seats[(i + seats.length - 1) % seats.length]!;
      return [
        seat.seatId,
        createScriptedAgent(
          (_view, _request, rng) =>
            rng.next() < 0.1
              ? { text: "", mentions: [] }
              : { text: `${other.displayName}, I heard you. I have one thing to add, and then I'm done.`, mentions: [other.seatId] },
          createRng(`${seed}/agent/${seat.seatId}`),
        ),
      ];
    }),
  );
}

/**
 * A host that answers from a script, for tests: each step is what comes next. Commands may be queued with
 * `send`; they are taken at the next floor decision. When the script runs out, it closes.
 */
export function scriptedHost(script: readonly HostNext[]): Host & { send(command: unknown): void; readonly asked: string[] } {
  const steps = [...script];
  const commands: unknown[] = [];
  const asked: string[] = [];
  return {
    asked,
    async decide(request) {
      asked.push(request.requestId);
      return steps.shift() ?? { do: "close" };
    },
    takeCommand: () => commands.shift(),
    send: (command) => void commands.push(command),
  };
}
