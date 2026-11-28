import { describe, expect, it } from "vitest";
import { deepseekCost, isDeepSeekPeak } from "../src/deepseek-provider.ts";

const usage = (input: number, output: number, cacheRead = 0) => ({ input, output, cacheRead, cacheWrite: 0 });
const peak = new Date("2026-11-23T07:30:00Z"); // a Monday, 07:30 UTC
const offPeak = new Date("2026-11-23T12:00:00Z");

describe("deepseekCost", () => {
  it("knows peak hours: 01–04 and 06–10 UTC on weekdays only", () => {
    expect(isDeepSeekPeak(peak)).toBe(true);
    expect(isDeepSeekPeak(new Date("2026-11-23T01:00:00Z"))).toBe(true);
    expect(isDeepSeekPeak(new Date("2026-11-23T04:00:00Z"))).toBe(false);
    expect(isDeepSeekPeak(new Date("2026-11-23T10:00:00Z"))).toBe(false);
    expect(isDeepSeekPeak(new Date("2026-11-22T07:30:00Z"))).toBe(false); // Sunday
  });
  it("prices v4 pro at peak, and at half off-peak, with cache hits at their own price", () => {
    expect(deepseekCost("deepseek-v4-pro", usage(1_000_000, 1_000_000, 1_000_000), peak)).toBeCloseTo(1.32 + 3.96 + 0.044, 10);
    expect(deepseekCost("deepseek-v4-pro", usage(1_000_000, 1_000_000, 1_000_000), offPeak)).toBeCloseTo((1.32 + 3.96 + 0.044) / 2, 10);
    expect(deepseekCost("deepseek-flash", usage(1_000_000, 1_000_000), peak)).toBeCloseTo(1.5, 10);
  });
  it("returns NaN for an unpriced model", () => {
    expect(deepseekCost("deepseek-chat", usage(1, 1))).toBeNaN();
  });
});
