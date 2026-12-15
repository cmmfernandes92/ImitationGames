import type { EventEnvelope } from "@ig/core/domain";
import { describe, expect, it } from "vitest";
import type { AnyEffect, Beat, Effect, Shot } from "../src/director/beat.ts";
import { createDirector, type DirectorScreen, type DirectorStage, type DirectorVoice } from "../src/director/director.ts";
import { readingSeconds } from "../src/director/reading.ts";
import { hungerGamesPresentation } from "../src/modules/hunger-games/index.ts";
import type { DirectorPacing, ModulePresentation } from "../src/modules/presentation.ts";
import { townHallPresentation } from "../src/modules/town-hall/index.ts";
import { werewolfPresentation } from "../src/modules/werewolf/index.ts";
import { frameMoveSeconds } from "../src/stage/stage.ts";

const envelope = (seq: number, type: string): EventEnvelope => ({ id: `e${seq}`, episodeId: "ep", seq, at: { round: 1, phase: "p" }, audience: { seats: "all", spectator: true }, event: { type } });

const DEFAULT_PACING: DirectorPacing = { focusHold: 4, settle: 0.3, moveShare: 0.6, moveCap: 1.2 };

/** A module that counts presented events and shows the beats it is told to. */
function fake(beats: Record<string, readonly Beat[]>, pacing: Partial<DirectorPacing> = {}) {
  return {
    moduleId: "fake",
    initialState: () => 0,
    apply: (n: number) => n + 1,
    present: (e: EventEnvelope) => beats[e.event.type] ?? [],
    settle: () => [] as readonly Effect[],
    places: {},
    subtitle: () => null,
    seats: () => [],
    pacing: { ...DEFAULT_PACING, ...pacing },
  };
}

