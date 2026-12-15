import type { ModelEffort } from "@ig/core/domain";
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
 * USD per million tokens, paid Standard tier. Source: aistudio.google.com/docs/pricing, checked 23 Nov 2026.
 * Output includes thinking tokens. Carbon and Argon double from 1 Dec 2026.
 */
interface Price {
  readonly input: number;
  readonly output: number;
  /** Implicit-cache hits, as a fraction of the input price. */
  readonly cacheReadFactor: number;
  /** Cache writes, as a fraction of the input price; absent where writes are free and not counted. */
  readonly cacheWriteFactor?: number;
}
interface PriceSchedule {
  readonly base: Price;
  /** Prices that apply from these UTC dates on, oldest first. */
  readonly changes?: readonly { readonly date: string; readonly price: Price }[];
}

/**
 * From 12 Jan 2027 every Gemini 4 cache write costs 1.25x input (aistudio.google.com/docs/caching).
 * Batch jobs are exempt, but we send none.
 */
const GEMINI_4_PAID_WRITES = "2027-01-12";
const paidWrites = (price: Price): { readonly date: string; readonly price: Price } => ({ date: GEMINI_4_PAID_WRITES, price: { ...price, cacheWriteFactor: 1.25 } });

const CARBON_DEC: Price = { input: 4, output: 20, cacheReadFactor: 0.05 };
const NEON: Price = { input: 3, output: 15, cacheReadFactor: 0.05 };
const HYDROGEN: Price = { input: 1.5, output: 7.5, cacheReadFactor: 0.05 };

const PRICES: Readonly<Record<string, PriceSchedule>> = {
  "gemini-4-carbon": { base: { input: 2, output: 10, cacheReadFactor: 0.05 }, changes: [{ date: "2026-12-01", price: CARBON_DEC }, paidWrites(CARBON_DEC)] },
  "gemini-4-argon": { base: { input: 2, output: 10, cacheReadFactor: 0.05 }, changes: [{ date: "2026-12-01", price: CARBON_DEC }, paidWrites(CARBON_DEC)] },
  "gemini-4-neon": { base: NEON, changes: [paidWrites(NEON)] },
  "gemini-4-hydrogen": { base: HYDROGEN, changes: [paidWrites(HYDROGEN)] },
  // Introductory rate through 31 Dec 2026, then double. Gemini 3.x writes stay free.
  "gemini-3.8-flash": { base: { input: 0.75, output: 3.75, cacheReadFactor: 0.1 }, changes: [{ date: "2027-01-01", price: { input: 1.5, output: 7.5, cacheReadFactor: 0.1 } }] },
  "gemini-3.5-flash-lite": { base: { input: 0.3, output: 2.5, cacheReadFactor: 0.1 } },
};

function priceAt(model: string, at: Date): Price | undefined {
  const schedule = PRICES[model];
  if (!schedule) return undefined;
  const day = at.toISOString().slice(0, 10);
  return (schedule.changes ?? []).filter((c) => day >= c.date).at(-1)?.price ?? schedule.base;
}

export function geminiCost(model: string, usage: ModelUsage, at: Date = new Date()): number {
  const price = priceAt(model, at);
  if (!price) return Number.NaN;
  return (
    (usage.input * price.input +
      usage.cacheRead * price.input * price.cacheReadFactor +
      usage.cacheWrite * price.input * (price.cacheWriteFactor ?? 1) +
      usage.output * price.output) /
    1_000_000
  );
}

/** Gemini 4's smallest prompt for implicit caching (aistudio.google.com/docs/caching). */
const MIN_CACHED_PROMPT = 4096;

/**
 * Splits Gemini's usage into ours. Gemini reports cache hits but not cache writes, so where writes
 * are paid they are estimated as every prompt token not read from the cache, once the prompt is
 * long enough to cache. That is an upper bound: Google may leave a short tail of the prompt
 * unwritten, so a cost can come out slightly high, never low (the spend cap stays safe).
 */
