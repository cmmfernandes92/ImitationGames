import type { EventEnvelope } from "@ig/core/domain";
import type { TownHallEvent } from "@ig/town-hall/contract";
import { describe, expect, it } from "vitest";
import type { AnyEffect, Effect, Line } from "../src/director/beat.ts";
import { createDirector, type DirectorStage } from "../src/director/director.ts";
import { presentTownHall } from "../src/modules/town-hall/presenter.ts";
import { applyToHall, initialHall } from "../src/modules/town-hall/state.ts";
import { townHallPresentation } from "../src/modules/town-hall/index.ts";

let seq = 0;
const env = (event: TownHallEvent | { type: string; [k: string]: unknown }): EventEnvelope => ({ id: `e${++seq}`, episodeId: "th", seq, at: { round: 1, phase: "hall" }, audience: { seats: "all", spectator: true }, event: event as EventEnvelope["event"] });
const seats = [
  { seatId: "haiku", contestantId: "haiku", displayName: "Claude Haiku", agentKind: "ai" as const },
  { seatId: "terra", contestantId: "terra", displayName: "GPT Terra", agentKind: "ai" as const },
];
const opened: TownHallEvent = { type: "town_hall_opened", kind: "gathering", hostName: "The Dark", floor: "moderated", order: ["haiku", "terra"], budget: 60, words: { asked: 100, cut: 150 }, bodies: {} };
const log = [
  env({ type: "episode_started", moduleId: "town-hall", rulesetVersion: "town-hall-v1", seed: "s", seats }),
  env(opened),
  env({ type: "host_spoke", text: "Welcome, all of you." }),
  env({ type: "floor_granted", conversationId: "hall", seat: "terra", policy: "moderated", breakdown: [], tieBreak: false }),
  env({ type: "utterance", seat: "terra", requestId: "r1", text: "Hello.", mentions: [], cut: { words: 400 } }),
  env({ type: "utterance", seat: "haiku", requestId: "r2", text: "", mentions: [], failed: true }),
  env({ type: "town_hall_closed", by: "host" }),
];

describe("the town hall's presentation (ADR 24, ADR 28)", () => {
  const states = [initialHall()];
  for (const e of log) states.push(applyToHall(states.at(-1)!, e));
  const beats = log.map((e, i) => presentTownHall(e, states[i]!));

  it("seats everyone in the hall, then signs the host's lines with the host's name and turns everyone to the camera", () => {
    expect(beats[1]![0]).toMatchObject({ place: "hall", effects: [{ type: "present", seats: ["haiku", "terra"] }, { type: "speak", seat: null }] });
    expect(beats[2]![0]).toMatchObject({ line: { kind: "host", speaker: "The Dark", text: "Welcome, all of you." }, effects: [{ type: "speak", seat: null }, { type: "host", words: 4 }] });
  });

  it("gives the floor through the orbs, marks a cut line, and never shows a failed answer as silence", () => {
    expect(beats[3]![0]?.effects).toEqual([{ type: "speak", seat: "terra" }]);
    expect(beats[4]![0]?.line).toEqual({ kind: "said", seat: "terra", text: "Hello.", note: "cut off" });
    expect(beats[5]![0]?.line?.text).toBe("Claude Haiku's answer didn't come through.");
    expect(beats[6]![0]?.line).toMatchObject({ kind: "card", text: "The gathering ends." });
  });

  it("brings its own stage (ADR 29)", () => {
    expect(typeof townHallPresentation.stage).toBe("function");
  });

  it("catches up at once: every line skipped is handed on; the hall is arranged with its state, then shown; no line is shown", () => {
    const shown: string[] = [];
    const set: (Effect | AnyEffect)[][] = [];
    let place: string | undefined;
    const stage: DirectorStage = {
      get place() {
        return place;
      },
      arrange: (_id, effects) => void set.push([...effects]),
      arranged: true,
      show: (id) => void (place = id),
      frame: () => 0,
      play: () => 0,
      set: (effects) => void set.push([...effects]),
    };
    const director = createDirector({ presentation: townHallPresentation, stage, screen: { line: (l) => void (l && shown.push(l.text)), veil: () => {} } });
    for (const e of log) director.receive(e);
    director.start();
    const skipped: Line[] = [];
    director.skip((line) => skipped.push(line));
    expect(director.presented).toHaveLength(log.length);
    expect(place).toBeUndefined(); // the hall is arranged first, on the next update
    director.update(0.01);
    director.update(0.6); // the veil lifts
    expect(director.idle).toBe(true);
    expect(shown).toEqual([]);
    expect(place).toBe("hall");
    expect(skipped.map((l) => l.text)).toContain("Welcome, all of you.");
    expect(set.flat().some((e) => e.type === "present")).toBe(true);
  });

  it("catches up only on what came before the page connected; later events play at watching pace", () => {
    const shown: string[] = [];
    let place: string | undefined;
    const stage: DirectorStage = { get place() { return place; }, arrange: () => {}, arranged: true, show: (id) => void (place = id), frame: () => 0, play: () => 0, set: () => {} };
    const director = createDirector({ presentation: townHallPresentation, stage, screen: { line: (l) => void (l && shown.push(l.text)), veil: () => {} } });
    for (const e of log) director.receive(e);
    director.start();
    director.skip(undefined, 3); // the backlog was the first three events
    expect(director.presented).toHaveLength(3);
    expect(director.idle).toBe(false);
    director.update(0.01);
    expect(director.presented.length).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < 400 && !director.idle; i++) director.update(0.5);
    expect(shown).toContain("Hello.");
  });
});
