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

function setup(
  complete: (call: ModelRequest) => Promise<ModelReply>,
  extra: Partial<Parameters<typeof createAIAgent>[0]> = {},
) {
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
    ...extra,
  });
  return { agent, calls, sent, fatal };
}

describe("AI agent", () => {
  it("returns the parsed JSON and sends the schema and token cap", async () => {
    const { agent, sent } = setup(async () => reply());
    expect(await agent.act(view, request())).toEqual({ n: 2 });
    expect(sent[0]).toMatchObject({ model: "m-0", maxOutputTokens: 100, output: { name: "answer", schema: { type: "object", required: ["say"] } } });
  });

  it("passes a cache lifetime on only when the episode sets one", async () => {
    const plain = setup(async () => reply());
    await plain.agent.act(view, request());
    expect(plain.sent[0]).not.toHaveProperty("cacheLifetime");
    const long = setup(async () => reply(), { cacheLifetime: "long" });
    await long.agent.act(view, request());
    expect(long.sent[0]?.cacheLifetime).toBe("long");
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

  it("takes bare words as the answer only when the kit says how", async () => {
    const speaking: PromptKit = { ...kit, plainAnswer: (kind, words) => (kind === "say" ? { words } : undefined) };
    const says = async (text: string) => setup(async () => reply({ text }), { kit: speaking }).agent.act(view, request());
    expect(await says("Sol, you were right.\n\nThank you.")).toEqual({ words: "Sol, you were right.\n\nThank you." });
    expect(await says('"Quoted as a whole."')).toEqual({ words: "Quoted as a whole." });
    expect(await says('"Two lines,\n\nand an \\"escaped\\" word."')).toEqual({ words: 'Two lines,\n\nand an "escaped" word.' });
    expect(await says('"Trust me," she said. "Always."')).toEqual({ words: '"Trust me," she said. "Always."' });
    for (const broken of ['{"say": {"n": 2}', "```json\n2\n```", 'Here it is: {"say":{"n":2}}', '{"say":null}', "[1]", "  "]) {
      await expect(says(broken), broken).rejects.toThrow(/not valid JSON|field empty/);
    }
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

  describe("one-shot pictures (takePicture)", () => {
    const sample = { mediaType: "image/jpeg" as const, data: "QUFBQQ==" };

    it("sends the picture and note on the first call and its repair, not on the next request, and keeps image bytes out of telemetry", async () => {
      let pending: { image?: typeof sample; note: string } | undefined = { image: sample, note: "[The Dark showed a picture.]" };
      let takeCalls = 0;
      const { agent, sent, calls } = setup(async () => reply(), {
        takePicture: () => {
          takeCalls += 1;
          const out = pending;
          pending = undefined;
          return out;
        },
      });

      // Attempt 1 of r1: takes the picture once and sends image + note.
      await agent.act(view, request({ requestId: "r1" }));
      // Attempt 2 (repair) of r1: reuses the same picture and note without taking again.
      await agent.act(view, request({ requestId: "r1", repair: "try again" }));
      // Next request r2: calls takePicture again, gets nothing, sends no image and no note.
      await agent.act(view, request({ requestId: "r2" }));

      expect(takeCalls).toBe(2);
      expect(sent[0]!.images).toEqual([sample]);
      expect(sent[0]!.user.at(-1)).toEqual({ text: "[The Dark showed a picture.]" });
      expect(sent[1]!.images).toEqual([sample]);
      expect(sent[1]!.user.at(-1)).toEqual({ text: "[The Dark showed a picture.]" });
      expect(sent[2]!.images).toBeUndefined();
      expect(sent[2]!.user.some((b) => b.text.includes("The Dark showed a picture"))).toBe(false);

      // Telemetry includes the note on r1, never the base64 image data.
      expect(calls[0]!.prompt).toContain("[The Dark showed a picture.]");
      expect(calls[0]!.prompt).not.toContain(sample.data);
      expect(calls[1]!.prompt).toContain("[The Dark showed a picture.]");
      expect(calls[2]!.prompt).not.toContain("[The Dark showed a picture.]");
    });

    it("adds only the note and no images field when takePicture returns a blind note without an image", async () => {
      let once = true;
      const { agent, sent, calls } = setup(async () => reply(), {
        takePicture: () => (once ? ((once = false), { note: "[You can't see pictures.]" }) : undefined),
      });
      await agent.act(view, request({ requestId: "r1" }));
      expect("images" in sent[0]!).toBe(false);
      expect(sent[0]!.user.at(-1)).toEqual({ text: "[You can't see pictures.]" });
      expect(calls[0]!.prompt).toContain("[You can't see pictures.]");
    });

    it("leaves the request unchanged when takePicture is absent", async () => {
      const { agent, sent } = setup(async () => reply());
      await agent.act(view, request());
      expect("images" in sent[0]!).toBe(false);
    });
  });
});