export function geminiUsage(model: string, meta: NonNullable<GeminiResponse["usageMetadata"]>, at: Date = new Date()): ModelUsage {
  const prompt = meta.promptTokenCount ?? 0;
  const cached = meta.cachedContentTokenCount ?? 0;
  const thinking = meta.thoughtsTokenCount ?? 0;
  const fresh = prompt - cached;
  const written = priceAt(model, at)?.cacheWriteFactor !== undefined && prompt >= MIN_CACHED_PROMPT ? fresh : 0;
  return { input: fresh - written, output: (meta.candidatesTokenCount ?? 0) + thinking, cacheRead: cached, cacheWrite: written, thinking };
}

/** Gemini's thinking levels. Our extra levels map to its highest. */
const THINKING_LEVEL: Readonly<Record<ModelEffort, string>> = { low: "low", medium: "medium", high: "high", xhigh: "high", max: "high" };

export interface GeminiProviderOptions {
  readonly apiKey: string;
  /** Retries for 429, 5xx and connection errors, with backoff. */
  readonly maxRetries?: number;
  /** Time limit for one HTTP attempt; a call that runs over fails without a retry. Default 4 minutes. */
  readonly timeoutMs?: number;
}

const BASE = "https://generativelanguage.googleapis.com/v1beta";
const text = (blocks: readonly PromptBlock[]) => blocks.map((b) => b.text).join("\n\n");

/** Pictures after the text, never cached (ADR 30, Proposed). */
function pictures(images: ModelRequest["images"]): { readonly inline_data: { readonly mime_type: string; readonly data: string } }[] {
  return (images ?? []).map((i) => ({ inline_data: { mime_type: i.mediaType, data: i.data } }));
}

/** One part of a turn. A tool session sends the model's parts back exactly as they came (thought signatures included), so unknown fields are kept. */
interface GeminiPart {
  text?: string;
  thought?: boolean;
  /** Gemini has sent no call ids so far; one is used if it ever does. */
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
  [field: string]: unknown;
}

interface GeminiContent {
  role: string;
  parts: GeminiPart[];
}

