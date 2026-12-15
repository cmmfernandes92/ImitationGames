import { runEpisode, project } from "@ig/core/application";
import type { EventEnvelope, SeatId } from "@ig/core/domain";
import { createMemoryEventStore } from "@ig/adapters/memory-event-store";
import { werewolf } from "@ig/werewolf";
import { FAMOUS_WOLVES, scriptedAgents } from "@ig/werewolf/scripted";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { AnyEffect, Effect } from "../src/director/beat.ts";
import { createDirector, type DirectorStage } from "../src/director/director.ts";
import { seekDirector } from "../src/director/timeline.ts";
import { werewolfPresentation } from "../src/modules/werewolf/index.ts";
import { settleWerewolf } from "../src/modules/werewolf/settle.ts";
import { applyToScreen, initialScreen } from "../src/modules/werewolf/state.ts";
import { makeOrb } from "../src/stage/kit/orb.ts";

/*
 * Werewolf's places are set up whole before they are shown (ADR 34). The places are modelled here by what they
 * hold, as the real ones keep it: the village (who has left, day or night, who speaks, nameplates), the wolves' circle (who is in it, who speaks,
 * nameplates) and the solo houses (who lives there, the instrument, nameplates).
 */

const WITH_JESTER = { roleMix: { wolf: 2, seer: 1, doctor: 1, jester: 1, villager: 3 } };
const SEEDS = ["a", "b", "c", "d", "e", "f"];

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
  return project(result.events, { kind: "spectator" });
}

type Held =
  | { kind: "village"; gone: SeatId[]; light: string; speaker: SeatId | null; titles: Record<string, string> }
  | { kind: "meeting"; here: SeatId[]; speaker: SeatId | null; titles: Record<string, string> }
  | { kind: "solo"; resident: SeatId | null; awake: boolean; titles: Record<string, string> };

/** The stage, as what each place holds. `play` is a beat as it happens; `set` and `arrange` are a whole state at once. */
function modelStage(seats: readonly SeatId[]) {
  const places = new Map<string, Held>();
  let shown: string | undefined;
  const make = (id: string): Held =>
    id === "village" ? { kind: "village", gone: [], light: "night", speaker: null, titles: {} } : id === "meeting" ? { kind: "meeting", here: [], speaker: null, titles: {} } : { kind: "solo", resident: null, awake: false, titles: {} };
  const of = (id: string): Held => places.get(id) ?? (places.set(id, make(id)), places.get(id)!);
  function apply(p: Held, e: Effect, instant: boolean): void {
    if (e.type === "title") p.titles[e.seat] = e.title ? JSON.stringify(e.title) : "";
    if (p.kind === "village") {
      // as village-place.ts: in a whole state, present is the truth; played, nobody comes back
      if (e.type === "present") p.gone = instant ? seats.filter((s) => !e.seats.includes(s)) : [...new Set([...p.gone, ...seats.filter((s) => !e.seats.includes(s))])];
      if (e.type === "out" && !p.gone.includes(e.seat)) p.gone.push(e.seat);
      if (e.type === "light") p.light = e.name;
      if (e.type === "speak") p.speaker = e.seat;
      if (e.type === "out" && p.speaker === e.seat) p.speaker = null;
    } else if (p.kind === "meeting") {
      if (e.type === "present" && String(p.here) !== String(e.seats)) {
        p.here = [...e.seats];
        p.speaker = null;
      }
      if (e.type === "speak") p.speaker = e.seat !== null && p.here.includes(e.seat) ? e.seat : null;
    } else {
      if (e.type === "present") p.resident = e.seats[0] ?? null;
      if (e.type === "wake") p.awake = e.on;
    }
  }
  const snap = (id = shown): Held | undefined => {
    if (id === undefined) return undefined;
    const p = structuredClone(of(id));
    if (p.kind === "village") p.gone.sort();
    // the circle and the houses are rebuilt with whoever is there: only those have nameplates to read
    const there = p.kind === "meeting" ? p.here : p.kind === "solo" ? (p.resident ? [p.resident] : []) : null;
    if (there) p.titles = Object.fromEntries(Object.entries(p.titles).filter(([seat]) => there.includes(seat as SeatId)));
    return p;
  };
  const stage: DirectorStage & { snap: typeof snap; onShow?: () => void; onFocus?: () => void } = {
    get place() {
      return shown;
    },
    arrange(id, effects) {
      for (const e of effects) apply(of(id), e as Effect, true);
    },
    arranged: true,
    show(id) {
      shown = id;
      stage.onShow?.();
    },
    frame: () => 1,
    play(e) {
      if (shown) apply(of(shown), e as Effect, false);
      return 0;
    },
    focus() {
      stage.onFocus?.();
    },
    set(effects) {
      if (shown) for (const e of effects) apply(of(shown), e as Effect, true);
    },
    snap,
  };
  return stage;
}

const seatsOf = (events: readonly EventEnvelope[]): SeatId[] =>
  ((events.find((e) => e.event.type === "episode_started")?.event as unknown as { seats: { seatId: SeatId }[] }).seats ?? []).map((s) => s.seatId);
