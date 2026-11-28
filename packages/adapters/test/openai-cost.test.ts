import { describe, expect, it } from "vitest";
import { openaiCost } from "../src/openai-provider.ts";

const usage = (input: number, output: number, cacheRead = 0, cacheWrite = 0) => ({ input, output, cacheRead, cacheWrite });

describe("openaiCost", () => {
  it("prices terra and luna, with cache hits at their own discount", () => {
    expect(openaiCost("gpt-6.1-terra", usage(1_000_000, 1_000_000))).toBeCloseTo(6, 10);
    expect(openaiCost("gpt-6.1-terra", usage(0, 0, 1_000_000))).toBeCloseTo(0.05, 10);
    expect(openaiCost("gpt-6-luna", usage(1_000_000, 1_000_000))).toBeCloseTo(0.6, 10);
    expect(openaiCost("gpt-6-luna", usage(0, 0, 1_000_000))).toBeCloseTo(0.01, 10);
  });
  it("prices cache writes at 1.25x input", () => {
    expect(openaiCost("gpt-6.1-terra", usage(0, 0, 0, 1_000_000))).toBeCloseTo(1.25, 10);
  });
  it("returns NaN for an unpriced model", () => {
    expect(openaiCost("gpt-whatever", usage(1, 1))).toBeNaN();
  });
});
