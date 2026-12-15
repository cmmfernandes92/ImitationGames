import { createRng, type EventEnvelope, type Seat } from "@ig/core/domain";
import { describe, expect, it } from "vitest";
import {
  CORNUCOPIA,
  DEFAULT_CONFIG,
  SECTORS,
  apply,
  bestWeapon,
  boardFor,
  checkEnd,
  closureWeights,
  defaultOrders,
  distance,
  hungerGames,
  initialState,
  legalOrders,
  parseConfig,
  placeArrivals,
  setup,
  speakingOrders,
  stockPlace,
  type HungerGamesEvent,
  type HungerGamesState,
} from "../src/index.ts";
import { SEATS, ofType, play } from "./harness.ts";

const config = parseConfig({});
const board = boardFor(config);

/** A state folded from setup's events, then the given events, all on one day. */
function stateAfter(extra: HungerGamesEvent[] = [], seats: readonly Seat[] = SEATS, day = 2): HungerGamesState {
  const events = [
    ...setup(config, seats, createRng("rules")).map((e) => e.event),
    { type: "phase_started", round: day, phase: "morning" } as const,
    ...extra,
  ];
  return events.reduce(
    (s, event, i) => apply(s, { id: `e${i}`, episodeId: "t", seq: i + 1, at: { round: day, phase: "morning" }, audience: { seats: "all", spectator: true }, event } as EventEnvelope<HungerGamesEvent>),
    initialState(seats),
  );
}

describe("HG1-BOARD-1: the arena", () => {
  it("has 37 hexes: the Cornucopia and six sectors of six hexes, each outer ring a landmark of three", () => {
    expect(board.keys).toHaveLength(37);
    for (const sid of SECTORS) {
      const hexes = board.sectorHexes.get(sid) ?? [];
      expect(hexes).toHaveLength(6);
      expect(hexes.map((k) => board.cells.get(k)?.ring).sort()).toEqual([1, 2, 2, 3, 3, 3]);
      const outer = hexes.filter((k) => board.cells.get(k)?.ring === 3);
      for (const k of outer) expect(board.cells.get(k)?.landmark).not.toBeNull();
    }
    expect(board.cells.get(CORNUCOPIA)?.terrain).toBe("cornucopia");
  });

  it("HG1-LOOT-1: the Cornucopia and each landmark hex keep a stock; plains keep none", () => {
    expect(stockPlace(board, CORNUCOPIA)).toBe("Cornucopia");
    const outer = board.keys.find((k) => board.cells.get(k)?.ring === 3) as string;
    expect(stockPlace(board, outer)).toBe(outer);
    const plains = board.keys.find((k) => board.cells.get(k)?.ring === 1) as string;
    expect(stockPlace(board, plains)).toBeNull();
  });
});

