import { project, runEpisode } from "@ig/core/application";
import type { SeatId } from "@ig/core/domain";
import { createMemoryEventStore } from "@ig/adapters/memory-event-store";
import { hungerGames, parseConfig } from "@ig/hunger-games";
import { SCRIPTED_TRIBUTES, scriptedAgents } from "@ig/hunger-games/scripted";
import * as THREE from "three";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LOOK_IDS, LOOKS } from "../src/cast/looks.ts";
import { makeCinematographer } from "../src/stage/kit/cinematographer/cinematographer.ts";
import type { Roles, Subject, World } from "../src/stage/kit/cinematographer/world.ts";
import type { CastSeat, PlaceContext } from "../src/stage/place.ts";
import type { HungerGamesEffect } from "../src/modules/hunger-games/beats.ts";
import { CORNUCOPIA } from "../src/modules/hunger-games/board.ts";
import { hungerGamesPresentation } from "../src/modules/hunger-games/index.ts";
import { HungerGamesOverlay } from "../src/modules/hunger-games/overlay/index.ts";
import { HUNGER_GAMES_FIELD } from "../src/modules/hunger-games/places/arena/field/layouts.ts";
import { makeWay, route } from "../src/modules/hunger-games/places/arena/paths.ts";
import { createArenaPlace } from "../src/modules/hunger-games/places/arena/place.ts";
import { createRoomPlace } from "../src/modules/hunger-games/places/room/place.ts";
import { settleHungerGames } from "../src/modules/hunger-games/settle.ts";
import { COVERAGE, type CoverageName } from "../src/modules/hunger-games/shots/coverage.ts";
import { presentationFor } from "../src/modules/registry.ts";

/**
 * Tests for the Hunger Games places (`arena` and `room`), `settleHungerGames`, exhaustive effect handling,
 * cinematographer coverage against a fake `World`, instant arena↔room cuts, and module registration (no WebGL).
 */

class StubCanvas {
  width = 0;
  height = 0;
  private ctx: CanvasRenderingContext2D | null = null;
  getContext(): CanvasRenderingContext2D {
    if (this.ctx) return this.ctx;
    const noop = (): void => {};
    const gradient = { addColorStop: noop };
    const own: Record<string, unknown> = {
      createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      createRadialGradient: () => gradient,
      createLinearGradient: () => gradient,
      measureText: (t: string) => ({ width: t.length * 10 }),
      putImageData: noop,
    };
    this.ctx = new Proxy({}, { get: (_, k: string) => own[k] ?? noop }) as unknown as CanvasRenderingContext2D;
    return this.ctx;
  }
}

const origDocument = globalThis.document;
beforeAll(() => {
  if (typeof globalThis.document === "undefined") {
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: { createElement: () => new StubCanvas() },
    });
  }
});
afterAll(() => {
  if (origDocument === undefined) {
    Reflect.deleteProperty(globalThis, "document");
  }
});

function makeFakeContext(): PlaceContext {
  return {
    bakeEnvironment: () => new THREE.Texture(),
    invalidateShadows: () => {},
    impact: () => {},
    maxAnisotropy: 1,
  };
}

function makeCast(): CastSeat[] {
  return SCRIPTED_TRIBUTES.map((seat, i) => ({
    seat,
    look: LOOKS[LOOK_IDS[i % LOOK_IDS.length]!]!,
  }));
}

function advance(place: { update(frame: { dt: number; time: number; camera: THREE.Camera; height: number }): void }, seconds: number, camera: THREE.PerspectiveCamera): void {
  const step = 0.25;
  let remaining = Math.max(0.05, seconds + 0.3);
  let time = 0;
  while (remaining > 0) {
    const dt = Math.min(step, remaining);
    time += dt;
    place.update({ dt, time, camera, height: 900 });
    remaining -= dt;
  }
}

