import { describe, expect, it } from "vitest";
import { createAIAgent, type PromptKit } from "../src/application/index.ts";
import type { Request, SeatView } from "../src/domain/index.ts";
import {
  ModelCallError,
  type ModelRequest,
  type ModelCallTelemetry,
  type ModelProvider,
  type ModelReply,
  type Telemetry,
} from "../src/ports/index.ts";
import { makeSeats } from "./fixtures/count-module.ts";

const kit: PromptKit = {
  rules: "Rules.",
  answers: { say: { type: "object" } },
  describe: () => undefined,
  request: () => ({ instructions: "Say n." }),
};
const seat = makeSeats("a")[0]!;
const view: SeatView = { seat: "a", events: [] };
const request = (extra: Partial<Request> = {}): Request =>
  ({ requestId: "r1", kind: "say", seat: "a", options: [], ...extra }) as Request;

const reply = (extra: Partial<ModelReply> = {}): ModelReply => ({
  model: "m-1",
  text: '{"say":{"n":2}}',
  stopReason: "end_turn",
  usage: { input: 10, output: 5, cacheRead: 0, cacheWrite: 0 },
  costUsd: 0.01,
  latencyMs: 12,
  ...extra,
});

function setup(complete: (call: ModelRequest) => Promise<ModelReply>) {
  const calls: ModelCallTelemetry[] = [];
  const sent: ModelRequest[] = [];
  const fatal: Error[] = [];
  const provider: ModelProvider = {
    name: "fake",
    complete: (call) => {
      sent.push(call);
      return complete(call);
    },
  };
  const telemetry: Telemetry = { recordRequest: () => {}, recordModelCall: (e) => calls.push(e) };
  const agent = createAIAgent({
    episodeId: "ep",
    seat: { ...seat, binding: { provider: "fake", model: "m-0" } },
    provider,
    identity: { contestantName: "Fake" },
    kit,
    maxOutputTokens: 100,
    telemetry,
    onFatal: (e) => fatal.push(e),
  });
  return { agent, calls, sent, fatal };
}

describe("AI agent", () => {
  it("returns the parsed JSON and sends the schema and token cap", async () => {
    const { agent, sent } = setup(async () => reply());
    expect(await agent.act(view, request())).toEqual({ n: 2 });
    expect(sent[0]).toMatchObject({ model: "m-0", maxOutputTokens: 100, output: { name: "answer", schema: { type: "object", required: ["say"] } } });
  });

  it("keeps the model's thinking in telemetry only, never in the answer (ADR 23)", async () => {
    const { agent, calls } = setup(async () => reply({ thinkingSummary: "I should say two." }));
    expect(await agent.act(view, request())).toEqual({ n: 2 });
    expect(calls[0]?.thinking).toBe("I should say two.");
  });

  it("throws on non-JSON text and records the error", async () => {
    const { agent, calls } = setup(async () => reply({ text: "not json" }));
    await expect(agent.act(view, request())).rejects.toThrow(/not valid JSON/);
    expect(calls[0]!.error).toMatch(/not valid JSON/);
  });

  it("throws when the model did not end its turn", async () => {
    const { agent, calls } = setup(async () => reply({ stopReason: "max_tokens" }));
    await expect(agent.act(view, request())).rejects.toThrow(/max_tokens/);
    expect(calls[0]!.error).toMatch(/max_tokens/);
  });

  it("throws when the kind's field is null and records the error", async () => {
    const { agent, calls } = setup(async () => reply({ text: '{"say":null}' }));
    await expect(agent.act(view, request())).rejects.toThrow(/"say" field empty/);
    expect(calls[0]!.error).toMatch(/"say" field empty/);
  });

  it("records one model call per act, attempt 1 then 2 on repair", async () => {
    const { agent, calls } = setup(async () => reply());
    await agent.act(view, request());
    await agent.act(view, request({ repair: "n must be 1-3" }));
    expect(calls).toHaveLength(2);
    expect(calls.map((c) => c.attempt)).toEqual([1, 2]);
    expect(calls[0]).toMatchObject({
      episodeId: "ep",
      requestId: "r1",
      seat: "a",
      provider: "fake",
      model: "m-1",
      reply: '{"say":{"n":2}}',
      costUsd: 0.01,
    });
    expect(calls[0]!.error).toBeUndefined();
  });

  it("calls onFatal and rethrows on a fatal ModelCallError", async () => {
    const boom = new ModelCallError("bad key", { fatal: true, status: 401 });
    const { agent, fatal, calls } = setup(async () => {
      throw boom;
    });
    await expect(agent.act(view, request())).rejects.toBe(boom);
    expect(fatal).toEqual([boom]);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ stopReason: "error", error: "bad key" });
  });

  it("does not call onFatal for a non-fatal error", async () => {
    const { agent, fatal, calls } = setup(async () => {
      throw new ModelCallError("overloaded", { fatal: false });
    });
    await expect(agent.act(view, request())).rejects.toThrow("overloaded");
    expect(fatal).toEqual([]);
    expect(calls).toHaveLength(1);
  });
});
