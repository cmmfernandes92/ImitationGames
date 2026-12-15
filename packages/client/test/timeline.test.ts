import type { EventEnvelope } from "@ig/core/domain";
import { describe, expect, it } from "vitest";
import type { Beat } from "../src/director/beat.ts";
import { createDirector, type DirectorScreen, type DirectorStage } from "../src/director/director.ts";
import { playing, seekDirector, timelineMarks } from "../src/director/timeline.ts";
import type { ModulePresentation } from "../src/modules/presentation.ts";

const envelope = (seq: number, type: string): EventEnvelope => ({ id: `e${seq}`, episodeId: "ep", seq, at: { round: 1, phase: "p" }, audience: { seats: "all", spectator: true }, event: { type } });
const say = (text: string): Beat => ({ place: "room", line: { kind: "said", text } });

/** A module that counts presented events; `quiet` events make no beats. */
const presentation: ModulePresentation<number> = {
  moduleId: "fake",
  initialState: () => 0,
  apply: (n) => n + 1,
  present: (e) => (e.event.type === "quiet" ? [] : [say(`${e.event.type} ${e.seq}`)]),
  settle: () => [],
  places: {},
  subtitle: () => null,
  seats: () => [],
  pacing: { focusHold: 4, settle: 0.3, moveShare: 0.6, moveCap: 1.2 },
};

function director() {
  const lines: string[] = [];
  let place: string | undefined;
  const stage: DirectorStage = { get place() { return place; }, arrange: () => {}, arranged: true, show(id) { place = id; }, frame: () => 0, play: () => 0, set: () => {} };
  const screen: DirectorScreen = { line: (line) => void (line && lines.push(line.text)), veil: () => {} };
  const d = createDirector({ presentation, stage, screen });
  for (const [i, type] of ["said", "quiet", "said", "said", "quiet", "said"].entries()) d.receive(envelope(i + 1, type));
  return { d, lines };
}

describe("the timeline", () => {
  it("marks every received event that makes beats, named by the module or by its type", () => {
    const { d } = director();
    expect(timelineMarks(presentation, d.received).map((m) => m.index)).toEqual([0, 2, 3, 5]);
    expect(timelineMarks(presentation, d.received, (e, n) => (n > 2 ? { title: `#${e.seq}`, chapter: "later" } : null))).toEqual([
      { index: 0, title: "said", chapter: "" },
      { index: 2, title: "said", chapter: "" },
      { index: 3, title: "#4", chapter: "later" },
      { index: 5, title: "#6", chapter: "later" },
    ]);
  });

  it("knows the event being played, from the Director's public interface alone", () => {
    const { d } = director();
    expect(playing(d)).toBe(-1);
    d.start();
    d.update(0.01);
    expect(playing(d)).toBe(0);
    for (let i = 0; i < 400 && playing(d) !== 2; i++) d.update(0.05);
    expect(playing(d)).toBe(2);
  });

  it("seeks forward and back, and plays on from there", () => {
    const { d, lines } = director();
    d.start();
    d.update(0.01);
    seekDirector(d, 3);
    expect(d.presented.length).toBe(3);
    d.update(0.01);
    expect(playing(d)).toBe(3);
    seekDirector(d, 1);
    expect(d.presented.length).toBe(1);
    d.update(0.6);
    expect(playing(d)).toBe(2); // event 1 makes no beats
    expect(lines.at(-1)).toBe("said 3");
    seekDirector(d, 2); // the event in play, again
    expect(d.presented.length).toBe(2);
    expect(d.started).toBe(true);
  });
});
