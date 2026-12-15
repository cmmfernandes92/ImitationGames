import type { ModelCallTelemetry, ModelProvider, RequestTelemetry, Telemetry } from "@ig/core/ports";
import { createAnthropicProvider } from "./anthropic-provider.ts";
import { createDeepSeekProvider } from "./deepseek-provider.ts";
import { createGeminiProvider } from "./gemini-provider.ts";
import { createKimiProvider } from "./kimi-provider.ts";
import { createOpenAIProvider } from "./openai-provider.ts";

/**
 * What every composition root that calls real models shares (the CLI, and the Game Server for a town hall,
 * ADR 28): keys, providers and the spend cap. It knows no module.
 */

/** The providers a seat's model binding can name. */
export type ProviderName = "anthropic" | "gemini" | "openai" | "deepseek" | "kimi";

/** Providers whose adapters accept `ModelRequest.images` (DeepSeek does not). */
export const VISION_PROVIDERS: readonly ProviderName[] = ["anthropic", "openai", "gemini", "kimi"];

/** Whether this provider's adapter sends pictures (used so blind providers never receive images). */
export function providerSendsPictures(provider: string): boolean {
  return (VISION_PROVIDERS as readonly string[]).includes(provider);
}

/** API keys from .env at the repo root, if there is one; otherwise the environment as it is. */
export function loadEnv(): void {
  try {
    process.loadEnvFile();
  } catch {
    // No .env in this folder: fall back to the environment.
  }
}

function keyFor(name: string): string {
  const key = process.env[name];
  if (!key) throw new Error(`${name} is not set (put it in .env at the repo root)`);
  return key;
}

/** One factory per provider a seat model can name (`SeatModel.provider`), so the two lists can't drift apart. */
const FACTORIES: Readonly<Record<ProviderName, () => ModelProvider>> = {
  anthropic: () => createAnthropicProvider({ apiKey: keyFor("ANTHROPIC_API_KEY") }),
  gemini: () => createGeminiProvider({ apiKey: keyFor("GEMINI_API_KEY") }),
  openai: () => createOpenAIProvider({ apiKey: keyFor("OPENAI_API_KEY") }),
  deepseek: () => createDeepSeekProvider({ apiKey: keyFor("DEEPSEEK_API_KEY") }),
  kimi: () => createKimiProvider({ apiKey: keyFor("KIMI_API_KEY") }),
};

/** One provider for each name given, created only when a seat needs it. Throws if its key is missing. */
export function createProviders(names: Iterable<string>): Record<string, ModelProvider> {
  return Object.fromEntries(
    [...new Set(names)].map((name) => {
      const make = (FACTORIES as Readonly<Record<string, (() => ModelProvider) | undefined>>)[name];
      if (!make) throw new Error(`no provider ${name} (${Object.keys(FACTORIES).join(", ")})`);
      return [name, make()];
    }),
  );
}

/** The run so far: its cost (for the cap), and how its calls and requests went (for the report). */
export interface Spend {
  costUsd: number;
  calls: number;
  failedCalls: number;
  requests: number;
  repaired: number;
  fallbacks: number;
}

/**
 * Telemetry that tallies the run and aborts it once the recorded cost passes the budget, writing every entry on
 * to `sink`. Fallbacks and failed calls go to `warn` as they happen, so a broken run shows in its first minute;
 * a command with a human at the terminal passes a `warn` that drops them, since the seat and the request kind
 * would tell them about other seats.
 */
export function spendCap(options: {
  readonly budgetUsd: number;
  readonly sink: Telemetry;
  readonly controller: AbortController;
  readonly warn: (line: string) => void;
}): { telemetry: Telemetry; spend: Spend } {
  const { budgetUsd, sink, controller, warn } = options;
  const spend: Spend = { costUsd: 0, calls: 0, failedCalls: 0, requests: 0, repaired: 0, fallbacks: 0 };
  const telemetry: Telemetry = {
    recordRequest(entry: RequestTelemetry) {
      spend.requests++;
      if (entry.attempts > 1 && !entry.fallback) spend.repaired++;
      if (entry.fallback) {
        spend.fallbacks++;
        warn(`  !! ${entry.seat} ${entry.kind}: fallback answer after ${entry.attempts} attempts`);
      }
      sink.recordRequest(entry);
    },
    recordModelCall(entry: ModelCallTelemetry) {
      spend.calls++;
      if (entry.error) {
        spend.failedCalls++;
        warn(`  !  ${entry.seat} (${entry.model}) ${entry.kind} attempt ${entry.attempt} failed: ${entry.error.slice(0, 160)}`);
      }
      if (Number.isFinite(entry.costUsd)) spend.costUsd += entry.costUsd;
      sink.recordModelCall(entry);
      if (spend.costUsd > budgetUsd && !controller.signal.aborted) {
        controller.abort(new Error(`spend cap reached: $${spend.costUsd.toFixed(4)} of $${budgetUsd}`));
      }
    },
  };
  return { telemetry, spend };
}

/** The key each provider reads from the environment. */
export const KEY_NAMES: Readonly<Record<ProviderName, string>> = {
  anthropic: "ANTHROPIC_API_KEY",
  gemini: "GEMINI_API_KEY",
  openai: "OPENAI_API_KEY",
  deepseek: "DEEPSEEK_API_KEY",
  kimi: "KIMI_API_KEY",
};

/** The providers among `names` whose key isn't set, with the variable each needs. */
export function missingKeys(names: Iterable<string>): { readonly provider: string; readonly variable: string }[] {
  return [...new Set(names)].flatMap((name) => {
    const variable = (KEY_NAMES as Readonly<Record<string, string | undefined>>)[name];
    return variable && !process.env[variable] ? [{ provider: name, variable }] : [];
  });
}
