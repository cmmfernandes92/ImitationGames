import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { runEpisode } from "@ig/core/application";
import type { Seat } from "@ig/core/domain";
import type { EventStore } from "@ig/core/ports";
import { createMemoryEventStore } from "@ig/adapters/memory-event-store";
import { createSqliteMemoryStore } from "@ig/adapters/sqlite-memory-store";
import { werewolf } from "@ig/werewolf";
import { FAMOUS_WOLVES, scriptedAgents } from "@ig/werewolf/scripted";
import { scriptedProvider, type Step } from "../../../packages/memory/test/fixtures.ts";
import { archiveFor, episodesOf } from "../src/archive.ts";
import { closeStaleEpisode } from "../src/episodes-close.ts";
import { setCanonChecked } from "../src/memory-setup.ts";
import { reflectEpisode } from "../src/reflect-run.ts";
import { prepareTownHall } from "../src/town-hall-prepare.ts";
import { runAftermath, runPreparedTownHall, terminalSpeaker } from "../src/town-hall-run.ts";

const clock = { now: () => "2026-12-05T12:00:00.000Z" };
const scratch = { db: "/scratch/match.db", notebookDb: "/scratch/memory.db" };
const logs = mkdtempSync(join(tmpdir(), "ig-town-hall-"));
afterAll(() => rmSync(logs, { recursive: true, force: true }));
const quiet = { db: ":memory:", logs, budgetUsd: 1, quiet: true, clock, print: () => {} };

async function playMatch(store: EventStore, episodeId = "ww", canon = false, seats: readonly Seat[] = FAMOUS_WOLVES) {
  await runEpisode({ module: werewolf, episodeId, seed: episodeId, seats, agents: scriptedAgents(seats, episodeId), store, clock, ...(canon ? { canon: true } : {}) });
}

describe("preparing a town hall (ADR 28)", () => {
  it("names every problem: the check, whom it concerns, and why", () => {
    const store = createMemoryEventStore();
    const result = prepareTownHall(store, { kind: "gathering", cast: ["haiku", "haiku", "nobody"], ...scratch });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problems).toContainEqual({ check: "cast", who: "haiku", message: "haiku is listed twice: each contestant has one seat" });
    expect(result.problems.find((p) => p.who === "nobody")?.check).toBe("cast");
    const noMatch = prepareTownHall(store, { kind: "aftermath", after: "missing", ...scratch });
    expect(!noMatch.ok && noMatch.problems[0]).toMatchObject({ check: "match", who: "missing" });
  });

  it("refuses a missing key by its variable, and an unconsented model when canon is on with real databases", () => {
    const saved = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const result = prepareTownHall(createMemoryEventStore(), { kind: "gathering", cast: ["hydrogen", "haiku"], canon: true, db: "data/match.db", notebookDb: "data/memory.db" });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.problems).toContainEqual(expect.objectContaining({ check: "keys", who: "GEMINI_API_KEY" }));
      expect(result.problems).toContainEqual(expect.objectContaining({ check: "consent", who: "haiku" }));
    } finally {
      if (saved !== undefined) process.env.GEMINI_API_KEY = saved;
    }
  });

  it("refuses an aftermath of a match that hasn't ended, or that already has one", async () => {
    const store = createMemoryEventStore();
    store.createEpisode({ episodeId: "live", moduleId: "werewolf", rulesetVersion: werewolf.rulesetVersion, seed: "s", config: {}, seats: FAMOUS_WOLVES, createdAt: clock.now() });
    const running = prepareTownHall(store, { kind: "aftermath", after: "live", ...scratch });
    expect(!running.ok && running.problems[0]?.message).toMatch(/hasn't ended/);
    await playMatch(store);
    await runAftermath("ww", { ...quiet, store, notebookDb: scratch.notebookDb });
    const twice = prepareTownHall(store, { kind: "aftermath", after: "ww", ...scratch });
    expect(!twice.ok && twice.problems[0]?.message).toMatch(/already has an aftermath/);
  });

  it("refuses a match played before ADR 27: its labels promised privacy for good", async () => {
    const store = createMemoryEventStore();
    store.createEpisode({ episodeId: "old", moduleId: "werewolf", rulesetVersion: "werewolf-v1", seed: "s", config: {}, seats: FAMOUS_WOLVES, createdAt: clock.now() });
    store.finishEpisode("old", { kind: "outcome", outcome: {} }, clock.now());
    const result = prepareTownHall(store, { kind: "aftermath", after: "old", ...scratch });
    expect(!result.ok && result.problems[0]?.message).toMatch(/before ADR 27/);
  });

  it("gives each seat of an aftermath its own record of the match, with the result line", async () => {
    const store = createMemoryEventStore();
    await playMatch(store);
    const prepared = prepareTownHall(store, { kind: "aftermath", after: "ww", ...scratch });
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) return;
    const records = (prepared.config as { match: { records: Record<string, string> } }).match.records;
    expect(Object.keys(records)).toEqual(FAMOUS_WOLVES.map((s) => s.seatId));
    expect(records.akela).toMatch(/--- Setup ---/);
    expect(records.akela).toMatch(/--- Result ---/);
    expect(prepared.linkedTo).toBe("ww");
  });
});

