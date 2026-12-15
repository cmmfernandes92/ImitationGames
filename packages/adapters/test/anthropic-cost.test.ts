import { describe, expect, it } from "vitest";
import { anthropicCost } from "../src/anthropic-provider.ts";

const usage = (input: number, output: number, cacheRead = 0, cacheWrite = 0) => ({ input, output, cacheRead, cacheWrite });

describe("anthropicCost", () => {
  it("prices haiku below 100k prompt tokens", () => {
    expect(anthropicCost("claude-haiku-5-5", usage(90_000, 1_000_000))).toBeCloseTo((90_000 * 0.1 + 1_000_000 * 0.5) / 1e6, 10);
    // cache read 0.1x input, cache write 1.25x input
    expect(anthropicCost("claude-haiku-5-5", usage(0, 0, 50_000, 0))).toBeCloseTo((50_000 * 0.1 * 0.1) / 1e6, 12);
    expect(anthropicCost("claude-haiku-5-5", usage(0, 0, 0, 50_000))).toBeCloseTo((50_000 * 0.1 * 1.25) / 1e6, 12);
  });

  it("switches haiku to long rates strictly above 100k of input + cache reads + cache writes", () => {
    const at = anthropicCost("claude-haiku-5-5", usage(100_000, 1_000));
    expect(at).toBeCloseTo((100_000 * 0.1 + 1_000 * 0.5) / 1e6, 12);
    const over = anthropicCost("claude-haiku-5-5", usage(60_000, 1_000, 30_000, 10_001));
    const expected = (60_000 * 0.5 + 30_000 * 0.5 * 0.1 + 10_001 * 0.5 * 1.25 + 1_000 * 2.5) / 1e6;
    expect(over).toBeCloseTo(expected, 12);
  });

  it("uses a 0.05 cache read factor for sonnet", () => {
    expect(anthropicCost("claude-sonnet-5-5", usage(0, 0, 1_000_000))).toBeCloseTo(2 * 0.05, 10);
    expect(anthropicCost("claude-sonnet-5-5", usage(1_000_000, 1_000_000))).toBeCloseTo(12, 10);
  });

  it("prices 1-hour cache writes at 2x input and the rest at 1.25x", () => {
    expect(anthropicCost("claude-opus-5-5", usage(0, 0, 0, 30_000), 20_000)).toBeCloseTo((20_000 * 4 * 2 + 10_000 * 4 * 1.25) / 1e6, 12);
  });

  it("returns NaN for an unknown model", () => {
    expect(anthropicCost("gpt-whatever", usage(1, 1))).toBeNaN();
  });
});
