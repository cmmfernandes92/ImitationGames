import { runEpisode, project } from "@ig/core/application";
import type { EventEnvelope, Viewer } from "@ig/core/domain";
import { createMemoryEventStore } from "@ig/adapters/memory-event-store";
import { werewolf, type WerewolfEvent } from "@ig/werewolf";
import { FAMOUS_WOLVES, scriptedAgents } from "@ig/werewolf/scripted";
import { describe, expect, it } from "vitest";
import type { Beat } from "../src/director/beat.ts";
import { PLACES, presentWerewolf } from "../src/modules/werewolf/presenter.ts";
import { applyToScreen, initialScreen } from "../src/modules/werewolf/state.ts";
import { ROLE_TITLES } from "../src/modules/werewolf/titles.ts";

const WITH_JESTER = { roleMix: { wolf: 2, seer: 1, doctor: 1, jester: 1, villager: 3 } };

async function match(seed: string, config: unknown = WITH_JESTER): Promise<EventEnvelope[]> {
  const result = await runEpisode({
    module: werewolf,
    episodeId: `ep-${seed}`,
    seed,
    config,
    seats: FAMOUS_WOLVES,
    agents: scriptedAgents(FAMOUS_WOLVES, seed),
    store: createMemoryEventStore(),
    clock: { now: () => "2026-11-16T12:00:00.000Z" },
  });
  return [...result.events];
}

/** Plays a viewer's projection through the presenter, as the Director does: present, then fold. */
function present(events: readonly EventEnvelope[], viewer: Viewer = { kind: "spectator" }): { envelope: EventEnvelope; beats: readonly Beat[] }[] {
  let state = initialScreen();
  return project(events, viewer).map((envelope) => {
    const beats = presentWerewolf(envelope, state);
    state = applyToScreen(state, envelope);
    return { envelope, beats };
  });
}

const typeOf = (e: EventEnvelope) => (e.event as WerewolfEvent).type;
const SEEDS = ["a", "b", "c", "d", "e", "f", "g", "h"];

