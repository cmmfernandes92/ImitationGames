import type { ModelRequest, PromptBlock } from "@ig/core/ports";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createOpenAIProvider } from "../src/openai-provider.ts";

/**
 * Explicit prompt caching in the OpenAI Responses adapter (`complete()`): developer message for
 * system instructions, start-counted 16-block log chunks with at most 4 breakpoints per request,
 * exact text concatenation, picture placement, and out-of-room retry preservation. No network.
 */

interface SentPart {
  readonly type: string;
  readonly text?: string;
  readonly image_url?: string;
  readonly prompt_cache_breakpoint?: { readonly mode: string };
}

interface SentMessage {
  readonly role: string;
  readonly content: readonly SentPart[];
}

interface SentBody {
  readonly model: string;
  readonly instructions?: unknown;
  readonly prompt_cache_options?: { readonly mode: string };
  readonly input: readonly SentMessage[];
  readonly max_output_tokens: number;
  readonly reasoning: { readonly summary: string; readonly effort?: string };
  readonly text: { readonly format: Record<string, unknown> };
  readonly store: boolean;
}

const OK_REPLY = {
  status: "completed",
  output: [{ type: "message", content: [{ type: "output_text", text: '{"ok":true}' }] }],
  usage: { input_tokens: 100, output_tokens: 10 },
};

const RAN_OUT_REPLY = {
  status: "incomplete",
  incomplete_details: { reason: "max_output_tokens" },
  output: [{ type: "reasoning", summary: [{ type: "summary_text", text: "weighing two suspects" }] }],
  usage: { input_tokens: 100, output_tokens: 1000 },
};

function fakeFetch(...replies: unknown[]): SentBody[] {
  const bodies: SentBody[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: { body: string }) => {
      bodies.push(JSON.parse(init.body) as SentBody);
      return new Response(JSON.stringify(replies[bodies.length - 1] ?? OK_REPLY), { status: 200 });
    }),
  );
  return bodies;
}

afterEach(() => vi.unstubAllGlobals());

function makeLogBlocks(logCount: number, withTail = true): PromptBlock[] {
  const blocks: PromptBlock[] = [];
  for (let i = 0; i < logCount; i++) {
    // Mirror the renderer: mark the last log block (and optionally an interior end-counted block).
    const cache = i === logCount - 1 || (logCount > 20 && i === logCount - 17);
    blocks.push({ text: `line ${i}\n`, ...(cache ? { cache: true } : {}) });
  }
  if (withTail) blocks.push({ text: "Your turn. Answer now." });
  return blocks;
}

function makeRequest(user: readonly PromptBlock[], extra: Partial<ModelRequest> = {}): ModelRequest {
  return {
    model: "gpt-6.2-astra",
    system: [{ text: "rules", cache: true }, { text: "persona" }],
    user,
    output: { name: "answer", schema: { type: "object" } },
    maxOutputTokens: 2000,
    effort: "medium",
    ...extra,
  };
}

function breakpointCount(body: SentBody): number {
  return body.input.flatMap((m) => m.content).filter((p) => p.prompt_cache_breakpoint !== undefined).length;
}