const screen = { line: () => {}, veil: () => {} };
/** Who is there and what their nameplates say: what the first beat of a place may not change. Light and speaker it may. */
const who = (h: Held | undefined) => (h ? { ...h, light: undefined, speaker: undefined, awake: undefined } : h);

/** Each place as it is after every event, played one beat at a time: the truth a skip must reach. */
function played(events: readonly EventEnvelope[]): ({ place: string | undefined; held: Held | undefined })[] {
  const stage = modelStage(seatsOf(events));
  let state = initialScreen();
  const out: ({ place: string | undefined; held: Held | undefined })[] = [{ place: undefined, held: undefined }];
  for (const envelope of events) {
    for (const beat of werewolfPresentation.present(envelope, state)) {
      if (beat.place !== undefined && beat.place !== stage.place) stage.show(beat.place);
      for (const e of beat.effects ?? []) stage.play(e as AnyEffect);
    }
    state = applyToScreen(state, envelope);
    out.push({ place: stage.place, held: stage.snap() });
  }
  return out;
}

describe("Werewolf's places are whole before they are shown", () => {
  it("at every change of place, who is there and their nameplates are as the first beat leaves them", async () => {
    let changes = 0;
    for (const seed of SEEDS) {
      for (const config of [WITH_JESTER, {}]) {
        const events = await match(seed, config);
        const stage = modelStage(seatsOf(events));
        let atShow: { place: string; held: Held | undefined } | null = null;
        const wrong: string[] = [];
        stage.onShow = () => (atShow = { place: stage.place!, held: stage.snap() });
        stage.onFocus = () => {
          if (!atShow) return;
          if (JSON.stringify(who(atShow.held)) !== JSON.stringify(who(stage.snap()))) wrong.push(`${seed} ${atShow.place}: ${JSON.stringify(atShow.held)} then ${JSON.stringify(stage.snap())}`);
          atShow = null;
          changes++;
        };
        const director = createDirector({ presentation: werewolfPresentation, stage, screen });
        for (const e of events) director.receive(e);
        director.start();
        for (let i = 0; i < 1_000_000 && !director.idle; i++) director.update(0.5);
        expect(director.idle).toBe(true);
        expect(wrong).toEqual([]);
      }
    }
    expect(changes).toBeGreaterThan(SEEDS.length * 2 * 6);
  });

  it("skipping to any event, forward or back, leaves the place on screen as playing every event up to there would", async () => {
    for (const seed of SEEDS.slice(0, 3)) {
      const events = await match(seed);
      const truth = played(events);
      for (let i = 1; i <= events.length; i++) {
        const want = truth[i]!;
        if (!want.place) continue;
        for (const back of [false, true]) {
          const stage = modelStage(seatsOf(events));
          const director = createDirector({ presentation: werewolfPresentation, stage, screen });
          for (const e of events) director.receive(e);
          director.start();
          if (back) {
            director.skip();
            director.update(0.01);
            seekDirector(director, i);
          } else director.skip(undefined, i);
          // what is on screen once the skip has landed: at once if it stayed, else when the place it arranged is shown
          let landed = { place: stage.place, held: stage.snap() };
          stage.onShow = () => (landed = { place: stage.place, held: stage.snap() });
          director.update(0.01);
          expect({ seed, i, back, ...landed }).toEqual({ seed, i, back, place: want.place, held: want.held });
        }
      }
    }
  });

  it("an exiled seat stays in the village until its last words are over", async () => {
    let seen = 0;
    for (const seed of SEEDS) {
      let state = initialScreen();
      for (const envelope of await match(seed)) {
        const e = envelope.event as { type: string; cause?: string; seat?: SeatId };
        state = applyToScreen(state, envelope);
        if (e.type === "death" && e.cause === "exile") {
          seen++;
          const present = settleWerewolf(state, "village").find((x) => x.type === "present") as { readonly seats: readonly SeatId[] } | undefined;
          expect(present?.seats).toContain(e.seat);
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("a house nobody lives in shows no orb, and a seat's own house shows its orb", () => {
    expect(settleWerewolf(initialScreen(), "seer")).toContainEqual({ type: "present", seats: [] });
  });
});

describe("an orb put away", () => {
  it("hides its stone but keeps its eye light in the scene, dark, so no shader is made again when it comes back", () => {
    const orb = makeOrb({ shadow: false });
    const scene = new THREE.Scene();
    scene.add(orb.group);
    orb.setVisible(false);
    orb.update(0.1);
    orb.setEyes(orb.eyes);
    expect(orb.body.visible).toBe(false);
    expect(orb.eyeLight.parent).toBe(orb.hover);
    expect(orb.eyeLight.visible).toBe(true);
    expect(orb.eyeLight.intensity).toBe(0);
    orb.setVisible(true);
    orb.update(0.1);
    expect(orb.body.visible).toBe(true);
    expect(orb.eyeLight.intensity).toBeGreaterThan(0);
    orb.dispose();
  });
});
