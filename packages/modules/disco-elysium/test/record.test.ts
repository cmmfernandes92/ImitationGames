import { matchRecord } from "@ig/core/application";
import { everyone, privateTo, type CoreEvent, type EventEnvelope } from "@ig/core/domain";
import { describe, expect, it } from "vitest";
import {
  DISCO_ELYSIUM_MODULE_ID,
  DISCO_ELYSIUM_RULESET_VERSION,
  ROUND_TURNS,
  describeMove,
  discoElysiumRecordKit,
  roundOf,
  type DiscoElysiumEvent,
} from "../src/index.ts";

const EPISODE_ID = "outside-disco-elysium-2026-12-07T22-46-57";
const SEAT = {
  seatId: "opus",
  contestantId: "opus",
  displayName: "Claude Opus",
  agentKind: "ai" as const,
  binding: { provider: "anthropic", model: "claude-opus-5-5", effort: "medium" as const },
};

function makeEnvelopes(
  entries: readonly { readonly at: { readonly round: number; readonly phase: string }; readonly audience: EventEnvelope["audience"]; readonly event: CoreEvent | DiscoElysiumEvent }[],
): EventEnvelope[] {
  return entries.map((entry, idx) => ({
    id: `${EPISODE_ID}:${idx + 1}`,
    episodeId: EPISODE_ID,
    seq: idx + 1,
    at: entry.at,
    audience: entry.audience,
    event: entry.event,
  }));
}

