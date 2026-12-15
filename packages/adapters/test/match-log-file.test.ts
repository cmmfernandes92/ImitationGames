import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runEpisode } from "@ig/core/application";
import { werewolf } from "@ig/werewolf";
import { describeWerewolfEvent } from "@ig/werewolf/presentation";
import { FAMOUS_WOLVES, scriptedAgents } from "@ig/werewolf/scripted";
import { afterAll, describe, expect, it } from "vitest";
import { createMemoryEventStore } from "../src/memory-event-store.ts";
import { writeMatchLog } from "../src/match-log-file.ts";

describe("txt match log", () => {
  const dir = mkdtempSync(join(tmpdir(), "ig-log-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("writes the whole match as readable lines, ending with the outcome", async () => {
    const result = await runEpisode({
      module: werewolf,
      episodeId: "log-test",
      seed: "log",
      seats: FAMOUS_WOLVES,
      agents: scriptedAgents(FAMOUS_WOLVES, "log"),
      store: createMemoryEventStore(),
      clock: { now: () => "2026-10-26T12:00:00.000Z" },
    });
    const path = writeMatchLog(join(dir, "logs"), result.events, describeWerewolfEvent);
    expect(path).toBe(join(dir, "logs", "log-test.txt"));
    const text = readFileSync(path, "utf8");
    expect(text).toMatch(/^Episode log-test: werewolf werewolf-v3, seed log/);
    expect(text).toContain("== Round 1 · night");
    expect(text).toMatch(/== The (village|wolves) win: /);
    expect(text).not.toContain("undefined");
  });
});
