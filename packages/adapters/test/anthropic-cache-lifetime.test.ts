import type { ModelRequest } from "@ig/core/ports";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAnthropicProvider } from "../src/anthropic-provider.ts";

// `cacheLifetime` on the wire and in the price. No network: the SDK's fetch is replaced.

afterEach(() => vi.unstubAllGlobals());

function answering(usage: Record<string, unknown>) {
  const bodies: { system: Record<string, unknown>[]; messages: { content: Record<string, unknown>[] }[] }[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    bodies.push(JSON.parse(init.body));
    const body = {
      id: "msg_1",
      type: "message",
      role: "assistant",
      model: "claude-opus-5-5",
      content: [{ type: "text", text: "{}", citations: null }],
      stop_reason: "end_turn",
      stop_sequence: null,
      usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, ...usage },
    };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  });
  return bodies;
}

const call = (extra: Partial<ModelRequest> = {}): ModelRequest => ({
  model: "claude-opus-5-5",
  system: [{ text: "Framing." }, { text: "Rules.", cache: true }],
  user: [{ text: "The log.", cache: true }, { text: "Your turn." }],
  output: { name: "answer", schema: { type: "object" } },
  maxOutputTokens: 100,
  ...extra,
});

describe("Anthropic cache lifetime", () => {
  it("marks every cached block for 1 hour when asked, and prices those writes at 2x", async () => {
    const bodies = answering({ cache_creation_input_tokens: 10_000, cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 10_000 } });
    const reply = await createAnthropicProvider({ apiKey: "k" }).complete(call({ cacheLifetime: "long" }));
    const blocks = [...bodies[0]!.system, ...bodies[0]!.messages[0]!.content];
    expect(blocks.map((b) => b.cache_control)).toEqual([undefined, { type: "ephemeral", ttl: "1h" }, { type: "ephemeral", ttl: "1h" }, undefined]);
    expect(reply.costUsd).toBeCloseTo((10_000 * 4 * 2) / 1e6, 12);
  });

  it("keeps the 5-minute default otherwise", async () => {
    const bodies = answering({ cache_creation_input_tokens: 10_000, cache_creation: { ephemeral_5m_input_tokens: 10_000, ephemeral_1h_input_tokens: 0 } });
    const reply = await createAnthropicProvider({ apiKey: "k" }).complete(call());
    expect(bodies[0]!.system[1]!.cache_control).toEqual({ type: "ephemeral" });
    expect(reply.costUsd).toBeCloseTo((10_000 * 4 * 1.25) / 1e6, 12);
  });
});
