import { createSqliteEventStore } from "@ig/adapters/sqlite-event-store";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { archiveFor } from "../../cli/src/archive.ts";
import { setCanonChecked } from "../../cli/src/memory-setup.ts";
import { importRun } from "../src/import-run.ts";

const FIXTURE = fileURLToPath(new URL("./fixtures/2026-12-09T20-00-00", import.meta.url));
const PREV_EPISODE = "outside-disco-elysium-2026-12-07T22-46-57";

describe("import-run and the CLI archive", () => {
  const dir = mkdtempSync(join(tmpdir(), "ig-de-import-"));
  const dbPath = join(dir, "match.db");
  const memPath = join(dir, "memory.db");

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("imports a played run into a temp DB, refuses duplicates, and reads cleanly through the CLI archive", async () => {
    const imported = await importRun({
      runDir: FIXTURE,
      matchDb: dbPath,
      continues: PREV_EPISODE,
    });
    expect(imported.episodeId).toBe("outside-disco-elysium-2026-12-09T20-00-00");
    expect(imported.turns).toBe(3);
    expect(imported.firstTurn).toBe(40);
    expect(imported.lastTurn).toBe(42);

    // Refuses importing an episode id that already exists.
    await expect(
      importRun({ runDir: FIXTURE, matchDb: dbPath, continues: PREV_EPISODE }),
    ).rejects.toThrow(/already exists/);

    const store = createSqliteEventStore(dbPath);
    try {
      const episode = store.getEpisode(imported.episodeId);
      expect(episode).toBeDefined();
      expect(episode?.moduleId).toBe("disco-elysium");
      expect(episode?.rulesetVersion).toBe("disco-elysium-v1");
      expect(episode?.status).toBe("ended");
      expect(episode?.canon).toBeUndefined();
      expect(episode?.linkedTo).toBeUndefined();
      expect(episode?.createdAt).toBe("2026-12-09T20:00:05.000Z");
      expect(episode?.endedAt).toBe("2026-12-09T20:00:50.000Z");
      expect(episode?.config).toEqual({
        game: "disco-elysium",
        continues: PREV_EPISODE,
        imported: true,
      });
      expect(episode?.seats).toEqual([
        {
          seatId: "opus",
          contestantId: "opus",
          displayName: "Claude Opus",
          agentKind: "ai",
          binding: { provider: "anthropic", model: "claude-opus-5-5", effort: "medium" },
        },
      ]);

      const events = store.readEvents(imported.episodeId);
      // Contiguous seq numbers from 1.
      expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => i + 1));
      // Screenshots were recorded with dimensions (and stay out of the archive record).
      const shots = events.filter((e) => e.event.type === "screen_shown").map((e) => e.event);
      expect(shots).toEqual([
        { type: "screen_shown", turn: 40, file: "turn-0040.jpg", width: 320, height: 180 },
        { type: "screen_shown", turn: 41, file: "turn-0041.jpg", width: 320, height: 180 },
        { type: "screen_shown", turn: 42, file: "turn-0042.jpg", width: 320, height: 180 },
      ]);
      // Spoken lines carry clip names and lengths from voice.jsonl.
      const spoken = events.filter((e) => e.event.type === "line_spoken").map((e) => e.event);
      expect(spoken).toEqual([
        { type: "line_spoken", turn: 40, text: "Alright, back to Martinaise.", clip: "turn-0040.mp3", seconds: 2.45 },
        { type: "line_spoken", turn: 42, text: "That's where we leave it for tonight.", clip: "turn-0042.mp3", seconds: 3.12 },
      ]);
      // Thinking never enters the event log (ADR 23).
      expect(JSON.stringify(events)).not.toContain("SECRET THINKING");
      // Carried log lines from before turn 40 were skipped.
      expect(JSON.stringify(events)).not.toContain("old message from the previous run");
      expect(JSON.stringify(events)).not.toContain("from turn 25");

      // Switching canon on passes all CLI canon checks, then the archive lists and reads it as Disco Elysium.
      setCanonChecked(store, imported.episodeId, true, [dbPath, memPath]);
      const archive = archiveFor(store, "opus", "test-session");

      expect(archive.listMatches()).toBe(
        "- outside-disco-elysium-2026-12-09T20-00-00: Disco Elysium, 2026-12-09. You played Claude Opus. Players: Claude Opus. Rounds 0–2.",
      );

      const read = archive.readMatch(imported.episodeId);
      expect(read.error).toBe(false);
      expect(read.output).toBe(
        [
          "--- Setup ---",
          "A new session of Disco Elysium begins at turn 40, carrying on from the last session.",
          "",
          "--- Round 1 ---",
          "Turn 40. You noted: Back in Room #1 beside the bathroom door. Ready to step out.",
          'You said aloud: "Alright, back to Martinaise."',
          "Your move wasn't made: play paused before your move.",
          "",
          "--- Round 2 ---",
          "[The Dark] try pressing tab",
          "Turn 41. You noted: Holding tab to highlight everything on the balcony.",
          "Then you pressed tab.",
          "You folded your log into your own summary: Day 1 in Martinaise. Woke up in Room #1 at Whirling-in-Rags with Kim waiting downstairs.",
          "Turn 42. You noted: Wrapping up the session at the balcony stairs.",
          'You said aloud: "That\'s where we leave it for tonight."',
          "Your move wasn't made: play stopped before your move.",
          "(The game couldn't be saved here. Its last save is from turn 40, so next time you may find yourself back there.)",
          "The session ended: the run was imported from its files.",
        ].join("\n"),
      );
    } finally {
      store.close();
    }
  });
});