interface GeminiResponse {
  candidates?: { content?: { role?: string; parts?: GeminiPart[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; cachedContentTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  modelVersion?: string;
  error?: { code?: number; message?: string; status?: string };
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
 * The Gemini provider adapter, on the REST generateContent endpoint (no SDK).
 * Structured output goes through `responseJsonSchema`. Caching is Gemini's implicit caching: the
 * system instruction comes first and is identical across an episode's calls (docs/models.md: Gemini 4
 * only hits on identical requests at the moment). From 12 Jan 2027 Gemini 4 cache writes are paid
 * and counted (`geminiUsage`); caching stays on, since no call opts out. Thought summaries are asked for and go to
 * telemetry only (ADR 23). `maxOutputTokens` covers thinking and answer together.
 *
 * A model that runs out of room before answering is retried once, here, at low thinking, with the
 * tail of where it had got to and a plain request to fill in the form. Every HTTP attempt has a
 * time limit (ADR 25).
 */
export function createGeminiProvider(options: GeminiProviderOptions): ModelProvider & ToolSessionProvider {
  const maxRetries = options.maxRetries ?? 6;
  const timeoutMs = options.timeoutMs ?? 240_000;

  async function attempt(call: ModelRequest, user: string, level: string | undefined): Promise<Attempt> {
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: text(call.system) }] },
      contents: [{ role: "user", parts: [{ text: user }, ...pictures(call.images)] }],
      generationConfig: {
        maxOutputTokens: call.maxOutputTokens,
        responseMimeType: "application/json",
        responseJsonSchema: call.output.schema,
        thinkingConfig: { includeThoughts: true, ...(level ? { thinkingLevel: level } : {}) },
      },
    });
    const json = await post(`${BASE}/models/${call.model}:generateContent`, body, options.apiKey, maxRetries, timeoutMs, call.signal);
    const candidate = json.candidates?.[0];
    const parts = candidate?.content?.parts ?? [];
    return {
      model: json.modelVersion ?? call.model,
      text: parts.filter((p) => !p.thought).map((p) => p.text ?? "").join(""),
      stopReason: stopReason(candidate?.finishReason, json.promptFeedback?.blockReason),
      thinking: parts.filter((p) => p.thought).map((p) => p.text ?? "").join("\n\n").trim(),
      usage: geminiUsage(call.model, json.usageMetadata ?? {}),
    };
  }

  return {
    name: "gemini",
    async complete(call: ModelRequest): Promise<ModelReply> {
      if (!PRICES[call.model]) throw new ModelCallError(`no price for ${call.model} in the Gemini adapter`, { fatal: true });
      const started = performance.now();
      const user = text(call.user);
      const attempts = [await attempt(call, user, call.effort ? THINKING_LEVEL[call.effort] : undefined)];
      const first = attempts[0]!;
      if (first.stopReason === "max_tokens") {
        const tail = first.thinking.slice(-TAIL_CHARS);
        const retry = `${user}\n\n${RAN_OUT}${tail ? `\n\nWhere you had got to before you ran out of room:\n\n${tail}` : ""}`;
        try {
          attempts.push(await attempt(call, retry, "low"));
        } catch (err) {
          // The first attempt was billed: keep its cost on the error, so the spend cap counts it.
          if (!(err instanceof ModelCallError)) throw err;
          const spent = { usage: first.usage, costUsd: geminiCost(call.model, first.usage) };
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
        ...(thinking ? { thinkingSummary: thinking } : {}),
        stopReason: last.stopReason,
        usage,
        costUsd: geminiCost(call.model, usage),
        latencyMs: Math.round(performance.now() - started),
      };
    },

    /**
     * A native tool session for memory sessions (ADR 26), on generateContent with function
     * declarations. Every turn sends the whole session: the model's turn goes back whole, every part
     * as returned, because its thought signatures carry the model's reasoning across turns. Results
     * go back as a user turn of `functionResponse` parts. Gemini gives its calls no ids, so each turn's
     * calls get ids from the turn number and their place, mapped back to names for the results.
     * A turn that runs out of room comes back as `max_tokens`, with no retry (ADR 26).
     */
    startToolSession(start: ToolSessionStart): ToolSession {
      const tools = [{ functionDeclarations: start.tools.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: t.parameters })) }];
      let contents: GeminiContent[] = [{ role: "user", parts: [{ text: start.firstMessage }] }];
      /** The last turn's calls by id, with Gemini's own id if it sent one. */
      let pending = new Map<string, { name: string; id?: string }>();
      let turns = 0;
      return {
        async next(input?: ToolSessionInput): Promise<ToolTurn> {
          if (!PRICES[start.model]) throw new ModelCallError(`no price for ${start.model} in the Gemini adapter`, { fatal: true });
          if ((turns === 0) !== (input === undefined)) throw new Error("a tool session's first turn takes no input, and every later turn needs one");
          // Committed only when the turn succeeds, so a failed turn can be sent again.
          const sent = input ? [...contents, userTurn(input, pending)] : contents;
          const started = performance.now();
          const body = JSON.stringify({
            systemInstruction: { parts: [{ text: start.system }] },
            contents: sent,
            tools,
            generationConfig: {
              maxOutputTokens: start.maxOutputTokens,
              thinkingConfig: { includeThoughts: true, ...(start.effort ? { thinkingLevel: THINKING_LEVEL[start.effort] } : {}) },
            },
          });
          const json = await post(`${BASE}/models/${start.model}:generateContent`, body, options.apiKey, maxRetries, timeoutMs, start.signal);
          const candidate = json.candidates?.[0];
          const parts = candidate?.content?.parts ?? [];
          // An empty model turn can't be sent back.
          contents = parts.length ? [...sent, { role: "model", parts }] : sent;
          turns++;
          const calls = parts
            .flatMap((p) => (p.functionCall ? [p.functionCall] : []))
            .map((call, i) => ({ id: call.id ?? `gemini-${turns}-${i}`, name: call.name, args: call.args ?? {}, own: call.id }));
          pending = new Map(calls.map((c) => [c.id, { name: c.name, ...(c.own ? { id: c.own } : {}) }]));
          const usage = geminiUsage(start.model, json.usageMetadata ?? {});
          const thinking = parts.filter((p) => p.thought).map((p) => p.text ?? "").join("\n\n").trim();
          const stop = stopReason(candidate?.finishReason, json.promptFeedback?.blockReason);
          return {
            model: json.modelVersion ?? start.model,
            calls: calls.map(({ id, name, args }) => ({ id, name, args })),
            text: parts.filter((p) => !p.thought).map((p) => p.text ?? "").join(""),
            ...(thinking ? { thinkingSummary: thinking } : {}),
            stopReason: stop === "end_turn" && calls.length ? "tool_use" : stop,
            usage,
            costUsd: geminiCost(start.model, usage),
            latencyMs: Math.round(performance.now() - started),
          };
        },
      };
    },
  };
}

