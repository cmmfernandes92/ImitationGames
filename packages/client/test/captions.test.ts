import { describe, expect, it } from "vitest";
import { CAPTION_CHARACTERS, captionChunks, speakable } from "../src/sound/captions.ts";

const LONG =
  "I've been watching Haiku 3 all morning, and something doesn't add up. Last night they said they trusted the quiet ones, but today they're pushing hard against Haiku 5 without a single reason anyone can check. That's not caution; that's someone steering the vote.";

describe("captions", () => {
  it("leaves a short line whole", () => {
    expect(captionChunks("  Nobody was   killed in the night. ")).toEqual(["Nobody was killed in the night."]);
  });

  it("cuts a long line into captions of at most two lines, keeping every word in order", () => {
    const chunks = captionChunks(LONG);
    expect(chunks.length).toBeGreaterThan(2);
    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(CAPTION_CHARACTERS);
    expect(chunks.join(" ")).toBe(LONG);
  });

  it("cuts at sentence ends where it can", () => {
    const chunks = captionChunks("This first sentence is long enough to need a caption to itself, nearly. And here is the second one, also long.");
    expect(chunks[0]).toBe("This first sentence is long enough to need a caption to itself, nearly.");
  });

  it("cuts text with no marks into pieces of about the same length", () => {
    const words = Array.from({ length: 40 }, (_, i) => `word${i}`).join(" ");
    const chunks = captionChunks(words);
    const lengths = chunks.map((c) => c.length);
    expect(Math.max(...lengths) - Math.min(...lengths)).toBeLessThan(20);
    expect(chunks.join(" ")).toBe(words);
  });
});

describe("speakable", () => {
  it("says small numbers as words and drops markup and quote marks, keeping apostrophes", () => {
    expect(speakable('Haiku 2 said "trust me" and *meant* it — I don\'t.')).toBe("Haiku two said trust me and meant it, I don't.");
    expect(speakable("Round 12, then 47 votes.")).toBe("Round twelve, then forty-seven votes.");
  });

  it("says shouted words plainly and keeps short acronyms", () => {
    expect(speakable("The result is WOLF, says GPT.")).toBe("The result is wolf, says GPT.");
  });

  it("leaves times and long numbers alone", () => {
    expect(speakable("At 3:00 we had 120 of them.")).toBe("At 3:00 we had 120 of them.");
  });
});
