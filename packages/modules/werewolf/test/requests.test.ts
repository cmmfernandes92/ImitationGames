import { describe, expect, it } from "vitest";
import {
  bidRequest,
  inspectRequest,
  jesterPlanRequest,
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
    expect(ok(jesterPlanRequest().schema, { reasoning: "", text: " " })).toBe(false);
    expect(ok(jesterPlanRequest().schema, { reasoning: "", text: "Watch me." })).toBe(true);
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
    expect(ok(schema, { ...base, claimedRole: "doctor" })).toBe(true);
    expect(ok(schema, { ...base, claimedRole: "mayor" })).toBe(false);
  });

  it("takes null as a field left out", () => {
    const speech = speechRequest(["a", "b"], ["b"]).schema.safeParse({ intent: "other", mentions: [], text: "Hm.", accusing: null, claimedRole: null });
    expect(speech).toMatchObject({ success: true, data: { intent: "other", text: "Hm." } });
    expect(ok(bidRequest(cap).schema, { bid: 1, reason: "", confessional: null })).toBe(true);
  });

  it("tells a seat the limit only once it ran over, in words", () => {
    const parsed = lastWordsRequest().schema.safeParse({ text: "word ".repeat(300) });
    expect(parsed.success).toBe(false);
    expect(JSON.stringify((parsed as unknown as { error: { issues: unknown } }).error.issues)).toContain("too long, at 300 words. Say it in at most 180 words");
  });

  it("cuts a repaired text that is still too long at its last full sentence, and checks the rest as usual", () => {
    const { schema, repairSchema } = speechRequest(["a", "b"], ["b"]);
    const sentence = "This sentence is exactly fifty characters in length. ";
    const long = { intent: "other", mentions: ["b"], text: sentence.repeat(40) };
    expect(ok(schema, long)).toBe(false);
    const mended = repairSchema!.safeParse(long);
    const text = mended.success ? mended.data.text : "";
    expect(text.length).toBeLessThanOrEqual(1200);
    expect(text.length).toBeGreaterThan(1100);
    expect(text.endsWith("length.")).toBe(true);
    expect(ok(repairSchema!, { ...long, mentions: ["z"] })).toBe(false);
    expect(ok(repairSchema!, { ...long, text: "" })).toBe(false);
    const oneSentence = repairSchema!.safeParse({ ...long, text: "word ".repeat(400) });
    expect(oneSentence.success && oneSentence.data.text.length <= 1200 && oneSentence.data.text.endsWith("word…")).toBe(true);
  });

  it("every fallback is itself a valid answer", () => {
    const options = ["a", "b"];
    const specs = [
      jesterPlanRequest(),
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

  it("a vote that falls back is a vote for nobody, whatever the order of the options", () => {
    const vote = voteRequest(["a", "b"]);
    expect(vote.fallback(["b", "nobody", "a"]).target).toBe("nobody");
    expect(vote.fallback(["a", "b", "nobody"]).target).toBe("nobody");
    // a night action still needs a target: the first of its shuffled options
    expect(killRequest(["a", "b"]).fallback(["b", "a"]).target).toBe("b");
  });

  it("AI answers carry no reasoning, and still validate (ADR 23)", () => {
    expect(ok(voteRequest(["a"]).schema, { target: "a", text: "Out." })).toBe(true);
    expect(ok(killRequest(["a"]).schema, { target: "a", aside: "" })).toBe(true);
  });
});
