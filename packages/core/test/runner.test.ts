import { describe, expect, it } from "vitest";
import { createScriptedAgent, runEpisode, seatView, type ScriptStrategy } from "../src/application/index.ts";
import { createRng, foldEvents, type EventEnvelope, type Request, type SeatView } from "../src/domain/index.ts";
import type { Agent } from "../src/ports/index.ts";
import { countModule, makeSeats, type CountConfig, type SayAnswer } from "./fixtures/count-module.ts";
import { arrayStore, fixedClock, recordingTelemetry } from "./fixtures/stores.ts";

const SEATS = makeSeats("a", "b", "c");

const says =
  (n: number, extra: Partial<SayAnswer> = {}): ScriptStrategy =>
  () => ({ n, reasoning: "thinking", aside: "psst", ...extra });

function agents(strategy: ScriptStrategy): Record<string, Agent> {
  return Object.fromEntries(SEATS.map((s) => [s.seatId, createScriptedAgent(strategy, createRng(s.seatId))]));
}

async function run(config: Partial<CountConfig> = {}, agentMap = agents(says(2)), extra: { safetyLimit?: number } = {}) {
  const store = arrayStore();
  const telemetry = recordingTelemetry();
  const result = await runEpisode({
    module: countModule,
    episodeId: "ep",
    seed: "seed",
    config,
    seats: SEATS,
    agents: agentMap,
    store,
    clock: fixedClock,
    telemetry,
    ...extra,
  });
  return { result, store, telemetry };
}

const types = (events: readonly EventEnvelope[]) => events.map((e) => e.event.type);