describe("OpenAI explicit prompt caching", () => {
  it("sends no instructions, explicit cache mode, and system in a developer message with a breakpoint", async () => {
    const bodies = fakeFetch(OK_REPLY);
    await createOpenAIProvider({ apiKey: "k" }).complete(makeRequest(makeLogBlocks(20)));
    expect(bodies).toHaveLength(1);
    const body = bodies[0]!;
    expect(body.instructions).toBeUndefined();
    expect("instructions" in body).toBe(false);
    expect(body.prompt_cache_options).toEqual({ mode: "explicit" });
    expect(body.store).toBe(false);
    expect(body.reasoning).toEqual({ summary: "auto", effort: "medium" });
    expect(body.max_output_tokens).toBe(2000);
    expect(body.text.format).toEqual({ type: "json_schema", name: "answer", schema: { type: "object" }, strict: false });
    expect(body.input[0]).toEqual({
      role: "developer",
      content: [{ type: "input_text", text: "rules\n\npersona", prompt_cache_breakpoint: { mode: "explicit" } }],
    });
  });

  it("chunks a 40-block log + tail into 0-15, 16-31, 32-39 (all with breakpoints) then tail (none), 4 breakpoints total", async () => {
    const user = makeLogBlocks(40);
    const bodies = fakeFetch(OK_REPLY);
    await createOpenAIProvider({ apiKey: "k" }).complete(makeRequest(user));
    const body = bodies[0]!;
    const parts = body.input[1]!.content;
    expect(parts).toHaveLength(4);
    expect(parts[0]!.text).toBe(`${user.slice(0, 16).map((b) => b.text).join("\n\n")}\n\n`);
    expect(parts[1]!.text).toBe(`${user.slice(16, 32).map((b) => b.text).join("\n\n")}\n\n`);
    expect(parts[2]!.text).toBe(`${user.slice(32, 40).map((b) => b.text).join("\n\n")}\n\n`);
    expect(parts[3]!.text).toBe("Your turn. Answer now.");
    expect(parts.map((p) => p.prompt_cache_breakpoint)).toEqual([
      { mode: "explicit" },
      { mode: "explicit" },
      { mode: "explicit" },
      undefined,
    ]);
    expect(breakpointCount(body)).toBe(4);
    expect(parts.map((p) => p.text).join("")).toBe(user.map((b) => b.text).join("\n\n"));
  });

  it("for a 70-block log, chunks into 5 log parts and puts breakpoints only on 32-47, 48-63, and 64-69", async () => {
    const user = makeLogBlocks(70);
    const bodies = fakeFetch(OK_REPLY);
    await createOpenAIProvider({ apiKey: "k" }).complete(makeRequest(user));
    const body = bodies[0]!;
    const parts = body.input[1]!.content;
    expect(parts).toHaveLength(6); // 5 log chunks + 1 tail
    expect(parts[0]!.text).toBe(`${user.slice(0, 16).map((b) => b.text).join("\n\n")}\n\n`);
    expect(parts[1]!.text).toBe(`${user.slice(16, 32).map((b) => b.text).join("\n\n")}\n\n`);
    expect(parts[2]!.text).toBe(`${user.slice(32, 48).map((b) => b.text).join("\n\n")}\n\n`);
    expect(parts[3]!.text).toBe(`${user.slice(48, 64).map((b) => b.text).join("\n\n")}\n\n`);
    expect(parts[4]!.text).toBe(`${user.slice(64, 70).map((b) => b.text).join("\n\n")}\n\n`);
    expect(parts[5]!.text).toBe("Your turn. Answer now.");
    expect(parts.map((p) => p.prompt_cache_breakpoint)).toEqual([
      undefined,
      undefined,
      { mode: "explicit" },
      { mode: "explicit" },
      { mode: "explicit" },
      undefined,
    ]);
    expect(breakpointCount(body)).toBe(4);
    expect(parts.map((p) => p.text).join("")).toBe(user.map((b) => b.text).join("\n\n"));
  });

  it("for a 64-block log, puts breakpoints only on 32-47 and 48-63 (3 total including system)", async () => {
    const user = makeLogBlocks(64);
    const bodies = fakeFetch(OK_REPLY);
    await createOpenAIProvider({ apiKey: "k" }).complete(makeRequest(user));
    const body = bodies[0]!;
    const parts = body.input[1]!.content;
    expect(parts).toHaveLength(5); // 4 whole log chunks + 1 tail
    expect(parts.map((p) => p.prompt_cache_breakpoint)).toEqual([
      undefined,
      undefined,
      { mode: "explicit" },
      { mode: "explicit" },
      undefined,
    ]);
    expect(breakpointCount(body)).toBe(3);
    expect(parts.map((p) => p.text).join("")).toBe(user.map((b) => b.text).join("\n\n"));
  });

  it("puts pictures after the tail part", async () => {
    const user = makeLogBlocks(20);
    const bodies = fakeFetch(OK_REPLY);
    await createOpenAIProvider({ apiKey: "k" }).complete(
      makeRequest(user, { images: [{ mediaType: "image/jpeg", data: "BBBB" }] }),
    );
    const parts = bodies[0]!.input[1]!.content;
    expect(parts).toHaveLength(4); // 0-15, 16-19, tail, image
    expect(parts[2]).toEqual({ type: "input_text", text: "Your turn. Answer now." });
    expect(parts[3]).toEqual({ type: "input_image", image_url: "data:image/jpeg;base64,BBBB" });
  });

  it("appends the out-of-room retry as one extra uncached part after the tail, keeping prior parts identical", async () => {
    const user = makeLogBlocks(40);
    const bodies = fakeFetch(RAN_OUT_REPLY, OK_REPLY);
    await createOpenAIProvider({ apiKey: "k" }).complete(makeRequest(user));
    expect(bodies).toHaveLength(2);
    const first = bodies[0]!;
    const retry = bodies[1]!;

    expect(retry.input[0]).toEqual(first.input[0]);
    expect(retry.reasoning).toEqual({ summary: "auto", effort: "low" });
    const firstParts = first.input[1]!.content;
    const retryParts = retry.input[1]!.content;
    expect(retryParts).toHaveLength(firstParts.length + 1);
    expect(retryParts.slice(0, firstParts.length)).toEqual(firstParts);

    const added = retryParts.at(-1)!;
    expect(added.type).toBe("input_text");
    expect(added.prompt_cache_breakpoint).toBeUndefined();
    expect(added.text).toContain("You ran out of room before giving your answer.");
    expect(added.text).toContain("weighing two suspects");
    expect(retryParts.map((p) => p.text).join("")).toBe(
      `${user.map((b) => b.text).join("\n\n")}\n\nYou ran out of room before giving your answer. Give it now: fill in the form directly, and keep it brief.\n\nWhere you had got to before you ran out of room:\n\nweighing two suspects`,
    );
    expect(breakpointCount(retry)).toBe(breakpointCount(first));
  });

  it("keeps one breakpoint right after a whole match record however the log grows, within 4 in all", async () => {
    const provider = createOpenAIProvider({ apiKey: "k" });
    const record = "R".repeat(10_000);
    for (const at of [0, 2, 15]) {
      const prefix = [...Array.from({ length: at }, (_, i) => `line ${i}\n`), record].join("\n\n");
      for (const logCount of [at + 1, at + 2, at + 13, 31, 32, 33, 48, 70]) {
        const user = makeLogBlocks(logCount).map((b, i) => (i === at ? { ...b, text: record } : b));
        const bodies = fakeFetch(OK_REPLY);
        await provider.complete(makeRequest(user));
        const parts = bodies[0]!.input[1]!.content;
        let soFar = "";
        const marked = parts.flatMap((p) => {
          soFar += p.text ?? "";
          return p.prompt_cache_breakpoint ? [soFar.trimEnd()] : [];
        });
        expect(marked, `record at ${at}, ${logCount} lines`).toContain(prefix);
        expect(breakpointCount(bodies[0]!)).toBeLessThanOrEqual(4);
        expect(soFar).toBe(user.map((b) => b.text).join("\n\n"));
      }
    }
  });

  it("never exceeds 4 breakpoints and always concatenates exactly to joined user text across log sizes", async () => {
    const provider = createOpenAIProvider({ apiKey: "k" });
    for (const logCount of [0, 1, 15, 16, 17, 31, 32, 33, 47, 48, 49, 64, 70, 99, 120]) {
      for (const withTail of [true, false]) {
        const user = makeLogBlocks(logCount, withTail);
        const bodies = fakeFetch(OK_REPLY);
        await provider.complete(makeRequest(user));
        const body = bodies[0]!;
        const bp = breakpointCount(body);
        expect(bp).toBeGreaterThanOrEqual(1);
        expect(bp).toBeLessThanOrEqual(4);
        const joined = body.input[1]!.content.map((p) => p.text ?? "").join("");
        expect(joined).toBe(user.map((b) => b.text).join("\n\n"));
      }
    }
  });
});
