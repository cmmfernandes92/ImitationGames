import type { SeatId } from "@ig/core/domain";
import type { Agent } from "@ig/core/ports";
import { describe, expect, it } from "vitest";
import { parseConfig } from "../src/index.ts";
import { SCRIPTED_TRIBUTES, scriptedAgents } from "../src/scripted/index.ts";
import { ofType, play, SEATS } from "./harness.ts";

/** Agents that never give a valid answer: every request goes to its fallback. */
const broken: Record<SeatId, Agent> = Object.fromEntries(SEATS.map((s) => [s.seatId, { act: async () => ({ nonsense: true }) } satisfies Agent]));

describe("when a tribute can't answer (ADR 8)", async () => {
  const m = await play({ seed: "broken", agents: broken });

  it("repairs once, then falls back, and the match still ends", () => {
    expect(m.error).toBeUndefined();
    expect(m.telemetry.length).toBeGreaterThan(0);
    expect(m.telemetry.every((t) => t.fallback && t.attempts === 2)).toBe(true);
    expect(["outcome", "aborted"]).toContain(m.ending.kind);
  });

  it("HG1-TALK-4: talk falls back to silence", () => {
    expect(ofType(m.events, "speech")).toEqual([]);
    expect(ofType(m.events, "whisper")).toEqual([]);
  });

  it("HG1-ORDERS-4: orders fall back to grab on day 1, then stay and hide or rest, marked as fallbacks", () => {
    const orders = ofType(m.events, "orders_submitted");
    expect(orders.length).toBeGreaterThan(0);
    for (const o of orders) {
      expect(o.event.fallback).toBe(true);
      expect(o.at.round === 1 ? ["grab"] : ["stay"]).toContain(o.event.move);
      expect(o.at.round === 1 ? ["scavenge"] : ["hide", "rest"]).toContain(o.event.action);
      expect(o.event.requestId).toMatch(/:r\d+$/);
    }
  });
});

describe("HG1-END-3: the day cap", async () => {
  const m = await play({ seed: "cap", config: { maxDays: 2 } });

  it("aborts a match still going at the end of the capped night, with the tie rule's pick on record", () => {
    expect(m.ending.kind).toBe("aborted");
    const [over] = ofType(m.events, "game_over");
    expect(over?.event.ending).toBe("day cap");
    expect(over?.at.round).toBe(2);
    expect(m.state.tributes[over?.event.winner ?? ""]?.alive).toBe(true);
  });
});

describe("HG1-SETUP-1: two tributes", async () => {
  const seats = SCRIPTED_TRIBUTES.slice(0, 2);
  const config = parseConfig({});
  const runs = await Promise.all(["two-0", "two-1", "two-2"].map((seed) => play({ seed, seats, agents: scriptedAgents(seats, seed, config) })));

  it("play to one victor", () => {
    for (const m of runs) {
      expect(m.ending.kind).toBe("outcome");
      expect(Object.values(m.state.tributes).filter((t) => t.alive)).toHaveLength(1);
    }
  });
});

describe("answers on record", async () => {
  const m = await play({ seed: "record" });
  it("every speech, whisper, set of orders and spoils names the request it answered", () => {
    const ids = new Set(m.asked.map((a) => a.request.requestId));
    for (const type of ["speech", "whisper", "orders_submitted", "pod_taken", "pod_declined"] as const) {
      for (const e of ofType(m.events, type)) expect(ids.has((e.event as { requestId: string }).requestId), type).toBe(true);
    }
  });
});
