import Anthropic from "@anthropic-ai/sdk";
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

/** USD per million tokens. Source: platform.claude.com/docs/en/about-claude/pricing, checked 15 Nov 2026. */
interface Price {
  readonly input: number;
  readonly output: number;
  /** Cache hits, as a fraction of the input price. */
  readonly cacheReadFactor: number;
  /** Prompts longer than this pay `long` prices (input + cache reads + cache writes count). */
  readonly longAbove?: number;
  readonly long?: { readonly input: number; readonly output: number };
}

/** 5-minute cache writes cost 1.25x the input price on every model. */
const CACHE_WRITE_FACTOR = 1.25;
/** 1-hour cache writes cost 2x the input price. */
const LONG_CACHE_WRITE_FACTOR = 2;

const PRICES: Readonly<Record<string, Price>> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheReadFactor: 0.1, longAbove: 100_000, long: { input: 0.5, output: 2.5 } },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheReadFactor: 0.05 },
  "claude-opus-5-5": { input: 4, output: 20, cacheReadFactor: 0.05 },
  // Thinking is always on; effort is the only control (low to max).
  "claude-fable-5-2": { input: 8, output: 40, cacheReadFactor: 0.025 },
};

/** `longWrites`: how many of `usage.cacheWrite` were written with the 1-hour lifetime. */
export function anthropicCost(model: string, usage: ModelUsage, longWrites = 0): number {
  const price = PRICES[model];
  if (!price) return Number.NaN;
  const promptTokens = usage.input + usage.cacheRead + usage.cacheWrite;
  const rates = price.long && price.longAbove !== undefined && promptTokens > price.longAbove ? price.long : price;
  return (
    (usage.input * rates.input +
      usage.cacheRead * rates.input * price.cacheReadFactor +
      (usage.cacheWrite - longWrites) * rates.input * CACHE_WRITE_FACTOR +
      longWrites * rates.input * LONG_CACHE_WRITE_FACTOR +
      usage.output * rates.output) /
    1_000_000
  );
}

export interface AnthropicProviderOptions {
  readonly apiKey: string;
  /** Retries for 408/409/429/5xx and connection errors, with backoff (the SDK's in `complete`, the adapter's own in tool sessions). */
  readonly maxRetries?: number;
  /** Time limit for one HTTP attempt of a tool session turn; a turn that runs over fails without a retry. Default 4 minutes. */
  readonly timeoutMs?: number;
}

/** Pictures after the text, never cached (ADR 30, Proposed). */
function pictures(images: ModelRequest["images"]): Anthropic.ImageBlockParam[] {
  return (images ?? []).map((i) => ({ type: "image", source: { type: "base64", media_type: i.mediaType, data: i.data } }));
}

function blocks(prompt: readonly PromptBlock[], lifetime: ModelRequest["cacheLifetime"]): Anthropic.TextBlockParam[] {
  const cache_control: Anthropic.CacheControlEphemeral = { type: "ephemeral", ...(lifetime === "long" ? { ttl: "1h" as const } : {}) };
  return prompt.map((b) => (b.cache ? { type: "text", text: b.text, cache_control } : { type: "text", text: b.text }));
}

/**
 * The Anthropic provider adapter. Structured output goes through `output_config.format`,
 * because Claude Opus 5.5 and Sonnet 5.5 reject forced tool use. Thinking and effort are left at
 * each model's default. Prompt caching follows the renderer's `cache` markers: 5 minutes, or 1 hour
 * when the request asks for a long `cacheLifetime`.
 */
