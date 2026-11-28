import { describe, expect, it } from "vitest";
import { geminiCost } from "../src/gemini-provider.ts";

const usage = (input: number, output: number, cacheRead = 0) => ({ input, output, cacheRead, cacheWrite: 0 });
const nov = new Date("2026-11-30T23:59:00Z");
const dec = new Date("2026-12-01T00:00:00Z");

describe("geminiCost", () => {
  it("prices carbon at the November rate, then double from 1 December", () => {
    expect(geminiCost("gemini-4-carbon", usage(1_000_000, 1_000_000), nov)).toBeCloseTo(12, 10);
    expect(geminiCost("gemini-4-carbon", usage(1_000_000, 1_000_000), dec)).toBeCloseTo(24, 10);
  });
  it("prices implicit-cache hits at 5% of input", () => {
    expect(geminiCost("gemini-4-carbon", usage(0, 0, 1_000_000), nov)).toBeCloseTo(0.1, 10);
    expect(geminiCost("gemini-4-hydrogen", usage(0, 0, 1_000_000), dec)).toBeCloseTo(0.075, 10);
  });
  it("returns NaN for an unpriced model", () => {
    expect(geminiCost("gemini-whatever", usage(1, 1))).toBeNaN();
  });
});