async function runMatch(seed: string) {
  const config = parseConfig({});
  const result = await runEpisode({
    module: hungerGames,
    episodeId: `ep-${seed}`,
    seed,
    config: {},
    seats: SCRIPTED_TRIBUTES,
    agents: scriptedAgents(SCRIPTED_TRIBUTES, seed, config),
    store: createMemoryEventStore(),
    clock: { now: () => "2026-12-09T12:00:00.000Z" },
    safetyLimit: config.maxDays + 1,
  });
  return project([...result.events], { kind: "spectator" });
}

describe("Hunger Games module registration and cuts", () => {
  it("registers hunger-games in the module registry with arena and room places, settle, and overlay", () => {
    const reg = presentationFor("hunger-games");
    expect(reg).toBe(hungerGamesPresentation);
    expect(Object.keys(hungerGamesPresentation.places).sort()).toEqual(["arena", "room"]);
    expect(typeof hungerGamesPresentation.settle).toBe("function");
    expect(reg?.overlay).toBe(HungerGamesOverlay);
  });

  it("cuts instantly (cut: true) on every arena↔room change", async () => {
    const events = await runMatch("a");
    let state = hungerGamesPresentation.initialState();
    let currentPlace: string | undefined;
    let transitions = 0;
    for (const env of events) {
      for (const beat of hungerGamesPresentation.present(env, state)) {
        if (beat.place && currentPlace && beat.place !== currentPlace) {
          expect(beat.cut).toBe(true);
          transitions++;
        }
        if (beat.place) currentPlace = beat.place;
      }
      state = hungerGamesPresentation.apply(state, env);
    }
    expect(transitions).toBeGreaterThan(0);
  });
});

describe("settle() matches playing every event from the start", () => {
  it.each(["a", "b", "c"])("seed %s: fresh settled arena matches played arena (spots, pods, out seats, fog nights)", async (seed) => {
    const events = await runMatch(seed);
    const cast = makeCast();
    const ctx = makeFakeContext();
    const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 900);
    const played = createArenaPlace(ctx, cast, { layout: HUNGER_GAMES_FIELD, fieldOptions: { focus: [] } });
    const settled = createArenaPlace(ctx, cast, { layout: HUNGER_GAMES_FIELD, fieldOptions: { focus: [] } });

    try {
      let state = hungerGamesPresentation.initialState();
      let currentPlace: string | undefined;

      for (const env of events) {
        const beats = hungerGamesPresentation.present(env, state);
        for (const beat of beats) {
          if (beat.place && beat.place !== currentPlace) {
            currentPlace = beat.place;
            if (currentPlace === "arena") {
              played.set(settleHungerGames(state, "arena"));
            }
          }
          if (currentPlace === "arena") {
            let dur = 0;
            for (const eff of beat.effects ?? []) dur = Math.max(dur, played.play(eff));
            if (dur > 0) advance(played, dur, camera);
          }
        }
        state = hungerGamesPresentation.apply(state, env);
      }

      // Ensure the played arena is back on screen if the match ended while in the room.
      if (currentPlace !== "arena") played.set(settleHungerGames(state, "arena"));
      settled.set(settleHungerGames(state, "arena"));

      expect(played.spots()).toEqual(settled.spots());
      expect(played.podCounts()).toEqual(settled.podCounts());
      expect(played.outSeats()).toEqual(settled.outSeats());
      expect(played.fogNights()).toEqual(settled.fogNights());
    } finally {
      played.dispose();
      settled.dispose();
    }
  });

  it("settles the Gamemakers' room without rendering", async () => {
    const events = await runMatch("a");
    let state = hungerGamesPresentation.initialState();
    for (const env of events) state = hungerGamesPresentation.apply(state, env);
    const room = createRoomPlace(makeFakeContext(), makeCast());
    try {
      const effects = settleHungerGames(state, "room");
      expect(() => room.set(effects)).not.toThrow();
      const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 200);
      room.update({ dt: 0.016, time: 0.016, camera, height: 900 });
      expect(room.frame({ name: "room" })).toBeDefined();
      expect(room.frame({ name: "closing", hexes: ["0,-3"] })).toBeDefined();
      expect(room.frame({ name: "send", hexes: ["0,-3"] })).toBeDefined();
      expect(room.frame({ name: "arena" })).toBeUndefined();
    } finally {
      room.dispose();
    }
  });
});

