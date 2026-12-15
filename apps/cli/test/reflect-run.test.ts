import { describe, expect, it } from "vitest";
import { runEpisode } from "@ig/core/application";
import type { Seat } from "@ig/core/domain";
import { createMemoryEventStore } from "@ig/adapters/memory-event-store";
import { createSqliteMemoryStore } from "@ig/adapters/sqlite-memory-store";
import { werewolf } from "@ig/werewolf";
import { FAMOUS_WOLVES, scriptedAgents } from "@ig/werewolf/scripted";
import { scriptedProvider, type Step } from "../../../packages/memory/test/fixtures.ts";
import { reflectEpisode, type ReflectRun } from "../src/reflect-run.ts";

const clock = { now: () => "2026-12-05T12:00:00.000Z" };
const scratch = ["/tmp/reflect-test/match.db", "/tmp/reflect-test/memory.db"];
// Scripted players stand in for AI seats; the test models have no consent, so the databases are scratch.
const AI_SEATS: Seat[] = FAMOUS_WOLVES.map((s) => ({ ...s, agentKind: "ai", binding: { provider: "fake", model: "m" } }));
const good: Step[] = [{ calls: [["create", { path: "/memories/mind.md", file_text: "lesson" }]] }, { calls: [["finish", {}]] }];

async function setup(canon = true, effort?: "high") {
  const seats = effort ? AI_SEATS.map((s) => ({ ...s, binding: { ...s.binding!, effort } })) : AI_SEATS;
  const store = createMemoryEventStore();
  await runEpisode({ module: werewolf, episodeId: "ww", seed: "reflect", seats, agents: scriptedAgents(seats, "reflect"), store, clock, ...(canon ? { canon: true } : {}) });
  const memory = createSqliteMemoryStore(":memory:");
  const run = (script: Step[], over: Partial<ReflectRun> = {}): Promise<Awaited<ReturnType<typeof reflectEpisode>>> =>
    reflectEpisode({ store, memory, providerFor: () => scriptedProvider("fake", script), episodeId: "ww", databases: scratch, clock, runId: "run", pid: 1, alive: () => true, costCapUsd: 1, maxTurns: 10, ...over });
  return { store, memory, run };
}

describe("the reflect command's work", () => {
  it("reflects every AI contestant, locks the episode naming a real session, and skips those done on a rerun", async () => {
    const { store, memory, run } = await setup();
    const first = await run(good);
    expect(first.outcomes).toHaveLength(AI_SEATS.length);
    expect(first.outcomes.every((o) => o.status === "completed")).toBe(true);
    expect(store.getEpisode("ww")?.canonLockedBy).toBe(`run-${AI_SEATS[0]!.contestantId}`);
    expect(memory.mind(AI_SEATS[0]!.contestantId)?.text).toBe("lesson");
    const again = await run(good, { runId: "run2" });
    expect(again.outcomes).toEqual([]);
    expect(again.done).toHaveLength(AI_SEATS.length);
  });

  it("retries only the sessions that failed", async () => {
    const { run } = await setup();
    const failed = await run([{ stop: "refusal" }]);
    expect(failed.outcomes.every((o) => o.status === "failed")).toBe(true);
    const retried = await run(good, { runId: "run2" });
    expect(retried.outcomes.map((o) => o.status)).toEqual(AI_SEATS.map(() => "completed"));
  });

  it("reflects at the effort each contestant played with, unless the run sets one for everyone", async () => {
    const high = await setup(true, "high");
    const efforts = async (over: Partial<ReflectRun>) => {
      const seen: unknown[] = [];
      const provider = scriptedProvider("fake", [{ stop: "refusal" }]);
      const spy = { ...provider, startToolSession: (start: Parameters<typeof provider.startToolSession>[0]) => (seen.push(start.effort), provider.startToolSession(start)) };
      await high.run([], { providerFor: () => spy, ...over });
      return [...new Set(seen)];
    };
    expect(await efforts({})).toEqual(["high"]);
    expect(await efforts({ runId: "run2", effort: "low" })).toEqual(["low"]);
  });

  it("locks nothing when something fails before the sessions start", async () => {
    const { store, run } = await setup();
    await expect(
      run(good, {
        providerFor: () => {
          throw new Error("FAKE_API_KEY is not set");
        },
      }),
    ).rejects.toThrow("FAKE_API_KEY");
    expect(store.getEpisode("ww")?.canonLockedBy).toBeUndefined();
  });

  it("refuses an episode that isn't canon, or whose databases mix scratch and real files", async () => {
    await expect((await setup(false)).run(good)).rejects.toThrow("isn't canon");
    await expect((await setup()).run(good, { databases: ["/tmp/x/match.db", "data/memory.db"] })).rejects.toThrow("mix scratch and real");
  });
});
