import { describe, expect, it } from "vitest";
import { isOpenAfterEpisodeTo, isVisibleTo, matchLog, renderPrompt, runEpisode, type PromptKit } from "../src/application/index.ts";
import type { CoreEvent, EventEnvelope, Seat } from "../src/domain/index.ts";
import type { Agent, EventStore } from "../src/ports/index.ts";
import { countModule, makeSeats } from "./fixtures/count-module.ts";

function memoryStore(): EventStore {
  const episodes = new Map<string, ReturnType<EventStore["getEpisode"]>>();
  const events = new Map<string, EventEnvelope[]>();
  return {
    createEpisode(ep) {
      episodes.set(ep.episodeId, { ...ep, status: "running" });
      events.set(ep.episodeId, []);
    },
    append(e) {
      events.get(e.episodeId)?.push(e);
    },
    finishEpisode(id, ending, endedAt) {
      const ep = episodes.get(id);
      if (ep) episodes.set(id, { ...ep, status: "ended", ending, endedAt });
    },
    getEpisode: (id) => episodes.get(id),
    listEpisodes: () => [...episodes.values()].filter((e): e is NonNullable<typeof e> => e !== undefined),
    readEvents: (id) => events.get(id) ?? [],
    setCanon() {},
    lockCanon: () => false,
  };
}

const kit: PromptKit = {
  rules: "Rule one.",
  answers: { say: { type: "object", properties: { n: { type: "integer" } }, required: ["n"], additionalProperties: false } },
  describe: (e, self) => {
    const ev = e.event as CoreEvent;
    if (ev.type === "direction_given") return ev.seat === self ? `Your puppetmaster's direction: "${ev.text}"` : undefined;
    return `event ${e.seq}`;
  },
  request: () => ({ instructions: "Say something." }),
};

describe("a guided seat's direction (glossary: guided seat; ADR 33)", () => {
  it("is awaited by the runner, appended as direction_given before the request, and read from the seat's view", async () => {
    const seats: Seat[] = makeSeats("a", "b").map((s, i) => (i === 0 ? { ...s, puppetmaster: "test-puppetmaster" } : s));
    const seenByA: EventEnvelope[][] = [];
    const seenByB: EventEnvelope[][] = [];
    const agents: Record<string, Agent> = {
      a: {
        async act(view, req) {
          seenByA.push([...view.events]);
          const prompt = renderPrompt({ identity: { contestantName: "A" }, kit, view, request: req });
          if (seenByA.length === 1) {
            expect(prompt.user.some((b) => b.text.includes('Your puppetmaster\'s direction: "Play bold."'))).toBe(true);
          }
          return { n: 1 };
        },
      },
      b: {
        async act(view) {
          seenByB.push([...view.events]);
          return { n: 1 };
        },
      },
    };

    let release: (value: string) => void = () => {};
    let calledFor: string[] = [];
    const result = await runEpisode({
      module: countModule,
      episodeId: "ep",
      seed: "s",
      config: { target: 2 },
      seats,
      agents,
      store: memoryStore(),
      clock: { now: () => "2026-12-09T00:00:00.000Z" },
      direction: async (seat) => {
        calledFor.push(seat);
        if (calledFor.length === 1) {
          const pending = new Promise<string>((resolve) => {
            release = resolve;
          });
          queueMicrotask(() => release("Play bold."));
          return pending;
        }
        return ""; // blank / Enter appends nothing
      },
    });

    expect(calledFor.every((s) => s === "a")).toBe(true);
    const dirEvents = result.events.filter((e) => e.event.type === "direction_given");
    expect(dirEvents).toHaveLength(1);
    const dir = dirEvents[0]!;
    expect(dir.event).toEqual({ type: "direction_given", seat: "a", text: "Play bold." });
    // Audience: guided seat and spectator only; never another seat, and never opens after the episode (ADR 27, ADR 33).
    expect(isVisibleTo(dir, { kind: "seat", seat: "a" })).toBe(true);
    expect(isVisibleTo(dir, { kind: "spectator" })).toBe(true);
    expect(isVisibleTo(dir, { kind: "seat", seat: "b" })).toBe(false);
    expect(isOpenAfterEpisodeTo(dir, "a")).toBe(true);
    expect(isOpenAfterEpisodeTo(dir, "b")).toBe(false);
    // Seat A saw it before answering; seat B never saw it; match log names A's puppetmaster.
    expect(seenByA[0]!.some((e) => e.event.type === "direction_given")).toBe(true);
    expect(seenByB.flat().some((e) => e.event.type === "direction_given")).toBe(false);
    expect(matchLog(result.events, () => undefined)).toContain('  (A\'s puppetmaster) "Play bold."');
  });

  it("appends nothing when the puppetmaster gives a blank direction", async () => {
    const seats: Seat[] = makeSeats("a", "b").map((s, i) => (i === 0 ? { ...s, puppetmaster: "test-puppetmaster" } : s));
    const agents: Record<string, Agent> = {
      a: { act: async () => ({ n: 1 }) },
      b: { act: async () => ({ n: 1 }) },
    };
    const result = await runEpisode({
      module: countModule,
      episodeId: "ep",
      seed: "s",
      config: { target: 1 },
      seats,
      agents,
      store: memoryStore(),
      clock: { now: () => "2026-12-09T00:00:00.000Z" },
      direction: async () => "   ",
    });
    expect(result.events.filter((e) => e.event.type === "direction_given")).toEqual([]);
  });
});