// TODO(ADR 25): `complete` doesn't follow ADR 25 yet. It has no retry after running out of room,
// no time limit of its own on each HTTP attempt (it relies on the SDK's default), and returns the
// provider's raw stop reason instead of the shared vocabulary. The other adapters do all three.
// Tool sessions here do keep the time limit and the shared stop reasons (ADR 26 drops the retry).
export function createAnthropicProvider(options: AnthropicProviderOptions): ModelProvider & ToolSessionProvider {
  const maxRetries = options.maxRetries ?? 6;
  const timeoutMs = options.timeoutMs ?? 240_000;
  const client = new Anthropic({ apiKey: options.apiKey, maxRetries });

  /**
   * One HTTP attempt at a time, each with its own time limit. The SDK's own retries are off here
   * because it retries an attempt that ran over too, and ADR 25 wants that to fail at once.
   */
  async function create(params: Anthropic.MessageCreateParamsNonStreaming, signal: AbortSignal | undefined): Promise<Anthropic.Message> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await client.messages.create(params, { maxRetries: 0, timeout: timeoutMs, ...(signal ? { signal } : {}) });
      } catch (err) {
        if (err instanceof Anthropic.APIConnectionTimeoutError && !signal?.aborted) {
          throw new ModelCallError(`Anthropic API: no answer within ${Math.round(timeoutMs / 1000)} s`, { fatal: false });
        }
        if (signal?.aborted || !retryable(err) || attempt >= maxRetries) throw toModelCallError(err, options.apiKey);
      }
      await new Promise((resolve) => setTimeout(resolve, Math.min(30_000, 1000 * 2 ** attempt) * (0.5 + Math.random())));
    }
  }

  return {
    name: "anthropic",
    async complete(call: ModelRequest): Promise<ModelReply> {
      // Without a price the spend cap can't work, so an unpriced model is refused up front.
      if (!PRICES[call.model]) throw new ModelCallError(`no price for ${call.model} in the Anthropic adapter`, { fatal: true });
      const started = performance.now();
      let message: Anthropic.Message;
      try {
        message = await client.messages.create({
          model: call.model,
          max_tokens: call.maxOutputTokens,
          system: blocks(call.system, call.cacheLifetime),
          messages: [{ role: "user", content: [...blocks(call.user, call.cacheLifetime), ...pictures(call.images)] }],
          // The thinking summary goes to telemetry only, never into the game (ADR 23).
          thinking: { type: "adaptive", display: "summarized" },
          output_config: {
            ...(call.effort ? { effort: call.effort } : {}),
            format: { type: "json_schema", schema: { ...call.output.schema } },
          },
        }, call.signal ? { signal: call.signal } : undefined);
      } catch (err) {
        throw toModelCallError(err, options.apiKey);
      }
      const usage: ModelUsage = {
        input: message.usage.input_tokens,
        output: message.usage.output_tokens,
        cacheRead: message.usage.cache_read_input_tokens ?? 0,
        cacheWrite: message.usage.cache_creation_input_tokens ?? 0,
        ...(message.usage.output_tokens_details ? { thinking: message.usage.output_tokens_details.thinking_tokens } : {}),
      };
      return {
        model: message.model,
        text: message.content.map((b) => (b.type === "text" ? b.text : "")).join(""),
        ...thinkingOf(message),
        stopReason: message.stop_reason ?? "unknown",
        usage,
        costUsd: anthropicCost(call.model, usage, message.usage.cache_creation?.ephemeral_1h_input_tokens ?? 0),
        latencyMs: Math.round(performance.now() - started),
      };
    },

    /**
     * A native tool session for memory sessions (ADR 26). Every turn sends the whole session: the
     * assistant's content blocks go back exactly as returned, thinking included, because the API
     * needs them; results go back as `tool_result` blocks in a user message. Three cache markers
     * (the API allows four): the system block, the last tool, and the last block of the last user
     * message, so each turn reads the one before from the cache. A turn that runs out of room comes
     * back as `max_tokens`, with no retry (ADR 26).
     */
    startToolSession(start: ToolSessionStart): ToolSession {
      const tools: Anthropic.Tool[] = start.tools.map((t, i) => ({
        name: t.name,
        description: t.description,
        input_schema: { ...t.parameters } as Anthropic.Tool.InputSchema,
        ...(i === start.tools.length - 1 ? { cache_control: { type: "ephemeral" as const } } : {}),
      }));
      let messages: Anthropic.MessageParam[] = [{ role: "user", content: [{ type: "text", text: start.firstMessage }] }];
      let turns = 0;
      return {
        async next(input?: ToolSessionInput): Promise<ToolTurn> {
          if (!PRICES[start.model]) throw new ModelCallError(`no price for ${start.model} in the Anthropic adapter`, { fatal: true });
          if ((turns === 0) !== (input === undefined)) throw new Error("a tool session's first turn takes no input, and every later turn needs one");
          // Committed only when the turn succeeds, so a failed turn can be sent again.
          const sent = input ? [...messages, userTurn(input)] : messages;
          const started = performance.now();
          const message = await create(
            {
              model: start.model,
              max_tokens: start.maxOutputTokens,
              system: [{ type: "text", text: start.system, cache_control: { type: "ephemeral" } }],
              tools,
              messages: markLastBlock(sent),
              thinking: { type: "adaptive", display: "summarized" },
              ...(start.effort ? { output_config: { effort: start.effort } } : {}),
            },
            start.signal,
          );
          // An empty assistant turn can't be sent back; the next user turn then merges with the last.
          messages = message.content.length ? [...sent, { role: "assistant", content: message.content as Anthropic.ContentBlockParam[] }] : sent;
          turns++;
          const calls = message.content.flatMap((b) => (b.type === "tool_use" ? [{ id: b.id, name: b.name, args: (b.input ?? {}) as Record<string, unknown> }] : []));
          const usage: ModelUsage = {
            input: message.usage.input_tokens,
            output: message.usage.output_tokens,
            cacheRead: message.usage.cache_read_input_tokens ?? 0,
            cacheWrite: message.usage.cache_creation_input_tokens ?? 0,
            ...(message.usage.output_tokens_details ? { thinking: message.usage.output_tokens_details.thinking_tokens } : {}),
          };
          return {
            model: message.model,
            calls,
            text: message.content.map((b) => (b.type === "text" ? b.text : "")).join(""),
            ...thinkingOf(message),
            stopReason: turnStopReason(message.stop_reason, calls.length > 0),
            usage,
            costUsd: anthropicCost(start.model, usage),
            latencyMs: Math.round(performance.now() - started),
          };
        },
      };
    },
  };
}