describe("preparing an aftermath: records, consent and seats", () => {
  it("gives each seat of a shared contestant its own record (Haiku 1–8 are one contestant)", async () => {
    const store = createMemoryEventStore();
    const shared = FAMOUS_WOLVES.map((s, i): Seat => ({ ...s, contestantId: "haiku", displayName: `Haiku ${i + 1}` }));
    await playMatch(store, "ww", false, shared);
    const prepared = prepareTownHall(store, { kind: "aftermath", after: "ww", ...scratch });
    if (!prepared.ok) throw new Error("not prepared");
    const records = Object.values((prepared.config as { match: { records: Record<string, string> } }).match.records);
    expect(new Set(records).size).toBe(records.length);
  });

  it("checks consent on the real databases even without canon; scratch databases are exempt", () => {
    const store = createMemoryEventStore();
    const real = prepareTownHall(store, { kind: "gathering", cast: ["haiku"], db: "data/match.db", notebookDb: "data/memory.db" });
    expect(!real.ok && real.problems).toContainEqual(expect.objectContaining({ check: "consent", who: "haiku" }));
    const test = prepareTownHall(store, { kind: "gathering", cast: ["haiku"], ...scratch });
    expect(!test.ok && test.problems.some((p) => p.check === "consent")).toBe(false);
  });

  it("lets a human seat into an aftermath under their own name, speaking from the terminal, and names them in the cast note (ADR 33)", async () => {
    const store = createMemoryEventStore();
    const withHuman = FAMOUS_WOLVES.map((s, i): Seat => (i === 2 ? { seatId: "testhuman", contestantId: "test-human", displayName: "Test Human", agentKind: "human" } : s));
    await playMatch(store, "ww", false, withHuman);
    const prepared = prepareTownHall(store, { kind: "aftermath", after: "ww", ...scratch });
    if (!prepared.ok) throw new Error("not prepared");
    expect(prepared.seats.find((s) => s.seatId === "testhuman")?.agentKind).toBe("human");
    expect(prepared.castNote).toMatch(/Test Human \(they\/them\) is a human, not a model\./);
    const typed = { question: async () => "Akela, well played." };
    const { result } = await runPreparedTownHall(prepared, { ...quiet, store, humanInput: typed });
    const said = result.events.find((e) => e.event.type === "utterance" && (e.event as { seat: string }).seat === "testhuman")?.event as unknown as { text: string; mentions: string[] };
    expect(said).toMatchObject({ text: "Akela, well played.", mentions: ["akela"] });
    expect(await terminalSpeaker({ question: async () => "" }, () => {}).act({ seat: "testhuman", events: [] }, { requestId: "r", seat: "testhuman", kind: "speak", schema: { safeParse: () => ({ success: true, data: {} }) }, options: [] })).toEqual({ text: "", mentions: [] });
  });

  it("allows a new aftermath only when the earlier ones were cut short; never requires one", async () => {
    const store = createMemoryEventStore();
    await playMatch(store);
    store.createEpisode({ episodeId: "cut", moduleId: "town-hall", rulesetVersion: "town-hall-v1", seed: "s", config: {}, seats: FAMOUS_WOLVES, createdAt: clock.now(), linkedTo: "ww" });
    closeStaleEpisode(store, "cut", clock.now());
    const again = prepareTownHall(store, { kind: "aftermath", after: "ww", ...scratch });
    expect(again.ok).toBe(true);
    await runAftermath("ww", { ...quiet, store, notebookDb: scratch.notebookDb });
    const third = prepareTownHall(store, { kind: "aftermath", after: "ww", ...scratch });
    expect(!third.ok && third.problems[0]?.message).toMatch(/already has an aftermath; a new one is allowed only when the earlier ones were cut short/);
  });

  it("leaves seats out of an aftermath with --without (repeatable), and refuses it for gatherings or unknown seats", async () => {
    const store = createMemoryEventStore();
    const gathering = prepareTownHall(store, { kind: "gathering", cast: ["haiku", "terra"], without: ["haiku"], scripted: true, ...scratch });
    expect(gathering.ok).toBe(false);
    if (!gathering.ok) expect(gathering.problems.some((p) => p.message.includes("only an aftermath has seats from a match"))).toBe(true);

    const seats: Seat[] = [
      { seatId: "claudefable", contestantId: "fable", displayName: "Claude Fable", agentKind: "scripted" },
      { seatId: "claudeopus", contestantId: "opus", displayName: "Claude Opus", agentKind: "scripted" },
      { seatId: "egodeathseason", contestantId: "egodeathseason", displayName: "EgoDeathSeason", agentKind: "human" },
      ...FAMOUS_WOLVES.slice(3),
    ];
    await playMatch(store, "ww", false, seats);

    const unknown = prepareTownHall(store, { kind: "aftermath", after: "ww", without: ["nobody"], scripted: true, ...scratch });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.problems.some((p) => p.who === "nobody" && p.message.includes("no seat nobody"))).toBe(true);

    const dropped = prepareTownHall(store, { kind: "aftermath", after: "ww", without: ["egodeathseason", "claudefable"], scripted: true, ...scratch });
    expect(dropped.ok).toBe(true);
    if (!dropped.ok) return;
    const ids = dropped.seats.map((s) => s.seatId);
    expect(ids).not.toContain("egodeathseason");
    expect(ids).not.toContain("claudefable");
    expect(ids).toContain("claudeopus");
    const cfg = dropped.config as { bodies: Record<string, string>; match: { records: Record<string, string> } };
    expect(cfg.match.records.egodeathseason).toBeUndefined();
    expect(cfg.match.records.claudefable).toBeUndefined();
    expect(cfg.bodies.claudefable).toBeUndefined();
    expect(cfg.bodies.claudeopus).toBe("orange quartz");
    expect(dropped.castNote).not.toContain("EgoDeathSeason");
    expect(dropped.castNote).not.toContain("Claude Fable");
    expect(dropped.castNote).toContain("Claude Opus");
  });

  it("gives seats another effort for the aftermath with --effort, and leaves the match's record alone", async () => {
    const store = createMemoryEventStore();
    const binding = { provider: "kimi", model: "kimi-k3.1-pro", effort: "high" } as const;
    const seats: Seat[] = [
      { seatId: "kimipro", contestantId: "kimi-pro", displayName: "Kimi Pro", agentKind: "ai", binding },
      { seatId: "gptsol", contestantId: "sol", displayName: "GPT Sol", agentKind: "ai", binding: { provider: "openai", model: "gpt-6.2-sol", effort: "high" } },
      { seatId: "egodeathseason", contestantId: "egodeathseason", displayName: "EgoDeathSeason", agentKind: "human" },
      ...FAMOUS_WOLVES.slice(3),
    ];
    await playMatch(store, "ww", false, seats);
    const saved = { kimi: process.env.KIMI_API_KEY, openai: process.env.OPENAI_API_KEY };
    process.env.KIMI_API_KEY = "test";
    process.env.OPENAI_API_KEY = "test";
    try {
      const prepared = prepareTownHall(store, { kind: "aftermath", after: "ww", efforts: ["kimipro=low"], ...scratch });
      expect(prepared.ok).toBe(true);
      if (!prepared.ok) return;
      expect(prepared.seats.find((s) => s.seatId === "kimipro")?.binding).toEqual({ ...binding, effort: "low" });
      expect(prepared.seats.find((s) => s.seatId === "gptsol")?.binding?.effort).toBe("high");
      expect(store.getEpisode("ww")?.seats.find((s) => s.seatId === "kimipro")?.binding?.effort).toBe("high");

      const wrong = prepareTownHall(store, { kind: "aftermath", after: "ww", efforts: ["nobody=low", "kimipro=quiet", "kimipro", "egodeathseason=low"], ...scratch });
      expect(wrong.ok).toBe(false);
      if (!wrong.ok) expect(wrong.problems.map((p) => p.who)).toEqual(["nobody", "kimipro", "kimipro", "egodeathseason"]);
    } finally {
      for (const [name, value] of [["KIMI_API_KEY", saved.kimi], ["OPENAI_API_KEY", saved.openai]] as const) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
    const gathering = prepareTownHall(store, { kind: "gathering", cast: ["haiku"], efforts: ["haiku=low"], scripted: true, ...scratch });
    expect(!gathering.ok && gathering.problems[0]?.message).toMatch(/--effort is for an aftermath/);
  });

  it("marks human seats as listening when listenHumans is set (Game Server), while keeping them speaking on the CLI", async () => {
    const store = createMemoryEventStore();
    const withEgo = FAMOUS_WOLVES.map((s, i): Seat => (i === 7 ? { seatId: "egodeathseason", contestantId: "egodeathseason", displayName: "EgoDeathSeason", agentKind: "human" } : s));
    await playMatch(store, "ww", false, withEgo);

    const serverPrep = prepareTownHall(store, { kind: "aftermath", after: "ww", listenHumans: true, scripted: true, ...scratch });
    expect(serverPrep.ok).toBe(true);
    if (!serverPrep.ok) return;
    expect((serverPrep.config as { listening: string[] }).listening).toEqual(["egodeathseason"]);
    expect(serverPrep.castNote).toContain("EgoDeathSeason (they/them) is a human, not a model, here to listen; you can call them Ego or Ego Death for short.");

    const cliPrep = prepareTownHall(store, { kind: "aftermath", after: "ww", scripted: true, ...scratch });
    expect(cliPrep.ok).toBe(true);
    if (!cliPrep.ok) return;
    expect((cliPrep.config as { listening: string[] }).listening).toEqual([]);
    expect(cliPrep.castNote).toContain("EgoDeathSeason (they/them) is a human, not a model; you can call them Ego or Ego Death for short.");
  });
});

