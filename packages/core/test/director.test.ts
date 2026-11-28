import { describe, expect, it } from "vitest";
import { createAIAgent, renderPrompt, type PromptKit } from "../src/application/index.ts";
import type { EventEnvelope, Request, Seat } from "../src/domain/index.ts";
import type { ModelProvider, ModelRequest } from "../src/ports/index.ts";

const kit: PromptKit = {
  rules: "Rule one.",
  answers: { say: { type: "object", properties: {}, required: [], additionalProperties: false } },
  describe: (e) => `event ${e.seq}`,
  request: () => ({ instructions: "Say something." }),
};
const started = { type: "episode_started", moduleId: "m", rulesetVersion: "v", seed: "s", seats: [] };
const events: EventEnvelope[] = [
  { id: "ep:1", episodeId: "ep", seq: 1, at: { round: 0, phase: "setup" }, audience: { seats: "all", spectator: true }, event: started },
];
const request: Request = { requestId: "ep:r1", seat: "a", kind: "say", schema: { safeParse: (v) => ({ success: true, data: v }) }, options: [] };

describe("a guided seat's direction (glossary: guided seat)", () => {
  it("goes into the request, after the log, never into the cached prefix", () => {
    const prompt = renderPrompt({ identity: { contestantName: "Test" }, kit, view: { seat: "a", events }, request, direction: "Accuse Haiku 4." });
    const last = prompt.user.at(-1)!;
    expect(last.text).toContain('Your human director\'s direction for this phase: "Accuse Haiku 4."');
    expect(last.cache).toBeUndefined();
    expect([...prompt.system, ...prompt.user.slice(0, -1)].some((b) => b.text.includes("director"))).toBe(false);
  });

  it("is awaited before the model call, so the seat never answers without it", async () => {
    const sent: ModelRequest[] = [];
    const provider: ModelProvider = {
      name: "fake",
      complete: async (call) => {
        sent.push(call);
        return { model: "m", text: JSON.stringify({ say: {} }), stopReason: "end_turn", usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, costUsd: 0, latencyMs: 0 };
      },
    };
    let release: (value: string) => void = () => {};
    const pending = new Promise<string>((resolve) => (release = resolve));
    const seat: Seat = { seatId: "a", contestantId: "c", displayName: "A", agentKind: "ai", binding: { provider: "fake", model: "m" } };
    const agent = createAIAgent({ episodeId: "ep", seat, provider, identity: { contestantName: "Test" }, kit, maxOutputTokens: 10, direction: () => pending });
    const answering = agent.act({ seat: "a", events }, request);
    await Promise.resolve();
    expect(sent).toHaveLength(0);
    release("Claim seer.");
    await answering;
    expect(sent[0]?.user.at(-1)?.text).toContain('"Claim seer."');
  });

  it("leaves the prompt unchanged when the director gives none", () => {
    const prompt = renderPrompt({ identity: { contestantName: "Test" }, kit, view: { seat: "a", events }, request });
    expect(prompt.user.at(-1)?.text).not.toContain("director");
  });
});