/** A tool session's input as a user message: the last turn's results, or plain text. */
function userTurn(input: ToolSessionInput): Anthropic.MessageParam {
  if (input.kind === "message") return { role: "user", content: [{ type: "text", text: input.text }] };
  return { role: "user", content: input.results.map((r) => ({ type: "tool_result", tool_use_id: r.callId, content: r.output })) };
}

/** A copy of the messages with a cache marker on the last block of the last one; earlier markers would waste the API's four. */
function markLastBlock(messages: readonly Anthropic.MessageParam[]): Anthropic.MessageParam[] {
  return messages.map((m, i) => {
    if (i !== messages.length - 1 || typeof m.content === "string" || m.content.length === 0) return m;
    const content = m.content.map((b, j) => (j === m.content.length - 1 ? { ...b, cache_control: { type: "ephemeral" as const } } : b));
    return { ...m, content } as Anthropic.MessageParam;
  });
}

/** ADR 25's shared stop reasons; a finished turn with tool calls is `tool_use`, without them `end_turn`. */
function turnStopReason(stop: Anthropic.StopReason | null, hasCalls: boolean): string {
  if (stop === "refusal") return "refusal";
  if (stop === "max_tokens") return "max_tokens";
  if (stop === "end_turn" || stop === "tool_use") return hasCalls ? "tool_use" : "end_turn";
  return `anthropic:${stop ?? "unknown"}`;
}

/** Rate limits, overload, server errors and dropped connections are worth another attempt. */
function retryable(err: unknown): boolean {
  if (err instanceof Anthropic.APIUserAbortError) return false;
  if (err instanceof Anthropic.APIConnectionError) return true;
  if (!(err instanceof Anthropic.APIError) || typeof err.status !== "number") return false;
  return [408, 409, 429].includes(err.status) || err.status >= 500;
}

/** The summarized thinking blocks, joined; absent when the model didn't think. */
function thinkingOf(message: Anthropic.Message): { thinkingSummary?: string } {
  const summary = message.content
    .map((b) => (b.type === "thinking" ? (b as { thinking?: string }).thinking ?? "" : ""))
    .join("\n\n")
    .trim();
  return summary ? { thinkingSummary: summary } : {};
}

function toModelCallError(err: unknown, apiKey: string): ModelCallError {
  const redact = (s: string) => (apiKey ? s.replaceAll(apiKey, "[redacted]") : s);
  if (err instanceof Anthropic.APIError) {
    // A bad key, missing access or a malformed request fails the same way for every seat.
    const fatal =
      err instanceof Anthropic.AuthenticationError ||
      err instanceof Anthropic.PermissionDeniedError ||
      err instanceof Anthropic.BadRequestError ||
      err instanceof Anthropic.NotFoundError;
    return new ModelCallError(redact(`Anthropic API ${err.status ?? ""}: ${err.message}`), {
      fatal,
      ...(typeof err.status === "number" ? { status: err.status } : {}),
    });
  }
  return new ModelCallError(redact(err instanceof Error ? err.message : String(err)), { fatal: false });
}
