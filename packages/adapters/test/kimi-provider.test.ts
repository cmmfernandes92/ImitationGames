import { ModelCallError, type ModelRequest, type ModelUsage } from "@ig/core/ports";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createKimiProvider, kimiCost } from "../src/kimi-provider.ts";

// The Kimi adapter: prices, the retry after running out of room (thinking can't be switched off on
// K3, so the retry is at low), the content filter as a refusal, and an empty balance as fatal even
// though Kimi sends it as a 429. No network: fetch is replaced.

const request = (model = "kimi-k3.1-pro"): ModelRequest => ({
  model,
  system: [{ text: "rules" }],
  user: [{ text: "the log, then the request" }],
  output: { name: "answer", schema: { type: "object" } },
  maxOutputTokens: 1000,
});

const usage = (input: number, output: number, cacheRead = 0, cacheWrite = 0): ModelUsage => ({ input, output, cacheRead, cacheWrite });

function fakeFetch(...replies: { status?: number; body: unknown }[]) {
  const bodies: Record<string, unknown>[] = [];
  const fn = vi.fn(async (_url: string, init: { body: string }) => {
    bodies.push(JSON.parse(init.body));
    const reply = replies[Math.min(bodies.length, replies.length) - 1]!;
    return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
  });
  vi.stubGlobal("fetch", fn);
  return { bodies, fn };
}
afterEach(() => vi.unstubAllGlobals());

const answer = (text: string, extra: Record<string, unknown> = {}) => ({
  status: "completed",
  model: "kimi-k3.1-pro",
  output: [
    { type: "reasoning", summary: [{ type: "summary_text", text: "Weighing the two claims" }] },
    { type: "message", content: [{ type: "output_text", text }] },
  ],
  usage: { input_tokens: 1000, input_tokens_details: { cached_tokens: 600, cache_write_tokens: 100 }, output_tokens: 200, output_tokens_details: { reasoning_tokens: 150 } },
  ...extra,
});

describe("kimiCost", () => {
  it("prices K3.1 Pro: input, cache hits, cache writes and output", () => {
    expect(kimiCost("kimi-k3.1-pro", usage(1_000_000, 1_000_000, 1_000_000, 1_000_000))).toBeCloseTo(2 + 10 + 0.2 + 2, 10);
  });
  it("has no price for a model it doesn't know", () => {
    expect(kimiCost("kimi-k2.6", usage(1, 1))).toBeNaN();
  });
});

describe("Kimi adapter", () => {
  it("sends the schema and effort, and splits cached and written input out of the total", async () => {
    const { bodies } = fakeFetch({ body: answer('{"vote":{"target":"a"}}') });
    const reply = await createKimiProvider({ apiKey: "k" }).complete({ ...request(), effort: "low" });
    const body = bodies[0] as { reasoning: { effort: string }; text: { format: { type: string; name: string } }; instructions: string; temperature?: number };
    expect(body.reasoning.effort).toBe("low");
    expect(body.text.format).toMatchObject({ type: "json_schema", name: "answer" });
    expect(body.instructions).toBe("rules");
    expect(body.temperature).toBeUndefined();
    expect(reply.stopReason).toBe("end_turn");
    expect(reply.text).toBe('{"vote":{"target":"a"}}');
    expect(reply.thinkingSummary).toBe("Weighing the two claims");
    expect(reply.usage).toMatchObject({ input: 300, cacheRead: 600, cacheWrite: 100, output: 200, thinking: 150 });
    expect(reply.costUsd).toBeCloseTo((300 * 2 + 600 * 0.2 + 100 * 2 + 200 * 10) / 1_000_000, 12);
  });

  it("asks for the 1-hour cache and prices its writes at double, only for a long cache lifetime", async () => {
    const { bodies } = fakeFetch({ body: answer("{}") });
    const long = await createKimiProvider({ apiKey: "k" }).complete({ ...request(), cacheLifetime: "long" });
    await createKimiProvider({ apiKey: "k" }).complete(request());
    expect(bodies[0]).toMatchObject({ prompt_cache_options: { mode: "implicit", ttl: "1h" } });
    expect(bodies[1]).not.toHaveProperty("prompt_cache_options");
    expect(long.costUsd).toBeCloseTo((300 * 2 + 600 * 0.2 + 100 * 4 + 200 * 10) / 1_000_000, 12);
  });

  it("maps xhigh to max and leaves effort out when none is asked", async () => {
    const { bodies } = fakeFetch({ body: answer("{}") });
    await createKimiProvider({ apiKey: "k" }).complete({ ...request(), effort: "xhigh" });
    await createKimiProvider({ apiKey: "k" }).complete(request());
    expect((bodies[0] as { reasoning: { effort: string } }).reasoning.effort).toBe("max");
    expect(bodies[1]).not.toHaveProperty("reasoning");
  });

  it("retries once at low effort after running out of room, with the tail of where it had got to", async () => {
    const { bodies } = fakeFetch(
      { body: { status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output: [{ type: "reasoning", summary: [{ type: "summary_text", text: "Comparing the two claims" }] }], usage: { input_tokens: 100, output_tokens: 1000 } } },
      { body: answer('{"vote":{"target":"a"}}') },
    );
    const reply = await createKimiProvider({ apiKey: "k" }).complete({ ...request(), effort: "max" });
    expect(reply.stopReason).toBe("end_turn");
    expect(bodies).toHaveLength(2);
    const retry = bodies[1] as { reasoning: { effort: string }; input: string };
    expect(retry.reasoning.effort).toBe("low");
    expect(retry.input).toContain("You ran out of room before giving your answer.");
    expect(retry.input).toContain("Comparing the two claims");
    expect(retry.input).not.toMatch(/reasoning|thinking/i);
    expect(reply.usage.output).toBe(1200);
  });

  it("reports the content filter as a refusal, not an error", async () => {
    fakeFetch({ status: 400, body: { error: { type: "content_filter", message: "The request was rejected because it was considered high risk" } } });
    const reply = await createKimiProvider({ apiKey: "k" }).complete(request());
    expect(reply.stopReason).toBe("refusal");
    expect(reply.text).toBe("");
  });

  it("fails at once on an empty balance, though Kimi sends it as a 429", async () => {
    const { fn } = fakeFetch({ status: 429, body: { error: { type: "exceeded_current_quota_error", message: "Account balance is insufficient" } } });
    const error = await createKimiProvider({ apiKey: "secret-key" }).complete(request()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ModelCallError);
    expect((error as ModelCallError).fatal).toBe(true);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("waits out a rate limit and tries again", async () => {
    vi.useFakeTimers();
    const { fn } = fakeFetch({ status: 429, body: { error: { type: "rate_limit_reached_error", message: "slow down" } } }, { body: answer("{}") });
    const pending = createKimiProvider({ apiKey: "k" }).complete(request());
    await vi.runAllTimersAsync();
    expect((await pending).stopReason).toBe("end_turn");
    expect(fn).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("refuses a model it has no price for, before any call", async () => {
    const { fn } = fakeFetch({ body: answer("{}") });
    const error = await createKimiProvider({ apiKey: "k" }).complete(request("kimi-k2.6")).catch((e: unknown) => e);
    expect((error as ModelCallError).fatal).toBe(true);
    expect(fn).not.toHaveBeenCalled();
  });
});
