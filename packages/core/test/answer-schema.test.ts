import { describe, expect, it } from "vitest";
import { answerFor, answerSchema } from "../src/application/index.ts";

const answers = { a: { type: "object", properties: { x: { type: "string" } } }, b: { type: "string" } };

describe("answerSchema", () => {
  it("makes one required, nullable field per kind and nothing else", () => {
    expect(answerSchema({ answers })).toEqual({
      type: "object",
      properties: {
        a: { anyOf: [answers.a, { type: "null" }] },
        b: { anyOf: [answers.b, { type: "null" }] },
      },
      required: ["a", "b"],
      additionalProperties: false,
    });
  });
});

describe("answerFor", () => {
  it("returns the kind's field", () => {
    expect(answerFor({ a: { x: "1" }, b: null }, "a")).toEqual({ x: "1" });
    expect(answerFor({ a: null, b: "hi" }, "b")).toBe("hi");
  });

  it("returns undefined for null, missing, or non-object replies", () => {
    expect(answerFor({ a: null }, "a")).toBeUndefined();
    expect(answerFor({}, "a")).toBeUndefined();
    expect(answerFor(null, "a")).toBeUndefined();
    expect(answerFor("text", "a")).toBeUndefined();
  });
});
