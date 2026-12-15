import { ModelCallError, type ToolDefinition, type ToolSessionStart } from "@ig/core/ports";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createGeminiProvider, geminiCost } from "../src/gemini-provider.ts";

// The Gemini tool session (ADR 26), on generateContent with function declarations: tools on the
// wire, the model's turn sent back whole (thought signatures included), results as functionResponse
// parts named after the calls they answer (Gemini gives no call ids), the shared stop reasons, no
// retry after running out of room, and ADR 25's retries. No network: fetch is replaced.

const TOOLS: ToolDefinition[] = [
  { name: "view", description: "Show a notebook file.", parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] } },
  { name: "read_match", description: "Read an episode's record.", parameters: { type: "object", properties: { match_id: { type: "string" } }, required: ["match_id"] } },
];

const start = (extra: Partial<ToolSessionStart> = {}): ToolSessionStart => ({
  model: "gemini-4-carbon",
  system: "You are reflecting on an episode.",
  firstMessage: "Read the record, then update your notebook.",
  tools: TOOLS,
  maxOutputTokens: 16_000,
  ...extra,
});

function fakeFetch(...replies: { status?: number; body: unknown }[]) {
  const bodies: Record<string, unknown>[] = [];
  const urls: string[] = [];
  const fn = vi.fn(async (url: string, init: { body: string }) => {
    urls.push(url);
    bodies.push(JSON.parse(init.body));
    const reply = replies[Math.min(bodies.length, replies.length) - 1]!;
    return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
  });
  vi.stubGlobal("fetch", fn);
  return { bodies, urls, fn };
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const reply = (parts: unknown[], finishReason = "STOP", usageMetadata: Record<string, unknown> = { promptTokenCount: 100, candidatesTokenCount: 20 }) => ({
  candidates: [{ content: { role: "model", parts }, finishReason }],
  usageMetadata,
  modelVersion: "gemini-4-carbon-1120",
});
const MODEL_PARTS = [
  { text: "Notebook first, then the record.", thought: true },
  { functionCall: { name: "view", args: { path: "/memories" } }, thoughtSignature: "c2lnLTE=" },
  { functionCall: { name: "read_match", args: { match_id: "m1" } } },
];
const callsTwo = reply(MODEL_PARTS);
const done = reply([{ text: "All done." }]);

interface SentBody {
  systemInstruction: unknown;
  contents: { role: string; parts: Record<string, unknown>[] }[];
  tools: unknown;
  generationConfig: Record<string, unknown>;
}

describe("Gemini tool session", () => {
  it("sends the function declarations, the system instruction and the thinking level", async () => {
    const { bodies, urls } = fakeFetch({ body: callsTwo });
    await createGeminiProvider({ apiKey: "k" }).startToolSession(start({ effort: "xhigh" })).next();
    expect(urls[0]).toMatch(/models\/gemini-4-carbon:generateContent$/);
    expect(bodies[0]).toEqual({
      systemInstruction: { parts: [{ text: "You are reflecting on an episode." }] },
      contents: [{ role: "user", parts: [{ text: "Read the record, then update your notebook." }] }],
      tools: [
        {
          functionDeclarations: [
            { name: "view", description: "Show a notebook file.", parametersJsonSchema: TOOLS[0]!.parameters },
            { name: "read_match", description: "Read an episode's record.", parametersJsonSchema: TOOLS[1]!.parameters },
          ],
        },
      ],
      generationConfig: { maxOutputTokens: 16_000, thinkingConfig: { includeThoughts: true, thinkingLevel: "high" } },
    });
  });

  it("gives the calls ids of its own, keeps the thinking apart, and stops with tool_use", async () => {
    fakeFetch({ body: callsTwo });
    const turn = await createGeminiProvider({ apiKey: "k" }).startToolSession(start()).next();
    expect(turn.calls).toEqual([
      { id: "gemini-1-0", name: "view", args: { path: "/memories" } },
      { id: "gemini-1-1", name: "read_match", args: { match_id: "m1" } },
    ]);
    expect(turn.text).toBe("");
    expect(turn.thinkingSummary).toBe("Notebook first, then the record.");
    expect(turn.stopReason).toBe("tool_use");
    expect(turn.model).toBe("gemini-4-carbon-1120");
  });

  it("sends the model's turn back whole, then the results named after their calls", async () => {
    const { bodies } = fakeFetch({ body: callsTwo }, { body: done });
    const session = createGeminiProvider({ apiKey: "k" }).startToolSession(start());
    const first = await session.next();
    await session.next({
      kind: "results",
      results: [
        { callId: first.calls[0]!.id, output: "No files yet." },
        { callId: first.calls[1]!.id, output: "Round 0: ..." },
      ],
    });
    const contents = (bodies[1] as unknown as SentBody).contents;
    expect(contents).toHaveLength(3);
    expect(contents[1]).toEqual({ role: "model", parts: MODEL_PARTS });
    expect(contents[2]).toEqual({
      role: "user",
      parts: [
        { functionResponse: { name: "view", response: { result: "No files yet." } } },
        { functionResponse: { name: "read_match", response: { result: "Round 0: ..." } } },
      ],
    });
  });

  it("uses Gemini's own call id if it sends one, and echoes it with the result", async () => {
    const { bodies } = fakeFetch({ body: reply([{ functionCall: { id: "abc", name: "view", args: { path: "/memories" } } }]) }, { body: done });
    const session = createGeminiProvider({ apiKey: "k" }).startToolSession(start());
    const first = await session.next();
    expect(first.calls[0]!.id).toBe("abc");
    await session.next({ kind: "results", results: [{ callId: "abc", output: "ok" }] });
    expect((bodies[1] as unknown as SentBody).contents[2]!.parts[0]).toEqual({ functionResponse: { id: "abc", name: "view", response: { result: "ok" } } });
  });

  it("refuses results for a call the last turn didn't make", async () => {
    fakeFetch({ body: callsTwo });
    const session = createGeminiProvider({ apiKey: "k" }).startToolSession(start());
    await session.next();
    await expect(session.next({ kind: "results", results: [{ callId: "gemini-9-0", output: "?" }] })).rejects.toThrow(/no call gemini-9-0/);
  });

  it("sends a message as a user turn, and ends a turn without calls as end_turn", async () => {
    const { bodies } = fakeFetch({ body: done }, { body: done });
    const session = createGeminiProvider({ apiKey: "k" }).startToolSession(start());
    await session.next();
    const turn = await session.next({ kind: "message", text: "Finish anyway?" });
    const contents = (bodies[1] as unknown as SentBody).contents;
    expect(contents[1]).toEqual({ role: "model", parts: [{ text: "All done." }] });
    expect(contents[2]).toEqual({ role: "user", parts: [{ text: "Finish anyway?" }] });
    expect(turn.stopReason).toBe("end_turn");
    expect(turn.text).toBe("All done.");
  });

  it("returns a turn that ran out of room as max_tokens, without retrying it", async () => {
    const { fn } = fakeFetch({ body: reply([{ text: "thinking on", thought: true }], "MAX_TOKENS") });
    const turn = await createGeminiProvider({ apiKey: "k" }).startToolSession(start()).next();
    expect(turn.stopReason).toBe("max_tokens");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("reports a safety stop as refusal, and a malformed call with Gemini's prefix", async () => {
    fakeFetch({ body: reply([], "SAFETY") }, { body: reply([], "MALFORMED_FUNCTION_CALL") });
    const provider = createGeminiProvider({ apiKey: "k" });
    expect((await provider.startToolSession(start()).next()).stopReason).toBe("refusal");
    expect((await provider.startToolSession(start()).next()).stopReason).toBe("gemini:malformed_function_call");
  });

  it("reports usage as complete() does and prices it", async () => {
    fakeFetch({ body: reply([{ text: "ok" }], "STOP", { promptTokenCount: 1000, cachedContentTokenCount: 400, candidatesTokenCount: 50, thoughtsTokenCount: 100 }) });
    const turn = await createGeminiProvider({ apiKey: "k" }).startToolSession(start()).next();
    expect(turn.usage).toEqual({ input: 600, output: 150, cacheRead: 400, cacheWrite: 0, thinking: 100 });
    expect(turn.costUsd).toBeCloseTo(geminiCost("gemini-4-carbon", turn.usage), 12);
    expect(turn.costUsd).toBeGreaterThan(0);
  });

  it("fails at once on a forbidden key", async () => {
    const { fn } = fakeFetch({ status: 403, body: { error: { code: 403, status: "PERMISSION_DENIED", message: "no" } } });
    const error = await createGeminiProvider({ apiKey: "k" }).startToolSession(start()).next().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ModelCallError);
    expect((error as ModelCallError).fatal).toBe(true);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("waits out an unavailable API and tries again", async () => {
    vi.useFakeTimers();
    const { fn } = fakeFetch({ status: 503, body: { error: { code: 503, status: "UNAVAILABLE", message: "overloaded" } } }, { body: done });
    const pending = createGeminiProvider({ apiKey: "k" }).startToolSession(start()).next();
    await vi.advanceTimersByTimeAsync(5_000);
    expect((await pending).stopReason).toBe("end_turn");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("refuses a model it has no price for, before any call", async () => {
    const { fn } = fakeFetch({ body: done });
    const error = await createGeminiProvider({ apiKey: "k" }).startToolSession(start({ model: "gemini-unknown" })).next().catch((e: unknown) => e);
    expect((error as ModelCallError).fatal).toBe(true);
    expect(fn).not.toHaveBeenCalled();
  });
});