describe("the Werewolf presenter", () => {
  it("makes beats for every event of whole matches, with and without a jester, for every viewer", async () => {
    for (const seed of SEEDS) {
      for (const config of [WITH_JESTER, {}]) {
        const events = await match(seed, config);
        const viewers: Viewer[] = [{ kind: "spectator" }, ...FAMOUS_WOLVES.map((s) => ({ kind: "seat", seat: s.seatId }) as const)];
        for (const viewer of viewers) expect(() => present(events, viewer)).not.toThrow();
      }
    }
  });

  it("opens on the jester's plan, then the wolves: the audience's reveal (WW1-JESTER-2)", async () => {
    const shown = present(await match("a")).filter((p) => p.beats.length > 0);
    expect(typeOf(shown[0]!.envelope)).toBe("jester_plan");
    expect(shown[0]!.beats[0]).toMatchObject({ place: PLACES.jester, line: { kind: "aside" } });
    expect(shown[1]!.beats[0]?.place).toBe(PLACES.meeting);
  });

  it("shows a wolf's aside after its pick; a seer's or a doctor's first, before they turn to their work", async () => {
    const shown = present(await match("b"));
    // the aside's own event makes no beats; the beats come with the action that follows it
    for (const p of shown) if (typeOf(p.envelope) === ("aside" as string)) expect(p.beats).toEqual([]);
    let wolves = 0, visits = 0;
    for (const p of shown) {
      const type = typeOf(p.envelope);
      const at = p.beats.findIndex((b) => b.line?.kind === "aside");
      if (at < 0) continue;
      if (type === "wolf_pick") {
        wolves += 1;
        expect(at).toBeGreaterThan(0);
      }
      if (type === "seer_check" || type === "doctor_protect") {
        visits += 1;
        // the visit opens on the resident speaking; whatever is worked at wakes only in a later beat
        expect(at).toBe(0);
        expect(p.beats[0]?.shot).toMatchObject({ seat: expect.any(String) });
        expect((p.beats[0]?.effects ?? []).some((e) => e.type === "wake")).toBe(false);
        const work = p.beats.findIndex((b) => (b.effects ?? []).some((e) => e.type === "wake" && e.on));
        expect(work).toBeGreaterThan(at);
        expect(p.beats[work]?.shot).toEqual({ name: "instrument" });
      }
    }
    expect(wolves).toBeGreaterThan(0);
    expect(visits).toBeGreaterThan(0);
  });

  it("shows no title cards for phases: night and day are the village's light turning", async () => {
    const shown = present(await match("c"));
    const phases = shown.filter((p) => typeOf(p.envelope) === ("phase_started" as string));
    for (const p of phases) for (const beat of p.beats) expect(beat.line).toBeUndefined();
    const lights = phases.flatMap((p) => p.beats).flatMap((b) => b.effects ?? []).filter((e) => e.type === "light");
    expect(lights.length).toBeGreaterThan(0);
  });

  it("closes in on a seat killed in the night before it is destroyed", async () => {
    let checked = 0;
    for (const seed of SEEDS) {
      for (const p of present(await match(seed))) {
        const event = p.envelope.event as WerewolfEvent;
        if (event.type !== "death" || event.cause !== "night") continue;
        checked += 1;
        // the usual shot of the seat, then the same angle pushed in, and only then is it taken away
        expect(p.beats[0]?.shot).toEqual({ seat: event.seat });
        expect(p.beats[1]?.shot).toEqual({ seat: event.seat, near: true });
        for (const beat of p.beats.slice(0, 2)) expect((beat.effects ?? []).some((e) => e.type === "out")).toBe(false);
        expect(p.beats[2]?.effects).toEqual([{ type: "out", seat: event.seat }]);
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("never shows a bid, a reason for one, or anyone's reasoning", async () => {
    for (const seed of SEEDS.slice(0, 4)) {
      const events = await match(seed);
      const hidden = events.flatMap((e) => {
        const event = e.event as { type: string; reason?: string; text?: string };
        return event.type === "bid_placed" ? [event.reason ?? ""] : event.type === "reasoning" ? [event.text ?? ""] : [];
      }).filter((text) => text.length > 8);
      // every event, as if a viewer could see them all: the presenter still shows none of these
      let state = initialScreen();
      const lines: string[] = [];
      for (const envelope of events) {
        for (const beat of presentWerewolf(envelope, state)) if (beat.line) lines.push(beat.line.text);
        state = applyToScreen(state, envelope);
      }
      for (const text of hidden) expect(lines).not.toContain(text);
    }
  });

  it("an exiled seat stays on screen until its last words are said, and leaves at once if it has none", async () => {
    let checked = 0, spoke = 0;
    for (const seed of SEEDS) {
      const shown = present(await match(seed));
      shown.forEach((p, i) => {
        const event = p.envelope.event as WerewolfEvent;
        if (event.type !== "death" || event.cause !== "exile") return;
        checked += 1;
        const outs = (q: (typeof shown)[number]) => q.beats.flatMap((b) => b.effects ?? []).filter((e) => e.type === "out");
        // the death itself doesn't take the seat off the screen
        expect(outs(p)).toEqual([]);
        // the first later event that takes anyone off the screen takes this seat, and nobody else
        const leaves = shown.findIndex((q, j) => j > i && outs(q).length > 0);
        expect(leaves).toBeGreaterThan(i);
        expect(outs(shown[leaves]!)).toEqual([{ type: "out", seat: event.seat }]);
        const words = shown.findIndex((q, j) => j > i && j <= leaves + 1 && typeOf(q.envelope) === "last_words");
        if (words < 0) return;
        // it had last words: nothing takes it away before them (the last-words step opening, its reasoning), and they come first
        spoke += 1;
        expect(leaves).toBe(words);
        const beats = shown[words]!.beats;
        expect(beats[0]).toMatchObject({ line: { kind: "said", seat: event.seat } });
        expect((beats[0]?.effects ?? []).some((e) => e.type === "out")).toBe(false);
        expect(beats.at(-1)?.effects).toContainEqual({ type: "out", seat: event.seat });
      });
    }
    expect(checked).toBeGreaterThan(0);
    expect(spoke).toBeGreaterThan(0);
  });

  it("titles every nameplate with its role for the spectator: in the wolves' circle, in a role's own place, and for the whole village at the first dawn", async () => {
    const events = await match("a");
    const roles = Object.fromEntries(events.flatMap((e) => { const ev = e.event as WerewolfEvent; return ev.type === "role_assigned" ? [[ev.seat, ev.role]] : []; }));
    const shown = present(events);
    const titlesOf = (p: (typeof shown)[number]) => p.beats.flatMap((b) => b.effects ?? []).filter((e) => e.type === "title");
    // the wolves' circle: every wolf there, and nobody else
    const meeting = shown.find((p) => typeOf(p.envelope) === "wolf_pick")!;
    expect(titlesOf(meeting).length).toBeGreaterThan(0);
    for (const t of titlesOf(meeting)) expect(t).toEqual({ type: "title", seat: t.seat, title: ROLE_TITLES.wolf });
    // a role's own place: the one who lives there
    const check = shown.find((p) => typeOf(p.envelope) === "seer_check")!;
    const checked = check.envelope.event as WerewolfEvent;
    expect(titlesOf(check)).toEqual([{ type: "title", seat: checked.type === "seer_check" ? checked.seer : "", title: ROLE_TITLES.seer }]);
    // the first dawn: the whole village, each seat with the role it was dealt
    const dawn = shown.find((p) => { const ev = p.envelope.event as { type: string; phase?: string }; return ev.type === "phase_started" && ev.phase === "dawn"; })!;
    expect(titlesOf(dawn)).toHaveLength(FAMOUS_WOLVES.length);
    for (const t of titlesOf(dawn)) expect(t.title).toBe(ROLE_TITLES[roles[t.seat] as keyof typeof ROLE_TITLES]);
  });

  it("titles only a seat's own nameplate on that seat's screen, until the roles are revealed: then everyone's (principle 3)", async () => {
    for (const seed of SEEDS.slice(0, 4)) {
      const events = await match(seed);
      for (const seat of FAMOUS_WOLVES) {
        const shown = present(events, { kind: "seat", seat: seat.seatId });
        const end = shown.findIndex((p) => typeOf(p.envelope) === "roles_revealed");
        const titles = (from: number, to?: number) => shown.slice(from, to).flatMap((p) => p.beats).flatMap((b) => b.effects ?? []).filter((e) => e.type === "title");
        for (const t of titles(0, end < 0 ? undefined : end)) expect(t.seat).toBe(seat.seatId);
        if (end >= 0) expect(new Set(titles(end, end + 1).map((t) => t.seat)).size).toBe(FAMOUS_WOLVES.length);
      }
    }
  });

  it("a villager's screen never shows the wolves' meeting, the seer's house or anyone's role before the end (principle 3)", async () => {
    for (const seed of SEEDS.slice(0, 4)) {
      const events = await match(seed);
      const roles = Object.fromEntries(events.flatMap((e) => { const ev = e.event as WerewolfEvent; return ev.type === "role_assigned" ? [[ev.seat, ev.role]] : []; }));
      const villager = FAMOUS_WOLVES.find((s) => roles[s.seatId] === "villager")!;
      const shown = present(events, { kind: "seat", seat: villager.seatId });
      const end = shown.findIndex((p) => typeOf(p.envelope) === "roles_revealed");
      const before = shown.slice(0, end < 0 ? undefined : end).flatMap((p) => p.beats);
      for (const beat of before) {
        expect([PLACES.meeting, PLACES.seer, PLACES.doctor, PLACES.jester]).not.toContain(beat.place);
        // players may say anything; the narrator may only say what this seat was shown
        if (beat.line?.kind === "narration") expect(beat.line.text).not.toMatch(/is a wolf|is not a wolf|picks|protects|The wolves choose/);
      }
    }
  });
});
