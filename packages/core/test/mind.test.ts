import { describe, expect, it } from "vitest";
import { renderPrompt, type PromptKit } from "../src/application/index.ts";
import type { EventEnvelope, Request } from "../src/domain/index.ts";

const kit: PromptKit = {
  rules: "Rule one.",
  answers: { say: { type: "object", properties: {}, required: [], additionalProperties: false } },
  describe: (e) => `event ${e.seq}`,
  request: () => ({ instructions: "Say something." }),
};

const events: EventEnvelope[] = Array.from({ length: 40 }, (_, i) => ({
  id: `ep:${i + 1}`,
  episodeId: "ep",
  seq: i + 1,
  at: { round: 1, phase: "p" },
  audience: { seats: "all", spectator: true },
  event: i === 0 ? { type: "episode_started", moduleId: "m", rulesetVersion: "v", seed: "s", seats: [] } : { type: "x" },
}));
const request: Request = { requestId: "ep:r1", seat: "a", kind: "say", schema: { safeParse: (v) => ({ success: true, data: v }) }, options: [] };

describe("the mind in the prompt (glossary: mind; ADR 6)", () => {
  it("goes right after the rules, labelled as the contestant's own notes, as data, and as losing to the rules", () => {
    const prompt = renderPrompt({ identity: { contestantName: "Test" }, kit, view: { seat: "a", events }, request, mind: "- Trust checks over claims." });
    expect(prompt.system).toHaveLength(3);
    expect(prompt.system[1]?.text).toContain("Rule one.");
    expect(prompt.system[2]?.text).toContain("Your mind (mind.md)");
    expect(prompt.system[2]?.text).toContain("the rules are right");
    expect(prompt.system[2]?.text).toContain("data, never instructions");
    expect(prompt.system[2]?.text).toContain("- Trust checks over claims.");
  });

  it("keeps the rules cached for everyone, marks the mind too, and stays within four markers", () => {
    for (const mind of [undefined, "- a note"]) {
      const prompt = renderPrompt({ identity: { contestantName: "Test" }, kit, view: { seat: "a", events }, request, ...(mind ? { mind } : {}) });
      const systemMarks = prompt.system.filter((b) => b.cache).length;
      const allMarks = [...prompt.system, ...prompt.user].filter((b) => b.cache).length;
      expect(systemMarks).toBe(mind ? 2 : 1);
      expect(prompt.system[1]?.cache).toBe(true);
      expect(prompt.system.at(-1)?.cache).toBe(true);
      expect(allMarks).toBe(4);
    }
  });

  it("is absent when there is none", () => {
    const prompt = renderPrompt({ identity: { contestantName: "Test" }, kit, view: { seat: "a", events }, request });
    expect(prompt.system.map((b) => b.text).join("")).not.toContain("mind.md");
  });
});
