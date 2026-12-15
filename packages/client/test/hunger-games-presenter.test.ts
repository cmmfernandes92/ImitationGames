import { project, runEpisode } from "@ig/core/application";
import type { EventEnvelope, SeatId } from "@ig/core/domain";
import { createMemoryEventStore } from "@ig/adapters/memory-event-store";
import { buildBoard, hungerGames, parseConfig, SECTOR_NAMES as ENGINE_SECTOR_NAMES, DIRS, type HungerGamesState } from "@ig/hunger-games";
import { SCRIPTED_TRIBUTES, scriptedAgents } from "@ig/hunger-games/scripted";
import { describe, expect, it } from "vitest";
import type { HungerGamesBeat, HungerGamesEffect } from "../src/modules/hunger-games/beats.ts";
import { CORNUCOPIA, DIRECTIONS, HEXES, SECTOR_NAMES, outerRing, ringOf, sectorOf } from "../src/modules/hunger-games/board.ts";
import { hungerGamesPresentation } from "../src/modules/hunger-games/index.ts";
import { presentHungerGames } from "../src/modules/hunger-games/presenter.ts";
import { afterNight, initialScreen, type HungerGamesScreen, type Shown } from "../src/modules/hunger-games/state.ts";

const SEEDS = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"];

async function match(seed: string) {
  const config = parseConfig({});
  const result = await runEpisode({
    module: hungerGames,
    episodeId: `ep-${seed}`,
    seed,
    config: {},
    seats: SCRIPTED_TRIBUTES,
    agents: scriptedAgents(SCRIPTED_TRIBUTES, seed, config),
    store: createMemoryEventStore(),
    clock: { now: () => "2026-12-08T12:00:00.000Z" },
    safetyLimit: config.maxDays + 1,
  });
  return { events: [...result.events], state: result.state as HungerGamesState };
}

interface Step {
  readonly envelope: EventEnvelope;
  readonly before: HungerGamesScreen;
  readonly beats: readonly HungerGamesBeat[];
}

/** Plays the spectator's projection through the presenter, as the Director does: present, then fold. */
function present(events: readonly EventEnvelope[]): { steps: Step[]; state: HungerGamesScreen } {
  let state = initialScreen();
  const steps = project(events, { kind: "spectator" }).map((envelope) => {
    const before = state;
    const beats = presentHungerGames(envelope, state);
    state = hungerGamesPresentation.apply(state, envelope);
    return { envelope, before, beats };
  });
  return { steps, state };
}

const typeOf = (e: EventEnvelope) => (e.event as Shown).type;
const effects = (beats: readonly HungerGamesBeat[]): HungerGamesEffect[] => beats.flatMap((b) => b.effects ?? []);

describe("the board", () => {
  const engine = buildBoard(parseConfig({}));

  it("has the engine's hexes, rings and sectors", () => {
    expect([...HEXES].sort()).toEqual([...engine.keys].sort());
    for (const hex of HEXES) {
      const cell = engine.cells.get(hex);
      expect({ hex, ring: ringOf(hex), sector: sectorOf(hex) }).toEqual({ hex, ring: cell?.ring, sector: cell?.sector });
    }
    expect(CORNUCOPIA).toBe("0,0");
  });

  it("names sectors and steps as the engine does", () => {
    expect(SECTOR_NAMES).toEqual(ENGINE_SECTOR_NAMES);
    expect(DIRECTIONS).toEqual(DIRS);
  });

  it("takes a sector's landmark to be its outer ring", () => {
    for (const [name, hexes] of engine.landmarkHexes) {
      const sector = Object.entries(SECTOR_NAMES).find(([, n]) => name.startsWith(n))?.[0];
      expect([...hexes].sort()).toEqual(outerRing(sector as keyof typeof SECTOR_NAMES).sort());
    }
  });
});

