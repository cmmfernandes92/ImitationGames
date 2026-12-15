import {
  ModelCallError,
  type ModelProvider,
  type ModelRequest,
  type ModelReply,
  type ModelUsage,
  type PromptBlock,
  type ToolSession,
  type ToolSessionInput,
  type ToolSessionProvider,
  type ToolSessionStart,
  type ToolTurn,
} from "@ig/core/ports";

/**
 * USD per million tokens, Standard tier. Source: developers.openai.com/api/docs/pricing, checked 23 Nov 2026.
 * Output includes reasoning tokens. Prompts over 272k input tokens cost more; ours never get near that.
 */
interface Price {
  readonly input: number;
  readonly output: number;
  /** Cache hits, as a fraction of the input price. */
  readonly cacheReadFactor: number;
}

/** Writing a prompt prefix to the cache (default 30-minute lifetime) costs 1.25x the input price. */
const CACHE_WRITE_FACTOR = 1.25;

const PRICES: Readonly<Record<string, Price>> = {
  "gpt-6.3-astra": { input: 8, output: 40, cacheReadFactor: 0.05 },
  "gpt-6.2-astra": { input: 8, output: 40, cacheReadFactor: 0.05 },
  "gpt-6.2-sol": { input: 2, output: 10, cacheReadFactor: 0.05 },
  "gpt-6.1-terra": { input: 1, output: 5, cacheReadFactor: 0.05 },
  "gpt-6-luna": { input: 0.1, output: 0.5, cacheReadFactor: 0.1 },
};

export function openaiCost(model: string, usage: ModelUsage): number {
  const price = PRICES[model];
  if (!price) return Number.NaN;
  return (
    (usage.input * price.input +
      usage.cacheRead * price.input * price.cacheReadFactor +
      usage.cacheWrite * price.input * CACHE_WRITE_FACTOR +
      usage.output * price.output) /
    1_000_000
  );
}

export interface OpenAIProviderOptions {
  readonly apiKey: string;
  /** Retries for 429, 5xx and connection errors, with backoff. */
  readonly maxRetries?: number;
  /** Time limit for one HTTP attempt; a call that runs over fails without a retry. Default 4 minutes. */
  readonly timeoutMs?: number;
}

const URL = "https://api.openai.com/v1/responses";
const text = (blocks: readonly PromptBlock[]) => blocks.map((b) => b.text).join("\n\n");

/**
 * Log blocks per cache chunk, counted from the start of the log. One call's write points are the
 * next call's breakpoints as long as a seat's log grows by fewer than two chunks between its calls.
 */
const CHUNK = 16;
/**
 * A log block this long gets a breakpoint of its own right after it. An aftermath's log opens with a
 * whole match record: while that log is shorter than a chunk its only other breakpoint moves with
 * every line, so without this one the record would never be read from the cache.
 */
const LONG_BLOCK_CHARS = 8_000;
const EXPLICIT = { mode: "explicit" } as const;

interface InputTextPart {
  readonly type: "input_text";
  readonly text: string;
  readonly prompt_cache_breakpoint?: typeof EXPLICIT;
}

/**
 * Splits user blocks into `input_text` parts for explicit prompt caching: fixed `CHUNK`-sized log
 * chunks counted from the start (breakpoints on the last two whole chunks and the last chunk),
 * followed by the tail after the last cache-marked block with no breakpoint. The first block of
 * `LONG_BLOCK_CHARS` or more also ends a part, with a breakpoint in place of the older whole chunk's:
 * the log only grows, so that breakpoint never moves. Each part except the
 * last ends with the `"\n\n"` separator so concatenating all parts reproduces `text(blocks)` verbatim
 * while keeping chunk boundaries stable across calls (OpenAI matches cached prefixes only at a
 * request's own breakpoints).
 */