describe("HG1-SETUP-1..3: setup", () => {
  const emissions = setup(config, SEATS, createRng("setup"));
  const events = emissions.map((e) => e.event);

  it("opens the arena first, for the spectator only", () => {
    expect(events[0]?.type).toBe("arena_opened");
    expect(emissions[0]?.audience).toEqual({ seats: [], spectator: true });
  });

  it("places every tribute alone on its own hex by the Cornucopia, in the centre slot, seen only by itself", () => {
    const placed = emissions.filter((e) => e.event.type === "placed");
    expect(placed).toHaveLength(SEATS.length);
    const hexes = placed.map((e) => (e.event as { hex: string }).hex);
    expect(new Set(hexes).size).toBe(SEATS.length);
    for (const e of placed) {
      const p = e.event as { tribute: string; hex: string; slot: number };
      expect(distance(p.hex, CORNUCOPIA)).toBe(1);
      expect(p.slot).toBe(0);
      expect(e.audience).toEqual({ seats: [p.tribute], spectator: true, opensAfterEpisode: true });
    }
  });

  it("deals each landmark's stock across its three hexes, one pod to each in turn", () => {
    for (const lm of config.landmarks) {
      const hexes = board.landmarkHexes.get([...board.landmarkHexes.keys()].find((k) => board.cells.get(board.landmarkHexes.get(k)?.[0] ?? "")?.sector === lm.sector) ?? "") ?? [];
      const sizes = hexes.map((hex) => events.filter((e) => e.type === "stock_seeded" && e.place === hex).flatMap((e) => (e.type === "stock_seeded" ? e.items : [])).length);
      const total = Object.values(config.landmarkStocks[lm.sector] ?? {}).reduce((a, b) => a + b, 0);
      expect(sizes.reduce((a, b) => a + b, 0)).toBe(total);
      expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
    }
  });

  it("gives each starting hex a minor item and its food, and numbers every item once", () => {
    const ring1 = board.keys.filter((k) => distance(k, CORNUCOPIA) === 1);
    for (const hex of ring1) expect(events.filter((e) => e.type === "pile_added" && e.hex === hex)).toHaveLength(config.ringFood ? 2 : 1);
    const ids = events.flatMap((e) => (e.type === "stock_seeded" || e.type === "pile_added" ? e.items.map((i) => i.id) : []));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("refuses a match of one tribute or of more than six", () => {
    expect(() => setup(config, SEATS.slice(0, 1), createRng("x"))).toThrow();
    expect(() => setup(config, [...SEATS, { ...SEATS[0]!, seatId: "extra" }], createRng("x"))).toThrow();
  });
});

describe("HG1-TALK-1: speaking order", () => {
  const rounds = (seed: string, members: string[], n = 2) => speakingOrders(createRng(seed), members, n);

  it("gives everyone one message a round and nobody two in a row", () => {
    for (let i = 0; i < 300; i++) {
      for (const members of [["a", "b"], ["a", "b", "c"], ["a", "b", "c", "d", "e", "f"]]) {
        const orders = rounds(`talk-${i}`, members, 4);
        for (const order of orders) expect([...order].sort()).toEqual(members);
        const turns = orders.flat();
        expect(turns.some((t, k) => t === turns[k + 1])).toBe(false);
      }
    }
  });

  it("makes two tributes alternate, either one opening", () => {
    const openers = new Set(Array.from({ length: 40 }, (_, i) => rounds(`two-${i}`, ["a", "b"]).flat().join("")));
    expect(openers).toEqual(new Set(["abab", "baba"]));
  });

  it("draws every order it may with about the same chance", () => {
    const count = new Map<string, number>();
    for (let i = 0; i < 4800; i++) {
      const key = rounds(`even-${i}`, ["a", "b", "c"]).map((o) => o.join("")).join(" ");
      count.set(key, (count.get(key) ?? 0) + 1);
    }
    // Six first rounds, then the four orders that don't open with the last speaker.
    expect(count.size).toBe(24);
    for (const n of count.values()) expect(Math.abs(n - 200)).toBeLessThan(70);
  });

  it("holds in whole matches", async () => {
    for (const seed of ["talk-1", "talk-2", "talk-3"]) {
      const last = new Map<string, string>();
      for (const { event } of ofType((await play({ seed })).events, "floor_granted")) {
        expect(last.get(event.conversationId)).not.toBe(event.seat);
        last.set(event.conversationId, event.seat);
      }
      expect(last.size).toBeGreaterThan(0);
    }
  });
});

describe("HG1-SLOT-1, HG1-SLOT-2: slots", () => {
  it("gives a newcomer the centre if free, else the ring slot facing where it came from", () => {
    const slots = placeArrivals({ "1,0": [0] }, [{ id: "a", to: "1,0", from: CORNUCOPIA }]);
    expect(slots["a"]).not.toBe(0);
    expect(placeArrivals({}, [{ id: "b", to: "1,0", from: CORNUCOPIA }])["b"]).toBe(0);
  });

  it("places arrivals on one hex in the order given, and never the Cornucopia's centre", () => {
    const slots = placeArrivals({}, [
      { id: "a", to: CORNUCOPIA, from: "1,0" },
      { id: "b", to: CORNUCOPIA, from: "1,0" },
    ]);
    expect(slots["a"]).not.toBe(0);
    expect(slots["b"]).not.toBe(slots["a"]);
  });
});

describe("HG1-RES-5: weapons", () => {
  const s = stateAfter();
  const items = (...kinds: string[]) => kinds.map((kind, i) => ({ id: `w${i}`, kind: kind as "knife" }));
  it("uses a bow against a neighbouring hex, otherwise the highest damage", () => {
    expect(bestWeapon(s, items("bow", "spear"), true)).toBe("bow");
    expect(bestWeapon(s, items("bow", "spear"), false)).toBe("spear");
    expect(bestWeapon(s, items("knife"), false)).toBe("knife");
    expect(bestWeapon(s, [], false)).toBe("hands");
  });
  it("prefers a bow to bare hands when they tie", () => {
    expect(bestWeapon(s, items("bow"), false)).toBe("bow");
  });
});

describe("HG1-ORDERS-1..4: legal orders", () => {
  it("offers Rush, Grab and outward sprints on day 1, and grab-and-stay as the default", () => {
    const s = stateAfter([], SEATS, 1);
    const t = s.tributes[SEATS[0]!.seatId]!;
    const legal = legalOrders(s, board, t);
    expect(legal.day1).toBe(true);
    expect(legal.moves.map((m) => m.id).slice(0, 2)).toEqual(["rush", "grab"]);
    for (const m of legal.moves.filter((x) => x.id.startsWith("sprint:"))) expect(distance(m.to, CORNUCOPIA)).toBeGreaterThan(1);
    expect(defaultOrders(s, board, t)).toEqual({ move: "grab", action: "scavenge", itemUses: [] });
  });

  it("offers staying and every neighbouring hex later, and never offers hiding where it isn't allowed", () => {
    const s = stateAfter();
    const t = s.tributes[SEATS[0]!.seatId]!;
    const legal = legalOrders(s, board, t);
    expect(legal.moves[0]?.id).toBe("stay");
    expect(legal.moves.filter((m) => !m.id.startsWith("sprint:"))).toHaveLength(7);
    for (const m of legal.moves) if (!config.hideTerrains.includes(board.cells.get(m.to)!.terrain)) expect(m.actions).not.toContain("hide");
  });
});

describe("HG1-NIGHT-4: a closure leans toward the loner", () => {
  it("weighs the sector of the tribute furthest from all others", () => {
    const s0 = stateAfter();
    const [loner, ...rest] = SEATS.map((x) => x.seatId);
    const outer = board.keys.find((k) => board.cells.get(k)?.ring === 3 && board.cells.get(k)?.sector === "S") as string;
    const moves: HungerGamesEvent[] = [
      { type: "moved", tribute: loner!, from: s0.tributes[loner!]!.hex, to: outer, slot: 0 },
      ...rest.map((id, i): HungerGamesEvent => ({ type: "moved", tribute: id, from: s0.tributes[id]!.hex, to: CORNUCOPIA, slot: i + 1 })),
    ];
    const s = stateAfter(moves);
    const { pool, loners } = closureWeights(s, board);
    expect(loners.map((t) => t.id)).toEqual([loner]);
    expect(pool.find((p) => p.item === "S")?.weight).toBe(1 + config.gamemaker.isolationWeight);
    expect(pool.filter((p) => p.item !== "S").every((p) => p.weight === 1)).toBe(true);
  });
});

describe("HG1-END-1..3: the end", () => {
  it("ends with the victor on game_over, and aborts a match that reached the day cap", () => {
    const won = stateAfter([{ type: "game_over", ending: "last alive", winner: "scripted1", reason: "Scripted 1 is the last tribute alive" }]);
    expect(checkEnd(won)).toEqual({ kind: "outcome", outcome: { ending: "last alive", winner: "scripted1", reason: "Scripted 1 is the last tribute alive" } });
    const capped = stateAfter([{ type: "game_over", ending: "day cap", winner: "scripted1", reason: "Day cap reached at day 30" }]);
    expect(checkEnd(capped)?.kind).toBe("aborted");
    expect(checkEnd(stateAfter())).toBeNull();
  });

  it("asks only living tributes, and nobody once the match is over", () => {
    const s = stateAfter([{ type: "died", tribute: "scripted1", hex: "1,0", killer: null }]);
    expect(hungerGames.isActive(s, "scripted1")).toBe(false);
    expect(hungerGames.isActive(s, "scripted2")).toBe(true);
  });
});

describe("config", () => {
  it("lays a partial config over the defaults", () => {
    const c = parseConfig({ gamemaker: { graceDays: 4 }, maxDays: 12 });
    expect(c.gamemaker.graceDays).toBe(4);
    expect(c.gamemaker.campThreshold).toBe(DEFAULT_CONFIG.gamemaker.campThreshold);
    expect(c.maxDays).toBe(12);
  });
  it("rejects what the rules don't allow", () => {
    expect(() => parseConfig({ startHearts: 5 })).toThrow();
    expect(() => parseConfig({ unknownKnob: 1 })).toThrow();
    expect(() => parseConfig({ boardRadius: 4 })).toThrow();
  });
});
