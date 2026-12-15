import type { EventEnvelope } from "@ig/core/domain";
import type { TownHallEvent } from "@ig/town-hall/contract";
import { describe, expect, it } from "vitest";
import type { Line } from "../src/director/beat.ts";
import { createDirector, type DirectorStage } from "../src/director/director.ts";
import { townHallPresentation } from "../src/modules/town-hall/index.ts";
import { isHostBehind, scaledSize, startHostPlayback } from "../src/overlay/host.ts";

let seq = 0;
const env = (event: TownHallEvent | { type: string; [k: string]: unknown }): EventEnvelope => ({
  id: `e${++seq}`,
  episodeId: "th-late",
  seq,
  at: { round: 1, phase: "hall" },
  audience: { seats: "all", spectator: true },
  event: event as EventEnvelope["event"],
});

const seats = [
  { seatId: "fable", contestantId: "fable", displayName: "Claude Fable", agentKind: "ai" as const },
  { seatId: "opus", contestantId: "opus", displayName: "Claude Opus", agentKind: "ai" as const },
];

const backlog: EventEnvelope[] = [
  env({ type: "episode_started", moduleId: "town-hall", rulesetVersion: "town-hall-v2", seed: "s", seats }),
  env({
    type: "town_hall_opened",
    kind: "aftermath",
    hostName: "The Dark",
    floor: "in-turn",
    order: ["fable", "opus"],
    budget: 4,
    words: { asked: 200, cut: 300 },
    bodies: {},
  }),
  env({ type: "host_spoke", text: "Welcome to the aftermath." }),
  env({ type: "floor_granted", conversationId: "hall", seat: "fable", policy: "round-robin", breakdown: [], tieBreak: false }),
  env({ type: "utterance", seat: "fable", requestId: "r1", text: "That night two vote was wild.", mentions: [] }),
  env({ type: "floor_granted", conversationId: "hall", seat: "opus", policy: "round-robin", breakdown: [], tieBreak: false }),
  env({ type: "utterance", seat: "opus", requestId: "r2", text: "I suspected Fable from day one.", mentions: ["fable"] }),
];

function fakeStage(): DirectorStage {
  let place: string | undefined;
  return {
    get place() {
      return place;
    },
    arrange: () => {},
    arranged: true,
    show: (id) => void (place = id),
    frame: () => 0,
    play: () => 0,
    set: () => {},
  };
}

describe("late host playback and Skip to now", () => {
  it("plays missed backlog lines in order instead of skipping, and Skip to now catches up while recording history", () => {
    const shown: Line[] = [];
    const history: Line[] = [];
    const director = createDirector({
      presentation: townHallPresentation,
      stage: fakeStage(),
      screen: {
        line: (line) => {
          if (line) {
            shown.push(line);
            if (line.kind !== "card") history.push(line);
          }
        },
        veil: () => {},
      },
    });

    for (const e of backlog) director.receive(e);

    // Before START, the host page is not behind (Skip to now stays hidden).
    expect(isHostBehind(director)).toBe(false);

    // After START, the backlog is NOT skipped: the screen is behind and plays missed lines in order.
    let syncs = 0;
    const { skipToNow } = startHostPlayback(director, (line) => history.push(line), () => (syncs += 1));
    expect(director.started).toBe(true);
    expect(director.idle).toBe(false);
    expect(isHostBehind(director)).toBe(true);
    expect(director.presented).toHaveLength(0);
    expect(syncs).toBe(1);

    // Advancing a few ticks starts playing the opening beat and host line, without jumping to the end.
    for (let i = 0; i < 6; i++) director.update(0.5);
    expect(shown.map((l) => l.text)).toContain("Welcome to the aftermath.");
    expect(director.idle).toBe(false);
    expect(isHostBehind(director)).toBe(true);

    // Clicking "Skip to now" catches up at once and records the remaining lines in history.
    skipToNow();
    expect(director.idle).toBe(true);
    expect(isHostBehind(director)).toBe(false);
    expect(director.presented).toHaveLength(backlog.length);
    expect(history.map((l) => l.text)).toContain("Welcome to the aftermath.");
    expect(history.map((l) => l.text)).toContain("That night two vote was wild.");
    expect(history.map((l) => l.text)).toContain("I suspected Fable from day one.");
    expect(syncs).toBe(2);
  });

  it("scales attached pictures so their long side is at most 1568 px without upscaling", () => {
    expect(scaledSize(3136, 2092)).toEqual({ width: 1568, height: 1046 });
    expect(scaledSize(1000, 2000)).toEqual({ width: 784, height: 1568 });
    expect(scaledSize(800, 600)).toEqual({ width: 800, height: 600 });
  });
});