function userTextParts(blocks: readonly PromptBlock[]): InputTextPart[] {
  if (blocks.length === 0) return [{ type: "input_text", text: "" }];
  let lastCached = -1;
  for (let i = blocks.length - 1; i >= 0; i--) {
    if (blocks[i]!.cache) {
      lastCached = i;
      break;
    }
  }
  const log = lastCached >= 0 ? blocks.slice(0, lastCached + 1) : [];
  const tail = blocks.slice(lastCached + 1);
  const wholeChunks = Math.floor(log.length / CHUNK);
  const long = log.findIndex((b) => b.text.length >= LONG_BLOCK_CHARS);
  const movingWholeChunks = long >= 0 ? 1 : 2;

  const entries: { readonly blocks: readonly PromptBlock[]; readonly breakpoint: boolean }[] = [];
  for (let start = 0, idx = 0; start < log.length; start += CHUNK, idx++) {
    const end = Math.min(start + CHUNK, log.length);
    const breakpoint = (idx < wholeChunks && idx >= wholeChunks - movingWholeChunks) || end === log.length;
    if (long >= start && long < end - 1) {
      entries.push({ blocks: log.slice(start, long + 1), breakpoint: true }, { blocks: log.slice(long + 1, end), breakpoint });
    } else {
      entries.push({ blocks: log.slice(start, end), breakpoint: breakpoint || long === end - 1 });
    }
  }
  if (tail.length > 0) entries.push({ blocks: tail, breakpoint: false });

  return entries.map((entry, idx) => ({
    type: "input_text",
    text: text(entry.blocks) + (idx < entries.length - 1 ? "\n\n" : ""),
    ...(entry.breakpoint ? { prompt_cache_breakpoint: EXPLICIT } : {}),
  }));
}

/** Pictures after the text, never cached (ADR 30, Proposed). */
function pictures(images: ModelRequest["images"]): { readonly type: "input_image"; readonly image_url: string }[] {
  return (images ?? []).map((i) => ({ type: "input_image", image_url: `data:${i.mediaType};base64,${i.data}` }));
}

interface OpenAIResponse {
  model?: string;
  status?: string;
  incomplete_details?: { reason?: string } | null;
  output?: OpenAIItem[];
  usage?: {
    input_tokens?: number;
    /** Both are part of `input_tokens`. */
    input_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number };
    output_tokens?: number;
    output_tokens_details?: { reasoning_tokens?: number };
  };
  error?: { message?: string; type?: string; code?: string } | null;
}

/** One output item. A tool session sends every item back exactly as it came, so unknown fields are kept. */
interface OpenAIItem {
  type: string;
  summary?: { type: string; text?: string }[];
  content?: { type: string; text?: string; refusal?: string }[];
  /** On `function_call` items. */
  call_id?: string;
  name?: string;
  arguments?: string;
  [field: string]: unknown;
}

/** How much of a cut-off attempt's text goes back to the model on the retry. */
const TAIL_CHARS = 6000;
/** Said to a model that ran out of room. It never mentions thinking or reasoning (ADR 23). */
const RAN_OUT = "You ran out of room before giving your answer. Give it now: fill in the form directly, and keep it brief.";

interface Attempt {
  readonly model: string;
  readonly text: string;
  readonly stopReason: string;
  readonly thinking: string;
  readonly usage: ModelUsage;
}

/**
 * The OpenAI provider adapter, on the Responses API over REST (no SDK). Structured output goes
 * through `text.format` as a JSON schema, not strict: strict mode wants every property required,
 * and the speech form has optional fields; the runner's Zod check validates every answer anyway
 * (ADR 8). Caching on `complete()` is explicit (`prompt_cache_options: { mode: "explicit" }`): the
 * system prompt goes first in a `developer` message (top-level `instructions` is billed uncached on
 * GPT-6.2), and the log is split into fixed `CHUNK`-block parts from the start with breakpoints on
 * the last two whole chunks and the last chunk (at most 4 breakpoints including the system prompt).
 * Reasoning summaries go to telemetry only (ADR 23). `max_output_tokens` covers the model's own
 * thinking and the answer together.
 *
 * A model that runs out of room before answering is retried once, here, at low effort, with the
 * tail of where it had got to and a plain request to fill in the form appended as an extra user
 * part so the first attempt's cache stays intact. Every HTTP attempt has a time limit (ADR 25).
 */
