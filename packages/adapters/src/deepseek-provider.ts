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
 * Started as a copy of the OpenAI adapter, on purpose: DeepSeek's Responses API looks like
 * OpenAI's today, but the two are kept apart so either can change without breaking the other.
 */

/**
 * USD per million tokens at peak. Source: api-docs.deepseek.com/quick_start/pricing, checked 23 Nov 2026.
 * Off-peak is half. Output includes thinking tokens. Cache hits have their own price.
 */
interface Price {
  readonly input: number;
  readonly cacheHit: number;
  readonly output: number;
}

const PRICES: Readonly<Record<string, Price>> = {
  // A moving name: DeepSeek points it at newer Flash versions (V4.1-Flash-1017 on 23 Nov 2026).
  "deepseek-flash": { input: 0.3, cacheHit: 0.006, output: 1.2 },
  "deepseek-v4-pro": { input: 1.32, cacheHit: 0.044, output: 3.96 },
};

/**
 * Peak hours are 01:00–04:00 and 06:00–10:00 UTC, Monday to Friday; everything else is off-peak at
 * half price. Chinese public holidays are off-peak too; they are not modelled, so a holiday is
 * priced as peak (the spend cap errs high, never low).
 */
export function isDeepSeekPeak(at: Date): boolean {
  const day = at.getUTCDay();
  if (day === 0 || day === 6) return false;
  const hour = at.getUTCHours();
  return (hour >= 1 && hour < 4) || (hour >= 6 && hour < 10);
}

export function deepseekCost(model: string, usage: ModelUsage, at: Date = new Date()): number {
  const price = PRICES[model];
  if (!price) return Number.NaN;
  const factor = isDeepSeekPeak(at) ? 1 : 0.5;
  return ((usage.input * price.input + usage.cacheRead * price.cacheHit + usage.output * price.output) * factor) / 1_000_000;
}

/** DeepSeek's effort levels are low, high and max; it maps medium and xhigh to high itself. */
const EFFORT: Readonly<Record<ModelEffort, string>> = { low: "low", medium: "high", high: "high", xhigh: "high", max: "max" };

export interface DeepSeekProviderOptions {
  readonly apiKey: string;
  /** Retries for 429, 5xx and connection errors, with backoff. */
  readonly maxRetries?: number;
  /** Time limit for one HTTP attempt; a call that runs over fails without a retry. Default 4 minutes. */
  readonly timeoutMs?: number;
}

const URL = "https://api.deepseek.com/responses";
const text = (blocks: readonly PromptBlock[]) => blocks.map((b) => b.text).join("\n\n");

interface DeepSeekResponse {
  model?: string;
  status?: string;
  incomplete_details?: { reason?: string } | null;
  output?: DeepSeekItem[];
  usage?: {
    input_tokens?: number;
    /** Part of `input_tokens`. */
    input_tokens_details?: { cached_tokens?: number };
    output_tokens?: number;
    output_tokens_details?: { reasoning_tokens?: number };
  };
  error?: { message?: string; type?: string; code?: string } | null;
}