function rig() {
  const log: string[] = [];
  let place: string | undefined;
  const stage: DirectorStage = {
    get place() { return place; },
    arrange() {},
    get arranged() { return true; },
    show(id) { place = id; log.push(`show ${id}`); },
    frame(shot) { log.push(`frame ${"name" in shot ? shot.name : shot.seat}`); return 1; },
    play(effect) { log.push(`play ${effect.type}`); return 0; },
    set(effects) { log.push(`set ${effects.map((e) => e.type).join(",")}`); },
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

/** Voices that the test drives: which clips are ready or refused, and where the playing clip has got to. */
function voices() {
  const asked: string[] = [];
  const played: string[] = [];
  const ready = new Set<string>();
  const refused = new Set<string>();
  let position = 0;
  const voice: DirectorVoice = {
    voices: (line) => line.kind === "said",
    prepare: (line) => void (asked.includes(line.text) || asked.push(line.text)),
    status: (line) => (ready.has(line.text) ? "ready" : refused.has(line.text) ? "none" : "waiting"),
    play: (line) => {
      played.push(line.text);
      position = 0;
      return { seconds: 5, captions: [{ at: 0, text: `${line.text} 1` }, { at: 2, text: `${line.text} 2` }] };
    },
    position: () => position,
    stop: () => {},
  };
  return { voice, asked, played, ready, refused, at: (seconds: number) => void (position = seconds) };
}

describe("the Director, with voices", () => {
  it("a voiced line lasts as long as its speech, and its captions follow the voice", () => {
    const { log, stage, screen } = rig();
    const v = voices();
    v.ready.add("one").add("two");
    const director = createDirector({ presentation: fake({ a: [say("one", "room"), say("two")] }), stage, screen, voice: v.voice });
    director.receive(envelope(1, "a"));
    director.start();
    director.update(0.01);
    director.update(0.6); // the veil lifts and the first clip starts, with its first caption
    expect(log.at(-1)).toBe("line one 1");
    v.at(2.1);
    director.update(0.01);
    expect(log.at(-1)).toBe("line one 2");
    director.update(5.3); // 5 s of speech and half a second after it: not over yet
    expect(log.at(-1)).toBe("line one 2");
    director.update(0.2);
    expect(log.at(-1)).toBe("line two 1");
    expect(v.played).toEqual(["one", "two"]);
  });

  it("a beat waits a few seconds for its clip, then shows the line as text", () => {
    const { log, stage, screen } = rig();
    const v = voices();
    const director = createDirector({ presentation: fake({ a: [say("late", "room")], b: [say("soon")] }), stage, screen, voice: v.voice });
    director.receive(envelope(1, "a"));
    director.receive(envelope(2, "b"));
    director.start();
    director.update(0.01);
    director.update(0.6);
    director.update(2.5);
    expect(log.some((l) => l.startsWith("line late"))).toBe(false); // still waiting, nothing up
    director.update(0.6);
    expect(log.at(-1)).toBe("line late"); // the clip took too long: text
    v.ready.add("soon");
    for (let i = 0; i < 40 && v.played.length === 0; i++) director.update(0.25);
    expect(v.played).toEqual(["soon"]); // the next line's clip came in time: heard
  });

  it("a refused clip shows its line as text at once", () => {
    const { log, stage, screen } = rig();
    const v = voices();
    v.refused.add("no");
    const director = createDirector({ presentation: fake({ a: [say("no", "room")] }), stage, screen, voice: v.voice });
    director.receive(envelope(1, "a"));
    director.start();
    director.update(0.01);
    director.update(0.6);
    expect(log.at(-1)).toBe("line no");
  });

  it("asks for clips a few lines ahead of the one playing, not for the whole log", () => {
    const { stage, screen } = rig();
    const v = voices();
    const beats = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`e${i}`, [say(`line ${i}`, "room")]]));
    const director = createDirector({ presentation: fake(beats), stage, screen, voice: v.voice });
    for (let i = 0; i < 12; i++) director.receive(envelope(i + 1, `e${i}`));
    director.start();
    director.update(0.01);
    expect(v.asked).toEqual(["line 0", "line 1", "line 2", "line 3", "line 4", "line 5"]);
    director.update(0.6); // the first line begins (waiting for its clip)
    director.update(0.01); // and six are asked for behind it
    expect(v.asked).toHaveLength(7);
  });

  it("at any speed but watching pace, nothing is voiced or asked for", () => {
    const { log, stage, screen } = rig();
    const v = voices();
    v.ready.add("fast");
    const director = createDirector({ presentation: fake({ a: [say("fast", "room")] }), stage, screen, speed: 4, voice: v.voice });
    director.receive(envelope(1, "a"));
    director.start();
    director.update(0.01);
    director.update(0.2);
    expect(log.at(-1)).toBe("line fast");
    expect(v.asked).toEqual([]);
    expect(v.played).toEqual([]);
  });

  it("cuts to a place with no veil when the beat says so", () => {
    const { log, stage, screen } = rig();
    const director = createDirector({ presentation: fake({ a: [say("here", "arena"), { place: "room", cut: true, line: { kind: "narration", text: "there" } }] }), stage, screen });
    director.receive(envelope(1, "a"));
    director.start();
    director.update(0.01);
    director.update(0.6);
    director.update(readingSeconds({ kind: "said", text: "here" }) + 0.01);
    expect(log.slice(log.indexOf("show room") - 1)).toEqual(["line here", "show room", "line there"]);
  });

  it("a catch-up into another place arranges it whole at the state it ends at, then shows it: never the places passed", () => {
    const { log, stage, screen } = gated();
    const presentation: ModulePresentation<number> = {
      ...fake({ a: [{ place: "arena", effects: [{ type: "speak", seat: null }] }], b: [{ effects: [{ type: "out", seat: "s1" }] }] }),
      settle: (n, place) => [{ type: "light", name: `${place}@${n}` }],
    };
    const director = createDirector({ presentation, stage, screen });
    for (const [i, t] of ["a", "b", "b", "b"].entries()) director.receive(envelope(i + 1, t));
    director.start();
    director.skip();
    expect(director.state).toBe(4);
    expect(log).toEqual(["line -"]); // nothing shown or set yet: the place is arranged first
    stage.ready = true;
    director.update(0.01);
    expect(log).toEqual(["line -", "arrange arena light:arena@4", "show arena", "veil off"]);
    expect(stage.sets).toEqual([]);
  });

  it("skip(…, until): the place on screen is set at once; another place is arranged with settle's result, or with its skipped effects", () => {
    // the place on screen: set at once, from settle
    const here = gated();
    here.stage.ready = true;
    const withSettle: ModulePresentation<number> = {
      ...fake({
        a: [{ place: "arena", effects: [{ type: "speak", seat: null }] }],
        b: [{ effects: [{ type: "out", seat: "s1" }] }],
        c: [{ effects: [{ type: "out", seat: "s2" }] }],
      }),
      settle: (n, place) => [{ type: "light", name: `${place}@${n}` }],
    };
    const d1 = createDirector({ presentation: withSettle, stage: here.stage, screen: here.screen });
    for (const [i, t] of ["a", "b", "b", "c"].entries()) d1.receive(envelope(i + 1, t));
    d1.start();
    d1.update(0.01); // the arena is shown
    d1.skip(undefined, 3);
    expect(d1.state).toBe(3);
    expect(d1.presented).toHaveLength(3);
    expect(d1.idle).toBe(false);
    expect(here.stage.sets).toEqual([[{ type: "light", name: "arena@3" }]]);

    // another place, and no settle: the skipped effects of that place are what it is arranged with
    const there = gated();
    const { settle: _omitted, ...withoutSettleBase } = fake({
      a: [{ place: "village", effects: [{ type: "light", name: "day" }] }],
      b: [{ effects: [{ type: "out", seat: "s1" }] }],
      c: [{ effects: [{ type: "speak", seat: "s2" }] }],
      d: [{ effects: [{ type: "out", seat: "s3" }] }],
    });
    const withoutSettle: ModulePresentation<number> = { ...withoutSettleBase, stage: () => { throw new Error("unused"); } };
    const d2 = createDirector({ presentation: withoutSettle, stage: there.stage, screen: there.screen });
    for (const [i, t] of ["a", "b", "c", "d"].entries()) d2.receive(envelope(i + 1, t));
    d2.start();
    d2.skip(undefined, 3);
    expect(d2.state).toBe(3);
    expect(d2.idle).toBe(false);
    there.stage.ready = true;
    d2.update(0.01);
    expect(there.log).toEqual(["line -", "arrange village light:day,out:s1,speak:s2", "show village", "veil off"]);
    expect(there.stage.sets).toEqual([]);
  });

  it("passes stage.frame the longest of beat.seconds, effect durations, and line reading time", () => {
    const run = (beat: Beat, effectSeconds: number) => {
      let place: string | undefined;
      const framed: (number | undefined)[] = [];
      const stage: DirectorStage = {
        get place() { return place; },
        arrange() {},
        get arranged() { return true; },
        show(id) { place = id; },
        frame(_shot, opts) { framed.push(opts?.seconds); return 0; },
        play: () => effectSeconds,
        set: () => {},
      };
      const screen: DirectorScreen = { line: () => {}, veil: () => {} };
      const director = createDirector({ presentation: fake({ a: [beat] }), stage, screen });
      director.receive(envelope(1, "a"));
      director.start();
      director.update(0.01); // show + veil off (0.5s)
      director.update(0.5); // veil finishes, beat begins
      return framed;
    };

    // Effect longer than line reading time (beat has no seconds)
    const shortLine = { kind: "said" as const, text: "Hi." };
    expect(readingSeconds(shortLine)).toBeLessThan(6);
    expect(run({ place: "arena", shot: { seat: "s1" }, effects: [{ type: "speak", seat: "s1" }], line: shortLine }, 6)).toEqual([6]);

    // Line reading time longer than effect duration (beat has no seconds)
    const longLine = { kind: "said" as const, text: "x".repeat(170) };
    const read = readingSeconds(longLine);
    expect(read).toBeGreaterThan(3);
    expect(run({ place: "arena", shot: { seat: "s1" }, effects: [{ type: "speak", seat: "s1" }], line: longLine }, 3)).toEqual([read]);
  });

  it("holds a focused beat for move + presentation.pacing.focusHold using each presentation's own number", () => {
    const run = (pacing: Partial<DirectorPacing>, move: number, beat: Beat) => {
      let place: string | undefined;
      const stage: DirectorStage = {
        get place() { return place; },
        arrange() {},
        get arranged() { return true; },
        show(id) { place = id; },
        frame: () => move,
        play: () => 0,
        set: () => {},
      };
      const screen: DirectorScreen = { line: () => {}, veil: () => {} };
      const director = createDirector({ presentation: fake({ a: [beat] }, pacing), stage, screen });
      director.receive(envelope(1, "a"));
      director.start();
      director.update(0.01); // show + veil off (0.5s)
      director.update(0.5); // veil finishes, beat begins
      return director;
    };

    // Custom focusHold (1.5s) + move (2s) = 3.5s (shorter than Werewolf's 4s, proving no hard-coded hold)
    const shortHold = run({ focusHold: 1.5 }, 2, { place: "arena", shot: { seat: "s1" }, focus: true, line: { kind: "aside", seat: "s1", text: "short" } });
    shortHold.update(3.4);
    expect(shortHold.idle).toBe(false);
    shortHold.update(0.2);
    expect(shortHold.idle).toBe(true);

    // Moving take (move = 0) with Hunger Games' focusHold (2.4s): short aside holds 2.4s, not 4s
    const movingAside = run({ focusHold: 2.4 }, 0, { place: "arena", shot: { seat: "s1" }, focus: { seats: ["s1"], blur: 1 }, line: { kind: "aside", seat: "s1", text: "hi" } });
    movingAside.update(2.3);
    expect(movingAside.idle).toBe(false);
    movingAside.update(0.2);
    expect(movingAside.idle).toBe(true);

    // Move-only beat uses pacing.settle, pacing.moveShare and pacing.moveCap (min(5, 2) * 0.5 + 0.8 = 1.8s)
    const customMove = run({ settle: 0.8, moveShare: 0.5, moveCap: 2 }, 5, { place: "arena", shot: { name: "home" } });
    customMove.update(1.7);
    expect(customMove.idle).toBe(false);
    customMove.update(0.2);
    expect(customMove.idle).toBe(true);
  });

  it("keeps Werewolf's focused confessional timing unchanged (6s glide + 4s hold = 10s)", () => {
    expect(werewolfPresentation.pacing.focusHold).toBe(4);
    expect(townHallPresentation.pacing.focusHold).toBe(4);
    expect(hungerGamesPresentation.pacing.focusHold).toBe(2.4);

    let place: string | undefined;
    const stage: DirectorStage = {
      get place() { return place; },
      arrange() {},
      get arranged() { return true; },
      show(id) { place = id; },
      // villagePlace's near confessional shot is a plain straight glide of 6s (no follow)
      frame: (shot) => frameMoveSeconds({}, "seat" in shot && shot.near ? 6 : 1.5),
      play: () => 0,
      focus: () => {},
      set: () => {},
    };
    const screen: DirectorScreen = { line: () => {}, veil: () => {} };
    const director = createDirector({ presentation: werewolfPresentation, stage, screen });
    director.receive({
      id: "e1",
      episodeId: "ep",
      seq: 1,
      at: { round: 1, phase: "day" },
      audience: { seats: "all", spectator: true },
      event: { type: "confessional", seat: "s1", text: "I suspect nobody." },
    } as EventEnvelope);
    director.start();
    director.update(0.01); // show village + veil off (0.5s)
    director.update(0.5); // veil finishes, confessional beat begins (move 6 + focusHold 4 = 10s)
    director.update(9.9);
    expect(director.idle).toBe(false);
    director.update(0.2);
    expect(director.idle).toBe(true);
  });
});


