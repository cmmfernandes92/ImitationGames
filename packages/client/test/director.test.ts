import type { EventEnvelope } from "@ig/core/domain";
import { describe, expect, it } from "vitest";
import type { Beat } from "../src/director/beat.ts";
import { createDirector, type DirectorScreen, type DirectorStage } from "../src/director/director.ts";
import { readingSeconds } from "../src/director/reading.ts";
import type { ModulePresentation } from "../src/modules/presentation.ts";

const envelope = (seq: number, type: string): EventEnvelope => ({ id: `e${seq}`, episodeId: "ep", seq, at: { round: 1, phase: "p" }, audience: { seats: "all", spectator: true }, event: { type } });

/** A module that counts presented events and shows the beats it is told to. */
function fake(beats: Record<string, readonly Beat[]>): ModulePresentation<number> {
  return { moduleId: "fake", initialState: () => 0, apply: (n) => n + 1, present: (e) => beats[e.event.type] ?? [], places: {}, seats: () => [] };
}

function rig() {
  const log: string[] = [];
  let place: string | undefined;
  const stage: DirectorStage = {
    get place() { return place; },
    show(id) { place = id; log.push(`show ${id}`); },
    frame(shot) { log.push(`frame ${"name" in shot ? shot.name : shot.seat}`); return 1; },
    play(effect) { log.push(`play ${effect.type}`); return 0; },
  };
  const screen: DirectorScreen = {
    line(line) { log.push(line ? `line ${line.text}` : "line -"); },
    veil(covered) { log.push(covered ? "veil on" : "veil off"); },
  };
  return { log, stage, screen };
}

const say = (text: string, place?: string): Beat => ({ ...(place ? { place } : {}), line: { kind: "said", text } });

describe("the Director", () => {
  it("holds until started: nothing received is presented", () => {
    const { log, stage, screen } = rig();
    const director = createDirector({ presentation: fake({ a: [say("hello", "room")] }), stage, screen });
    director.receive(envelope(1, "a"));
    director.update(10);
    expect(director.presented).toEqual([]);
    expect(log).toEqual([]);
  });

  it("presents in order, one beat at a time, each for its line's reading time", () => {
    const { log, stage, screen } = rig();
    const director = createDirector({ presentation: fake({ a: [say("one", "room"), say("two")], b: [say("three")] }), stage, screen });
    director.receive(envelope(1, "a"));
    director.receive(envelope(2, "b"));
    director.start();
    director.update(0.01);
    expect(log).toEqual(["show room", "veil off"]);
    director.update(0.6); // the veil lifts, the first line goes up
    expect(log.at(-1)).toBe("line one");
    expect(director.presented).toEqual([]); // received is not presented
    const read = readingSeconds({ kind: "said", text: "one" });
    director.update(read - 0.2);
    expect(log.at(-1)).toBe("line one");
    director.update(0.3);
    expect(log.at(-1)).toBe("line two");
    director.update(read + 0.01);
    expect(director.presented.map((e) => e.seq)).toEqual([1]);
    expect(director.state).toBe(1);
    expect(log.at(-1)).toBe("line three");
    director.update(read + 0.01);
    expect(director.presented.map((e) => e.seq)).toEqual([1, 2]);
    expect(director.idle).toBe(true);
    expect(log.at(-1)).toBe("line -");
  });

  it("covers a change of place with the veil, and clears the line first", () => {
    const { log, stage, screen } = rig();
    const director = createDirector({ presentation: fake({ a: [say("here", "one")], b: [say("there", "two")] }), stage, screen });
    director.receive(envelope(1, "a"));
    director.receive(envelope(2, "b"));
    director.start();
    for (let i = 0; i < 400; i++) director.update(0.05);
    expect(log).toEqual(["show one", "veil off", "line here", "line -", "veil on", "show two", "veil off", "line there", "line -"]);
  });

  it("an event with no beats is presented at once, and its state is there for the next event's beats", () => {
    const seen: number[] = [];
    const presentation: ModulePresentation<number> = { ...fake({}), present: (_e, state) => (seen.push(state), []) };
    const { stage, screen } = rig();
    const director = createDirector({ presentation, stage, screen });
    for (let seq = 1; seq <= 3; seq++) director.receive(envelope(seq, "quiet"));
    director.start();
    director.update(0.016);
    expect(seen).toEqual([0, 1, 2]);
    expect(director.presented).toHaveLength(3);
  });

  it("speed scales the clock, for development", () => {
    const { log, stage, screen } = rig();
    const director = createDirector({ presentation: fake({ a: [say("x".repeat(170))] }), stage, screen, speed: 10 });
    director.receive(envelope(1, "a"));
    director.start();
    director.update(0.01);
    director.update(readingSeconds({ kind: "said", text: "x".repeat(170) }) / 10 + 0.01);
    expect(director.idle).toBe(true);
    expect(log).toContain("line -");
  });
});
