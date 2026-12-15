import { ModelCallError, type ToolDefinition, type ToolSessionStart } from "@ig/core/ports";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createOpenAIProvider, openaiCost } from "../src/openai-provider.ts";

// The OpenAI tool session (ADR 26), on the Responses API with store: false: tools on the wire, every
// output item sent back exactly as returned (ids and encrypted reasoning included), results as
// function_call_output items, the shared stop reasons, no retry after running out of room, and
// ADR 25's retries. No network: fetch is replaced.

const TOOLS: ToolDefinition[] = [
  { name: "view", description: "Show a notebook file.", parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] } },
  { name: "finish", description: "End this session.", parameters: { type: "object", properties: {} } },
];

const start = (extra: Partial<ToolSessionStart> = {}): ToolSessionStart => ({
  model: "gpt-6.2-sol",
  system: "You are reflecting on an episode.",
  firstMessage: "Read the record, then update your notebook.",
  tools: TOOLS,
  maxOutputTokens: 16_000,
  ...extra,
});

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
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const REASONING = { id: "rs_1", type: "reasoning", encrypted_content: "gAAAAB-opaque", summary: [{ type: "summary_text", text: "Start with the notebook." }] };
const CALL = { id: "fc_1", type: "function_call", status: "completed", call_id: "call_1", name: "view", arguments: '{"path":"/memories"}' };
const reply = (output: unknown[], extra: Record<string, unknown> = {}) => ({
  model: "gpt-6.2-sol-2026-11-20",
  status: "completed",
  output,
  usage: { input_tokens: 100, output_tokens: 20 },
  ...extra,
});
const callsView = reply([REASONING, CALL]);
const done = reply([{ id: "msg_1", type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: "All done.", annotations: [] }] }]);

const userText = (text: string) => ({ type: "message", role: "user", content: [{ type: "input_text", text }] });

