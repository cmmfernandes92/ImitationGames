import { ModelCallError, type ToolDefinition, type ToolSessionStart } from "@ig/core/ports";
import { afterEach, describe, expect, it, vi } from "vitest";
import { anthropicCost, createAnthropicProvider } from "../src/anthropic-provider.ts";

// The Anthropic tool session (ADR 26): tools and cache markers on the wire, the assistant's blocks
// sent back whole, results as tool_result blocks, the shared stop reasons, no retry after running
// out of room, and ADR 25's time limit and retries. No network: the SDK's fetch is replaced.

const TOOLS: ToolDefinition[] = [
  { name: "view", description: "Show a notebook file.", parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] } },
  { name: "finish", description: "End this session.", parameters: { type: "object", properties: {} } },
];

const start = (extra: Partial<ToolSessionStart> = {}): ToolSessionStart => ({
  model: "claude-haiku-5-5",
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
    return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fn);
  return { bodies, fn };
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const message = (content: unknown[], stop_reason: string, usage: Record<string, unknown> = {}) => ({
  id: "msg_1",
  type: "message",
  role: "assistant",
  model: "claude-haiku-5-5-20261101",
  content,
  stop_reason,
  stop_sequence: null,
  usage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, ...usage },
});

const THINKING = { type: "thinking", thinking: "The record is long; start with the notebook.", signature: "sig-1" };
const VIEW = { type: "tool_use", id: "toolu_1", name: "view", input: { path: "/memories" } };
const callsView = message([THINKING, { type: "text", text: "Looking first.", citations: null }, VIEW], "tool_use");
const done = message([{ type: "text", text: "All done.", citations: null }], "end_turn");

const markers = (body: unknown) => JSON.stringify(body).match(/"cache_control"/g)?.length ?? 0;

interface SentBody {
  system: { type: string; text: string; cache_control?: unknown }[];
  tools: { name: string; description: string; input_schema: unknown; cache_control?: unknown }[];
  messages: { role: string; content: Record<string, unknown>[] }[];
  thinking: unknown;
  output_config?: { effort?: string; format?: unknown };
  max_tokens: number;
}

