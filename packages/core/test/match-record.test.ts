import { describe, expect, it } from "vitest";
import { isOpenAfterEpisodeTo, matchRecord } from "../src/application/index.ts";
import type { Audience, EventEnvelope } from "../src/domain/index.ts";

const envelope = (seq: number, round: number, type: string, audience: Audience): EventEnvelope => ({
  id: `ep:${seq}`,
  episodeId: "ep",
  seq,
  at: { round, phase: "p" },
  audience,
  event: (seq === 1 ? { type: "episode_started", moduleId: "m", rulesetVersion: "v", seed: "s", seats: [] } : { type }) as EventEnvelope["event"],
});

// What each event is, as seat "a" will see it after the episode.
const events = [
  envelope(1, 0, "episode_started", { seats: "all", spectator: true }),
  envelope(2, 1, "a_private", { seats: ["a"], spectator: true }),
  envelope(3, 1, "b_private_closed", { seats: ["b"], spectator: true }),
  envelope(4, 1, "b_private_opened", { seats: ["b"], spectator: true, opensAfterEpisode: true }),
  envelope(5, 2, "reasoning", { seats: ["a"], spectator: false }),
  envelope(6, 2, "audience_only", { seats: [], spectator: true }),
  envelope(7, 2, "audience_opened", { seats: [], spectator: true, opensAfterEpisode: true }),
];

describe("MatchRecord (ADR 15, ADR 27)", () => {
  it("holds what the seat saw plus what opens after the episode, never reasoning, grouped by round", () => {
    const contexts: unknown[] = [];
    const record = matchRecord(events, "a", (e, _self, _names, context) => {
      contexts.push(context);
      return e.event.type;
    });
    expect(record).toEqual([
      { round: 0, lines: ["episode_started"] },
      { round: 1, lines: ["a_private", "b_private_opened"] },
      { round: 2, lines: ["audience_opened"] },
    ]);
    expect(contexts.every((c) => (c as { afterEpisode?: boolean }).afterEpisode === true)).toBe(true);
  });

  it("is closed by default: an event without the flag reaches only the seats that saw it", () => {
    expect(events.map((e) => isOpenAfterEpisodeTo(e, "c"))).toEqual([true, false, false, true, false, false, true]);
  });

  it("leaves out events the module gives no wording", () => {
    expect(matchRecord(events, "a", (e) => (e.event.type === "a_private" ? undefined : e.event.type)).flatMap((r) => r.lines)).not.toContain("a_private");
  });
});
