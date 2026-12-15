import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { runEpisode } from "@ig/core/application";
import type { Seat } from "@ig/core/domain";
import { createSqliteEventStore } from "@ig/adapters/sqlite-event-store";
import { werewolf } from "@ig/werewolf";
import { FAMOUS_WOLVES, scriptedAgents } from "@ig/werewolf/scripted";
import { checkPrepared, prepareArgs, prepareTownHall, problemLines } from "../src/town-hall.ts";

const dir = mkdtempSync(join(tmpdir(), "ig-th-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const db = join(dir, "match.db");

describe("the server's town hall: the CLI prepares, the server hosts (ADR 28)", () => {
  it("asks the CLI for an aftermath in turn that then goes moderated, unless moderated is asked for", () => {
    expect(prepareArgs({ kind: "aftermath", after: "ww", canon: false, scripted: false, db })).toContain("--then-moderated");
    expect(prepareArgs({ kind: "aftermath", after: "ww", floor: "moderated", canon: false, scripted: false, db })).not.toContain("--then-moderated");
  });

  it("refuses output that isn't a prepared episode, by name", () => {
    expect(() => checkPrepared({ hello: 1 })).toThrow(/isn't a prepared episode/);
    expect(() => checkPrepared({ ok: true, moduleId: "town-hall" })).toThrow(/missing fields/);
    expect(checkPrepared({ ok: false, problems: [] })).toEqual({ ok: false, problems: [] });
  });

  it("runs the real CLI in a child process and gets a scripted gathering back", async () => {
    const prepared = await prepareTownHall({ kind: "gathering", cast: "haiku,terra", canon: false, scripted: true, db, notebookDb: join(dir, "memory.db") });
    expect(prepared.ok).toBe(true);
    if (prepared.ok) expect(prepared.seats.map((s) => s.seatId)).toEqual(["haiku", "terra"]);
  });

  it("passes the CLI's problems through, word for word", async () => {
    const prepared = await prepareTownHall({ kind: "aftermath", after: "nothing", canon: false, scripted: true, db });
    expect(prepared.ok).toBe(false);
    if (!prepared.ok) expect(problemLines(prepared.problems)[0]).toBe(`match (nothing): no episode nothing in ${db}`);
  });

  it("forwards repeatable --without and --listen-humans to the CLI", () => {
    const args = prepareArgs({ kind: "aftermath", after: "ww", without: ["egodeathseason", "gptsol"], canon: false, scripted: true, db });
    expect(args).toContain("--listen-humans");
    expect(args.join(" ")).toContain("--without egodeathseason --without gptsol");
  });

  it("forwards repeatable --effort to the CLI", () => {
    const args = prepareArgs({ kind: "aftermath", after: "ww", efforts: ["kimipro=low", "gptastra=low"], canon: false, scripted: false, db });
    expect(args.join(" ")).toContain("--effort kimipro=low --effort gptastra=low");
  });

  it("prepares a human-seated aftermath with the human listening, or drops them with --without", async () => {
    const matchDb = join(dir, "human-match.db");
    const store = createSqliteEventStore(matchDb);
    const seats: Seat[] = FAMOUS_WOLVES.map((s, i) =>
      i === 7 ? { seatId: "egodeathseason", contestantId: "egodeathseason", displayName: "EgoDeathSeason", agentKind: "human" } : s,
    );
    await runEpisode({
      module: werewolf,
      episodeId: "ww-ego",
      seed: "ego",
      seats,
      agents: scriptedAgents(seats, "ego"),
      store,
      clock: { now: () => "2026-12-10T00:00:00.000Z" },
    });
    store.close();

    const listening = await prepareTownHall({ kind: "aftermath", after: "ww-ego", canon: false, scripted: true, db: matchDb, notebookDb: join(dir, "memory.db") });
    expect(listening.ok).toBe(true);
    if (!listening.ok) return;
    expect(listening.seats.some((s) => s.seatId === "egodeathseason")).toBe(true);
    expect((listening.config as { listening: string[] }).listening).toEqual(["egodeathseason"]);
    expect(listening.castNote).toContain("EgoDeathSeason (they/them) is a human, not a model, here to listen; you can call them Ego or Ego Death for short.");

    const withoutEgo = await prepareTownHall({ kind: "aftermath", after: "ww-ego", without: ["egodeathseason"], canon: false, scripted: true, db: matchDb, notebookDb: join(dir, "memory.db") });
    expect(withoutEgo.ok).toBe(true);
    if (!withoutEgo.ok) return;
    expect(withoutEgo.seats.some((s) => s.seatId === "egodeathseason")).toBe(false);
    expect((withoutEgo.config as { listening: string[] }).listening).toEqual([]);
    expect((withoutEgo.config as { match: { records: Record<string, string> } }).match.records.egodeathseason).toBeUndefined();
    expect(withoutEgo.castNote).not.toContain("EgoDeathSeason");
  });
});
