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

/*
 * Started as a copy of the DeepSeek adapter, on purpose: Moonshot's Responses API looks like
 * OpenAI's and DeepSeek's today, but each is kept apart so either can change without breaking another.
 */

/**
 * USD per million tokens. Source: platform.kimi.ai/docs/pricing/chat, checked 29 Nov 2026.
 * Output includes thinking tokens. A cache write (5-minute TTL, the default) costs the input price;
 * a 1-hour one costs `cacheWriteLong`; a cache hit has its own price. No time-of-day discount.
 */
interface Price {
  readonly input: number;
  readonly cacheHit: number;
  readonly cacheWrite: number;
  readonly cacheWriteLong: number;
  readonly output: number;
}

const PRICES: Readonly<Record<string, Price>> = {
  // kimi-k3.1-pro-highspeed ($4 / $20) and kimi-k3 ($3 / $15) exist too; add them here to cast them.
  "kimi-k3.1-pro": { input: 2, cacheHit: 0.2, cacheWrite: 2, cacheWriteLong: 4, output: 10 },
};

export function kimiCost(model: string, usage: ModelUsage, lifetime?: ModelRequest["cacheLifetime"]): number {
  const price = PRICES[model];
  if (!price) return Number.NaN;
  const write = lifetime === "long" ? price.cacheWriteLong : price.cacheWrite;
  return (usage.input * price.input + usage.cacheRead * price.cacheHit + usage.cacheWrite * write + usage.output * price.output) / 1_000_000;
}

/**
 * Kimi's effort levels are low, high and max, and the default is max. Thinking can't be switched off
 * on the K3 models, so low is the floor.
 */
const EFFORT: Readonly<Record<ModelEffort, string>> = { low: "low", medium: "high", high: "high", xhigh: "max", max: "max" };

export interface KimiProviderOptions {
  readonly apiKey: string;
  /** Retries for rate limits, overload, 5xx and connection errors, with backoff. */
  readonly maxRetries?: number;
  /** Time limit for one HTTP attempt; a call that runs over fails without a retry. Default 4 minutes. */
  readonly timeoutMs?: number;
}

/** The international platform (platform.kimi.ai). Its keys don't work on the Chinese platform, and the other way round. */
const URL = "https://api.moonshot.ai/v1/responses";
const text = (blocks: readonly PromptBlock[]) => blocks.map((b) => b.text).join("\n\n");

/** Pictures after the text, never cached (ADR 30, Proposed). */
function pictures(images: ModelRequest["images"]): { readonly type: "input_image"; readonly image_url: string }[] {
  return (images ?? []).map((i) => ({ type: "input_image", image_url: `data:${i.mediaType};base64,${i.data}` }));
}

interface KimiResponse {
  model?: string;
  status?: string;
  incomplete_details?: { reason?: string } | null;
  output?: KimiItem[];
  usage?: {
    input_tokens?: number;
    /** Parts of `input_tokens`. */
    input_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number };
    output_tokens?: number;
    output_tokens_details?: { reasoning_tokens?: number };
  };
  error?: { message?: string; type?: string; code?: string } | null;
}

/** One output item. A tool session sends every item back as it came, less its id and status, so unknown fields are kept. */
interface KimiItem {
  type: string;
  summary?: { type: string; text?: string }[];
  content?: { type: string; text?: string; refusal?: string }[];
  /** On `function_call` items. */
  call_id?: string;
  name?: string;
  arguments?: string;
  [field: string]: unknown;
}

