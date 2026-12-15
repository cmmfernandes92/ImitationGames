import { ModelCallError, type ToolDefinition, type ToolSessionStart } from "@ig/core/ports";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDeepSeekProvider } from "../src/deepseek-provider.ts";

// The DeepSeek tool session (ADR 26), on DeepSeek's Responses API: tools on the wire, output items
// sent back less their id and status, results as function_call_output items, the shared stop
// reasons, no retry after running out of room (complete() retries with thinking off; a session
// doesn't), and ADR 25's retries. No network: fetch is replaced.

const TOOLS: ToolDefinition[] = [
  { name: "view", description: "Show a notebook file.", parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] } },
  { name: "finish", description: "End this session.", parameters: { type: "object", properties: {} } },
];

const start = (extra: Partial<ToolSessionStart> = {}): ToolSessionStart => ({
  model: "deepseek-flash",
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

const REASONING = { id: "rs_1", type: "reasoning", status: "completed", summary: [], content: [{ type: "reasoning_text", text: "Need view notebook first." }] };
const CALL = { id: "fc_1", type: "function_call", status: "completed", call_id: "call_00_abc", name: "view", arguments: '{"path":"/memories"}' };
const reply = (output: unknown[], extra: Record<string, unknown> = {}) => ({
  model: "deepseek-v4.1-flash-1017",
  status: "completed",
  output,
  usage: { input_tokens: 100, output_tokens: 20 },
  ...extra,
});
const callsView = reply([REASONING, CALL]);
const done = reply([{ id: "msg_1", type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: "All done." }] }]);

const userText = (text: string) => ({ type: "message", role: "user", content: [{ type: "input_text", text }] });

describe("DeepSeek tool session", () => {
  it("sends the tools, the instructions and DeepSeek's effort, and nothing OpenAI-only", async () => {
    const { bodies } = fakeFetch({ body: callsView });
    await createDeepSeekProvider({ apiKey: "k" }).startToolSession(start({ effort: "medium" })).next();
    expect(bodies[0]).toEqual({
      model: "deepseek-flash",
      instructions: "You are reflecting on an episode.",
      input: [userText("Read the record, then update your notebook.")],
      tools: [
        { type: "function", name: "view", description: "Show a notebook file.", parameters: TOOLS[0]!.parameters },
        { type: "function", name: "finish", description: "End this session.", parameters: TOOLS[1]!.parameters },
      ],
      max_output_tokens: 16_000,
      reasoning: { effort: "high" },
    });
  });

  it("leaves effort out when none is asked", async () => {
    const { bodies } = fakeFetch({ body: done });
    await createDeepSeekProvider({ apiKey: "k" }).startToolSession(start()).next();
    expect(bodies[0]).not.toHaveProperty("reasoning");
  });

  it("returns the calls and the raw thinking apart, with tool_use as the stop reason", async () => {
    fakeFetch({ body: callsView });
    const turn = await createDeepSeekProvider({ apiKey: "k" }).startToolSession(start()).next();
    expect(turn.calls).toEqual([{ id: "call_00_abc", name: "view", args: { path: "/memories" } }]);
    expect(turn.text).toBe("");
    expect(turn.thinkingSummary).toBe("Need view notebook first.");
    expect(turn.stopReason).toBe("tool_use");
    expect(turn.model).toBe("deepseek-v4.1-flash-1017");
  });

  it("sends the output items back less their id and status, then the results", async () => {
    const { bodies } = fakeFetch({ body: callsView }, { body: done });
    const session = createDeepSeekProvider({ apiKey: "k" }).startToolSession(start());
    await session.next();
    await session.next({ kind: "results", results: [{ callId: "call_00_abc", output: "No files yet." }] });
    expect((bodies[1] as { input: unknown[] }).input).toEqual([
      userText("Read the record, then update your notebook."),
      { type: "reasoning", summary: [], content: [{ type: "reasoning_text", text: "Need view notebook first." }] },
      { type: "function_call", call_id: "call_00_abc", name: "view", arguments: '{"path":"/memories"}' },
      { type: "function_call_output", call_id: "call_00_abc", output: "No files yet." },
    ]);
  });

  it("sends a message as a user message, and ends a turn without calls as end_turn", async () => {
    const { bodies } = fakeFetch({ body: done }, { body: done });
    const session = createDeepSeekProvider({ apiKey: "k" }).startToolSession(start());
    await session.next();
    const turn = await session.next({ kind: "message", text: "Finish anyway?" });
    const input = (bodies[1] as { input: unknown[] }).input;
    expect(input[1]).toEqual({ type: "message", role: "assistant", content: [{ type: "output_text", text: "All done." }] });
    expect(input[2]).toEqual(userText("Finish anyway?"));
    expect(turn.stopReason).toBe("end_turn");
    expect(turn.text).toBe("All done.");
  });

  it("returns a turn that ran out of room as max_tokens, without the retry complete() makes", async () => {
    const { fn } = fakeFetch({ body: reply([REASONING], { status: "incomplete", incomplete_details: { reason: "max_output_tokens" } }) });
    const turn = await createDeepSeekProvider({ apiKey: "k" }).startToolSession(start({ model: "deepseek-v4-pro" })).next();
    expect(turn.stopReason).toBe("max_tokens");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("reports a refusal as refusal", async () => {
    fakeFetch({ body: reply([{ type: "message", role: "assistant", content: [{ type: "refusal", refusal: "No." }] }]) });
    expect((await createDeepSeekProvider({ apiKey: "k" }).startToolSession(start()).next()).stopReason).toBe("refusal");
  });

  it("splits cache hits out of the input, and prices the turn at peak or off-peak", async () => {
    // Monday 7 Dec 2026, 02:00 UTC: peak hours.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-07T02:00:00Z") });
    fakeFetch({
      body: reply([CALL], { usage: { input_tokens: 1000, input_tokens_details: { cached_tokens: 600 }, output_tokens: 200, output_tokens_details: { reasoning_tokens: 150 } } }),
    });
    const turn = await createDeepSeekProvider({ apiKey: "k" }).startToolSession(start()).next();
    expect(turn.usage).toEqual({ input: 400, cacheRead: 600, cacheWrite: 0, output: 200, thinking: 150 });
    expect(turn.costUsd).toBeCloseTo((400 * 0.3 + 600 * 0.006 + 200 * 1.2) / 1_000_000, 12);
  });

  it("fails at once on an empty balance", async () => {
    const { fn } = fakeFetch({ status: 402, body: { error: { type: "insufficient_balance", message: "Insufficient Balance" } } });
    const error = await createDeepSeekProvider({ apiKey: "k" }).startToolSession(start()).next().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ModelCallError);
    expect((error as ModelCallError).fatal).toBe(true);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("waits out a server error and tries again", async () => {
    vi.useFakeTimers();
    const { fn } = fakeFetch({ status: 503, body: { error: { message: "busy" } } }, { body: done });
    const pending = createDeepSeekProvider({ apiKey: "k" }).startToolSession(start()).next();
    await vi.advanceTimersByTimeAsync(5_000);
    expect((await pending).stopReason).toBe("end_turn");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("refuses a model it has no price for, before any call", async () => {
    const { fn } = fakeFetch({ body: done });
    const error = await createDeepSeekProvider({ apiKey: "k" }).startToolSession(start({ model: "deepseek-unknown" })).next().catch((e: unknown) => e);
    expect((error as ModelCallError).fatal).toBe(true);
    expect(fn).not.toHaveBeenCalled();
  });
});