describe("@ig/disco-elysium", () => {
  it("groups turns into 40-turn rounds", () => {
    expect(ROUND_TURNS).toBe(40);
    expect(roundOf(0)).toBe(0);
    expect(roundOf(1)).toBe(1);
    expect(roundOf(40)).toBe(1);
    expect(roundOf(41)).toBe(2);
    expect(roundOf(582)).toBe(15);
  });

  it("describes moves with the harness wording", () => {
    expect(describeMove({ kind: "key", key: "tab" })).toBe("pressed tab");
    expect(describeMove({ kind: "click", x: 342, y: 357 })).toBe("clicked at (342, 357)");
    expect(describeMove({ kind: "double-click", x: 100, y: 200 })).toBe("double-clicked at (100, 200)");
    expect(describeMove({ kind: "wait" })).toBe("waited");
  });

  it("produces the expected record lines and rounds through matchRecord, with no resultLine", () => {
    const kit = discoElysiumRecordKit();
    expect(kit.resultLine).toBeUndefined();

    const r0 = { round: 0, phase: "setup" };
    const r1 = { round: 1, phase: "play" };
    const r2 = { round: 2, phase: "play" };
    const seatOnly = privateTo("opus");

    const events = makeEnvelopes([
      {
        at: r0,
        audience: everyone,
        event: {
          type: "episode_started",
          moduleId: DISCO_ELYSIUM_MODULE_ID,
          rulesetVersion: DISCO_ELYSIUM_RULESET_VERSION,
          seed: "",
          seats: [SEAT],
        },
      },
      {
        at: r0,
        audience: everyone,
        event: { type: "run_started", game: "disco-elysium", firstTurn: 1 },
      },
      { at: r1, audience: everyone, event: { type: "phase_started", round: 1, phase: "play" } },
      { at: r1, audience: seatOnly, event: { type: "screen_shown", turn: 1, file: "turn-0001.jpg", width: 1568, height: 882 } },
      { at: r1, audience: seatOnly, event: { type: "note_written", turn: 1, text: "Main menu. Starting a fresh run." } },
      {
        at: r1,
        audience: everyone,
        event: { type: "line_spoken", turn: 1, text: "Here we go.", clip: "turn-0001.mp3", seconds: 1.8 },
      },
      { at: r1, audience: everyone, event: { type: "move_made", turn: 1, move: { kind: "click", x: 342, y: 357 } } },
      { at: r1, audience: everyone, event: { type: "game_saved", turn: 25, file: "QuickSave.ntwtf.zip" } },
      { at: r1, audience: seatOnly, event: { type: "host_message", text: "try using tab" } },
      { at: r1, audience: everyone, event: { type: "paused", turn: 40, reason: "you paused" } },
      { at: r1, audience: seatOnly, event: { type: "note_written", turn: 40, text: "Standing in the bathroom." } },
      { at: r1, audience: seatOnly, event: { type: "move_dropped", turn: 40, why: "play paused before your move" } },
      { at: r1, audience: everyone, event: { type: "resumed", turn: 40 } },
      { at: r2, audience: everyone, event: { type: "phase_started", round: 2, phase: "play" } },
      {
        at: r2,
        audience: seatOnly,
        event: { type: "log_folded", turn: 41, summary: "Woke up in Room #1 at Whirling-in-Rags.", before: 80100, after: 4200 },
      },
      { at: r2, audience: seatOnly, event: { type: "note_written", turn: 41, text: "Highlighted the mirror." } },
      { at: r2, audience: everyone, event: { type: "move_made", turn: 41, move: { kind: "key", key: "tab" } } },
      {
        at: r2,
        audience: everyone,
        event: {
          type: "game_saved",
          turn: 41,
          error: "the game wrote no save, probably mid-conversation",
          note: "(The game couldn't be saved here. Its last save is from turn 25, so next time you may find yourself back there.)",
        },
      },
      {
        at: r2,
        audience: everyone,
        event: { type: "episode_ended", ending: { kind: "closed", reason: "stopped by the operator" } },
      },
    ]);

    const rounds = matchRecord(events, "opus", (e, self, names, ctx) => kit.describe(e, self, names, ctx));
    expect(rounds).toEqual([
      {
        round: 0,
        lines: ["A new session of Disco Elysium begins at turn 1."],
      },
      {
        round: 1,
        lines: [
          "Turn 1. You noted: Main menu. Starting a fresh run.",
          'You said aloud: "Here we go."',
          "Then you clicked at (342, 357).",
          "[The Dark] try using tab",
          "Play paused: you paused.",
          "Turn 40. You noted: Standing in the bathroom.",
          "Your move wasn't made: play paused before your move.",
          "Play resumed.",
        ],
      },
      {
        round: 2,
        lines: [
          "You folded your log into your own summary: Woke up in Room #1 at Whirling-in-Rags.",
          "Turn 41. You noted: Highlighted the mirror.",
          "Then you pressed tab.",
          "(The game couldn't be saved here. Its last save is from turn 25, so next time you may find yourself back there.)",
          "The session ended: stopped by the operator.",
        ],
      },
    ]);

    // Private events (notes, dropped moves, host messages, folds) are not visible to another seat.
    const otherRounds = matchRecord(events, "someone-else", (e, self, names, ctx) => kit.describe(e, self, names, ctx));
    expect(otherRounds.flatMap((r) => r.lines)).toEqual([
      "A new session of Disco Elysium begins at turn 1.",
      'You said aloud: "Here we go."',
      "Then you clicked at (342, 357).",
      "Play paused: you paused.",
      "Play resumed.",
      "Then you pressed tab.",
      "(The game couldn't be saved here. Its last save is from turn 25, so next time you may find yourself back there.)",
      "The session ended: stopped by the operator.",
    ]);
  });

  it("adds the continuation wording when run_started has continues", () => {
    const kit = discoElysiumRecordKit();
    const events = makeEnvelopes([
      {
        at: { round: 0, phase: "setup" },
        audience: everyone,
        event: {
          type: "run_started",
          game: "disco-elysium",
          firstTurn: 582,
          continues: "outside-disco-elysium-2026-12-07T22-46-57",
          imported: true,
        },
      },
    ]);
    const rounds = matchRecord(events, "opus", (e, self, names, ctx) => kit.describe(e, self, names, ctx));
    expect(rounds).toEqual([
      {
        round: 0,
        lines: ["A new session of Disco Elysium begins at turn 582, carrying on from the last session."],
      },
    ]);
  });
});