describe("the Hunger Games presenter on scripted matches", () => {
  it.each(SEEDS)("seed %s: the presented state ends as the engine's", async (seed) => {
    const { events, state: engine } = await match(seed);
    const { state: shown } = present(events);
    const screen = shown.phase === "night" ? afterNight(shown) : shown;
    for (const id of engine.order) {
      const t = engine.tributes[id]!;
      const s = screen.tributes[id]!;
      expect({ id, alive: s.alive, hex: s.hex, slot: s.slot, hearts: s.hearts, food: s.food, items: s.items.map((i) => i.id).sort(), kills: s.kills })
        .toEqual({ id, alive: t.alive, hex: t.hex, slot: t.slot, hearts: t.hearts, food: t.food, items: t.items.map((i) => i.id).sort(), kills: t.kills });
    }
    const pods: Record<string, number> = {};
    for (const [place, items] of Object.entries(engine.stocks)) if (items.length) pods[place === "Cornucopia" ? CORNUCOPIA : place] = (pods[place === "Cornucopia" ? CORNUCOPIA : place] ?? 0) + items.length;
    for (const [hex, items] of Object.entries(engine.piles)) if (items.length) pods[hex] = (pods[hex] ?? 0) + items.length;
    expect(Object.fromEntries(Object.entries(screen.pods).filter(([, n]) => n > 0))).toEqual(pods);
  });

  it.each(SEEDS)("seed %s: every beat names only seats that play, and no number is lost", async (seed) => {
    const { events } = await match(seed);
    const seats = new Set<SeatId>(SCRIPTED_TRIBUTES.map((s) => s.seatId));
    for (const { beats } of present(events).steps) {
      for (const beat of beats) {
        const text = JSON.stringify(beat);
        expect(text).not.toMatch(/NaN|undefined/);
        for (const m of text.matchAll(/"(?:seat|at|from|to|a|b|speaker)":"([^"]+)"/g)) if (m[1] !== "camera") expect(seats.has(m[1]!)).toBe(true);
        if (beat.line) expect(beat.line.text.length).toBeGreaterThan(0);
      }
    }
  });

  it.each(SEEDS)("seed %s: deaths by day show at their cause, deaths by night on coming back", async (seed) => {
    const { events } = await match(seed);
    const { steps } = present(events);
    const outs = steps.filter((s) => effects(s.beats).some((e) => e.type === "out"));
    const causes = steps.filter((s) => typeOf(s.envelope) === "death_cause");
    // (a night the game ends in is shown before the revival or the end)
    for (const step of outs) expect(["death_cause", "night_sky", "revived", "game_over"]).toContain(typeOf(step.envelope));
    const shownOut = outs.flatMap((s) => effects(s.beats).filter((e) => e.type === "out").map((e) => (e as { seat: SeatId }).seat));
    const died = causes.map((s) => (s.envelope.event as Shown & { tribute: SeatId }).tribute);
    // every death is shown once, unless the match ended in the night that held it
    const last = steps.at(-1)!.before;
    const unshown = last.night.deaths.map((d) => d.tribute);
    expect([...shownOut, ...unshown].sort()).toEqual([...died].sort());
  });

  it.each(SEEDS)("seed %s: a hit's hearts are the ones its target is left with", async (seed) => {
    const { steps } = present((await match(seed)).events);
    for (let i = 0; i < steps.length; i++) {
      const hit = effects(steps[i]!.beats).find((e) => e.type === "strike" && e.hit);
      if (!hit || hit.type !== "strike") continue;
      const struck = steps.slice(i + 1).find((s) => typeOf(s.envelope) === "struck");
      expect(hit.hearts).toBe((struck?.envelope.event as Shown & { heartsAfter: number }).heartsAfter);
    }
  });

  it.each(SEEDS)("seed %s: moves are shown together, before the next event's own beats", async (seed) => {
    const { steps } = present((await match(seed)).events);
    for (const step of steps) {
      if (typeOf(step.envelope) === "moved") expect(step.beats).toEqual([]);
      const travel = step.beats.findIndex((b) => b.effects?.some((e) => e.type === "travel"));
      if (travel >= 0) expect(travel).toBe(0);
    }
  });
});