describe("every HungerGamesEffect type is handled", () => {
  it("handles all 34 HungerGamesEffect variants in arena and room play() and set()", () => {
    const cast = makeCast();
    const [a, b] = cast.map((c) => c.seat.seatId) as [SeatId, SeatId];
    const allEffects: readonly HungerGamesEffect[] = [
      { type: "clock", day: 1, phase: "morning" },
      { type: "light", name: "morning" },
      { type: "speak", seat: a, to: [b] },
      { type: "whisper", seat: a, to: b },
      { type: "look", seat: a, at: "camera" },
      { type: "turn", seat: a, toward: "northeast" },
      { type: "travel", moves: [{ seat: a, from: { hex: CORNUCOPIA, slot: 1 }, to: { hex: "0,-1", slot: 0 } }] },
      { type: "mark", seat: a, hex: "0,-1", seconds: 2 },
      { type: "ready", seats: { [a]: ["bow", "knife"] } },
      { type: "use", seat: a, kind: "food", bring: true, food: 3, hearts: 3 },
      { type: "drop", seat: a, kind: "food" },
      { type: "open", seat: a, kind: "food", used: true, food: 3 },
      { type: "pods", hex: CORNUCOPIA, count: 4 },
      { type: "draw", seat: a, hex: CORNUCOPIA, kind: "medicine", disposition: "kept", food: 3, hearts: 3 },
      { type: "search", seat: a },
      { type: "aim", seat: a, at: b },
      { type: "strike", seat: a, at: b, weapon: "bow", hit: true, hearts: 2 },
      { type: "swing", seat: a, at: b, weapon: "knife" },
      { type: "trap", seat: b, hearts: 1 },
      { type: "hurt", seat: b, hearts: 1 },
      { type: "choke", seat: b, hearts: 1 },
      { type: "rest", seat: b, hearts: 2 },
      { type: "card", seat: b, numbers: { hearts: 2, food: 2 } },
      { type: "hunger", tributes: { [a]: { food: 2, hearts: 3 }, [b]: { food: 2, hearts: 2 } } },
      { type: "close", hexes: ["0,-3"] },
      { type: "mutts", hexes: ["0,-3"] },
      { type: "fog", nights: { N: 1 } },
      { type: "swarm", seats: [a] },
      { type: "sting", seats: [a] },
      { type: "leave", seats: [a], hexes: ["0,-1"] },
      { type: "fall", seat: b, kinds: ["knife", "food"] },
      { type: "out", seat: b },
      { type: "take", seat: a, from: b, kind: "knife", dropped: "trap" },
      { type: "pile", seat: b, hex: CORNUCOPIA, slot: 2, count: 1 },
    ];
    // Confirm the test covers every unique type in the union.
    expect(new Set(allEffects.map((e) => e.type)).size).toBe(34);

    const ctx = makeFakeContext();
    const arena = createArenaPlace(ctx, cast, { layout: HUNGER_GAMES_FIELD, fieldOptions: { focus: [] } });
    const room = createRoomPlace(ctx, cast);
    const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 900);
    try {
      arena.set([
        {
          type: "travel",
          moves: [
            { seat: a, from: { hex: CORNUCOPIA, slot: 1 }, to: { hex: CORNUCOPIA, slot: 1 } },
            { seat: b, from: { hex: CORNUCOPIA, slot: 2 }, to: { hex: CORNUCOPIA, slot: 2 } },
          ],
        },
        { type: "pods", hex: CORNUCOPIA, count: 4 },
      ]);
      for (const eff of allEffects) {
        const dur = arena.play(eff);
        expect(typeof dur).toBe("number");
        expect(Number.isFinite(dur)).toBe(true);
        const rDur = room.play(eff);
        expect(typeof rDur).toBe("number");
        expect(Number.isFinite(rDur)).toBe(true);
      }
      arena.update({ dt: 0.05, time: 0.05, camera, height: 900 });
      expect(() => arena.set(allEffects)).not.toThrow();
      expect(() => room.set(allEffects)).not.toThrow();
      expect(arena.focusOn?.({ seats: [a], at: ["0,-1"] }).length).toBe(2);
    } finally {
      arena.dispose();
      room.dispose();
    }
  });
});