/** How much of a cut-off attempt's thinking goes back to the model on the retry. */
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
 * The Kimi provider adapter (Moonshot AI), on Kimi's Responses API over REST (no SDK). The answer's
 * schema goes in `text.format`. Thinking is always on for K3.1 Pro; Kimi returns readable reasoning
 * summaries, which go to telemetry only (ADR 23). Caching is automatic (5 minutes, or 1 hour when
 * the request asks for a long `cacheLifetime`): the stable system text goes first, as
 * `instructions`. `max_output_tokens` covers thinking and answer. Temperature and top-p are fixed by
 * Kimi and never sent.
 *
 * A cut-off attempt is retried once, here, at low effort (thinking can't be switched off), with the
 * tail of where it had got to and a plain request to fill in the form. Kimi's content filter
 * answers 400; that is the model declining, so it comes back as a refusal, not an error. An empty
 * balance answers 429 like a rate limit, but it fails the same way for every seat, so it is fatal.
 * Every HTTP attempt has a time limit (ADR 25).
 */
export function createKimiProvider(options: KimiProviderOptions): ModelProvider & ToolSessionProvider {
  const maxRetries = options.maxRetries ?? 6;
  const timeoutMs = options.timeoutMs ?? 240_000;

  async function attempt(call: ModelRequest, user: string, effort: string | undefined): Promise<Attempt> {
    const images = pictures(call.images);
    const input = images.length
      ? [{ type: "message", role: "user", content: [{ type: "input_text", text: user }, ...images] }]
      : user;
    const body = JSON.stringify({
      model: call.model,
      instructions: text(call.system),
      input,
      max_output_tokens: call.maxOutputTokens,
      ...(effort ? { reasoning: { effort } } : {}),
      // Kimi keeps 5-minute and 1-hour entries apart, so every call of an episode must ask for the same one.
      ...(call.cacheLifetime === "long" ? { prompt_cache_options: { mode: "implicit", ttl: "1h" } } : {}),
      text: { format: { type: "json_schema", name: call.output.name, schema: call.output.schema, strict: false } },
    });
    const json = await post(body, options.apiKey, maxRetries, timeoutMs, call.signal);
    const total = json.usage?.input_tokens ?? 0;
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
        .flatMap((i) => [...(i.summary ?? []), ...(i.content ?? [])])
        .map((t) => t.text ?? "")
        .join("\n\n")
        .trim(),
      usage: {
        input: Math.max(0, total - cached - written),
        output: json.usage?.output_tokens ?? 0,
        cacheRead: cached,
        cacheWrite: written,
        thinking: json.usage?.output_tokens_details?.reasoning_tokens ?? 0,
      },
    };
  }

  return {
    name: "kimi",
    async complete(call: ModelRequest): Promise<ModelReply> {
      if (!PRICES[call.model]) throw new ModelCallError(`no price for ${call.model} in the Kimi adapter`, { fatal: true });
      const started = performance.now();
      const user = text(call.user);
      const attempts = [await attempt(call, user, call.effort ? EFFORT[call.effort] : undefined)];
      const first = attempts[0]!;
      if (first.stopReason === "max_tokens") {
        const tail = first.thinking.slice(-TAIL_CHARS);
        const retry = `${user}\n\n${RAN_OUT}${tail ? `\n\nWhere you had got to before you ran out of room:\n\n${tail}` : ""}`;
        try {
          attempts.push(await attempt(call, retry, "low"));
        } catch (err) {
          // The first attempt was billed: keep its cost on the error, so the spend cap counts it.
          if (!(err instanceof ModelCallError)) throw err;
          const spent = { usage: first.usage, costUsd: kimiCost(call.model, first.usage, call.cacheLifetime) };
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
        costUsd: kimiCost(call.model, usage, call.cacheLifetime),
        latencyMs: Math.round(performance.now() - started),
      };
    },

    /**
     * A native tool session for memory sessions (ADR 26), on Kimi's Responses API. Every turn sends
     * the whole session: each output item goes back as returned (its reasoning included), less the
     * `id` and `status` Kimi doesn't take back. Results go back as `function_call_output` items.
     * Caching is automatic. The content filter's 400 comes back as a `refusal` turn and an empty
     * balance is fatal, as in `complete`. A turn that runs out of room comes back as `max_tokens`,
     * with no retry (ADR 26).
     */
    startToolSession(start: ToolSessionStart): ToolSession {
      const tools = start.tools.map((t) => ({ type: "function", name: t.name, description: t.description, parameters: t.parameters }));
      let input: KimiItem[] = [userMessage(start.firstMessage)];
      let turns = 0;
      return {
        async next(next?: ToolSessionInput): Promise<ToolTurn> {
          if (!PRICES[start.model]) throw new ModelCallError(`no price for ${start.model} in the Kimi adapter`, { fatal: true });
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
            ...(start.effort ? { reasoning: { effort: EFFORT[start.effort] } } : {}),
          });
          const json = await post(body, options.apiKey, maxRetries, timeoutMs, start.signal);
          const items = json.output ?? [];
          input = [...sent, ...items.map(withoutIdAndStatus)];
          turns++;
          const total = json.usage?.input_tokens ?? 0;
          const cached = json.usage?.input_tokens_details?.cached_tokens ?? 0;
          const written = json.usage?.input_tokens_details?.cache_write_tokens ?? 0;
          const usage: ModelUsage = {
            input: Math.max(0, total - cached - written),
            output: json.usage?.output_tokens ?? 0,
            cacheRead: cached,
            cacheWrite: written,
            thinking: json.usage?.output_tokens_details?.reasoning_tokens ?? 0,
          };
          const calls = items.filter((i) => i.type === "function_call").map((i) => ({ id: i.call_id ?? "", name: i.name ?? "", args: parseArguments(i.arguments) }));
          const content = items.filter((i) => i.type === "message").flatMap((i) => i.content ?? []);
          const thinking = items
            .filter((i) => i.type === "reasoning")
            .flatMap((i) => [...(i.summary ?? []), ...(i.content ?? [])])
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
            costUsd: kimiCost(start.model, usage),
            latencyMs: Math.round(performance.now() - started),
          };
        },
      };
    },
  };
}

