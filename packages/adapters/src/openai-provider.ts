import { ModelCallError, type ModelProvider, type ModelRequest, type ModelReply, type ModelUsage, type PromptBlock } from "@ig/core/ports";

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

interface OpenAIResponse {
  model?: string;
  status?: string;
  incomplete_details?: { reason?: string } | null;
  output?: {
    type: string;
    summary?: { type: string; text?: string }[];
    content?: { type: string; text?: string; refusal?: string }[];
  }[];
  usage?: {
    input_tokens?: number;
    /** Both are part of `input_tokens`. */
    input_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number };
    output_tokens?: number;
    output_tokens_details?: { reasoning_tokens?: number };
  };
  error?: { message?: string; type?: string; code?: string } | null;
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
 * (ADR 8). Caching is OpenAI's automatic prompt caching: the stable system text goes first, as
 * `instructions`. Reasoning summaries go to telemetry only (ADR 23). `max_output_tokens` covers
 * the model's own thinking and the answer together.
 *
 * A model that runs out of room before answering is retried once, here, at low effort, with the
 * tail of where it had got to and a plain request to fill in the form. Every HTTP attempt has a
 * time limit (ADR 25).
 */
export function createOpenAIProvider(options: OpenAIProviderOptions): ModelProvider {
  const maxRetries = options.maxRetries ?? 6;
  const timeoutMs = options.timeoutMs ?? 240_000;

  async function attempt(call: ModelRequest, user: string, effort: string | undefined): Promise<Attempt> {
    const body = JSON.stringify({
      model: call.model,
      instructions: text(call.system),
      input: user,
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
      const user = text(call.user);
      const attempts = [await attempt(call, user, call.effort)];
      const first = attempts[0]!;
      if (first.stopReason === "max_tokens") {
        const tail = first.thinking.slice(-TAIL_CHARS);
        const retry = `${user}\n\n${RAN_OUT}${tail ? `\n\nWhere you had got to before you ran out of room:\n\n${tail}` : ""}`;
        try {
          attempts.push(await attempt(call, retry, "low"));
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
  };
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
