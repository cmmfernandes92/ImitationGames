import { createRng } from "@ig/core/domain";
import { describe, expect, it } from "vitest";
import { tallyPlurality } from "../src/index.ts";

const ballots = (...pairs: [string, string][]) => pairs.map(([voter, target]) => ({ voter, target }));

describe("plurality tally", () => {
  it("chooses the most votes without needing a majority", () => {
    const r = tallyPlurality(ballots(["a", "x"], ["b", "x"], ["c", "y"], ["d", "z"], ["e", "w"]), "none");
    expect(r.chosen).toBe("x");
    expect(r.counts).toEqual([
      { target: "x", votes: 2 },
      { target: "y", votes: 1 },
      { target: "z", votes: 1 },
      { target: "w", votes: 1 },
    ]);
  });

  it("chooses nobody on a tie under the 'none' rule", () => {
    const r = tallyPlurality(ballots(["a", "x"], ["b", "y"], ["c", "x"], ["d", "y"]), "none");
    expect(r.chosen).toBeNull();
    expect(r.leaders).toEqual(["x", "y"]);
    expect(r.tieBreak).toBe(false);
  });

  it("draws among the tied under the 'random' rule, reproducibly", () => {
    const tied = ballots(["a", "x"], ["b", "y"]);
    const drawn = new Set<string | null>();
    for (let i = 0; i < 100; i++) {
      const r = tallyPlurality(tied, "random", createRng(`t${i}`));
      expect(r.tieBreak).toBe(true);
      expect(tallyPlurality(tied, "random", createRng(`t${i}`)).chosen).toBe(r.chosen);
      drawn.add(r.chosen);
    }
    expect(drawn).toEqual(new Set(["x", "y"]));
  });

  it("handles no ballots, and needs an RNG to draw", () => {
    expect(tallyPlurality([], "none").chosen).toBeNull();
    expect(() => tallyPlurality(ballots(["a", "x"], ["b", "y"]), "random")).toThrow();
  });
});
