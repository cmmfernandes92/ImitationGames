import { describe, expect, it } from "vitest";
import { createScriptedAgent, runEpisode } from "../src/application/index.ts";
import { createRng, everyone, type ModuleDefinition, type Phase, type Schema } from "../src/domain/index.ts";
import type { Agent, Host } from "../src/ports/index.ts";
import { makeSeats } from "./fixtures/count-module.ts";
import { arrayStore, fixedClock } from "./fixtures/stores.ts";

// A module that asks the host what comes next (ADR 28), and a seat when the host gives it the floor.
type Next = { readonly do: "floor"; readonly seat: string } | { readonly do: "close" };
type Pick = { readonly pick: string };
type Ev = { type: "granted"; seat: string } | { type: "picked"; seat: string; pick: string } | { type: "closed" } | { type: "command"; command: string };
interface St {
  closed: boolean;
}
interface Cfg {
  /** Ask a seat and, without waiting for it, the host: the runner must refuse. */
  overlap: boolean;
  /** Ask the host once before the seat, to show host requests don't move seat shuffles. */
  hostFirst: boolean;
}

const nextSchema: Schema<Next> = {
  safeParse(input) {
    const v = input as Next | null;
    return v && (v.do === "close" || (v.do === "floor" && typeof v.seat === "string")) ? { success: true, data: v } : { success: false, error: new Error("bad next") };
  },
};
const pickSchema: Schema<Pick> = {
  safeParse(input) {
    const v = input as Pick | null;
    return v && typeof v.pick === "string" ? { success: true, data: v } : { success: false, error: new Error("bad pick") };
  },
};
const pickRequest = { kind: "pick", schema: pickSchema, options: ["v", "w", "x", "y", "z"], fallback: (o: readonly string[]) => ({ pick: o[0]! }) };

const hall: Phase<St, Ev, Cfg> = async (ctx) => {
  if (ctx.config.overlap) {
    const asking = ctx.ask("a", pickRequest);
    try {
      await ctx.host({ kind: "next", schema: nextSchema });
    } finally {
      await asking;
    }
  }
  if (ctx.config.hostFirst) await ctx.host({ kind: "next", schema: nextSchema, options: ["a"] });
  for (;;) {
    const command = ctx.hostCommand();
    if (typeof command === "string") ctx.emit({ type: "command", command }, everyone);
    const next = await ctx.host({ kind: "next", schema: nextSchema, options: ["a", "b"] });
    if (next.do === "close") {
      ctx.emit({ type: "closed" }, everyone);
      return;
    }
    ctx.emit({ type: "granted", seat: next.seat }, everyone);
    const action = await ctx.ask(next.seat, pickRequest);
    ctx.emit({ type: "picked", seat: next.seat, pick: action.form.pick }, everyone);
  }
};

const hallModule: ModuleDefinition<St, Ev, Cfg, never> = {
  id: "hall-test",
  kind: "social",
  rulesetVersion: "hall-test",
  parseConfig: (input) => ({ overlap: false, hostFirst: false, ...(input as Partial<Cfg>) }),
  setup: () => [],
  initialState: () => ({ closed: false }),
  apply: (state, envelope) => (envelope.event.type === "closed" ? { closed: true } : state),
  nextPhase: (state) => (state.closed ? null : { round: 1, phase: "hall" }),
  phases: { hall },
  isActive: () => true,
  checkEnd: (state) => (state.closed ? { kind: "closed", reason: "the host closed it" } : null),
  closing: () => [],
  floorRules: {},
  rulesText: () => "",
};

const SEATS = makeSeats("a", "b");
const firstOption: Agent = { act: async (_view, request) => ({ pick: request.options[0] }) };
const agents = { a: firstOption, b: firstOption };

/** A host that answers from a script, and records what it was asked. */
function scriptedHost(answers: unknown[], commands: unknown[] = []): Host & { asked: { requestId: string; kind: string; options: readonly string[] }[] } {
  const asked: { requestId: string; kind: string; options: readonly string[] }[] = [];
  return {
    asked,
    async decide(request) {
      asked.push({ requestId: request.requestId, kind: request.kind, options: request.options });
      return answers.shift() ?? { do: "close" };
    },
    takeCommand: () => commands.shift(),
  };
}

const run = (host: Host | undefined, config: Partial<Cfg> = {}, signal?: AbortSignal) =>
  runEpisode({
    module: hallModule,
    episodeId: "ep",
    seed: "seed",
    config,
    seats: SEATS,
    agents,
    store: arrayStore(),
    clock: fixedClock,
    ...(host ? { host } : {}),
    ...(signal ? { signal } : {}),
  });

const types = (events: readonly { event: { type: string } }[]) => events.map((e) => e.event.type).filter((t) => !["episode_started", "phase_started", "episode_ended"].includes(t));

describe("the host (ADR 28)", () => {
  it("is asked what comes next, with request ids numbered apart from seat requests", async () => {
    const host = scriptedHost([{ do: "floor", seat: "b" }, { do: "floor", seat: "a" }, { do: "close" }]);
    const result = await run(host);
    expect(result.ending).toEqual({ kind: "closed", reason: "the host closed it" });
    expect(types(result.events)).toEqual(["granted", "picked", "granted", "picked", "closed"]);
    expect(host.asked.map((a) => a.requestId)).toEqual(["ep:h1", "ep:h2", "ep:h3"]);
    expect(host.asked[0]!.options).toEqual(["a", "b"]);
  });

  it("can't be asked in an episode without one", async () => {
    const result = await run(undefined);
    expect(result.ending.kind).toBe("aborted");
    expect(result.ending.kind === "aborted" && result.ending.reason).toMatch(/no host to ask for next/);
  });

  it("is never asked while a seat is being asked", async () => {
    const result = await run(scriptedHost([]), { overlap: true });
    expect(result.ending.kind === "aborted" && result.ending.reason).toMatch(/only while no seat is being asked/);
  });

  it("stops waiting when the episode is aborted", async () => {
    const controller = new AbortController();
    const host: Host = { decide: () => new Promise(() => {}), takeCommand: () => undefined };
    const running = run(host, {}, controller.signal);
    setTimeout(() => controller.abort(new Error("spend cap reached")), 10);
    const result = await running;
    expect(result.ending).toEqual({ kind: "aborted", reason: "spend cap reached" });
  });

  it("hands each command to the phase once", async () => {
    const host = scriptedHost([{ do: "floor", seat: "a" }, { do: "close" }], ["switch"]);
    const result = await run(host);
    expect(types(result.events)).toEqual(["command", "granted", "picked", "closed"]);
  });

  it("leaves seat shuffles where they were: host requests don't use the seat requests' numbers", async () => {
    const picks = async (hostFirst: boolean) => {
      const host = scriptedHost(hostFirst ? [{ do: "floor", seat: "a" }, { do: "floor", seat: "a" }] : [{ do: "floor", seat: "a" }]);
      const result = await run(host, { hostFirst });
      return result.events.flatMap((e) => (e.event.type === "picked" ? [(e.event as { pick: string }).pick] : []));
    };
    expect(await picks(true)).toEqual(await picks(false));
  });

  it("a scripted agent and a host can share a run", async () => {
    const scripted = createScriptedAgent(() => ({ pick: "x" }), createRng("a"));
    const host = scriptedHost([{ do: "floor", seat: "a" }]);
    const result = await runEpisode({ module: hallModule, episodeId: "ep2", seed: "s", seats: SEATS, agents: { a: scripted, b: scripted }, store: arrayStore(), clock: fixedClock, host });
    expect(result.events.some((e) => e.event.type === "picked")).toBe(true);
  });
});