describe("OpenAI tool session", () => {
  it("sends the tools, the instructions, reasoning summaries and encrypted reasoning under store: false", async () => {
    const { bodies } = fakeFetch({ body: callsView });
    await createOpenAIProvider({ apiKey: "k" }).startToolSession(start({ effort: "high" })).next();
    expect(bodies[0]).toEqual({
      model: "gpt-6.2-sol",
      instructions: "You are reflecting on an episode.",
      input: [userText("Read the record, then update your notebook.")],
      tools: [
        { type: "function", name: "view", description: "Show a notebook file.", parameters: TOOLS[0]!.parameters },
        { type: "function", name: "finish", description: "End this session.", parameters: TOOLS[1]!.parameters },
      ],
      max_output_tokens: 16_000,
      reasoning: { summary: "auto", effort: "high" },
      store: false,
      include: ["reasoning.encrypted_content"],
    });
  });

  it("returns the calls with parsed arguments, the thinking apart, and tool_use as the stop reason", async () => {
    fakeFetch({ body: callsView });
    const turn = await createOpenAIProvider({ apiKey: "k" }).startToolSession(start()).next();
    expect(turn.calls).toEqual([{ id: "call_1", name: "view", args: { path: "/memories" } }]);
    expect(turn.text).toBe("");
    expect(turn.thinkingSummary).toBe("Start with the notebook.");
    expect(turn.stopReason).toBe("tool_use");
    expect(turn.model).toBe("gpt-6.2-sol-2026-11-20");
  });

  it("sends every output item back exactly as returned, then the results", async () => {
    const { bodies } = fakeFetch({ body: callsView }, { body: done });
    const session = createOpenAIProvider({ apiKey: "k" }).startToolSession(start());
    await session.next();
    await session.next({ kind: "results", results: [{ callId: "call_1", output: "No files yet." }] });
    expect((bodies[1] as { input: unknown[] }).input).toEqual([
      userText("Read the record, then update your notebook."),
      REASONING,
      CALL,
      { type: "function_call_output", call_id: "call_1", output: "No files yet." },
    ]);
  });

  it("sends a message as a user message, and ends a turn without calls as end_turn", async () => {
    const { bodies } = fakeFetch({ body: done }, { body: done });
    const session = createOpenAIProvider({ apiKey: "k" }).startToolSession(start());
    await session.next();
    const turn = await session.next({ kind: "message", text: "Finish anyway?" });
    const input = (bodies[1] as { input: unknown[] }).input;
    expect(input).toHaveLength(3);
    expect(input[1]).toEqual(done.output[0]);
    expect(input[2]).toEqual(userText("Finish anyway?"));
    expect(turn.stopReason).toBe("end_turn");
    expect(turn.text).toBe("All done.");
    expect(turn.calls).toEqual([]);
  });

  it("returns a turn that ran out of room as max_tokens, without retrying it", async () => {
    const { fn } = fakeFetch({ body: reply([REASONING], { status: "incomplete", incomplete_details: { reason: "max_output_tokens" } }) });
    const turn = await createOpenAIProvider({ apiKey: "k" }).startToolSession(start()).next();
    expect(turn.stopReason).toBe("max_tokens");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("reports a refusal as refusal", async () => {
    fakeFetch({ body: reply([{ type: "message", role: "assistant", content: [{ type: "refusal", refusal: "I can't help with that." }] }]) });
    expect((await createOpenAIProvider({ apiKey: "k" }).startToolSession(start()).next()).stopReason).toBe("refusal");
  });

  it("keeps arguments that aren't JSON whole, so the call fails its check and telemetry shows them", async () => {
    fakeFetch({ body: reply([{ ...CALL, arguments: '{"path": "/mem' }]) });
    const turn = await createOpenAIProvider({ apiKey: "k" }).startToolSession(start()).next();
    expect(turn.calls[0]!.args).toEqual({ _raw: '{"path": "/mem' });
  });

  it("splits cached and written input out of the total, and prices the turn", async () => {
    fakeFetch({
      body: reply([CALL], {
        usage: { input_tokens: 1000, input_tokens_details: { cached_tokens: 600, cache_write_tokens: 100 }, output_tokens: 200, output_tokens_details: { reasoning_tokens: 150 } },
      }),
    });
    const turn = await createOpenAIProvider({ apiKey: "k" }).startToolSession(start()).next();
    expect(turn.usage).toEqual({ input: 300, cacheRead: 600, cacheWrite: 100, output: 200, thinking: 150 });
    expect(turn.costUsd).toBeCloseTo(openaiCost("gpt-6.2-sol", turn.usage), 12);
    expect(turn.costUsd).toBeGreaterThan(0);
  });

  it("fails at once on a bad request, and keeps nothing of the failed turn", async () => {
    const { bodies, fn } = fakeFetch({ status: 400, body: { error: { type: "invalid_request_error", message: "bad" } } }, { body: done });
    const session = createOpenAIProvider({ apiKey: "k" }).startToolSession(start());
    const error = await session.next().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ModelCallError);
    expect((error as ModelCallError).fatal).toBe(true);
    expect(fn).toHaveBeenCalledTimes(1);
    // The same turn can be sent again: it still holds only the first message.
    await session.next();
    expect((bodies[1] as { input: unknown[] }).input).toEqual([userText("Read the record, then update your notebook.")]);
  });

  it("waits out a server error and tries again", async () => {
    vi.useFakeTimers();
    const { fn } = fakeFetch({ status: 500, body: { error: { type: "server_error", message: "oops" } } }, { body: done });
    const pending = createOpenAIProvider({ apiKey: "k" }).startToolSession(start()).next();
    await vi.advanceTimersByTimeAsync(5_000);
    expect((await pending).stopReason).toBe("end_turn");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("refuses a model it has no price for, before any call", async () => {
    const { fn } = fakeFetch({ body: done });
    const error = await createOpenAIProvider({ apiKey: "k" }).startToolSession(start({ model: "gpt-unknown" })).next().catch((e: unknown) => e);
    expect((error as ModelCallError).fatal).toBe(true);
    expect(fn).not.toHaveBeenCalled();
  });
});
