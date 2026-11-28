import Anthropic from "@anthropic-ai/sdk";
import { ModelCallError, type ModelProvider, type ModelRequest, type ModelReply, type ModelUsage, type PromptBlock } from "@ig/core/ports";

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

const PRICES: Readonly<Record<string, Price>> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheReadFactor: 0.1, longAbove: 100_000, long: { input: 0.5, output: 2.5 } },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheReadFactor: 0.05 },
  "claude-opus-5-5": { input: 4, output: 20, cacheReadFactor: 0.05 },
  // Thinking is always on; effort is the only control (low to max).
  "claude-fable-5-2": { input: 8, output: 40, cacheReadFactor: 0.025 },
};

export function anthropicCost(model: string, usage: ModelUsage): number {
  const price = PRICES[model];
  if (!price) return Number.NaN;
  const promptTokens = usage.input + usage.cacheRead + usage.cacheWrite;
  const rates = price.long && price.longAbove !== undefined && promptTokens > price.longAbove ? price.long : price;
  return (
    (usage.input * rates.input +
      usage.cacheRead * rates.input * price.cacheReadFactor +
      usage.cacheWrite * rates.input * CACHE_WRITE_FACTOR +
      usage.output * rates.output) /
    1_000_000
  );
}

export interface AnthropicProviderOptions {
  readonly apiKey: string;
  /** SDK retries for 408/409/429/5xx and connection errors, with backoff. */
  readonly maxRetries?: number;
}

function blocks(prompt: readonly PromptBlock[]): Anthropic.TextBlockParam[] {
  return prompt.map((b) =>
    b.cache ? { type: "text", text: b.text, cache_control: { type: "ephemeral" } } : { type: "text", text: b.text },
  );
}

/**
 * The Anthropic provider adapter. Structured output goes through `output_config.format`,
 * because Claude Opus 5.5 and Sonnet 5.5 reject forced tool use. Thinking and effort are left at
 * each model's default. Prompt caching follows the renderer's `cache` markers (5-minute TTL).
 */
// TODO(ADR 25): this adapter doesn't follow ADR 25 yet. It has no retry after running out of room,
// no time limit of its own on each HTTP attempt (it relies on the SDK's default), and returns the
// provider's raw stop reason instead of the shared vocabulary. The other three adapters do all three.
export function createAnthropicProvider(options: AnthropicProviderOptions): ModelProvider {
  const client = new Anthropic({ apiKey: options.apiKey, maxRetries: options.maxRetries ?? 6 });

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
          system: blocks(call.system),
          messages: [{ role: "user", content: blocks(call.user) }],
          // TODO(ADR 23): stale comment from the old design. Thinking goes to telemetry only; a
          // confessional is its own request. Reword this.
          // The seat's confessional is its thinking summary (ADR 23).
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
        costUsd: anthropicCost(call.model, usage),
        latencyMs: Math.round(performance.now() - started),
      };
    },
  };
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
