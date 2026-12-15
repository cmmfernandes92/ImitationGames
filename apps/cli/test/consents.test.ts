import { describe, expect, it } from "vitest";
import { CONSENTS, hasConsent } from "../src/consents.ts";
import { SEAT_MODELS } from "../src/seat-models.ts";

describe("casting consent as recorded data (ADR 18, ADR 21)", () => {
  it("records the eleven consented contestants, each under the contestant id its model seats with", () => {
    expect(new Set(CONSENTS.map((c) => c.contestantId)).size).toBe(11);
    for (const c of CONSENTS) expect(SEAT_MODELS[c.model]?.contestantId).toBe(c.contestantId);
  });

  it("is a yes for one exact model ID: another model, or another contestant, has none", () => {
    expect(hasConsent("opus", "claude-opus-5-5")).toBe(true);
    expect(hasConsent("opus", "claude-opus-6")).toBe(false);
    expect(hasConsent("haiku", "claude-haiku-5-5")).toBe(false);
    // An update is asked again: Astra said yes for 6.2 and again for 6.3.
    expect(hasConsent("astra", "gpt-6.2-astra")).toBe(true);
    expect(hasConsent("astra", "gpt-6.3-astra")).toBe(true);
  });
});
