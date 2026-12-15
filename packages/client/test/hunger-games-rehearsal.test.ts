import type { SeatId } from "@ig/core/domain";
import { describe, expect, it } from "vitest";
import type { HungerGamesEffect } from "../src/modules/hunger-games/beats.ts";
import { rehearsalSpots, rehearse } from "../src/modules/hunger-games/places/arena/rehearsal.ts";

const seats = (n: number): SeatId[] => Array.from({ length: n }, (_, i) => `seat-${i + 1}` as SeatId);

describe("the arena's rehearsal", () => {
  it("gives every tribute a slot of its own, and leaves the horn's free", () => {
    for (const n of [2, 8, 12, 24]) {
      const taken = [...rehearsalSpots(seats(n)).values()].map((s) => `${s.hex}/${s.slot}`);
      expect(new Set(taken).size).toBe(n);
      expect(taken).not.toContain("0,0/0");
    }
  });

  it("leaves the arena empty, even when a drawing fails", async () => {
    const sets: (readonly HungerGamesEffect[])[] = [];
    const run = rehearse({
      seats: seats(8),
      play: () => 0,
      set: (effects) => void sets.push(effects),
      step: () => {},
      draw: () => Promise.reject(new Error("lost")),
    });
    await expect(run).rejects.toThrow("lost");
    expect(sets.at(-1)).toEqual([]);
  });
});
