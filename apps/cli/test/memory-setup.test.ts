import { mkdirSync, mkdtempSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Seat } from "@ig/core/domain";
import { createMemoryEventStore } from "@ig/adapters/memory-event-store";
import { werewolf } from "@ig/werewolf";
import { canonProblems, databasesMode, isScratch, readMinds, setCanonChecked } from "../src/memory-setup.ts";

const ai = (seatId: string, contestantId: string, model: string): Seat => ({ seatId, contestantId, displayName: seatId, agentKind: "ai", binding: { provider: "p", model } });
const cast = [ai("claudeopus", "opus", "claude-opus-5-5"), ai("gptsol", "sol", "gpt-6.2-sol")];
const real = ["data/match.db", "data/memory.db"];
const scratch = ["/tmp/x/match.db", "/tmp/x/memory.db"];
const base = { moduleId: werewolf.id, rulesetVersion: werewolf.rulesetVersion, seats: cast, databases: real };

describe("the canon checks (docs/memory/design.md)", () => {
  it("pass for consented contestants, one seat each, on the current ruleset", () => {
    expect(canonProblems(base)).toEqual([]);
  });

  it("refuse an unconsented model, a repeated contestant, a minds override and a ruleset from before ADR 27", () => {
    const problems = canonProblems({
      ...base,
      rulesetVersion: "werewolf-v2",
      seats: [...cast, ai("haiku-1", "haiku", "claude-haiku-5-5"), ai("haiku-2", "haiku", "claude-haiku-5-5")],
      setup: { mindsOverride: true },
    }).join("\n");
    expect(problems).toMatch(/werewolf-v2 was played before ADR 27/);
    expect(problems).toMatch(/haiku has 2 seats/);
    expect(problems).toMatch(/haiku has no recorded consent for claude-haiku-5-5/);
    expect(problems).toMatch(/--minds/);
  });

  it("allow human and guided seats for known people, refusing test people on real DBs and unknown people everywhere (ADR 33)", () => {
    const testHuman: Seat = { seatId: "testhuman", contestantId: "test-human", displayName: "Test Human", agentKind: "human" };
    const guidedAi: Seat = { ...cast[0]!, puppetmaster: "test-puppetmaster" };
    const unknownHuman: Seat = { seatId: "stranger", contestantId: "stranger", displayName: "Stranger", agentKind: "human" };
    const unknownPuppetmaster: Seat = { ...cast[0]!, puppetmaster: "stranger" };

    // Test people are refused on real DBs, allowed on scratch DBs
    expect(canonProblems({ ...base, seats: [...cast, testHuman] }).join("\n")).toMatch(/test-human is a test person/);
    expect(canonProblems({ ...base, seats: [...cast, testHuman], databases: scratch })).toEqual([]);
    expect(canonProblems({ ...base, seats: [guidedAi, cast[1]!] }).join("\n")).toMatch(/test-puppetmaster is a test person/);
    expect(canonProblems({ ...base, seats: [guidedAi, cast[1]!], databases: scratch })).toEqual([]);

    // Unknown people are refused even on scratch DBs
    expect(canonProblems({ ...base, seats: [...cast, unknownHuman], databases: scratch }).join("\n")).toMatch(/stranger is not a known person/);
    expect(canonProblems({ ...base, seats: [unknownPuppetmaster, cast[1]!], databases: scratch }).join("\n")).toMatch(/puppetmaster stranger is not a known person/);

    // A person still cannot hold two seats
    const secondHuman: Seat = { seatId: "testhuman2", contestantId: "test-human", displayName: "Test Human 2", agentKind: "human" };
    expect(canonProblems({ ...base, seats: [...cast, testHuman, secondHuman], databases: scratch }).join("\n")).toMatch(/test-human has 2 seats/);
  });

  it("keep accepting a ruleset after a later version bump: only the versions before ADR 27 are refused", () => {
    expect(canonProblems({ ...base, rulesetVersion: "werewolf-v3" })).toEqual([]);
    expect(canonProblems({ ...base, rulesetVersion: "werewolf-v9" })).toEqual([]);
  });

  it("let unconsented test models through only when every database is scratch", () => {
    const seats = [ai("haiku", "haiku", "claude-haiku-5-5"), ai("dsflash", "deepseek-flash", "deepseek-flash")];
    expect(canonProblems({ ...base, seats, databases: scratch })).toEqual([]);
    expect(canonProblems({ ...base, seats })).toHaveLength(2);
    expect(canonProblems({ ...base, databases: ["/tmp/x/match.db", "data/memory.db"] }).join("\n")).toMatch(/mix scratch and real/);
  });

  it("know scratch files from the real databases, whatever the case or the links", () => {
    expect(isScratch("data/match.db")).toBe(false);
    expect(isScratch("Data/match.db")).toBe(false);
    expect(isScratch("DATA/sub/memory.db")).toBe(false);
    expect(isScratch("/tmp/test/match.db")).toBe(true);
    expect(isScratch(":memory:")).toBe(true);
    const dir = mkdtempSync(join(tmpdir(), "scratch-"));
    mkdirSync(resolve("data"), { recursive: true });
    symlinkSync(resolve("data"), join(dir, "link"));
    expect(isScratch(join(dir, "link", "match.db"))).toBe(false);
    expect(databasesMode(real)).toBe("real");
    expect(databasesMode(scratch)).toBe("scratch");
  });
});

describe("switching canon on after the episode", () => {
  const at = "2026-12-05T12:00:00.000Z";
  const store = () => {
    const s = createMemoryEventStore();
    s.createEpisode({ episodeId: "ep", moduleId: werewolf.id, rulesetVersion: werewolf.rulesetVersion, seed: "s", config: {}, seats: cast, createdAt: at });
    return s;
  };

  it("runs the same checks as --canon, and needs the episode to have ended", () => {
    const s = store();
    expect(() => setCanonChecked(s, "ep", true, real)).toThrow("hasn't ended");
    s.finishEpisode("ep", { kind: "aborted", reason: "test" }, at);
    setCanonChecked(s, "ep", true, real);
    expect(s.getEpisode("ep")?.canon).toBe(true);
  });

  it("refuses an episode that fails a check, and switching off once locked", () => {
    const s = createMemoryEventStore();
    s.createEpisode({ episodeId: "old", moduleId: werewolf.id, rulesetVersion: "werewolf-v1", seed: "s", config: {}, seats: cast, createdAt: at });
    s.finishEpisode("old", { kind: "aborted", reason: "test" }, at);
    expect(() => setCanonChecked(s, "old", true, real)).toThrow("before ADR 27");
    const t = store();
    t.finishEpisode("ep", { kind: "aborted", reason: "test" }, at);
    setCanonChecked(t, "ep", true, real);
    t.lockCanon("ep", "session-1");
    expect(() => setCanonChecked(t, "ep", false, real)).toThrow("locked");
  });
});

describe("minds for episodes (ADR 16, ADR 17)", () => {
  it("loads each AI seat's mind by contestant and records the revision on the seat", () => {
    const reader = { mind: (c: string) => (c === "opus" ? { text: "Trust early claims.", revision: 7 } : undefined) };
    const { seats, minds } = readMinds([...cast, { seatId: "human", contestantId: "human", displayName: "You", agentKind: "human" }], reader);
    expect(minds).toEqual({ claudeopus: "Trust early claims." });
    expect(seats.map((s) => s.notebookRevision)).toEqual([7, undefined, undefined]);
  });
});
