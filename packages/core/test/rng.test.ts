import { describe, expect, it } from "vitest";
import { createRng } from "../src/domain/index.ts";

const sample = (seed: string, n = 20) => {
  const rng = createRng(seed);
  return Array.from({ length: n }, () => rng.next());
};

describe("seeded RNG", () => {
  it("gives the same sequence for the same seed", () => {
    expect(sample("42")).toEqual(sample("42"));
  });

  it("gives different sequences for different seeds", () => {
    expect(sample("42")).not.toEqual(sample("43"));
  });

  it("stays in [0, 1) and int() stays in range", () => {
    const rng = createRng("range");
    for (let i = 0; i < 10_000; i++) {
      const x = rng.next();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
      const n = rng.int(8);
      expect(Number.isInteger(n) && n >= 0 && n < 8).toBe(true);
    }
  });

  it("forks are independent of how much the parent was used", () => {
    const a = createRng("parent");
    const b = createRng("parent");
    b.next();
    b.next();
    expect(a.fork("child").next()).toBe(b.fork("child").next());
    expect(a.fork("child").next()).not.toBe(a.fork("other").next());
  });

  it("shuffle returns a permutation and leaves the input alone", () => {
    const input = ["a", "b", "c", "d", "e", "f"];
    const copy = [...input];
    const out = createRng("shuffle").shuffle(input);
    expect(input).toEqual(copy);
    expect([...out].sort()).toEqual([...input].sort());
  });

  it("covers every option over many shuffles (no fixed position bias)", () => {
    const rng = createRng("bias");
    const firsts = new Map<string, number>();
    for (let i = 0; i < 4000; i++) {
      const first = rng.shuffle(["a", "b", "c", "d"])[0] as string;
      firsts.set(first, (firsts.get(first) ?? 0) + 1);
    }
    for (const option of ["a", "b", "c", "d"]) expect(firsts.get(option)).toBeGreaterThan(800);
  });

  it("refuses impossible requests", () => {
    const rng = createRng("x");
    expect(() => rng.pick([])).toThrow();
    expect(() => rng.int(0)).toThrow();
    expect(() => rng.int(1.5)).toThrow();
  });
});