/** One output item. A tool session sends every item back as it came, less its id and status, so unknown fields are kept. */
interface DeepSeekItem {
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
 * The DeepSeek provider adapter, on DeepSeek's Responses API over REST (no SDK). Its chat endpoint
 * refuses JSON-schema answers ("This response_format type is unavailable now", 23 Nov 2026); the
 * Responses API takes the schema in `text.format`. Thinking is on by default; DeepSeek returns the
 * raw text, which goes to telemetry only (ADR 23). Caching is automatic and free to write: the
 * stable system text goes first, as `instructions`. `max_output_tokens` covers thinking and answer.
 *
 * DeepSeek V4 Pro can think until it hits the cap and never answer (docs/models.md). So a
 * cut-off attempt is retried once, here, with thinking switched off, the tail of where it had got
 * to, and a plain request to fill in the form. Every HTTP attempt has a time limit (ADR 25).
 */
export function createDeepSeekProvider(options: DeepSeekProviderOptions): ModelProvider & ToolSessionProvider {
  const maxRetries = options.maxRetries ?? 6;
  const timeoutMs = options.timeoutMs ?? 240_000;

  async function attempt(call: ModelRequest, user: string, effort: string | undefined): Promise<Attempt> {
    const body = JSON.stringify({
      model: call.model,
      instructions: text(call.system),
      input: user,
      max_output_tokens: call.maxOutputTokens,
      ...(effort ? { reasoning: { effort } } : {}),
      text: { format: { type: "json_schema", name: call.output.name, schema: call.output.schema } },
    });
    const json = await post(body, options.apiKey, maxRetries, timeoutMs, call.signal);
    const cached = json.usage?.input_tokens_details?.cached_tokens ?? 0;
    const items = json.output ?? [];
    const content = items.filter((i) => i.type === "message").flatMap((i) => i.content ?? []);
    return {
      model: json.model ?? call.model,
      text: content.filter((c) => c.type === "output_text").map((c) => c.text ?? "").join(""),
      stopReason: stopReason(json, content.some((c) => c.type === "refusal")),
      // The raw thinking is in `content` (reasoning_text); `summary` is empty today but taken if filled.
      thinking: items
        .filter((i) => i.type === "reasoning")
        .flatMap((i) => [...(i.summary ?? []), ...(i.content ?? [])])
        .map((t) => t.text ?? "")
        .join("\n\n")
        .trim(),
      usage: {
        input: (json.usage?.input_tokens ?? 0) - cached,
        output: json.usage?.output_tokens ?? 0,
        cacheRead: cached,
        cacheWrite: 0,
        thinking: json.usage?.output_tokens_details?.reasoning_tokens ?? 0,
      },
    };
  }

  return {
    name: "deepseek",
    async complete(call: ModelRequest): Promise<ModelReply> {
      if (!PRICES[call.model]) throw new ModelCallError(`no price for ${call.model} in the DeepSeek adapter`, { fatal: true });
      if (call.images?.length) throw new ModelCallError("the DeepSeek adapter doesn't send pictures yet (ADR 30)", { fatal: true });
      const started = performance.now();
      const user = text(call.user);
      const attempts = [await attempt(call, user, call.effort ? EFFORT[call.effort] : undefined)];
      const first = attempts[0]!;
      if (first.stopReason === "max_tokens") {
        const tail = first.thinking.slice(-TAIL_CHARS);
        const retry = `${user}\n\n${RAN_OUT}${tail ? `\n\nWhere you had got to before you ran out of room:\n\n${tail}` : ""}`;
        // "low" can still run out of room on V4 Pro; "none" switches thinking off.
        try {
          attempts.push(await attempt(call, retry, "none"));
        } catch (err) {
          // The first attempt was billed: keep its cost on the error, so the spend cap counts it.
          if (!(err instanceof ModelCallError)) throw err;
          const spent = { usage: first.usage, costUsd: deepseekCost(call.model, first.usage) };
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
        stopReason: last.stopReason,
        ...(thinking ? { thinkingSummary: thinking } : {}),
        usage,
        costUsd: deepseekCost(call.model, usage),
        latencyMs: Math.round(performance.now() - started),
      };
    },

    /**
     * A native tool session for memory sessions (ADR 26), on DeepSeek's Responses API. Every turn
     * sends the whole session: each output item goes back as returned (its raw thinking included),
     * less the `id` and `status` DeepSeek doesn't take back. Results go back as `function_call_output`
     * items. Caching is automatic. A turn that runs out of room comes back as `max_tokens`, with no
     * retry (ADR 26).
     */
    startToolSession(start: ToolSessionStart): ToolSession {
      const tools = start.tools.map((t) => ({ type: "function", name: t.name, description: t.description, parameters: t.parameters }));
      let input: DeepSeekItem[] = [userMessage(start.firstMessage)];
      let turns = 0;
      return {
        async next(next?: ToolSessionInput): Promise<ToolTurn> {
          if (!PRICES[start.model]) throw new ModelCallError(`no price for ${start.model} in the DeepSeek adapter`, { fatal: true });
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
          const cached = json.usage?.input_tokens_details?.cached_tokens ?? 0;
          const usage: ModelUsage = {
            input: (json.usage?.input_tokens ?? 0) - cached,
            output: json.usage?.output_tokens ?? 0,
            cacheRead: cached,
            cacheWrite: 0,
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
            costUsd: deepseekCost(start.model, usage),
            latencyMs: Math.round(performance.now() - started),
          };
        },
      };
    },
  };
}

const userMessage = (text: string): DeepSeekItem => ({ type: "message", role: "user", content: [{ type: "input_text", text }] });

/** A tool session's input as Responses API items: the last turn's results, or a plain user message. */
function inputItems(input: ToolSessionInput): DeepSeekItem[] {
  if (input.kind === "message") return [userMessage(input.text)];
  return input.results.map((r) => ({ type: "function_call_output", call_id: r.callId, output: r.output }));
}

function withoutIdAndStatus(item: DeepSeekItem): DeepSeekItem {
  const { id: _id, status: _status, ...rest } = item;
  return rest as DeepSeekItem;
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
function stopReason(json: DeepSeekResponse, refused: boolean): string {
  if (refused) return "refusal";
  if (json.status === "completed") return "end_turn";
  if (json.status === "incomplete" && json.incomplete_details?.reason === "max_output_tokens") return "max_tokens";
  return `deepseek:${json.status ?? "unknown"}${json.incomplete_details?.reason ? `:${json.incomplete_details.reason}` : ""}`;
}

async function post(body: string, apiKey: string, maxRetries: number, timeoutMs: number, signal: AbortSignal | undefined): Promise<DeepSeekResponse> {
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
      const json = (await res.json()) as DeepSeekResponse;
      if (res.ok) return json;
      message = `DeepSeek API ${status}: ${json.error?.type ?? ""} ${json.error?.message ?? ""}`.trim();
      // A bad key, an empty balance (402) or a malformed request fails the same way for every seat.
      if ([400, 401, 402, 403, 404].includes(status)) throw new ModelCallError(redact(message), { fatal: true, status });
    } catch (err) {
      if (err instanceof ModelCallError) throw err;
      if (signal?.aborted) throw new ModelCallError(redact(err instanceof Error ? err.message : String(err)), { fatal: false });
      if (timeout.aborted) throw new ModelCallError(`DeepSeek API: no answer within ${Math.round(timeoutMs / 1000)} s`, { fatal: false });
      message = err instanceof Error ? err.message : String(err);
    }
    if (attempt >= maxRetries) throw new ModelCallError(redact(message), { fatal: false, ...(status ? { status } : {}) });
    await new Promise((resolve) => setTimeout(resolve, Math.min(30_000, 1000 * 2 ** attempt) * (0.5 + Math.random())));
  }
}