/** A stage that records what it is asked, and finishes an arrangement only when the test says so (`ready`). */
function gated() {
  const log: string[] = [];
  const say = (e: Effect | AnyEffect) => `${e.type}:${"name" in e ? e.name : "seats" in e ? (e.seats as string[]).join("+") : "seat" in e ? e.seat : ""}`;
  let place: string | undefined;
  const stage: DirectorStage & { ready: boolean; sets: (readonly (Effect | AnyEffect)[])[] } = {
    ready: false,
    sets: [] as (readonly (Effect | AnyEffect)[])[],
    get place() { return place; },
    arrange(id: string, effects: readonly (Effect | AnyEffect)[]) { log.push(`arrange ${id} ${effects.map(say).join(",")}`); },
    get arranged(): boolean { return stage.ready; },
    show(id: string) { place = id; log.push(`show ${id}`); },
    frame(shot: Shot) { log.push(`frame ${"name" in shot ? shot.name : shot.seat}`); return 1; },
    play(effect: Effect | AnyEffect) { log.push(`play ${say(effect)}`); return 0; },
    set(effects: readonly (Effect | AnyEffect)[]) { stage.sets.push([...effects]); log.push(`set ${effects.map(say).join(",")}`); },
  };
  const screen: DirectorScreen = {
    line(line) { log.push(line ? `line ${line.text}` : "line -"); },
    veil(covered) { log.push(covered ? "veil on" : "veil off"); },
  };
  return { log, stage, screen };
}