const userMessage = (text: string): KimiItem => ({ type: "message", role: "user", content: [{ type: "input_text", text }] });

/** A tool session's input as Responses API items: the last turn's results, or a plain user message. */
function inputItems(input: ToolSessionInput): KimiItem[] {
  if (input.kind === "message") return [userMessage(input.text)];
  return input.results.map((r) => ({ type: "function_call_output", call_id: r.callId, output: r.output }));
}

function withoutIdAndStatus(item: KimiItem): KimiItem {
  const { id: _id, status: _status, ...rest } = item;
  return rest as KimiItem;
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
function stopReason(json: KimiResponse, refused: boolean): string {
  if (refused || json.status === CONTENT_FILTER) return "refusal";
  if (json.status === "completed") return "end_turn";
  if (json.status === "incomplete" && json.incomplete_details?.reason === "max_output_tokens") return "max_tokens";
  return `kimi:${json.status ?? "unknown"}${json.incomplete_details?.reason ? `:${json.incomplete_details.reason}` : ""}`;
}

/** Stands in for a response when Kimi's content filter stopped the call. */
const CONTENT_FILTER = "content_filter";
/** Rate limits and overload are worth waiting for; an empty balance (exceeded_current_quota_error) is not. */
const RETRY_429 = ["rate_limit_reached_error", "engine_overloaded_error"];

async function post(body: string, apiKey: string, maxRetries: number, timeoutMs: number, signal: AbortSignal | undefined): Promise<KimiResponse> {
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
      const json = (await res.json()) as KimiResponse;
      if (res.ok) return json;
      const type = json.error?.type ?? "";
      if (status === 400 && type === CONTENT_FILTER) return { status: CONTENT_FILTER, output: [], usage: {} };
      message = `Kimi API ${status}: ${type} ${json.error?.message ?? ""}`.trim();
      // A bad key, a missing model, a malformed request or an empty balance fails the same way for every seat.
      if ([400, 401, 403, 404].includes(status) || (status === 429 && !RETRY_429.includes(type))) {
        throw new ModelCallError(redact(message), { fatal: true, status });
      }
    } catch (err) {
      if (err instanceof ModelCallError) throw err;
      if (signal?.aborted) throw new ModelCallError(redact(err instanceof Error ? err.message : String(err)), { fatal: false });
      if (timeout.aborted) throw new ModelCallError(`Kimi API: no answer within ${Math.round(timeoutMs / 1000)} s`, { fatal: false });
      message = err instanceof Error ? err.message : String(err);
    }
    if (attempt >= maxRetries) throw new ModelCallError(redact(message), { fatal: false, ...(status ? { status } : {}) });
    await new Promise((resolve) => setTimeout(resolve, Math.min(30_000, 1000 * 2 ** attempt) * (0.5 + Math.random())));
  }
}
