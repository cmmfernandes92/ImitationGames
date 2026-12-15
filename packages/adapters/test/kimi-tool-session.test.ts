import { ModelCallError, type ToolDefinition, type ToolSessionStart } from "@ig/core/ports";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createKimiProvider, kimiCost } from "../src/kimi-provider.ts";

// The Kimi tool session (ADR 26), on Kimi's Responses API: tools on the wire, output items sent back
// less their id and status, results as function_call_output items, the shared stop reasons (the
// content filter's 400 as a refusal), an empty balance as fatal, no retry after running out of room,
// and ADR 25's retries. No network: fetch is replaced.

const TOOLS: ToolDefinition[] = [
  { name: "view", description: "Show a notebook file.", parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] } },
  { name: "finish", description: "End this session.", parameters: { type: "object", properties: {} } },
];

const start = (extra: Partial<ToolSessionStart> = {}): ToolSessionStart => ({
  model: "kimi-k3.1-pro",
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

const REASONING = { id: "rs_1", type: "reasoning", status: "completed", summary: [{ type: "summary_text", text: "Notebook first." }] };
const CALL = { id: "fc_1", type: "function_call", status: "completed", call_id: "view:0", name: "view", arguments: '{"path":"/memories"}' };
const reply = (output: unknown[], extra: Record<string, unknown> = {}) => ({
  model: "kimi-k3.1-pro",
  status: "completed",
  output,
  usage: { input_tokens: 100, output_tokens: 20 },
  ...extra,
});
const callsView = reply([REASONING, CALL]);
const done = reply([{ id: "msg_1", type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: "All done." }] }]);

const userText = (text: string) => ({ type: "message", role: "user", content: [{ type: "input_text", text }] });

describe("Kimi tool session", () => {
  it("sends the tools, the instructions and Kimi's effort, and no sampling settings", async () => {
    const { bodies } = fakeFetch({ body: callsView });
    await createKimiProvider({ apiKey: "k" }).startToolSession(start({ effort: "xhigh" })).next();
    expect(bodies[0]).toEqual({
      model: "kimi-k3.1-pro",
      instructions: "You are reflecting on an episode.",
      input: [userText("Read the record, then update your notebook.")],
      tools: [
        { type: "function", name: "view", description: "Show a notebook file.", parameters: TOOLS[0]!.parameters },
        { type: "function", name: "finish", description: "End this session.", parameters: TOOLS[1]!.parameters },
      ],
      max_output_tokens: 16_000,
      reasoning: { effort: "max" },
    });
  });

  it("returns the calls and the thinking apart, with tool_use as the stop reason", async () => {
    fakeFetch({ body: callsView });
    const turn = await createKimiProvider({ apiKey: "k" }).startToolSession(start()).next();
    expect(turn.calls).toEqual([{ id: "view:0", name: "view", args: { path: "/memories" } }]);
    expect(turn.text).toBe("");
    expect(turn.thinkingSummary).toBe("Notebook first.");
    expect(turn.stopReason).toBe("tool_use");
  });

  it("sends the output items back less their id and status, then the results", async () => {
    const { bodies } = fakeFetch({ body: callsView }, { body: done });
    const session = createKimiProvider({ apiKey: "k" }).startToolSession(start());
    await session.next();
    await session.next({ kind: "results", results: [{ callId: "view:0", output: "No files yet." }] });
    expect((bodies[1] as { input: unknown[] }).input).toEqual([
      userText("Read the record, then update your notebook."),
      { type: "reasoning", summary: [{ type: "summary_text", text: "Notebook first." }] },
      { type: "function_call", call_id: "view:0", name: "view", arguments: '{"path":"/memories"}' },
      { type: "function_call_output", call_id: "view:0", output: "No files yet." },
    ]);
  });

  it("sends a message as a user message, and ends a turn without calls as end_turn", async () => {
    const { bodies } = fakeFetch({ body: done }, { body: done });
    const session = createKimiProvider({ apiKey: "k" }).startToolSession(start());
    await session.next();
    const turn = await session.next({ kind: "message", text: "Finish anyway?" });
    const input = (bodies[1] as { input: unknown[] }).input;
    expect(input[1]).toEqual({ type: "message", role: "assistant", content: [{ type: "output_text", text: "All done." }] });
    expect(input[2]).toEqual(userText("Finish anyway?"));
    expect(turn.stopReason).toBe("end_turn");
    expect(turn.text).toBe("All done.");
  });

  it("returns a turn that ran out of room as max_tokens, without retrying it", async () => {
    const { fn } = fakeFetch({ body: reply([REASONING], { status: "incomplete", incomplete_details: { reason: "max_output_tokens" } }) });
    const turn = await createKimiProvider({ apiKey: "k" }).startToolSession(start()).next();
    expect(turn.stopReason).toBe("max_tokens");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("reports the content filter as a refusal turn, not an error", async () => {
    fakeFetch({ status: 400, body: { error: { type: "content_filter", message: "The request was rejected because it was considered high risk" } } });
    const turn = await createKimiProvider({ apiKey: "k" }).startToolSession(start()).next();
    expect(turn.stopReason).toBe("refusal");
    expect(turn.calls).toEqual([]);
    expect(turn.costUsd).toBe(0);
  });

  it("splits cached and written input out of the total, and prices the turn", async () => {
    fakeFetch({
      body: reply([CALL], {
        usage: { input_tokens: 1000, input_tokens_details: { cached_tokens: 600, cache_write_tokens: 100 }, output_tokens: 200, output_tokens_details: { reasoning_tokens: 150 } },
      }),
    });
    const turn = await createKimiProvider({ apiKey: "k" }).startToolSession(start()).next();
    expect(turn.usage).toEqual({ input: 300, cacheRead: 600, cacheWrite: 100, output: 200, thinking: 150 });
    expect(turn.costUsd).toBeCloseTo((300 * 2 + 600 * 0.2 + 100 * 2 + 200 * 10) / 1_000_000, 12);
    expect(turn.costUsd).toBeCloseTo(kimiCost("kimi-k3.1-pro", turn.usage), 12);
  });

  it("fails at once on an empty balance, though Kimi sends it as a 429", async () => {
    const { fn } = fakeFetch({ status: 429, body: { error: { type: "exceeded_current_quota_error", message: "Account balance is insufficient" } } });
    const error = await createKimiProvider({ apiKey: "k" }).startToolSession(start()).next().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ModelCallError);
    expect((error as ModelCallError).fatal).toBe(true);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("waits out a rate limit and tries again", async () => {
    vi.useFakeTimers();
    const { fn } = fakeFetch({ status: 429, body: { error: { type: "rate_limit_reached_error", message: "slow down" } } }, { body: done });
    const pending = createKimiProvider({ apiKey: "k" }).startToolSession(start()).next();
    await vi.advanceTimersByTimeAsync(5_000);
    expect((await pending).stopReason).toBe("end_turn");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("refuses a model it has no price for, before any call", async () => {
    const { fn } = fakeFetch({ body: done });
    const error = await createKimiProvider({ apiKey: "k" }).startToolSession(start({ model: "kimi-k2.6" })).next().catch((e: unknown) => e);
    expect((error as ModelCallError).fatal).toBe(true);
    expect(fn).not.toHaveBeenCalled();
  });
});
