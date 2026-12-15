import { ModelCallError, type ModelRequest } from "@ig/core/ports";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDeepSeekProvider } from "../src/deepseek-provider.ts";
import { createGeminiProvider } from "../src/gemini-provider.ts";
import { createOpenAIProvider } from "../src/openai-provider.ts";

// The Gemini, OpenAI and DeepSeek adapters retry once after running out of room, with a plain
// request to fill in the form; their thinking goes to telemetry only (ADR 23); every HTTP attempt
// has a time limit. No network: fetch is replaced.

const request = (model: string): ModelRequest => ({
  model,
  system: [{ text: "rules" }],
  user: [{ text: "the log, then the request" }],
  output: { name: "answer", schema: { type: "object" } },
  maxOutputTokens: 1000,
});

function fakeFetch(...replies: unknown[]) {
  const bodies: Record<string, unknown>[] = [];
  const fn = vi.fn(async (_url: string, init: { body: string }) => {
    bodies.push(JSON.parse(init.body));
    return new Response(JSON.stringify(replies[bodies.length - 1]), { status: 200 });
  });
  vi.stubGlobal("fetch", fn);
  return bodies;
}
afterEach(() => vi.unstubAllGlobals());

const RAN_OUT = "You ran out of room before giving your answer.";

describe("Gemini adapter", () => {
  const thought = (text: string) => ({ text, thought: true });
  it("retries once at low thinking after running out of room, with the tail of where it had got to", async () => {
    const bodies = fakeFetch(
      { candidates: [{ content: { parts: [thought("weighing it up")] }, finishReason: "MAX_TOKENS" }], usageMetadata: { promptTokenCount: 100, thoughtsTokenCount: 990, candidatesTokenCount: 0 } },
      { candidates: [{ content: { parts: [{ text: '{"vote":{"target":"a"}}' }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 120, thoughtsTokenCount: 10, candidatesTokenCount: 8 } },
    );
    const reply = await createGeminiProvider({ apiKey: "k" }).complete(request("gemini-4-hydrogen"));
    expect(reply.stopReason).toBe("end_turn");
    expect(reply.text).toBe('{"vote":{"target":"a"}}');
    expect(bodies).toHaveLength(2);
    const retry = bodies[1] as { contents: { parts: { text: string }[] }[]; generationConfig: { thinkingConfig: { thinkingLevel: string } } };
    expect(retry.generationConfig.thinkingConfig.thinkingLevel).toBe("low");
    expect(retry.contents[0]!.parts[0]!.text).toContain(RAN_OUT);
    expect(retry.contents[0]!.parts[0]!.text).toContain("weighing it up");
    expect(retry.contents[0]!.parts[0]!.text).not.toMatch(/reasoning|thinking/i);
    expect(reply.usage.input).toBe(220);
    expect(reply.thinkingSummary).toContain("weighing it up");
  });

  it("reports Gemini's safety stops as refusals", async () => {
    fakeFetch({ candidates: [{ content: { parts: [] }, finishReason: "SAFETY" }], usageMetadata: {} });
    expect((await createGeminiProvider({ apiKey: "k" }).complete(request("gemini-4-hydrogen"))).stopReason).toBe("refusal");
  });
});

describe("DeepSeek adapter", () => {
  it("retries once with thinking switched off after running out of room", async () => {
    const bodies = fakeFetch(
      { status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output: [{ type: "reasoning", content: [{ type: "reasoning_text", text: "Need decide vote." }] }], usage: { input_tokens: 100, output_tokens: 1000 } },
      { status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: '{"vote":{"target":"a"}}' }] }], usage: { input_tokens: 130, output_tokens: 9 } },
    );
    const reply = await createDeepSeekProvider({ apiKey: "k" }).complete({ ...request("deepseek-v4-pro"), effort: "high" });
    expect(reply.stopReason).toBe("end_turn");
    expect(reply.text).toBe('{"vote":{"target":"a"}}');
    expect((bodies[0] as { reasoning: { effort: string } }).reasoning.effort).toBe("high");
    expect((bodies[1] as { reasoning: { effort: string } }).reasoning.effort).toBe("none");
    expect((bodies[1] as { input: string }).input).toContain(RAN_OUT);
    expect((bodies[1] as { input: string }).input).toContain("Need decide vote.");
  });

  it("doesn't retry an answer that finished", async () => {
    const bodies = fakeFetch({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "{}" }] }], usage: { input_tokens: 1, output_tokens: 1 } });
    await createDeepSeekProvider({ apiKey: "k" }).complete(request("deepseek-flash"));
    expect(bodies).toHaveLength(1);
  });

  it("keeps the billed first attempt's cost on the error when the retry fails", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      calls++;
      if (calls === 1) {
        const ranOut = { status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output: [], usage: { input_tokens: 1000, output_tokens: 8000 } };
        return new Response(JSON.stringify(ranOut), { status: 200 });
      }
      return new Response(JSON.stringify({ error: { message: "bad request" } }), { status: 400 });
    }));
    const failed = await createDeepSeekProvider({ apiKey: "k" }).complete(request("deepseek-v4-pro")).catch((e: unknown) => e);
    expect(failed).toBeInstanceOf(ModelCallError);
    const spent = (failed as ModelCallError).spent;
    expect(spent?.usage.output).toBe(8000);
    expect(spent?.costUsd).toBeGreaterThan(0);
  });
});

describe("OpenAI adapter", () => {
  it("retries once at low effort after running out of room", async () => {
    const bodies = fakeFetch(
      { status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output: [{ type: "reasoning", summary: [{ type: "summary_text", text: "Comparing the two claims" }] }], usage: { input_tokens: 100, output_tokens: 1000 } },
      { status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: '{"vote":{"target":"a"}}' }] }], usage: { input_tokens: 130, output_tokens: 9 } },
    );
    const reply = await createOpenAIProvider({ apiKey: "k" }).complete(request("gpt-6.2-sol"));
    expect(reply.stopReason).toBe("end_turn");
    expect((bodies[1] as { reasoning: { effort: string } }).reasoning.effort).toBe("low");
    const retryUser = (bodies[1] as { input: { role: string; content: { text?: string }[] }[] }).input[1]!;
    expect(retryUser.role).toBe("user");
    expect(retryUser.content.map((p) => p.text ?? "").join("")).toContain(RAN_OUT);
  });
});

describe("time limit", () => {
  it("gives up on an attempt that takes too long, without retrying it", async () => {
    const fn = vi.fn(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason))),
    );
    vi.stubGlobal("fetch", fn);
    const error = await createDeepSeekProvider({ apiKey: "k", timeoutMs: 30 }).complete(request("deepseek-flash")).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ModelCallError);
    expect((error as ModelCallError).fatal).toBe(false);
    expect((error as Error).message).toMatch(/no answer within/);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
