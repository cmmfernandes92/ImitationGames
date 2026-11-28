import { describe, expect, it } from "vitest";
import { createScriptedAgent, runEpisode } from "../src/application/index.ts";
import { createRng } from "../src/domain/index.ts";
import type { Agent } from "../src/ports/index.ts";
import { countModule, makeSeats } from "./fixtures/count-module.ts";
import { arrayStore, fixedClock } from "./fixtures/stores.ts";

const SEATS = makeSeats("a", "b", "c");

function setup(abortAfter: number, reason: unknown) {
  const controller = new AbortController();
  let asked = 0;
  const agents: Record<string, Agent> = Object.fromEntries(
    SEATS.map((s) => {
      const inner = createScriptedAgent(() => ({ n: 1, reasoning: "r", aside: "a" }), createRng(s.seatId));
      const agent: Agent = {
        async act(view, request) {
          asked++;
          if (asked === abortAfter) controller.abort(reason);
          return inner.act(view, request);
        },
      };
      return [s.seatId, agent];
    }),
  );
  const store = arrayStore();
  const run = () =>
    runEpisode({
      module: countModule,
      episodeId: "ep",
      seed: "seed",
      config: { target: 0 },
      seats: SEATS,
      agents,
      store,
      clock: fixedClock,
      signal: controller.signal,
      safetyLimit: 50,
    });
  return { run, store, asked: () => asked };
}

describe("runner abort signal", () => {
  it("ends as aborted with the abort reason's message and stops asking", async () => {
    const { run, store, asked } = setup(4, new Error("spend cap reached"));
    const result = await run();
    expect(result.ending).toEqual({ kind: "aborted", reason: "spend cap reached" });
    expect(asked()).toBe(4);
    expect(store.events.at(-1)!.event.type).toBe("episode_ended");
    expect(result.events.at(-1)!.event.type).toBe("episode_ended");
  });

  it("uses a non-Error reason as text", async () => {
    const { run } = setup(2, "stop now");
    const result = await run();
    expect(result.ending).toEqual({ kind: "aborted", reason: "stop now" });
  });

  it("aborts before the first request when already aborted", async () => {
    const controller = new AbortController();
    controller.abort(new Error("already"));
    const result = await runEpisode({
      module: countModule,
      episodeId: "ep",
      seed: "seed",
      config: {},
      seats: SEATS,
      agents: Object.fromEntries(
        SEATS.map((s) => [s.seatId, createScriptedAgent(() => ({ n: 1, reasoning: "", aside: "" }), createRng(s.seatId))]),
      ),
      store: arrayStore(),
      clock: fixedClock,
      signal: controller.signal,
    });
    expect(result.ending).toEqual({ kind: "aborted", reason: "already" });
    expect(result.events.at(-1)!.event.type).toBe("episode_ended");
  });
});

describe("runner abort with parallel requests in flight", () => {
  it("passes the signal to agents and waits for every in-flight answer before closing", async () => {
    const controller = new AbortController();
    const settled: string[] = [];
    const signals: (AbortSignal | undefined)[] = [];
    const agents: Record<string, Agent> = Object.fromEntries(
      SEATS.map((s, i) => {
        const agent: Agent = {
          async act(_view, _request, options) {
            signals.push(options?.signal);
            if (i === 0) {
              // Abort once every seat has been asked, while the others are still answering.
              await new Promise((resolve) => setTimeout(resolve, 5));
              controller.abort(new Error("spend cap reached"));
              throw new Error("cancelled");
            }
            // The other seats answer later, after the abort.
            await new Promise((resolve) => setTimeout(resolve, 20));
            settled.push(s.seatId);
            return { n: 1, reasoning: "", aside: "" };
          },
        };
        return [s.seatId, agent];
      }),
    );
    const result = await runEpisode({
      module: countModule,
      episodeId: "ep",
      seed: "seed",
      config: { target: 0, parallel: true },
      seats: SEATS,
      agents,
      store: arrayStore(),
      clock: fixedClock,
      signal: controller.signal,
      safetyLimit: 50,
    });
    expect(result.ending).toEqual({ kind: "aborted", reason: "spend cap reached" });
    expect(signals.every((signal) => signal === controller.signal)).toBe(true);
    expect(settled.sort()).toEqual(["b", "c"]);
  });
});
