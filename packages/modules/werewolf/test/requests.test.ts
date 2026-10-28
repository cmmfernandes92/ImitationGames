import { describe, expect, it } from "vitest";
import {
  bidRequest,
  inspectRequest,
  killRequest,
  lastWordsRequest,
  speechRequest,
  voteRequest,
  wolfMessageRequest,
} from "../src/index.ts";

const ok = (schema: { safeParse(x: unknown): { success: boolean } }, x: unknown) => schema.safeParse(x).success;
const cap = { label: "round", index: 1, of: 3 };

describe("request schemas (ADR 8)", () => {
  it("night actions and votes only accept an offered target", () => {
    for (const spec of [killRequest(["a", "b"]), inspectRequest(["a", "b"])]) {
      expect(ok(spec.schema, { reasoning: "", target: "a", aside: "" })).toBe(true);
      expect(ok(spec.schema, { reasoning: "", target: "c", aside: "" })).toBe(false);
      expect(ok(spec.schema, { reasoning: "", aside: "" })).toBe(false);
    }
    const vote = voteRequest(["a", "b"]);
    expect(ok(vote.schema, { reasoning: "", target: "b", text: "b it is" })).toBe(true);
    expect(ok(vote.schema, { reasoning: "", target: "me", text: "self vote" })).toBe(false);
  });

  it("spoken text can't be empty", () => {
    expect(ok(voteRequest(["a"]).schema, { reasoning: "", target: "a", text: "   " })).toBe(false);
    expect(ok(lastWordsRequest().schema, { reasoning: "", text: "" })).toBe(false);
    expect(ok(wolfMessageRequest(cap).schema, { reasoning: "", text: "go" })).toBe(true);
  });

  it("bids stay on the shared 0–7 integer scale (ADR 14)", () => {
    const { schema } = bidRequest(cap);
    expect(ok(schema, { bid: 0, reason: "" })).toBe(true);
    expect(ok(schema, { bid: 7, reason: "" })).toBe(true);
    expect(ok(schema, { bid: 8, reason: "" })).toBe(false);
    expect(ok(schema, { bid: 2.5, reason: "" })).toBe(false);
  });

  it("speech forms name only real seats and accuse only living others", () => {
    const { schema } = speechRequest(["a", "b", "c"], ["b"]);
    const base = { reasoning: "", intent: "accuse", mentions: ["b"], text: "I suspect b." };
    expect(ok(schema, { ...base, accusing: "b" })).toBe(true);
    expect(ok(schema, { ...base, accusing: "a" })).toBe(false);
    expect(ok(schema, { ...base, mentions: ["z"] })).toBe(false);
    expect(ok(schema, { ...base, intent: "threaten" })).toBe(false);
    expect(ok(schema, { ...base, claimedRole: "doctor" })).toBe(false);
  });

  it("every fallback is itself a valid answer", () => {
    const options = ["a", "b"];
    const specs = [
      wolfMessageRequest(cap),
      killRequest(options),
      inspectRequest(options),
      bidRequest(cap),
      speechRequest(options, ["b"]),
      voteRequest(options),
      lastWordsRequest(),
    ];
    for (const spec of specs) expect(ok(spec.schema, spec.fallback(options)), spec.kind).toBe(true);
  });
});