export function createOpenAIProvider(options: OpenAIProviderOptions): ModelProvider & ToolSessionProvider {
  const maxRetries = options.maxRetries ?? 6;
  const timeoutMs = options.timeoutMs ?? 240_000;

  async function attempt(
    call: ModelRequest,
    userParts: readonly InputTextPart[],
    effort: string | undefined,
    retryNote?: string,
  ): Promise<Attempt> {
    const images = pictures(call.images);
    const userContent = [
      ...userParts,
      ...(retryNote ? [{ type: "input_text" as const, text: retryNote }] : []),
      ...images,
    ];
    const body = JSON.stringify({
      model: call.model,
      input: [
        {
          role: "developer",
          content: [{ type: "input_text", text: text(call.system), prompt_cache_breakpoint: EXPLICIT }],
        },
        {
          role: "user",
          content: userContent,
        },
      ],
      prompt_cache_options: EXPLICIT,
      max_output_tokens: call.maxOutputTokens,
      // OpenAI's effort levels match ours one for one.
      reasoning: { summary: "auto", ...(effort ? { effort } : {}) },
      text: { format: { type: "json_schema", name: call.output.name, schema: call.output.schema, strict: false } },
      store: false,
    });
    const json = await post(body, options.apiKey, maxRetries, timeoutMs, call.signal);
    const cached = json.usage?.input_tokens_details?.cached_tokens ?? 0;
    const written = json.usage?.input_tokens_details?.cache_write_tokens ?? 0;
    const items = json.output ?? [];
    const content = items.filter((i) => i.type === "message").flatMap((i) => i.content ?? []);
    return {
      model: json.model ?? call.model,
      text: content.filter((c) => c.type === "output_text").map((c) => c.text ?? "").join(""),
      stopReason: stopReason(json, content.some((c) => c.type === "refusal")),
      thinking: items
        .filter((i) => i.type === "reasoning")
        .flatMap((i) => i.summary ?? [])
        .map((t) => t.text ?? "")
        .join("\n\n")
        .trim(),
      usage: {
        input: (json.usage?.input_tokens ?? 0) - cached - written,
        output: json.usage?.output_tokens ?? 0,
        cacheRead: cached,
        cacheWrite: written,
        thinking: json.usage?.output_tokens_details?.reasoning_tokens ?? 0,
      },
    };
  }

  return {
    name: "openai",
    async complete(call: ModelRequest): Promise<ModelReply> {
      if (!PRICES[call.model]) throw new ModelCallError(`no price for ${call.model} in the OpenAI adapter`, { fatal: true });
      const started = performance.now();
      const userParts = userTextParts(call.user);
      const attempts = [await attempt(call, userParts, call.effort)];
      const first = attempts[0]!;
      if (first.stopReason === "max_tokens") {
        const tail = first.thinking.slice(-TAIL_CHARS);
        const retryNote = `\n\n${RAN_OUT}${tail ? `\n\nWhere you had got to before you ran out of room:\n\n${tail}` : ""}`;
        try {
          attempts.push(await attempt(call, userParts, "low", retryNote));
        } catch (err) {
          // The first attempt was billed: keep its cost on the error, so the spend cap counts it.
          if (!(err instanceof ModelCallError)) throw err;
          const spent = { usage: first.usage, costUsd: openaiCost(call.model, first.usage) };
          throw new ModelCallError(err.message, { fatal: err.fatal, ...(err.status ? { status: err.status } : {}), spent });
        }
      }
      const last = attempts.at(-1)!;
      const usage: ModelUsage = {
        input: attempts.reduce((n, a) => n + a.usage.input, 0),
        output: attempts.reduce((n, a) => n + a.usage.output, 0),
        cacheRead: attempts.reduce((n, a) => n + a.usage.cacheRead, 0),
        cacheWrite: attempts.reduce((n, a) => n + a.usage.cacheWrite, 0),
        thinking: attempts.reduce((n, a) => n + (a.usage.thinking ?? 0), 0),
      };
      const thinking = attempts.map((a) => a.thinking).filter(Boolean).join("\n\n[ran out of room; asked to answer]\n\n");
      return {
        model: last.model,
        text: last.text,
        stopReason: last.stopReason,
        ...(thinking ? { thinkingSummary: thinking } : {}),
        usage,
        costUsd: openaiCost(call.model, usage),
        latencyMs: Math.round(performance.now() - started),
      };
    },

    /**
     * A native tool session for memory sessions (ADR 26), on the Responses API with `store: false`.
     * Every turn sends the whole session: each output item goes back exactly as returned, ids and
     * encrypted reasoning included, which is how OpenAI keeps the model's reasoning across turns
     * without storing anything. Results go back as `function_call_output` items. Caching is
     * automatic. A turn that runs out of room comes back as `max_tokens`, with no retry (ADR 26).
     */
    startToolSession(start: ToolSessionStart): ToolSession {
      const tools = start.tools.map((t) => ({ type: "function", name: t.name, description: t.description, parameters: t.parameters }));
      let input: OpenAIItem[] = [userMessage(start.firstMessage)];
      let turns = 0;
      return {
        async next(next?: ToolSessionInput): Promise<ToolTurn> {
          if (!PRICES[start.model]) throw new ModelCallError(`no price for ${start.model} in the OpenAI adapter`, { fatal: true });
          if ((turns === 0) !== (next === undefined)) throw new Error("a tool session's first turn takes no input, and every later turn needs one");
          // Committed only when the turn succeeds, so a failed turn can be sent again.
          const sent = next ? [...input, ...inputItems(next)] : input;
          const started = performance.now();
          const body = JSON.stringify({
            model: start.model,
            instructions: start.system,
            input: sent,
            tools,
            max_output_tokens: start.maxOutputTokens,
            reasoning: { summary: "auto", ...(start.effort ? { effort: start.effort } : {}) },
            store: false,
            include: ["reasoning.encrypted_content"],
          });
          const json = await post(body, options.apiKey, maxRetries, timeoutMs, start.signal);
          const items = json.output ?? [];
          input = [...sent, ...items];
          turns++;
          const cached = json.usage?.input_tokens_details?.cached_tokens ?? 0;
          const written = json.usage?.input_tokens_details?.cache_write_tokens ?? 0;
          const usage: ModelUsage = {
            input: (json.usage?.input_tokens ?? 0) - cached - written,
            output: json.usage?.output_tokens ?? 0,
            cacheRead: cached,
            cacheWrite: written,
            thinking: json.usage?.output_tokens_details?.reasoning_tokens ?? 0,
          };
          const calls = items.filter((i) => i.type === "function_call").map((i) => ({ id: i.call_id ?? "", name: i.name ?? "", args: parseArguments(i.arguments) }));
          const content = items.filter((i) => i.type === "message").flatMap((i) => i.content ?? []);
          const thinking = items
            .filter((i) => i.type === "reasoning")
            .flatMap((i) => i.summary ?? [])
            .map((t) => t.text ?? "")
            .join("\n\n")
            .trim();
          const stop = stopReason(json, content.some((c) => c.type === "refusal"));
          return {
            model: json.model ?? start.model,
            calls,
            text: content.filter((c) => c.type === "output_text").map((c) => c.text ?? "").join(""),
            ...(thinking ? { thinkingSummary: thinking } : {}),
            stopReason: stop === "end_turn" && calls.length ? "tool_use" : stop,
            usage,
            costUsd: openaiCost(start.model, usage),
            latencyMs: Math.round(performance.now() - started),
          };
        },
      };
    },
  };
}

