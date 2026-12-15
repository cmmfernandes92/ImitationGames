import { createAIAgent } from "@ig/core/application";
import type { SeatId } from "@ig/core/domain";
import type { Agent, ModelProvider, ModelRequest } from "@ig/core/ports";
import { describe, expect, it } from "vitest";
import { parseConfig, rulesText } from "../src/index.ts";
import { hungerGamesPromptKit } from "../src/prompt/index.ts";
import { play, SEATS } from "./harness.ts";

const config = parseConfig({});
const kit = hungerGamesPromptKit(config);

/**
 * A model that always answers legally from what the prompt shows: silence in talk, the first move listed with
 * an action it allows, and no spoils. It sees only the rendered prompt, as a real model would.
 */
function fakeModel(calls: ModelRequest[]): ModelProvider {
  return {
    name: "fake",
    async complete(request) {
      calls.push(request);
      const asked = request.user.at(-1)?.text ?? "";
      const kind = /Put your answer in the "(\w+)" field/.exec(asked)?.[1];
      const answer: Record<string, unknown> = { talk: null, orders: null, loot: null };
      if (kind === "talk") answer.talk = { speech: "Fine weather at the Cornucopia.", whisperTo: null, aside: "Testing." };
      if (kind === "orders") {
        const move = /MOVES\n- "([^"]+)"/.exec(asked)?.[1] ?? "stay";
        const action = move.startsWith("sprint:") ? "none" : move === "rush" || move === "grab" ? "scavenge" : "rest";
        answer.orders = { move, action, itemUses: [], aside: "" };
      }
      if (kind === "loot") answer.loot = { choice: "decline", aside: "" };
      return { model: "fake", text: JSON.stringify(answer), stopReason: "end_turn", usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, costUsd: 0, latencyMs: 0 };
    },
  };
}

describe("the Hunger Games prompt kit", async () => {
  const calls: ModelRequest[] = [];
  const provider = fakeModel(calls);
  const agents: Record<SeatId, Agent> = Object.fromEntries(
    SEATS.map((seat) => [
      seat.seatId,
      createAIAgent({ episodeId: "kit", seat: { ...seat, agentKind: "ai", binding: { provider: "fake", model: "fake" } }, provider, identity: { contestantName: "Claude Haiku" }, kit, maxOutputTokens: 1000 }),
    ]),
  );
  const match = await play({ seed: "kit", agents });

  it("plays a whole match through the AI agent, every answer valid on the first try", () => {
    expect(match.ending.kind).toBe("outcome");
    expect(calls.length).toBeGreaterThan(50);
    expect(match.telemetry.filter((t) => !t.validFirstTry)).toEqual([]);
  });

  it("sends one answer schema all match long, so providers' caches hold (ADR 21)", () => {
    expect(new Set(calls.map((c) => JSON.stringify(c.output.schema))).size).toBe(1);
  });

  it("puts the briefing in the system prompt, the same for every tribute", () => {
    const rules = new Set(calls.map((c) => c.system.map((b) => b.text).join("\n")));
    expect(rules.size).toBe(1);
    expect([...rules][0]).toContain(rulesText(config));
  });

  it("names places, never compass points, in every log line (move ids aside)", () => {
    const compass = /\b(north|south|east|west|northeast|northwest|southeast|southwest)\b/i;
    for (const call of calls) {
      for (const block of call.user.slice(0, -1)) {
        for (const line of block.text.split("\n").filter((l) => !l.startsWith("- Your orders:"))) expect(line).not.toMatch(compass);
      }
    }
  });

  it("never writes a briefing into the log, and asks each request from its own", () => {
    for (const call of calls) {
      const log = call.user.slice(0, -1).map((b) => b.text).join("");
      expect(log).not.toContain("briefing");
      const asked = call.user.at(-1)?.text ?? "";
      expect(asked).toMatch(/YOU: Scripted [1-6]\. Hearts/);
    }
  });

  it("says who sees each answer field (principle 7)", () => {
    const schema = JSON.stringify(calls[0]?.output.schema);
    expect(schema).toContain("no tribute ever sees it");
    expect(schema).toContain("heard by everyone in your conversation and the audience");
  });
});
