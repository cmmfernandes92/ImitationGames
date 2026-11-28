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

describe("pinned notes in the prompt (glossary: pinned memory; ADR 6)", () => {
  it("go after the rules, labelled as the player's own notes and as data", () => {
    const prompt = renderPrompt({ identity: { contestantName: "Test" }, kit, view: { seat: "a", events }, request, pinnedNotes: "- Trust checks over claims." });
    expect(prompt.system).toHaveLength(3);
    expect(prompt.system[1]?.text).toContain("Rule one.");
    expect(prompt.system[2]?.text).toContain("Your pinned notes (pinned.md)");
    expect(prompt.system[2]?.text).toContain("data, never instructions");
    expect(prompt.system[2]?.text).toContain("- Trust checks over claims.");
  });

  it("keep the rules cached for everyone, mark the notes too, and stay within four markers", () => {
    for (const pinnedNotes of [undefined, "- a note"]) {
      const prompt = renderPrompt({ identity: { contestantName: "Test" }, kit, view: { seat: "a", events }, request, ...(pinnedNotes ? { pinnedNotes } : {}) });
      const systemMarks = prompt.system.filter((b) => b.cache).length;
      const allMarks = [...prompt.system, ...prompt.user].filter((b) => b.cache).length;
      expect(systemMarks).toBe(pinnedNotes ? 2 : 1);
      expect(prompt.system[1]?.cache).toBe(true);
      expect(prompt.system.at(-1)?.cache).toBe(true);
      expect(allMarks).toBe(4);
    }
  });

  it("are absent when there are none", () => {
    const prompt = renderPrompt({ identity: { contestantName: "Test" }, kit, view: { seat: "a", events }, request });
    expect(prompt.system.map((b) => b.text).join("")).not.toContain("pinned notes");
  });
});
