import { createRng } from "@ig/core/domain";
import { describe, expect, it } from "vitest";
import { decideBidFloor, inTurnOnce, nextInTurn, type PriorityModifier } from "../src/index.ts";

const noTalk = { utterances: [] };

describe("bid floor policy (ADR 13)", () => {
  it("gives the floor to the single highest bid, without a tie-break", () => {
    const d = decideBidFloor(
      [
        { seat: "a", bid: 2 },
        { seat: "b", bid: 6 },
        { seat: "c", bid: 3 },
      ],
      [],
      noTalk,
      createRng("x"),
    );
    expect(d.seat).toBe("b");
    expect(d.tieBreak).toBe(false);
    expect(d.breakdown).toEqual([
      { seat: "a", raw: 2, modifiers: [], total: 2 },
      { seat: "b", raw: 6, modifiers: [], total: 6 },
      { seat: "c", raw: 3, modifiers: [], total: 3 },
    ]);
  });

  it("breaks ties by the seeded RNG, only among the tied, and reproducibly", () => {
    const bids = [
      { seat: "a", bid: 5 },
      { seat: "b", bid: 1 },
      { seat: "c", bid: 5 },
    ];
    const winners = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const d = decideBidFloor(bids, [], noTalk, createRng(`tie-${i}`));
      expect(d.tieBreak).toBe(true);
      expect(["a", "c"]).toContain(d.seat);
      expect(decideBidFloor(bids, [], noTalk, createRng(`tie-${i}`)).seat).toBe(d.seat);
      winners.add(d.seat);
    }
    expect(winners).toEqual(new Set(["a", "c"]));
  });

  it("applies priority modifiers in order and records each contribution", () => {
    const silenceBoost: PriorityModifier = {
      name: "silence-boost",
      delta: (seat, c) => (c.utterances.some((u) => u.speaker === seat) ? 0 : 2),
    };
    const addressed: PriorityModifier = {
      name: "addressed-boost",
      delta: (seat, c) => (c.utterances.at(-1)?.mentions.includes(seat) ? 1 : 0),
    };
    const d = decideBidFloor(
      [
        { seat: "a", bid: 5 },
        { seat: "b", bid: 3 },
      ],
      [silenceBoost, addressed],
      { utterances: [{ speaker: "a", mentions: ["b"] }] },
      createRng("m"),
    );
    expect(d.seat).toBe("b");
    expect(d.breakdown[1]).toEqual({
      seat: "b",
      raw: 3,
      modifiers: [
        { name: "silence-boost", delta: 2 },
        { name: "addressed-boost", delta: 1 },
      ],
      total: 6,
    });
  });

  it("rejects bids outside the shared 0–7 scale (ADR 14) and an empty round", () => {
    expect(() => decideBidFloor([{ seat: "a", bid: 8 }], [], noTalk, createRng("x"))).toThrow(RangeError);
    expect(() => decideBidFloor([{ seat: "a", bid: -1 }], [], noTalk, createRng("x"))).toThrow(RangeError);
    expect(() => decideBidFloor([{ seat: "a", bid: 2.5 }], [], noTalk, createRng("x"))).toThrow(RangeError);
    expect(() => decideBidFloor([], [], noTalk, createRng("x"))).toThrow();
  });
});

describe("round-robin floor policy", () => {
  it("cycles through the order", () => {
    expect([0, 1, 2, 3, 4].map((t) => nextInTurn(["a", "b"], t))).toEqual(["a", "b", "a", "b", "a"]);
    expect(() => nextInTurn([], 0)).toThrow();
  });

  it("in turn: each seat once, in the order, then nobody", () => {
    expect(inTurnOnce(["b", "a", "c"], new Set())).toBe("b");
    expect(inTurnOnce(["b", "a", "c"], new Set(["b"]))).toBe("a");
    expect(inTurnOnce(["b", "a", "c"], new Set(["b", "a", "c"]))).toBeNull();
  });
});
