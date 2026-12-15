import { ModelCallError, type ModelRequest } from "@ig/core/ports";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDeepSeekProvider } from "../src/deepseek-provider.ts";
import { createGeminiProvider } from "../src/gemini-provider.ts";
import { createKimiProvider } from "../src/kimi-provider.ts";
import { createOpenAIProvider } from "../src/openai-provider.ts";
import { providerSendsPictures, VISION_PROVIDERS } from "../src/providers.ts";

// OpenAI, Gemini and Kimi send pictures after the user text, including on a retry after running out of
// room. Requests without pictures send the exact same body as before. DeepSeek still refuses pictures.
// No network: fetch is replaced.

const request = (model: string, images?: ModelRequest["images"]): ModelRequest => ({
  model,
  system: [{ text: "rules" }],
  user: [{ text: "the log, then the request" }],
  ...(images ? { images } : {}),
  output: { name: "answer", schema: { type: "object" } },
  maxOutputTokens: 1000,
});

function fakeFetch(...replies: unknown[]) {
  const bodies: Record<string, unknown>[] = [];
  const fn = vi.fn(async (_url: string, init: { body: string }) => {
    bodies.push(JSON.parse(init.body));
    return new Response(JSON.stringify(replies[bodies.length - 1]), { status: 200 });
  });
  vi.stubGlobal("fetch", fn);
  return bodies;
}
afterEach(() => vi.unstubAllGlobals());

const SAMPLE_IMAGE = { mediaType: "image/jpeg" as const, data: "AAAA" };

describe("OpenAI adapter pictures", () => {
  const okReply = {
    status: "completed",
    output: [{ type: "message", content: [{ type: "output_text", text: '{"ok":true}' }] }],
    usage: { input_tokens: 100, output_tokens: 10 },
  };

  it("puts the picture part after the text when a request has one image", async () => {
    const bodies = fakeFetch(okReply);
    await createOpenAIProvider({ apiKey: "k" }).complete(request("gpt-6.2-sol", [SAMPLE_IMAGE]));
    expect(bodies).toHaveLength(1);
    expect(bodies[0]!.input).toEqual([
      {
        role: "developer",
        content: [{ type: "input_text", text: "rules", prompt_cache_breakpoint: { mode: "explicit" } }],
      },
      {
        role: "user",
        content: [
          { type: "input_text", text: "the log, then the request" },
          { type: "input_image", image_url: "data:image/jpeg;base64,AAAA" },
        ],
      },
    ]);
  });

  it("sends developer and user messages with no image parts when there are no images", async () => {
    const bodies = fakeFetch(okReply);
    await createOpenAIProvider({ apiKey: "k" }).complete(request("gpt-6.2-sol"));
    expect(bodies).toHaveLength(1);
    expect(bodies[0]!.input).toEqual([
      {
        role: "developer",
        content: [{ type: "input_text", text: "rules", prompt_cache_breakpoint: { mode: "explicit" } }],
      },
      {
        role: "user",
        content: [{ type: "input_text", text: "the log, then the request" }],
      },
    ]);
  });

  it("keeps the pictures on the retry after running out of room", async () => {
    const bodies = fakeFetch(
      { status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output: [{ type: "reasoning", summary: [{ type: "summary_text", text: "halfway" }] }], usage: { input_tokens: 100, output_tokens: 1000 } },
      okReply,
    );
    await createOpenAIProvider({ apiKey: "k" }).complete(request("gpt-6.2-sol", [SAMPLE_IMAGE]));
    expect(bodies).toHaveLength(2);
    const retryInput = bodies[1]!.input as { role: string; content: { type: string; text?: string; image_url?: string }[] }[];
    const user = retryInput[1]!;
    expect(user.role).toBe("user");
    expect(user.content[0]).toEqual({ type: "input_text", text: "the log, then the request" });
    expect(user.content[1]!.type).toBe("input_text");
    expect(user.content[1]!.text).toContain("You ran out of room before giving your answer.");
    expect(user.content[2]).toEqual({ type: "input_image", image_url: "data:image/jpeg;base64,AAAA" });
  });
});

