// The models a run can use: `--model opus` for the show, `--model haiku` for cheap test runs.
// Prices and cost live in the provider adapter (packages/adapters), which the harness calls through the
// ModelProvider port. Voices are ElevenLabs ids: Opus's is the one it designed in the voices test
// (packages/client/src/cast/voices.ts, 6 Dec, not canon); Haiku has none of its own, so test runs use
// an Agent Hall voice rather than borrow Opus's.

import type { ProviderName } from "@ig/adapters/providers";

export type ModelInfo = {
  id: string;
  /** How the model is named to itself in the rules. */
  name: string;
  provider: ProviderName;
  voice: string;
  /** The contestant this model is in Imitation Games, whose mind (mind.md) goes into the prompt. None for test-only models. */
  contestant?: string;
};

export const MODELS: Record<string, ModelInfo> = {
  opus: {
    id: "claude-opus-5-5",
    name: "Claude Opus",
    provider: "anthropic",
    voice: "Q43ul8m1zZoKTpCL6itl",
    contestant: "opus",
  },
  haiku: {
    id: "claude-haiku-5-5",
    name: "Claude Haiku",
    provider: "anthropic",
    voice: "lnUnPeUhSI5EcqtFBux7", // Bill, an Agent Hall voice
  },
};

/** `opus`, `haiku`, or a full model id that matches one of them. */
export function modelFor(name: string): ModelInfo {
  const found = MODELS[name] ?? Object.values(MODELS).find((m) => m.id === name);
  if (!found) throw new Error(`unknown model ${name}: use ${Object.keys(MODELS).join(" or ")}`);
  return found;
}
