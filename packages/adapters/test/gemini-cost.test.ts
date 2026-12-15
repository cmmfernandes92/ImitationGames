import { describe, expect, it } from "vitest";
import { geminiCost, geminiUsage } from "../src/gemini-provider.ts";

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

// Gemini 4 cache writes become paid on 12 Jan 2027 (1.25x input). Gemini reports no write count,
// so writes are estimated as the prompt tokens not read from the cache, once a prompt can be cached.

const BEFORE = new Date("2027-01-11T23:59:00Z");
const AFTER = new Date("2027-01-12T00:00:00Z");
const meta = { promptTokenCount: 10_000, cachedContentTokenCount: 6_000, candidatesTokenCount: 200, thoughtsTokenCount: 50 };

describe("Gemini cache writes", () => {
  it("counts no writes before 12 January 2027", () => {
    expect(geminiUsage("gemini-4-carbon", meta, BEFORE)).toEqual({ input: 4_000, output: 250, cacheRead: 6_000, cacheWrite: 0, thinking: 50 });
  });

  it("counts the uncached prompt as written on Gemini 4 from 12 January 2027", () => {
    expect(geminiUsage("gemini-4-carbon", meta, AFTER)).toEqual({ input: 0, output: 250, cacheRead: 6_000, cacheWrite: 4_000, thinking: 50 });
  });

  it("counts no writes for a prompt too short to cache", () => {
    expect(geminiUsage("gemini-4-hydrogen", { promptTokenCount: 4_095 }, AFTER).cacheWrite).toBe(0);
    expect(geminiUsage("gemini-4-hydrogen", { promptTokenCount: 4_096 }, AFTER).cacheWrite).toBe(4_096);
  });

  it("leaves Gemini 3.x writes free and uncounted", () => {
    expect(geminiUsage("gemini-3.8-flash", meta, AFTER).cacheWrite).toBe(0);
  });

  it("prices writes at 1.25x input", () => {
    const usage = geminiUsage("gemini-4-carbon", meta, AFTER);
    // Carbon from 1 Dec 2026: $4 in, $20 out per million.
    const expected = (4_000 * 4 * 1.25 + 6_000 * 4 * 0.05 + 250 * 20) / 1_000_000;
    expect(geminiCost("gemini-4-carbon", usage, AFTER)).toBeCloseTo(expected, 12);
  });

  it("keeps Carbon's December price and 3.8 Flash's January price", () => {
    expect(geminiCost("gemini-4-carbon", usage(1_000_000, 0), AFTER)).toBeCloseTo(4, 10);
    expect(geminiCost("gemini-3.8-flash", usage(1_000_000, 0), new Date("2027-01-01T00:00:00Z"))).toBeCloseTo(1.5, 10);
  });
});