describe("Gemini adapter pictures", () => {
  const okReply = {
    candidates: [{ content: { parts: [{ text: '{"ok":true}' }] }, finishReason: "STOP" }],
    usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 10 },
  };

  it("puts the inline_data picture part after the text when a request has one image", async () => {
    const bodies = fakeFetch(okReply);
    await createGeminiProvider({ apiKey: "k" }).complete(request("gemini-4-hydrogen", [SAMPLE_IMAGE]));
    expect(bodies).toHaveLength(1);
    expect(bodies[0]!.contents).toEqual([
      {
        role: "user",
        parts: [
          { text: "the log, then the request" },
          { inline_data: { mime_type: "image/jpeg", data: "AAAA" } },
        ],
      },
    ]);
  });

  it("sends the same text-only parts body as before when there are no images", async () => {
    const bodies = fakeFetch(okReply);
    await createGeminiProvider({ apiKey: "k" }).complete(request("gemini-4-hydrogen"));
    expect(bodies).toHaveLength(1);
    expect(bodies[0]!.contents).toEqual([{ role: "user", parts: [{ text: "the log, then the request" }] }]);
  });

  it("keeps the pictures on the retry after running out of room", async () => {
    const bodies = fakeFetch(
      { candidates: [{ content: { parts: [{ text: "halfway", thought: true }] }, finishReason: "MAX_TOKENS" }], usageMetadata: { promptTokenCount: 100, thoughtsTokenCount: 990, candidatesTokenCount: 0 } },
      okReply,
    );
    await createGeminiProvider({ apiKey: "k" }).complete(request("gemini-4-hydrogen", [SAMPLE_IMAGE]));
    expect(bodies).toHaveLength(2);
    const retryParts = (bodies[1]!.contents as { parts: Record<string, unknown>[] }[])[0]!.parts;
    expect(retryParts[0]!.text).toContain("You ran out of room before giving your answer.");
    expect(retryParts[1]).toEqual({ inline_data: { mime_type: "image/jpeg", data: "AAAA" } });
  });
});

describe("Kimi adapter pictures", () => {
  const okReply = {
    status: "completed",
    output: [{ type: "message", content: [{ type: "output_text", text: '{"ok":true}' }] }],
    usage: { input_tokens: 100, output_tokens: 10 },
  };

  it("puts the input_image part after the text when a request has one image", async () => {
    const bodies = fakeFetch(okReply);
    await createKimiProvider({ apiKey: "k" }).complete(request("kimi-k3.1-pro", [SAMPLE_IMAGE]));
    expect(bodies).toHaveLength(1);
    expect(bodies[0]!.input).toEqual([
      {
        type: "message",
        role: "user",
        content: [
          { type: "input_text", text: "the log, then the request" },
          { type: "input_image", image_url: "data:image/jpeg;base64,AAAA" },
        ],
      },
    ]);
  });

  it("sends the same plain-string input body as before when there are no images", async () => {
    const bodies = fakeFetch(okReply);
    await createKimiProvider({ apiKey: "k" }).complete(request("kimi-k3.1-pro"));
    expect(bodies).toHaveLength(1);
    expect(bodies[0]!.input).toBe("the log, then the request");
  });

  it("keeps the pictures on the retry after running out of room", async () => {
    const bodies = fakeFetch(
      { status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output: [{ type: "reasoning", summary: [{ type: "summary_text", text: "halfway" }] }], usage: { input_tokens: 100, output_tokens: 1000 } },
      okReply,
    );
    await createKimiProvider({ apiKey: "k" }).complete(request("kimi-k3.1-pro", [SAMPLE_IMAGE]));
    expect(bodies).toHaveLength(2);
    const retryInput = bodies[1]!.input as { type: string; role: string; content: { type: string; text?: string; image_url?: string }[] }[];
    expect(retryInput[0]!.content[0]!.type).toBe("input_text");
    expect(retryInput[0]!.content[0]!.text).toContain("You ran out of room before giving your answer.");
    expect(retryInput[0]!.content[1]).toEqual({ type: "input_image", image_url: "data:image/jpeg;base64,AAAA" });
  });
});

describe("adapters without vision keep refusing pictures", () => {
  it("DeepSeek refuses requests that carry images, and providerSendsPictures matches the list", async () => {
    await expect(createDeepSeekProvider({ apiKey: "k" }).complete(request("deepseek-v4-pro", [SAMPLE_IMAGE]))).rejects.toThrow(ModelCallError);
    expect(VISION_PROVIDERS).toEqual(["anthropic", "openai", "gemini", "kimi"]);
    for (const p of ["anthropic", "openai", "gemini", "kimi"]) expect(providerSendsPictures(p)).toBe(true);
    expect(providerSendsPictures("deepseek")).toBe(false);
  });
});