describe("episode runner", () => {
  it("frames the log: episode_started first, closing events, then episode_ended; seq contiguous from 1", async () => {
    const { result } = await run();
    const t = types(result.events);
    expect(t[0]).toBe("episode_started");
    expect(t.at(-2)).toBe("closing_note");
    expect(t.at(-1)).toBe("episode_ended");
    expect(result.events.map((e) => e.seq)).toEqual(result.events.map((_, i) => i + 1));
  });

  it("checks the ending after every event and stops the phase at once", async () => {
    // Each seat says 3; the target of 10 is reached by the 4th "said", mid-round 2.
    const { result } = await run({}, agents(says(3)));
    expect(result.ending).toEqual({ kind: "outcome", outcome: { by: "a" } });
    expect(types(result.events).filter((t) => t === "said")).toHaveLength(4);
    expect(result.state.total).toBe(12);
  });

  it("the stored log folds to the same state as the live run (ADR 3)", async () => {
    const { result, store } = await run();
    expect(store.events).toEqual(result.events);
    expect(foldEvents(countModule, SEATS, store.events as never)).toEqual(result.state);
  });

  it("aborts at the safety limit, which a correct episode never reaches (ADR 9)", async () => {
    const { result } = await run({ target: 0 }, agents(says(1)), { safetyLimit: 5 });
    expect(result.ending).toEqual({ kind: "aborted", reason: "safety limit of 5 rounds reached" });
    expect(result.state.round).toBe(5);
  });

  it("aborts when a module's flow doesn't advance", async () => {
    const { result } = await run({ target: 0, stall: true }, agents(says(1)));
    expect(result.ending.kind).toBe("aborted");
    expect(result.ending.kind === "aborted" && result.ending.reason).toMatch(/did not advance/);
  });

  it("refuses to ask a seat the module considers inactive: the dead never act", async () => {
    const { result } = await run({ inactive: ["b"], askInactive: true });
    expect(result.ending.kind).toBe("aborted");
    expect(result.error).toBeInstanceOf(Error);
    expect(String(result.error)).toMatch(/b is not active/);
  });

  it("turns a phase error into an aborted ending and still closes the log", async () => {
    const { result, store } = await run({ throwMessage: "boom" });
    expect(result.ending).toEqual({ kind: "aborted", reason: "boom" });
    expect(types(result.events).at(-1)).toBe("episode_ended");
    expect(store.getEpisode("ep")?.status).toBe("ended");
  });

  it("gives an invalid answer one repair attempt, then uses the fallback (ADR 8)", async () => {
    const seen: (string | undefined)[] = [];
    const bad: ScriptStrategy = (_view, request) => {
      seen.push(request.repair);
      return { n: 9, reasoning: "", aside: "" };
    };
    const { result, telemetry } = await run({ target: 3 }, agents(bad));
    expect(seen.slice(0, 2)).toEqual([undefined, "n must be 1, 2 or 3"]);
    expect(telemetry.entries[0]).toMatchObject({ attempts: 2, validFirstTry: false, fallback: true });
    expect(types(result.events)).toContain("said");
  });

  it("accepts a repaired answer without the fallback", async () => {
    let calls = 0;
    const flaky: ScriptStrategy = () => (++calls % 2 === 1 ? { n: 0 } : { n: 1, reasoning: "", aside: "" });
    const { telemetry } = await run({ target: 1 }, agents(flaky));
    expect(telemetry.entries[0]).toMatchObject({ attempts: 2, validFirstTry: false, fallback: false });
  });

  it("lets a module mend the repair attempt, never the first, and keeps why in telemetry", async () => {
    const seen: (string | undefined)[] = [];
    const over: ScriptStrategy = (_view, request) => {
      seen.push(request.repair);
      return { n: 9, reasoning: "", aside: "" };
    };
    const { result, telemetry } = await run({ target: 3, mendRepairs: true }, agents(over));
    expect(seen).toEqual([undefined, "n must be 1, 2 or 3"]);
    expect(telemetry.entries[0]).toMatchObject({ attempts: 2, fallback: false, errors: ["n must be 1, 2 or 3", "n must be 1, 2 or 3"] });
    expect(result.events.find((e) => e.event.type === "said")?.event).toMatchObject({ n: 3 });
  });

  it("treats an agent that throws like an invalid answer", async () => {
    const throwing: Agent = {
      act: async () => {
        throw new Error("provider down");
      },
    };
    const { result, telemetry } = await run({ target: 3 }, { a: throwing, b: throwing, c: throwing });
    expect(result.ending.kind).toBe("outcome");
    expect(telemetry.entries[0]?.errors[0]).toMatch(/provider down/);
  });

  it("gives each agent only its own seat's view, as it was when asked", async () => {
    const views: { seat: string; view: SeatView }[] = [];
    const spy = (seat: string): Agent => ({
      act: async (view) => {
        views.push({ seat, view });
        return { n: 1, reasoning: `r-${seat}`, aside: "" };
      },
    });
    const { result } = await run({}, { a: spy("a"), b: spy("b"), c: spy("c") });
    expect(views.length).toBeGreaterThan(0);
    for (const { seat, view } of views) {
      expect(view.seat).toBe(seat);
      const expected = seatView(result.events.slice(0, view.events.length ? view.events.at(-1)!.seq : 0), seat);
      expect(view.events).toEqual(expected.events);
      for (const e of view.events) {
        const audience = e.audience.seats;
        expect(audience === "all" || audience.includes(seat)).toBe(true);
      }
    }
  });

  it("gives reasoning to its seat only and asides to the spectator only; empty text is skipped", async () => {
    const { result } = await run({}, agents(says(1, { aside: "" })));
    const reasoning = result.events.filter((e) => e.event.type === "reasoning");
    expect(reasoning.length).toBeGreaterThan(0);
    for (const e of reasoning) {
      expect(e.audience.spectator).toBe(false);
      expect(e.audience.seats).toEqual([(e.event as { seat: string }).seat]);
    }
    expect(types(result.events)).not.toContain("aside");
  });

  it("shuffles options per request from the seed, the same way in any episode", async () => {
    const seenOptions: string[][] = [];
    const record: ScriptStrategy = (_v, request: Request) => {
      seenOptions.push([...request.options]);
      return { n: 1, reasoning: "", aside: "" };
    };
    await run({ target: 6 }, agents(record));
    const first = seenOptions.map((o) => o.join(""));
    seenOptions.length = 0;
    await run({ target: 6 }, agents(record));
    expect(seenOptions.map((o) => o.join(""))).toEqual(first);
    for (const options of seenOptions) expect([...options].sort()).toEqual(["1", "2", "3"]);
    expect(new Set(first).size).toBeGreaterThan(1);
  });

  it("emits parallel answers in seat order, whatever order they resolve in", async () => {
    const delays: Record<string, number> = { a: 30, b: 0, c: 15 };
    const slow = (seat: string): Agent => ({
      act: () => new Promise((done) => setTimeout(() => done({ n: 1, reasoning: "", aside: "" }), delays[seat])),
    });
    const { result } = await run({ parallel: true, target: 3 }, { a: slow("a"), b: slow("b"), c: slow("c") });
    const said = result.events.filter((e) => e.event.type === "said").map((e) => (e.event as { seat: string }).seat);
    expect(said).toEqual(["a", "b", "c"]);
  });

  it("refuses seats without agents and duplicate seats", async () => {
    await expect(run({}, { a: agents(says(1)).a! })).rejects.toThrow(/no agent for seat b/);
    await expect(
      runEpisode({
        module: countModule,
        episodeId: "x",
        seed: "s",
        seats: [...SEATS, SEATS[0]!],
        agents: agents(says(1)),
        store: arrayStore(),
        clock: fixedClock,
      }),
    ).rejects.toThrow(/unique/);
  });
});