describe("Anthropic tool session", () => {
  it("sends the tools, the system block, adaptive thinking and three cache markers on the first turn", async () => {
    const { bodies } = fakeFetch({ body: callsView });
    await createAnthropicProvider({ apiKey: "k" }).startToolSession(start({ effort: "low" })).next();
    const body = bodies[0] as unknown as SentBody;
    expect(body.system).toEqual([{ type: "text", text: "You are reflecting on an episode.", cache_control: { type: "ephemeral" } }]);
    expect(body.tools).toEqual([
      { name: "view", description: "Show a notebook file.", input_schema: TOOLS[0]!.parameters },
      { name: "finish", description: "End this session.", input_schema: TOOLS[1]!.parameters, cache_control: { type: "ephemeral" } },
    ]);
    expect(body.messages).toEqual([{ role: "user", content: [{ type: "text", text: "Read the record, then update your notebook.", cache_control: { type: "ephemeral" } }] }]);
    expect(body.thinking).toEqual({ type: "adaptive", display: "summarized" });
    expect(body.output_config).toEqual({ effort: "low" });
    expect(body.max_tokens).toBe(16_000);
    expect(markers(body)).toBe(3);
  });

  it("leaves effort out when none is asked", async () => {
    const { bodies } = fakeFetch({ body: done });
    await createAnthropicProvider({ apiKey: "k" }).startToolSession(start()).next();
    expect(bodies[0]).not.toHaveProperty("output_config");
  });

  it("returns the calls, the text and the thinking apart, with tool_use as the stop reason", async () => {
    fakeFetch({ body: callsView });
    const turn = await createAnthropicProvider({ apiKey: "k" }).startToolSession(start()).next();
    expect(turn.calls).toEqual([{ id: "toolu_1", name: "view", args: { path: "/memories" } }]);
    expect(turn.text).toBe("Looking first.");
    expect(turn.thinkingSummary).toBe("The record is long; start with the notebook.");
    expect(turn.stopReason).toBe("tool_use");
    expect(turn.model).toBe("claude-haiku-5-5-20261101");
  });

  it("sends the assistant's blocks back whole and the results as tool_result blocks, moving the marker to the last user block", async () => {
    const { bodies } = fakeFetch({ body: callsView }, { body: callsView }, { body: done });
    const session = createAnthropicProvider({ apiKey: "k" }).startToolSession(start());
    await session.next();
    await session.next({ kind: "results", results: [{ callId: "toolu_1", output: "No files yet." }] });
    const second = bodies[1] as unknown as SentBody;
    expect(second.messages).toHaveLength(3);
    expect(second.messages[0]).toEqual({ role: "user", content: [{ type: "text", text: "Read the record, then update your notebook." }] });
    expect(second.messages[1]).toEqual({ role: "assistant", content: callsView.content });
    expect(second.messages[2]).toEqual({
      role: "user",
      content: [{ type: "tool_result", tool_use_id: "toolu_1", content: "No files yet.", cache_control: { type: "ephemeral" } }],
    });
    expect(markers(second)).toBe(3);

    // A plain message (the finish guard) is a user text block; the markers stay at three.
    const last = await session.next({ kind: "message", text: "Finish anyway?" });
    const third = bodies[2] as unknown as SentBody;
    expect(third.messages).toHaveLength(5);
    expect(third.messages[4]).toEqual({ role: "user", content: [{ type: "text", text: "Finish anyway?", cache_control: { type: "ephemeral" } }] });
    expect(markers(third)).toBeLessThanOrEqual(4);
    expect(markers(third)).toBe(3);
    expect(last.stopReason).toBe("end_turn");
    expect(last.calls).toEqual([]);
    expect(last.text).toBe("All done.");
  });

  it("returns a turn that ran out of room as max_tokens, without retrying it", async () => {
    const { fn } = fakeFetch({ body: message([THINKING], "max_tokens") });
    const turn = await createAnthropicProvider({ apiKey: "k" }).startToolSession(start()).next();
    expect(turn.stopReason).toBe("max_tokens");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("reports a refusal as refusal, and other stops with the provider's prefix", async () => {
    fakeFetch({ body: message([], "refusal") }, { body: message([], "pause_turn") });
    const provider = createAnthropicProvider({ apiKey: "k" });
    expect((await provider.startToolSession(start()).next()).stopReason).toBe("refusal");
    expect((await provider.startToolSession(start()).next()).stopReason).toBe("anthropic:pause_turn");
  });

  it("reports usage as complete() does and prices it", async () => {
    fakeFetch({ body: message([VIEW], "tool_use", { input_tokens: 300, output_tokens: 80, cache_read_input_tokens: 5000, cache_creation_input_tokens: 700 }) });
    const turn = await createAnthropicProvider({ apiKey: "k" }).startToolSession(start()).next();
    expect(turn.usage).toEqual({ input: 300, output: 80, cacheRead: 5000, cacheWrite: 700 });
    expect(turn.costUsd).toBeCloseTo(anthropicCost("claude-haiku-5-5", turn.usage), 12);
    expect(turn.costUsd).toBeGreaterThan(0);
  });

  it("fails at once on a bad key", async () => {
    const { fn } = fakeFetch({ status: 401, body: { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } } });
    const error = await createAnthropicProvider({ apiKey: "k" }).startToolSession(start()).next().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ModelCallError);
    expect((error as ModelCallError).fatal).toBe(true);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("waits out an overloaded API and tries again", async () => {
    vi.useFakeTimers();
    const { fn } = fakeFetch({ status: 529, body: { type: "error", error: { type: "overloaded_error", message: "Overloaded" } } }, { body: done });
    const pending = createAnthropicProvider({ apiKey: "k" }).startToolSession(start()).next();
    await vi.advanceTimersByTimeAsync(5_000);
    expect((await pending).stopReason).toBe("end_turn");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("gives up on an attempt that takes too long, without retrying it", async () => {
    const fn = vi.fn(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason))),
    );
    vi.stubGlobal("fetch", fn);
    const error = await createAnthropicProvider({ apiKey: "k", timeoutMs: 30 }).startToolSession(start()).next().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ModelCallError);
    expect((error as ModelCallError).fatal).toBe(false);
    expect((error as Error).message).toMatch(/no answer within/);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("refuses a model it has no price for, before any call", async () => {
    const { fn } = fakeFetch({ body: done });
    const error = await createAnthropicProvider({ apiKey: "k" }).startToolSession(start({ model: "claude-unknown" })).next().catch((e: unknown) => e);
    expect((error as ModelCallError).fatal).toBe(true);
    expect(fn).not.toHaveBeenCalled();
  });

  it("wants no input on the first turn and an input on every later one", async () => {
    fakeFetch({ body: done });
    const session = createAnthropicProvider({ apiKey: "k" }).startToolSession(start());
    await expect(session.next({ kind: "message", text: "hi" })).rejects.toThrow(/first turn takes no input/);
    await session.next();
    await expect(session.next()).rejects.toThrow(/every later turn needs one/);
  });
});