describe("running a town hall headless", () => {
  it("runs a scripted aftermath end to end, linked to its match", async () => {
    const store = createMemoryEventStore();
    await playMatch(store);
    const { result, episodeId } = await runAftermath("ww", { ...quiet, store, notebookDb: scratch.notebookDb });
    expect(result.ending.kind).toBe("closed");
    expect(store.getEpisode(episodeId)?.linkedTo).toBe("ww");
    expect(result.events.filter((e) => e.event.type === "utterance")).toHaveLength(FAMOUS_WOLVES.length);
  });

  it("refuses moderated: that needs the host", async () => {
    const store = createMemoryEventStore();
    const prepared = prepareTownHall(store, { kind: "gathering", cast: ["haiku", "terra"], scripted: true, ...scratch });
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) return;
    await expect(runPreparedTownHall(prepared, { ...quiet, store })).rejects.toThrow(/moderated needs the host/);
  });
});

describe("an aftermath in memory (ADR 11, ADR 28)", () => {
  it("is read inside its match's record, follows its canon flag, and is reflected on with it", async () => {
    const store = createMemoryEventStore();
    const seats = FAMOUS_WOLVES.map((s): Seat => ({ ...s, agentKind: "ai", binding: { provider: "fake", model: "m" } }));
    await runEpisode({ module: werewolf, episodeId: "ww", seed: "ww", seats, agents: scriptedAgents(seats, "ww"), store, clock });
    const prepared = prepareTownHall(store, { kind: "aftermath", after: "ww", scripted: true, ...scratch });
    if (!prepared.ok) throw new Error("not prepared");
    const { episodeId: afterId } = await runPreparedTownHall(prepared, { ...quiet, store });

    expect(() => setCanonChecked(store, afterId, true, ["/scratch/match.db", "/scratch/memory.db"])).toThrow(/follows the canon flag of its match/);
    setCanonChecked(store, "ww", true, ["/scratch/match.db", "/scratch/memory.db"]);
    expect(store.getEpisode(afterId)?.canon).toBe(true);

    const archive = episodesOf(store, "akela");
    expect(archive.map((e) => e.episodeId)).toEqual(["ww"]);
    expect(archive[0]?.after?.episodeId).toBe(afterId);

    const memory = createSqliteMemoryStore(":memory:");
    const good: Step[] = [{ calls: [["create", { path: "/memories/mind.md", file_text: "lesson" }]] }, { calls: [["finish", {}]] }];
    const lines: string[] = [];
    const run = (episodeId: string, runId: string) =>
      reflectEpisode({ store, memory, providerFor: () => scriptedProvider("fake", good), episodeId, databases: ["/scratch/match.db", "/scratch/memory.db"], clock, runId, pid: 1, alive: () => true, costCapUsd: 1, maxTurns: 10, log: (l) => lines.push(l) });
    // Asked for the aftermath, it reflects on the match with it.
    const first = await run(afterId, "r1");
    expect(lines[0]).toMatch(/is the aftermath of ww: reflecting on it with its match/);
    expect(first.outcomes.every((o) => o.status === "completed")).toBe(true);
    expect(memory.completed("akela", afterId)).toBe(true);
    expect((await run("ww", "r2")).outcomes).toEqual([]);
    expect((await run(afterId, "r3")).outcomes).toEqual([]);
  });

  it("reflects a contestant on the aftermath alone when it reflected on the match before the aftermath ended, decided per contestant", async () => {
    const store = createMemoryEventStore();
    const seats = FAMOUS_WOLVES.map((s): Seat => ({ ...s, agentKind: "ai", binding: { provider: "fake", model: "m" } }));
    await runEpisode({ module: werewolf, episodeId: "ww", seed: "ww", seats, agents: scriptedAgents(seats, "ww"), store, clock, canon: true });
    const memory = createSqliteMemoryStore(":memory:");
    const good: Step[] = [{ calls: [["create", { path: "/memories/mind.md", file_text: "lesson" }]] }, { calls: [["finish", {}]] }];
    const openings: string[] = [];
    const provider = () => {
      const p = scriptedProvider("fake", good);
      return { ...p, startToolSession: (start: { firstMessage: string }) => (openings.push(start.firstMessage), p.startToolSession(start as never)) };
    };
    const run = (episodeId: string, runId: string) =>
      reflectEpisode({ store, memory, providerFor: provider, episodeId, databases: ["/scratch/match.db", "/scratch/memory.db"], clock, runId, pid: 1, alive: () => true, costCapUsd: 1, maxTurns: 10 });
    // The match is reflected on first, with no aftermath yet.
    expect((await run("ww", "r1")).outcomes).toHaveLength(seats.length);
    const prepared = prepareTownHall(store, { kind: "aftermath", after: "ww", scripted: true, ...scratch });
    if (!prepared.ok) throw new Error("not prepared");
    const { episodeId: afterId } = await runPreparedTownHall(prepared, { ...quiet, store });
    openings.length = 0;
    const second = await run(afterId, "r2");
    expect(second.outcomes).toHaveLength(seats.length);
    expect(openings[0]).toMatch(new RegExp(`the aftermath \\(${afterId}\\) of Werewolf episode ww`));
    expect(openings[0]).toMatch(/only the aftermath is new/);
    expect(memory.completed("akela", afterId)).toBe(true);
    expect((await run("ww", "r3")).outcomes).toEqual([]);
  });

  it("blocks reflection on its match while it is still running, until it is closed", async () => {
    const store = createMemoryEventStore();
    const seats = FAMOUS_WOLVES.map((s): Seat => ({ ...s, agentKind: "ai", binding: { provider: "fake", model: "m" } }));
    await runEpisode({ module: werewolf, episodeId: "ww", seed: "ww", seats, agents: scriptedAgents(seats, "ww"), store, clock, canon: true });
    store.createEpisode({ episodeId: "stuck", moduleId: "town-hall", rulesetVersion: "town-hall-v1", seed: "s", config: {}, seats, createdAt: clock.now(), linkedTo: "ww" });
    const memory = createSqliteMemoryStore(":memory:");
    const run = () => reflectEpisode({ store, memory, providerFor: () => scriptedProvider("fake", []), episodeId: "ww", databases: ["/scratch/match.db", "/scratch/memory.db"], clock, runId: "r", pid: 1, alive: () => true, costCapUsd: 1, maxTurns: 10 });
    await expect(run()).rejects.toThrow(/stuck, the aftermath of ww, is still running/);
    closeStaleEpisode(store, "stuck", clock.now());
    expect(store.getEpisode("stuck")).toMatchObject({ status: "ended", ending: { kind: "aborted" } });
    expect(store.readEvents("stuck").at(-1)?.event.type).toBe("episode_ended");
    expect(episodesOf(store, "akela")[0]?.after).toMatchObject({ episodeId: "stuck", cutShort: true });
  });

  it("never exposes an aftermath's conversation to an AI left out with --without, and skips it on aftermath-only reflection", async () => {
    const store = createMemoryEventStore();
    const seats = FAMOUS_WOLVES.map((s): Seat => ({ ...s, agentKind: "ai", binding: { provider: "fake", model: "m" } }));
    await runEpisode({ module: werewolf, episodeId: "ww", seed: "ww", seats, agents: scriptedAgents(seats, "ww"), store, clock, canon: true });

    const prepared = prepareTownHall(store, { kind: "aftermath", after: "ww", without: ["akela"], scripted: true, ...scratch });
    if (!prepared.ok) throw new Error("not prepared");
    const { episodeId: afterId } = await runPreparedTownHall(prepared, { ...quiet, store });

    // Akela wasn't present in the aftermath: its archive has the match only, never the aftermath conversation.
    expect(episodesOf(store, "akela")[0]?.after).toBeUndefined();
    expect(episodesOf(store, "fenrir")[0]?.after?.episodeId).toBe(afterId);
    const akelaRead = archiveFor(store, "akela", "s-akela").readMatch("ww");
    const fenrirRead = archiveFor(store, "fenrir", "s-fenrir").readMatch("ww");
    expect(akelaRead.output).not.toContain(afterId);
    expect(akelaRead.output).not.toContain("Aftermath");
    expect(fenrirRead.output).toContain(`Aftermath (${afterId})`);

    // Reflecting on the match before any session: everyone reflects, Akela on the match alone, others with the aftermath.
    const memory = createSqliteMemoryStore(":memory:");
    const good: Step[] = [{ calls: [["create", { path: "/memories/mind.md", file_text: "lesson" }]] }, { calls: [["finish", {}]] }];
    const run = (episodeId: string, runId: string) =>
      reflectEpisode({ store, memory, providerFor: () => scriptedProvider("fake", good), episodeId, databases: ["/scratch/match.db", "/scratch/memory.db"], clock, runId, pid: 1, alive: () => true, costCapUsd: 1, maxTurns: 10 });
    const first = await run("ww", "r1");
    expect(first.outcomes).toHaveLength(seats.length);
    // Asking to reflect on the aftermath afterwards: nobody needs another session, Akela included.
    const second = await run(afterId, "r2");
    expect(second.outcomes).toEqual([]);
    expect(second.done).toContain("akela");

    // If the match was reflected on BEFORE the aftermath, reflecting on the aftermath skips the left-out AI.
    const store2 = createMemoryEventStore();
    await runEpisode({ module: werewolf, episodeId: "ww2", seed: "ww2", seats, agents: scriptedAgents(seats, "ww2"), store: store2, clock, canon: true });
    const memory2 = createSqliteMemoryStore(":memory:");
    const run2 = (episodeId: string, runId: string) =>
      reflectEpisode({ store: store2, memory: memory2, providerFor: () => scriptedProvider("fake", good), episodeId, databases: ["/scratch/match.db", "/scratch/memory.db"], clock, runId, pid: 1, alive: () => true, costCapUsd: 1, maxTurns: 10 });
    expect((await run2("ww2", "r1")).outcomes).toHaveLength(seats.length);
    const prep2 = prepareTownHall(store2, { kind: "aftermath", after: "ww2", without: ["akela"], scripted: true, ...scratch });
    if (!prep2.ok) throw new Error("not prepared");
    const { episodeId: afterId2 } = await runPreparedTownHall(prep2, { ...quiet, store: store2 });
    const onlyAfter = await run2(afterId2, "r2");
    expect(onlyAfter.outcomes.map((o) => o.contestantId)).not.toContain("akela");
    expect(onlyAfter.outcomes).toHaveLength(seats.length - 1);
    expect(onlyAfter.done).toContain("akela");
  });
});
