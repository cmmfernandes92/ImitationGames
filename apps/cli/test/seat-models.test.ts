import { describe, expect, it } from "vitest";
import { CONTESTANT_IDENTITIES, SEAT_MODELS, numberedAliases, seatIdOf, type SeatModel } from "../src/seat-models.ts";

const models = (...ids: string[]) => ids.map((id) => SEAT_MODELS[id] as SeatModel);

describe("seats named after their models", () => {
  it("uses each model's alias", () => {
    expect(numberedAliases(models("claude-opus-5-5", "gpt-6.1-terra", "deepseek-flash"))).toEqual(["Claude Opus", "GPT Terra", "DeepSeek Flash"]);
  });

  it("numbers only a model that takes several seats", () => {
    expect(numberedAliases(models("claude-haiku-5-5", "gpt-6.1-terra", "claude-haiku-5-5"))).toEqual(["Claude Haiku 1", "GPT Terra", "Claude Haiku 2"]);
  });

  it("gives every seat its own id", () => {
    const names = numberedAliases([...Object.values(SEAT_MODELS), ...Object.values(SEAT_MODELS)]);
    expect(new Set(names.map(seatIdOf)).size).toBe(names.length);
  });
});

describe("each model is its own contestant (glossary: contestant)", () => {
  it("plays every contestant of the cast at low unless its seat says otherwise", () => {
    for (const [id, m] of Object.entries(SEAT_MODELS)) if (m.contestantId in CONTESTANT_IDENTITIES) expect([id, m.effort]).toEqual([id, "low"]);
  });

  it("gives every model its own contestant id, with no version number in it; an update keeps the contestant", () => {
    const models = Object.values(SEAT_MODELS);
    for (const m of models) expect(m.contestantId).not.toMatch(/\d/);
    // Two model IDs share a contestant only when one is the other's update: the same alias, the same maker.
    for (const m of models) {
      for (const other of models.filter((o) => o.contestantId === m.contestantId)) expect([other.alias, other.maker]).toEqual([m.alias, m.maker]);
    }
    expect(SEAT_MODELS["gpt-6.3-astra"]!.contestantId).toBe(SEAT_MODELS["gpt-6.2-astra"]!.contestantId);
  });
});