const userMessage = (text: string): OpenAIItem => ({ type: "message", role: "user", content: [{ type: "input_text", text }] });

/** A tool session's input as Responses API items: the last turn's results, or a plain user message. */
function inputItems(input: ToolSessionInput): OpenAIItem[] {
  if (input.kind === "message") return [userMessage(input.text)];
  return input.results.map((r) => ({ type: "function_call_output", call_id: r.callId, output: r.output }));
}

/**
 * A call's arguments arrive as a JSON string. Arguments that aren't a JSON object are kept whole
 * under `_raw`, so the call fails its tool's schema check and telemetry shows what was sent.
 */
function parseArguments(args: string | undefined): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(args ?? "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch {
    // Kept raw below.
  }
  return { _raw: args ?? "" };
}

/** The port's stop reasons use Anthropic's words ("end_turn" is a finished answer). */
function stopReason(json: OpenAIResponse, refused: boolean): string {
  if (refused) return "refusal";
  if (json.status === "completed") return "end_turn";
  if (json.status === "incomplete" && json.incomplete_details?.reason === "max_output_tokens") return "max_tokens";
  return `openai:${json.status ?? "unknown"}${json.incomplete_details?.reason ? `:${json.incomplete_details.reason}` : ""}`;
}

async function post(body: string, apiKey: string, maxRetries: number, timeoutMs: number, signal: AbortSignal | undefined): Promise<OpenAIResponse> {
  const redact = (s: string) => (apiKey ? s.replaceAll(apiKey, "[redacted]") : s);
  for (let attempt = 0; ; attempt++) {
    let status = 0;
    let message: string;
    const timeout = AbortSignal.timeout(timeoutMs);
    try {
      const res = await fetch(URL, {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        body,
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      status = res.status;
      const json = (await res.json()) as OpenAIResponse;
      if (res.ok) return json;
      message = `OpenAI API ${status}: ${json.error?.type ?? ""} ${json.error?.message ?? ""}`.trim();
      // A bad key, missing access or a malformed request fails the same way for every seat.
      if ([400, 401, 403, 404].includes(status)) throw new ModelCallError(redact(message), { fatal: true, status });
    } catch (err) {
      if (err instanceof ModelCallError) throw err;
      if (signal?.aborted) throw new ModelCallError(redact(err instanceof Error ? err.message : String(err)), { fatal: false });
      if (timeout.aborted) throw new ModelCallError(`OpenAI API: no answer within ${Math.round(timeoutMs / 1000)} s`, { fatal: false });
      message = err instanceof Error ? err.message : String(err);
    }
    if (attempt >= maxRetries) throw new ModelCallError(redact(message), { fatal: false, ...(status ? { status } : {}) });
    await new Promise((resolve) => setTimeout(resolve, Math.min(30_000, 1000 * 2 ** attempt) * (0.5 + Math.random())));
  }
}