describe("asides", () => {
  const seats = SCRIPTED_TRIBUTES.slice(0, 2);
  const [a, b] = seats.map((s) => s.seatId) as [SeatId, SeatId];
  const env = (seq: number, event: unknown, phase = "talk") =>
    ({ id: `e${seq}`, episodeId: "ep", seq, at: { round: 1, phase }, audience: { seats: "all", spectator: true }, event }) as unknown as EventEnvelope;
  const started = () => env(1, { type: "episode_started", moduleId: "hunger-games", rulesetVersion: "x", seed: "s", seats });
  const run = (events: readonly EventEnvelope[]) => {
    let state = initialScreen();
    const steps = events.map((envelope) => {
      const beats = presentHungerGames(envelope, state);
      state = hungerGamesPresentation.apply(state, envelope);
      return { envelope, beats };
    });
    return { steps, state };
  };

  it("a talk aside followed by its speech airs once, just before it (even across reasoning and revealed)", () => {
    const { steps, state } = run([
      started(),
      env(2, { type: "aside", seat: a, requestId: "r1", text: "I trust nobody." }),
      env(3, { type: "reasoning", seat: a, requestId: "r1", text: "Keep it brief." }),
      env(4, { type: "revealed", tribute: a, to: [b] }),
      env(5, { type: "speech", conversationId: "c", requestId: "r1", speaker: a, text: "Hello.", listeners: [b] }),
      env(6, { type: "speech", conversationId: "c", requestId: "r2", speaker: a, text: "Still here.", listeners: [b] }),
    ]);
    expect(steps[1]!.beats).toEqual([]);
    expect(steps[2]!.beats).toEqual([]);
    expect(steps[3]!.beats).toEqual([]);
    expect(steps[4]!.beats.map((x) => x.line?.kind)).toEqual(["aside", "said"]);
    expect(steps[4]!.beats[0]).toMatchObject({
      place: "arena",
      shot: { name: "aside", seat: a },
      effects: [{ type: "speak", seat: null }, { type: "look", seat: a, at: "camera" }],
      line: { kind: "aside", seat: a, text: "I trust nobody." },
      focus: { seats: [a], blur: 1 },
    });
    expect(steps[5]!.beats.map((x) => x.line?.kind)).toEqual(["said"]);
    expect(state.asides).toEqual([]);
  });

  it("a talk aside with no speech (silent turn) airs on its own before the next event's beats, and is not aired again", () => {
    const { steps, state } = run([
      started(),
      env(2, { type: "aside", seat: a, requestId: "r1", text: "Better stay quiet." }),
      env(3, { type: "speech", conversationId: "c", requestId: "r2", speaker: b, text: "Anyone there?", listeners: [a] }),
      env(4, { type: "speech", conversationId: "c", requestId: "r3", speaker: a, text: "I am here.", listeners: [b] }),
    ]);
    expect(steps[1]!.beats).toEqual([]);
    expect(steps[2]!.beats.map((x) => x.line)).toEqual([
      { kind: "aside", seat: a, text: "Better stay quiet." },
      { kind: "said", seat: b, text: "Anyone there?" },
    ]);
    expect(steps[3]!.beats.map((x) => x.line)).toEqual([
      { kind: "said", seat: a, text: "I am here." },
    ]);
    expect(state.asides).toEqual([]);
  });

  it("two asides from the same seat across two silent turns both air in order", () => {
    const { steps, state } = run([
      started(),
      env(2, { type: "floor_granted", conversationId: "c", seat: a, policy: "round-robin", breakdown: [], tieBreak: false }),
      env(3, { type: "aside", seat: a, requestId: "r1", text: "First quiet thought." }),
      env(4, { type: "floor_granted", conversationId: "c", seat: a, policy: "round-robin", breakdown: [], tieBreak: false }),
      env(5, { type: "reasoning", seat: a, requestId: "r2", text: "Still watching." }),
      env(6, { type: "aside", seat: a, requestId: "r2", text: "Second quiet thought." }),
      env(7, { type: "speech", conversationId: "c", requestId: "r3", speaker: b, text: "Nothing to say?", listeners: [a] }),
    ]);
    for (let i = 1; i <= 5; i++) expect(steps[i]!.beats).toEqual([]);
    expect(steps[6]!.beats.map((x) => x.line)).toEqual([
      { kind: "aside", seat: a, text: "First quiet thought." },
      { kind: "aside", seat: a, text: "Second quiet thought." },
      { kind: "said", seat: b, text: "Nothing to say?" },
    ]);
    expect(state.asides).toEqual([]);
  });

  it("an aside held when phase_started arrives still airs before the phase beat", () => {
    const { steps, state } = run([
      started(),
      env(2, { type: "aside", seat: a, requestId: "r1", text: "Wait for orders." }),
      env(3, { type: "phase_started", round: 1, phase: "orders" }, "orders"),
      env(4, { type: "orders_submitted", requestId: "r2", tribute: a, move: "stay", action: "hide", itemUses: [], summary: "hide", fallback: false }, "orders"),
    ]);
    expect(steps[1]!.beats).toEqual([]);
    expect(steps[2]!.beats).toHaveLength(2);
    expect(steps[2]!.beats[0]?.line).toEqual({ kind: "aside", seat: a, text: "Wait for orders." });
    expect(steps[2]!.beats[1]?.effects).toContainEqual({ type: "clock", day: 1, phase: "orders" });
    expect(steps[3]!.beats.map((x) => x.line?.kind)).toEqual(["choice"]);
    expect(state.asides).toEqual([]);
  });

  it("orders and pod-choice asides keep airing right before their beat", () => {
    const knife = { id: "i1", kind: "knife" as const };
    const { steps, state } = run([
      started(),
      env(2, { type: "aside", seat: a, requestId: "r1", text: "Lay low." }, "orders"),
      env(3, { type: "orders_submitted", requestId: "r1", tribute: a, move: "stay", action: "hide", itemUses: [], summary: "hide", fallback: false }, "orders"),
      env(4, { type: "aside", seat: a, requestId: "r2", text: "Take the blade." }, "resolution"),
      env(5, { type: "pod_taken", requestId: "r2", killer: a, victim: b, item: knife, dropped: null, hex: CORNUCOPIA, disposition: "kept" }, "resolution"),
      env(6, { type: "aside", seat: a, requestId: "r3", text: "Not worth carrying." }, "resolution"),
      env(7, { type: "pod_declined", requestId: "r3", killer: a, victim: b, fallback: false }, "resolution"),
    ]);
    expect(steps[2]!.beats.map((x) => x.line?.kind)).toEqual(["aside", "choice"]);
    expect(steps[2]!.beats[0]?.line?.text).toBe("Lay low.");
    expect(steps[4]!.beats.map((x) => x.line?.kind)).toEqual(["aside", "narration"]);
    expect(steps[4]!.beats[0]?.line?.text).toBe("Take the blade.");
    expect(steps[6]!.beats.map((x) => x.line?.kind)).toEqual(["aside", "narration"]);
    expect(steps[6]!.beats[0]?.line?.text).toBe("Not worth carrying.");
    expect(state.asides).toEqual([]);
  });

  it("an aside stays held through an event that shows nothing (death_cause at night) and airs before the next shown event", () => {
    const { steps, state } = run([
      started(),
      env(2, { type: "phase_started", round: 1, phase: "night" }, "night"),
      env(3, { type: "aside", seat: a, requestId: "r1", text: "Survive the night." }, "night"),
      env(4, { type: "death_cause", tribute: b, cause: "hunger", killer: null }, "night"),
      env(5, { type: "night_sky", faces: [b] }, "night"),
      env(6, { type: "phase_started", round: 2, phase: "morning" }, "morning"),
    ]);
    expect(steps[2]!.beats).toEqual([]);
    expect(steps[3]!.beats).toEqual([]);
    expect(steps[4]!.beats[0]?.line).toEqual({ kind: "aside", seat: a, text: "Survive the night." });
    expect(steps[4]!.beats.length).toBeGreaterThan(1);
    expect(steps[5]!.beats.some((x) => x.line?.kind === "aside")).toBe(false);
    expect(state.asides).toEqual([]);
  });
});