describe("coverage picks a camera for each moment with a fake World", () => {
  function makeFakeWorld(subjects: readonly Subject[]): World {
    return {
      subjects: () => subjects,
      landmark: (name) => (name === "horn" ? new THREE.Vector3(0, 1.4, 0) : null),
      ground: () => 0,
      sun: { x: 0.6, z: 0.8 },
      allowed: (p) => (p.y < 0.3 ? "ground" : null),
      blocked: () => false,
      near: () => false,
      things: () => [],
    };
  }

  const orb = (id: string, x: number, z: number, fx = 0, fz = 1): Subject => ({
    id,
    at: new THREE.Vector3(x, 0.42, z),
    radius: 0.32,
    ground: 0,
    facing: new THREE.Vector3(fx, 0, fz).normalize(),
    rest: new THREE.Vector3(-x, 0, -z).normalize(),
  });

  const spot = (hex: string, x: number, z: number): Subject => ({
    id: `hex:${hex}`,
    at: new THREE.Vector3(x, 0.6, z),
    radius: 1.2,
    ground: 0,
    facing: null,
    spot: true,
  });

  it("films aside, talk, whisper, orders (seat & hex), two (near & far), and across", () => {
    const s1 = orb("a", 2, 2, -1, 0);
    const s2 = orb("b", 5, 2, 1, 0);
    const s3 = orb("c", 14, 2, -1, 0);
    const hexTarget = spot("1,-1", 10, -4);
    const world = makeFakeWorld([s1, s2, s3]);
    const cine = makeCinematographer({ world, camera: { fov: 40, aspect: 16 / 9 } });

    const cases: readonly { readonly name: CoverageName; readonly roles: Roles; readonly label: string }[] = [
      { name: "aside", roles: { seat: { ...s1, facing: null } }, label: "aside" },
      { name: "talk", roles: { speaker: s1, listeners: [s2], near: [s2] }, label: "talk" },
      { name: "whisper", roles: { from: s1, to: s2 }, label: "whisper" },
      { name: "orders", roles: { seat: s1, toward: s2 }, label: "orders toward seat" },
      { name: "orders", roles: { seat: s1, toward: hexTarget }, label: "orders toward hex" },
      { name: "two", roles: { a: s1, b: s2 }, label: "two near" },
      { name: "two", roles: { a: s1, b: s3 }, label: "two far" },
      { name: "across", roles: { a: s1, b: s2 }, label: "across" },
    ];

    for (const c of cases) {
      cine.forget();
      const take = cine.shoot(COVERAGE[c.name], c.roles, { seconds: 6 });
      expect(take, c.label).not.toBeNull();
      expect(take!.coverage).toBe(c.name);
      for (const s of [0, take!.seconds * 0.5, take!.seconds]) {
        const pose = take!.pose(s);
        expect(Number.isFinite(pose.position.x) && Number.isFinite(pose.position.y) && Number.isFinite(pose.position.z)).toBe(true);
        expect(Number.isFinite(pose.target.x) && Number.isFinite(pose.target.y) && Number.isFinite(pose.target.z)).toBe(true);
        expect(pose.position.y).toBeGreaterThanOrEqual(0.35);
      }
    }
  });
});

describe("ground path routing", () => {
  it("bends a route around a blocking obstacle and samples smoothly", () => {
    const pts = route([-5, 0], [5, 0], [{ at: [0, 0], r: 2 }], { margin: 0.5, side: 1 });
    expect(pts.length).toBeGreaterThan(2);
    const way = makeWay(pts);
    expect(way.length).toBeGreaterThan(10);
    const start = way.at(0);
    const mid = way.at(0.5);
    const end = way.at(1);
    expect(Math.hypot(start[0] + 5, start[1])).toBeLessThan(1e-3);
    expect(Math.hypot(end[0] - 5, end[1])).toBeLessThan(1e-3);
    expect(Math.hypot(mid[0], mid[1])).toBeGreaterThan(2.0);
  });
});