/** A tool session's input as a user turn: `functionResponse` parts named after the calls they answer, or plain text. */
function userTurn(input: ToolSessionInput, pending: ReadonlyMap<string, { name: string; id?: string }>): GeminiContent {
  if (input.kind === "message") return { role: "user", parts: [{ text: input.text }] };
  return {
    role: "user",
    parts: input.results.map((r) => {
      const call = pending.get(r.callId);
      if (!call) throw new Error(`no call ${r.callId} in the tool session's last turn`);
      return { functionResponse: { ...(call.id ? { id: call.id } : {}), name: call.name, response: { result: r.output } } };
    }),
  };
}

/**
 * The port's stop reasons use Anthropic's words ("end_turn" is a finished answer, which is what the
 * AI agent checks for). Gemini's finish reasons are mapped onto them; anything else keeps Gemini's
 * own name, lower-cased, so telemetry still says what happened.
 */
function stopReason(finish: string | undefined, blocked: string | undefined): string {
  if (finish === "STOP") return "end_turn";
  if (finish === "MAX_TOKENS") return "max_tokens";
  // Gemini's safety stops are refusals in the port's words.
  if (finish && ["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"].includes(finish)) return "refusal";
  if (blocked && !finish) return "refusal";
  if (finish) return `gemini:${finish.toLowerCase()}`;
  return blocked ? `gemini:blocked:${blocked.toLowerCase()}` : "unknown";
}

async function post(url: string, body: string, apiKey: string, maxRetries: number, timeoutMs: number, signal: AbortSignal | undefined): Promise<GeminiResponse> {
  const redact = (s: string) => (apiKey ? s.replaceAll(apiKey, "[redacted]") : s);
  for (let attempt = 0; ; attempt++) {
    let status = 0;
    let message: string;
    const timeout = AbortSignal.timeout(timeoutMs);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "x-goog-api-key": apiKey, "content-type": "application/json" },
        body,
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      status = res.status;
      const json = (await res.json()) as GeminiResponse;
      if (res.ok) return json;
      message = `Gemini API ${status}: ${json.error?.status ?? ""} ${json.error?.message ?? ""}`.trim();
      // A bad key, missing access or a malformed request fails the same way for every seat.
      if ([400, 401, 403, 404].includes(status)) throw new ModelCallError(redact(message), { fatal: true, status });
    } catch (err) {
      if (err instanceof ModelCallError) throw err;
      if (signal?.aborted) throw new ModelCallError(redact(err instanceof Error ? err.message : String(err)), { fatal: false });
      if (timeout.aborted) throw new ModelCallError(`Gemini API: no answer within ${Math.round(timeoutMs / 1000)} s`, { fatal: false });
      message = err instanceof Error ? err.message : String(err);
    }
    if (attempt >= maxRetries) throw new ModelCallError(redact(message), { fatal: false, ...(status ? { status } : {}) });
    await new Promise((resolve) => setTimeout(resolve, Math.min(30_000, 1000 * 2 ** attempt) * (0.5 + Math.random())));
  }
}
