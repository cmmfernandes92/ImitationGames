import { describe, expect, it } from "vitest";
import { Archive, type ArchiveEpisode } from "../src/application/archive.ts";

const match: ArchiveEpisode = {
  episodeId: "ww-1",
  game: "Werewolf",
  date: "2026-12-05",
  seatName: "Terra",
  players: ["Terra", "Haiku"],
  result: "You won.",
  rounds: [
    { round: 0, lines: ["You are the seer."] },
    { round: 1, lines: ["Haiku: \"Hello.\""] },
  ],
  after: { episodeId: "th-1", rounds: [{ round: 1, lines: ['Haiku: "Good game."', 'Terra (you): "Thanks."'] }], cutShort: false },
};

describe("the archive with linked episodes (ADR 28)", () => {
  it("lists a match with its aftermath, and reads the aftermath after the result", () => {
    const archive = new Archive([match]);
    expect(archive.listMatches()).toMatch(/With its aftermath \(th-1\), round 2\./);
    const whole = archive.readMatch("ww-1").output;
    expect(whole.indexOf("--- Result ---")).toBeLessThan(whole.indexOf("--- Aftermath (th-1) ---"));
    expect(whole).toMatch(/Good game\./);
    expect(archive.readMatch("ww-1", 2).output).toBe('--- Aftermath (th-1) ---\nHaiku: "Good game."\nTerra (you): "Thanks."');
    expect(archive.readMatch("ww-1", 0, 1).output).not.toMatch(/Aftermath/);
  });

  it("marks an aftermath that was cut short", () => {
    const archive = new Archive([{ ...match, after: { ...match.after!, cutShort: true } }]);
    expect(archive.readMatch("ww-1", 2).output).toMatch(/Aftermath \(th-1\), cut short: it didn't finish/);
  });

  it("pages inside a round longer than one read, with from_line", () => {
    const lines = Array.from({ length: 40 }, (_, i) => `line ${i + 1} ${"x".repeat(40)}`);
    const { after: _after, result: _result, ...plain } = match;
    const archive = new Archive([{ ...plain, rounds: [{ round: 1, lines }] }]);
    const first = archive.readMatch("ww-1", undefined, undefined, undefined, 500).output;
    const pointer = /from_round 1, from_line (\d+)/.exec(first);
    expect(pointer).not.toBeNull();
    const next = Number(pointer![1]);
    expect(first).toMatch(new RegExp(`line ${next - 1} `));
    expect(first).not.toMatch(new RegExp(`line ${next} `));
    const second = archive.readMatch("ww-1", 1, undefined, next, 500).output;
    expect(second.startsWith(`--- Round 1, from line ${next} ---\nline ${next} `)).toBe(true);
  });
});