describe("the Director never shows a place before it is arranged, and holds the last picture meanwhile (ADR 34)", () => {
  const two = (cut = false): ModulePresentation<number> => ({
    ...fake({
      a: [say("here", "one")],
      b: [{ place: "two", ...(cut && { cut: true }), effects: [{ type: "present", seats: ["s1", "s2"] }, { type: "title", seat: "s1", title: null }, { type: "speak", seat: "s1" }], line: { kind: "said", text: "there" } }],
    }),
    settle: (n, place) => [{ type: "light", name: `${place}@${n}` }],
  });
  /** Plays event a in place one, then lets event b begin; the stage holds the arrangement of place two. */
  function toTwo(cut = false) {
    const g = gated();
    const director = createDirector({ presentation: two(cut), stage: g.stage, screen: g.screen });
    director.receive(envelope(1, "a"));
    director.receive(envelope(2, "b"));
    director.start();
    g.stage.ready = true;
    director.update(0.01); // one is arranged and shown
    g.stage.ready = false;
    for (let i = 0; i < 100 && !g.log.some((l) => l.startsWith("arrange two")); i++) director.update(0.1);
    return { ...g, director };
  }

  it("holds the last place, its line and the open veil for a minute of frames while the next is arranged, and spends no time", () => {
    const { log, stage, director } = toTwo();
    const before = log.length;
    for (let i = 0; i < 3600; i++) director.update(1 / 60);
    expect(log.slice(before)).toEqual([]);
    expect(stage.place).toBe("one");
    expect(director.idle).toBe(false);
    expect(director.presented).toHaveLength(1);
    stage.ready = true;
    director.update(0.01);
    expect(log.slice(before)).toEqual(["line -", "veil on"]);
  });

  it("veiled: arrange, wait, veil on, show, veil off, then the beat; arranged with settle and the beat's present and title only", () => {
    const { log, stage, director } = toTwo();
    const from = log.findIndex((l) => l.startsWith("arrange two"));
    stage.ready = true;
    for (let i = 0; i < 30; i++) director.update(0.05);
    expect(log.slice(from)).toEqual([
      "arrange two light:two@1,present:s1+s2,title:s1",
      "line -",
      "veil on",
      "show two",
      "veil off",
      "play present:s1+s2",
      "play title:s1",
      "play speak:s1",
      "line there",
    ]);
  });

  it("a cut: arrange, wait, then show and the beat in the same update", () => {
    const { log, stage, director } = toTwo(true);
    const from = log.findIndex((l) => l.startsWith("arrange two"));
    director.update(0.5);
    expect(log.slice(from)).toEqual(["arrange two light:two@1,present:s1+s2,title:s1"]);
    stage.ready = true;
    director.update(0.01);
    expect(log.slice(from)).toEqual(["arrange two light:two@1,present:s1+s2,title:s1", "show two", "play present:s1+s2", "play title:s1", "play speak:s1", "line there"]);
  });

  it("a skip that passes through the place being arranged and ends where it was never shows the other place", () => {
    const g = gated();
    const presentation: ModulePresentation<number> = { ...two(), present: (e) => (e.event.type === "c" ? [say("back", "one")] : two().present(e, 0)) };
    const director = createDirector({ presentation, stage: g.stage, screen: g.screen });
    for (const [i, t] of ["a", "b", "c"].entries()) director.receive(envelope(i + 1, t));
    director.start();
    g.stage.ready = true;
    director.update(0.01);
    g.stage.ready = false;
    for (let i = 0; i < 100 && !g.log.some((l) => l.startsWith("arrange two")); i++) director.update(0.1);
    director.skip();
    g.stage.ready = true;
    for (let i = 0; i < 5; i++) director.update(0.01);
    expect(g.stage.place).toBe("one");
    expect(g.stage.sets.at(-1)).toEqual([{ type: "light", name: "one@3" }]);
    expect(g.log.filter((l) => l.startsWith("show"))).toEqual(["show one"]);
  });

  it("a skip to the end while waiting arranges the last place again, at the end state, and shows it once", () => {
    const { log, stage, director } = toTwo();
    director.skip();
    const from = log.length;
    stage.ready = true;
    for (let i = 0; i < 5; i++) director.update(0.01);
    expect(log.slice(from)).toEqual(["arrange two light:two@2", "show two", "veil off"]);
    expect(director.state).toBe(2);
  });

  it("a reset while waiting forgets the arrangement: nothing is shown until the log plays again", () => {
    const { log, stage, director } = toTwo();
    director.reset();
    const from = log.length;
    stage.ready = true;
    director.update(0.01);
    expect(log.slice(from).filter((l) => l.startsWith("show"))).toEqual([]);
  });
});
