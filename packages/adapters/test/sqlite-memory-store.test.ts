import Database from "better-sqlite3";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createSqliteMemoryStore, createSqliteNotebookReader } from "../src/sqlite-memory-store.ts";
import { createSqliteEventStore } from "../src/sqlite-event-store.ts";

const at = "2026-12-05T12:00:00.000Z";
const session = (id: string, contestantId = "opus", pid = 1) => ({ sessionId: id, contestantId, kind: "reflection" as const, episodeId: "ep", startRevision: 0, pid, startedAt: at });

describe("the Memory DB (ADR 16)", () => {
  it("appends edits per contestant and folds them into the mind", () => {
    const store = createSqliteMemoryStore(":memory:");
    expect(store.append("opus", "s1", { op: "create", path: "/memories/mind.md", content: "one" }, at)).toBe(1);
    expect(store.append("opus", "s1", { op: "str_replace", path: "/memories/mind.md", content: "two" }, at)).toBe(2);
    expect(store.append("sol", "s2", { op: "create", path: "/memories/mind.md", content: "sol" }, at)).toBe(1);
    expect(store.mind("opus")).toEqual({ text: "two", revision: 2 });
    expect(store.edits("opus").map((e) => e.seq)).toEqual([1, 2]);
    expect(store.contestants()).toEqual(["opus", "sol"]);
  });

  it("allows one running session per contestant, and fails sessions whose process is gone", () => {
    const store = createSqliteMemoryStore(":memory:");
    store.start(session("s1", "opus", 111));
    expect(() => store.start(session("s2", "opus"))).toThrow("already has a memory session running");
    store.start(session("s3", "sol"));
    expect(store.failStale((pid) => pid !== 111, at)).toBe(1);
    store.start(session("s4", "opus"));
    store.finish("s4", { status: "completed", endRevision: 0, mindChanged: false, guardFired: true, turns: 2, costUsd: 0.01 }, at);
    expect(store.completed("opus", "ep")).toBe(true);
    expect(store.history("opus", "ep").map((r) => [r.sessionId, r.status])).toEqual([
      ["s4", "completed"],
      ["s1", "failed"],
    ]);
  });

  it("is read by episodes over a read-only connection, and a missing file means no minds", () => {
    const dir = mkdtempSync(join(tmpdir(), "memdb-"));
    const file = join(dir, "memory.db");
    expect(createSqliteNotebookReader(file).mind("opus")).toBeUndefined();
    const store = createSqliteMemoryStore(file);
    store.append("opus", "s1", { op: "create", path: "/memories/mind.md", content: "hello" }, at);
    store.close();
    const reader = createSqliteNotebookReader(file);
    expect(reader.mind("opus")).toEqual({ text: "hello", revision: 1 });
    expect(reader.mind("sol")).toBeUndefined();
    reader.close();
  });
});

describe("canon in the Match DB (ADR 11)", () => {
  const episode = { episodeId: "ep", moduleId: "m", rulesetVersion: "v", seed: "s", config: {}, seats: [], createdAt: at };

  it("sets and unsets the flag until a session locks it, and keeps the first lock", () => {
    const store = createSqliteEventStore(":memory:");
    store.createEpisode({ ...episode, canon: true, setup: { guidedSeats: ["a"] } });
    expect(store.getEpisode("ep")).toMatchObject({ canon: true, setup: { guidedSeats: ["a"] } });
    store.setCanon("ep", false);
    expect(store.getEpisode("ep")?.canon).toBeUndefined();
    expect(store.lockCanon("ep", "session-0")).toBe(false);
    store.setCanon("ep", true);
    expect(store.lockCanon("ep", "session-1")).toBe(true);
    store.lockCanon("ep", "session-2");
    expect(store.getEpisode("ep")?.canonLockedBy).toBe("session-1");
    expect(() => store.setCanon("ep", false)).toThrow("locked by memory session session-1");
  });

  it("adds the new columns to an older database, with every episode not canon", () => {
    const dir = mkdtempSync(join(tmpdir(), "matchdb-"));
    const file = join(dir, "match.db");
    const old = new Database(file);
    old.exec(`CREATE TABLE episodes (episode_id TEXT PRIMARY KEY, module_id TEXT NOT NULL, ruleset_version TEXT NOT NULL, seed TEXT NOT NULL,
      config_json TEXT NOT NULL, seats_json TEXT NOT NULL, status TEXT NOT NULL, ending_json TEXT, created_at TEXT NOT NULL, ended_at TEXT);
      INSERT INTO episodes VALUES ('old', 'm', 'v', 's', '{}', '[]', 'ended', NULL, '${at}', '${at}');`);
    old.close();
    const store = createSqliteEventStore(file);
    expect(store.getEpisode("old")?.canon).toBeUndefined();
    store.setCanon("old", true);
    expect(store.getEpisode("old")?.canon).toBe(true);
  });
});
