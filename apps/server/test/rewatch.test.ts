import { runEpisode } from "@ig/core/application";
import { createMemoryEventStore } from "@ig/adapters/memory-event-store";
import { werewolf, type WerewolfEvent } from "@ig/werewolf";
import { FAMOUS_WOLVES, scriptedAgents } from "@ig/werewolf/scripted";
import { describe, expect, it } from "vitest";
import { rewatchEvents, withStandInJesterPlan } from "../src/rewatch.ts";

const WITH_JESTER = { roleMix: { wolf: 2, seer: 1, doctor: 1, jester: 1, villager: 3 } };

async function stored(config: unknown) {
  const store = createMemoryEventStore();
  await runEpisode({ module: werewolf, episodeId: "ep", seed: "rewatch", config, seats: FAMOUS_WOLVES, agents: scriptedAgents(FAMOUS_WOLVES, "rewatch"), store, clock: { now: () => "t" } });
  return store;
}

const types = (events: readonly { event: { type: string } }[]) => events.map((e) => e.event.type);

describe("the temporary rewatch (ADR 24)", () => {
  it("hands back a stored episode as it was stored", async () => {
    const store = await stored(WITH_JESTER);
    expect(rewatchEvents(store, "ep")).toEqual(store.readEvents("ep"));
    expect(() => rewatchEvents(store, "missing")).toThrow(/no stored episode "missing". Stored: ep/);
  });

  it("gives a match stored before the jester's plan existed a stand-in one, first thing on night 1, for the jester and the audience only", async () => {
    const store = await stored(WITH_JESTER);
    // the same match as an older build would have stored it: no plan, no reasoning for it, numbered without a gap
    const asked = (store.readEvents("ep").map((e) => e.event as WerewolfEvent).find((e) => e.type === "jester_plan") as { requestId: string }).requestId;
    const old = store
      .readEvents("ep")
      .filter((e) => (e.event as { requestId?: string }).requestId !== asked)
      .map((e, i) => ({ ...e, seq: i + 1 }));
    const shown = withStandInJesterPlan(old);
    expect(shown).toHaveLength(old.length + 1);
    const at = types(shown).indexOf("jester_plan");
    expect(types(shown)[at - 1]).toBe("phase_started");
    expect(shown[at]?.at).toEqual({ round: 1, phase: "night" });
    const plan = shown[at]?.event as Extract<WerewolfEvent, { type: "jester_plan" }>;
    const jester = (old.map((e) => e.event as WerewolfEvent).find((e) => e.type === "role_assigned" && e.role === "jester") as { seat: string }).seat;
    expect(plan.seat).toBe(jester);
    expect(plan.text.length).toBeGreaterThan(20);
    expect(shown[at]?.audience).toEqual({ seats: [jester], spectator: true });
    // the rest follows unchanged, in order; the stored log itself is untouched
    expect(types(shown.filter((_, i) => i !== at))).toEqual(types(old));
    expect(shown.slice(at + 1).every((e, i) => e.seq === shown[at]!.seq + 1 + i)).toBe(true);
  });

  it("adds nothing to a match without a jester", async () => {
    const store = await stored({});
    const events = store.readEvents("ep");
    expect(withStandInJesterPlan(events)).toEqual(events);
  });
});

describe("--real-names (presentation only)", () => {
  it("names a seat played by another model after that model, in names and read text, and leaves ids alone", async () => {
    const { withRealNames } = await import("../src/rewatch.ts");
    const env = (seq: number, event: Record<string, unknown>) => ({ id: `e${seq}`, episodeId: "ep", seq, at: { round: 1, phase: "night" }, audience: { seats: "all" as const, spectator: true }, event }) as never;
    const shown = withRealNames([
      env(1, { type: "episode_started", seats: [
        { seatId: "haiku-1", displayName: "Haiku 1", binding: { provider: "anthropic", model: "claude-haiku-5-5" } },
        { seatId: "haiku-2", displayName: "Haiku 2", binding: { provider: "gemini", model: "gemini-4-carbon" } },
      ] }),
      env(2, { type: "utterance", seat: "haiku-1", text: "Haiku 2 is quiet, and haiku-2 voted late. Haiku 1 agrees." }),
    ]);
    const seats = (shown[0]!.event as unknown as { seats: { seatId: string; displayName: string }[] }).seats;
    expect(seats.map((s) => [s.seatId, s.displayName])).toEqual([["haiku-1", "Haiku 1"], ["haiku-2", "Gemini Carbon"]]);
    expect(shown[1]!.event).toMatchObject({ seat: "haiku-1", text: "Gemini Carbon is quiet, and Gemini Carbon voted late. Haiku 1 agrees." });
  });
});
