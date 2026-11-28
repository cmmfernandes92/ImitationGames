import type { ModelEffort } from "@ig/core/domain";
import { ModelCallError, type ModelProvider, type ModelRequest, type ModelReply, type ModelUsage, type PromptBlock } from "@ig/core/ports";

/**
 * USD per million tokens, paid Standard tier. Source: aistudio.google.com/docs/pricing, checked 23 Nov 2026.
 * Output includes thinking tokens. Carbon and Argon double from 1 Dec 2026.
 */
interface Price {
  readonly input: number;
  readonly output: number;
  /** Implicit-cache hits, as a fraction of the input price. */
  readonly cacheReadFactor: number;
}
interface PriceSchedule {
  readonly base: Price;
  /** A price that applies from this UTC date on. */
  readonly from?: { readonly date: string; readonly price: Price };
}

const PRICES: Readonly<Record<string, PriceSchedule>> = {
  "gemini-4-carbon": { base: { input: 2, output: 10, cacheReadFactor: 0.05 }, from: { date: "2026-12-01", price: { input: 4, output: 20, cacheReadFactor: 0.05 } } },
  "gemini-4-argon": { base: { input: 2, output: 10, cacheReadFactor: 0.05 }, from: { date: "2026-12-01", price: { input: 4, output: 20, cacheReadFactor: 0.05 } } },
  "gemini-4-neon": { base: { input: 3, output: 15, cacheReadFactor: 0.05 } },
  "gemini-4-hydrogen": { base: { input: 1.5, output: 7.5, cacheReadFactor: 0.05 } },
  // Introductory rate through 31 Dec 2026, then double.
  "gemini-3.8-flash": { base: { input: 0.75, output: 3.75, cacheReadFactor: 0.1 }, from: { date: "2027-01-01", price: { input: 1.5, output: 7.5, cacheReadFactor: 0.1 } } },
  "gemini-3.5-flash-lite": { base: { input: 0.3, output: 2.5, cacheReadFactor: 0.1 } },
};

export function geminiCost(model: string, usage: ModelUsage, at: Date = new Date()): number {
  const schedule = PRICES[model];
  if (!schedule) return Number.NaN;
  const price = schedule.from && at.toISOString().slice(0, 10) >= schedule.from.date ? schedule.from.price : schedule.base;
  return (usage.input * price.input + usage.cacheRead * price.input * price.cacheReadFactor + usage.output * price.output) / 1_000_000;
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

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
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
 * only hits on identical requests at the moment). Thought summaries are asked for and go to
 * telemetry only (ADR 23). `maxOutputTokens` covers thinking and answer together.
 *
 * A model that runs out of room before answering is retried once, here, at low thinking, with the
 * tail of where it had got to and a plain request to fill in the form. Every HTTP attempt has a
 * time limit (ADR 25).
 */
export function createGeminiProvider(options: GeminiProviderOptions): ModelProvider {
  const maxRetries = options.maxRetries ?? 6;
  const timeoutMs = options.timeoutMs ?? 240_000;

  async function attempt(call: ModelRequest, user: string, level: string | undefined): Promise<Attempt> {
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: text(call.system) }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: {
        maxOutputTokens: call.maxOutputTokens,
        responseMimeType: "application/json",
        responseJsonSchema: call.output.schema,
        thinkingConfig: { includeThoughts: true, ...(level ? { thinkingLevel: level } : {}) },
      },
    });
    const json = await post(`${BASE}/models/${call.model}:generateContent`, body, options.apiKey, maxRetries, timeoutMs, call.signal);
    const meta = json.usageMetadata ?? {};
    const cached = meta.cachedContentTokenCount ?? 0;
    const thinking = meta.thoughtsTokenCount ?? 0;
    const candidate = json.candidates?.[0];
    const parts = candidate?.content?.parts ?? [];
    return {
      model: json.modelVersion ?? call.model,
      text: parts.filter((p) => !p.thought).map((p) => p.text ?? "").join(""),
      stopReason: stopReason(candidate?.finishReason, json.promptFeedback?.blockReason),
      thinking: parts.filter((p) => p.thought).map((p) => p.text ?? "").join("\n\n").trim(),
      usage: { input: (meta.promptTokenCount ?? 0) - cached, output: (meta.candidatesTokenCount ?? 0) + thinking, cacheRead: cached, cacheWrite: 0, thinking },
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
        cacheWrite: 0,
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
