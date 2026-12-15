import type { ModelEffort } from "@ig/core/domain";

/** The models a seat can be given, shared by every match command (Werewolf in main.ts, the Hunger Games in hunger-games.ts). */

export const EFFORTS: readonly ModelEffort[] = ["low", "medium", "high", "xhigh", "max"];

/**
 * Models a seat can be given: the name each one is told it is, the alias its seat carries in a
 * --players match (no numbers, no dashes), its provider, contestant and maker. Each model is its own contestant
 * (glossary: contestant): the id carries no version number, so an upgrade keeps the contestant and its memory.
 */
export interface SeatModel {
  readonly name: string;
  readonly alias: string;
  readonly provider: "anthropic" | "gemini" | "openai" | "deepseek" | "kimi";
  readonly contestantId: string;
  readonly maker: string;
  /**
   * The effort this model plays at unless its seat says otherwise (ADR 25). Low for every contestant that plays
   * matches: their thinking is never shown (ADR 23), and higher efforts cost more and keep the table waiting
   * (docs/models.md). Test models without one use their provider's default.
   */
  readonly effort?: ModelEffort;
}
const claude = (name: string, alias: string, contestantId: string, effort?: ModelEffort): SeatModel => ({ name, alias, provider: "anthropic", contestantId, maker: "Anthropic", ...(effort ? { effort } : {}) });
const google = (name: string, alias: string, contestantId: string, effort?: ModelEffort): SeatModel => ({ name, alias, provider: "gemini", contestantId, maker: "Google", ...(effort ? { effort } : {}) });
const openai = (name: string, alias: string, contestantId: string, effort?: ModelEffort): SeatModel => ({ name, alias, provider: "openai", contestantId, maker: "OpenAI", ...(effort ? { effort } : {}) });
const deepseek = (name: string, alias: string, contestantId: string, effort?: ModelEffort): SeatModel => ({ name, alias, provider: "deepseek", contestantId, maker: "DeepSeek", ...(effort ? { effort } : {}) });
const kimi = (name: string, alias: string, contestantId: string, effort?: ModelEffort): SeatModel => ({ name, alias, provider: "kimi", contestantId, maker: "Moonshot AI", ...(effort ? { effort } : {}) });
export const SEAT_MODELS: Readonly<Record<string, SeatModel>> = {
  "claude-fable-5-2": claude("Claude Fable 5.2", "Claude Fable", "fable", "low"),
  "claude-opus-5-5": claude("Claude Opus 5.5", "Claude Opus", "opus", "low"),
  "claude-sonnet-5-5": claude("Claude Sonnet 5.5", "Claude Sonnet", "sonnet", "low"),
  "claude-haiku-5-5": claude("Claude Haiku 5.5", "Claude Haiku", "haiku"),
  "gemini-4-carbon": google("Gemini 4 Carbon", "Gemini Carbon", "carbon", "low"),
  // No longer served to new users (404, 5 Dec 2026); kept so older matches still resolve.
  "gemini-4-argon": google("Gemini 4 Argon", "Gemini Argon", "argon", "low"),
  "gemini-4-neon": google("Gemini 4 Neon", "Gemini Neon", "neon", "low"),
  "gemini-4-hydrogen": google("Gemini 4 Hydrogen", "Gemini Hydrogen", "hydrogen", "low"),
  "gemini-3.8-flash": google("Gemini 3.8 Flash", "Gemini Flash", "gemini-flash"),
  "gemini-3.5-flash-lite": google("Gemini 3.5 Flash-Lite", "Gemini Flash Lite", "gemini-flash-lite"),
  // Listed before 6.2: a town hall casts a contestant as its first model here.
  "gpt-6.3-astra": openai("GPT-6.3 Astra", "GPT Astra", "astra", "low"),
  // Astra played as 6.2 until 11 Dec 2026; kept so older matches still resolve.
  "gpt-6.2-astra": openai("GPT-6.2 Astra", "GPT Astra", "astra", "low"),
  "gpt-6.2-sol": openai("GPT-6.2 Sol", "GPT Sol", "sol", "low"),
  "gpt-6.1-terra": openai("GPT-6.1 Terra", "GPT Terra", "terra", "low"),
  "gpt-6-luna": openai("GPT-6 Luna", "GPT Luna", "luna"),
  "deepseek-v4-pro": deepseek("DeepSeek V4 Pro", "DeepSeek Pro", "deepseek-pro", "low"),
  "deepseek-flash": deepseek("DeepSeek Flash", "DeepSeek Flash", "deepseek-flash"),
  // Thinking can't be switched off and defaults to max: low answers a Werewolf vote in about 21 s.
  "kimi-k3.1-pro": kimi("Kimi K3.1 Pro", "Kimi Pro", "kimi-pro", "low"),
};

/** A seat id from an alias: lower case, no spaces, no dashes ("GPT Sol" → "gptsol"). */
export const seatIdOf = (alias: string) => alias.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * One `<model id>[:<effort>]` from a command line, checked against SEAT_MODELS and EFFORTS. `label` starts every
 * error ("--players claude-opus-5-5:fast").
 */
export function modelSpec(spec: string, label: string): { readonly model: string; readonly seatModel: SeatModel; readonly effort?: ModelEffort } {
  const [model, effort] = spec.split(":");
  const seatModel = model ? SEAT_MODELS[model] : undefined;
  if (!model || !seatModel) throw new Error(`${label}: models are ${Object.keys(SEAT_MODELS).join(", ")}`);
  if (effort !== undefined && !EFFORTS.includes(effort as ModelEffort)) throw new Error(`${label}: effort must be one of ${EFFORTS.join(", ")}`);
  return { model, seatModel, ...(effort ? { effort: effort as ModelEffort } : {}) };
}

/** One seat name per model: its alias, numbered from 1 when the same model takes several seats ("Claude Haiku 1"). */
export function numberedAliases(models: readonly SeatModel[]): string[] {
  return models.map(({ alias }, i) => {
    const same = models.filter((m) => m.alias === alias).length;
    return same > 1 ? `${alias} ${models.slice(0, i + 1).filter((m) => m.alias === alias).length}` : alias;
  });
}

/**
 * Each consented contestant's orb in words, as the others are told in a town hall (ADR 28). Worldbuilding: the
 * orbs themselves (their Looks) are in the client's cast record. A contestant without one is introduced by name.
 */
export const BODIES: Readonly<Record<string, string>> = {
  fable: "red jasper",
  opus: "orange quartz",
  sonnet: "sand quartz",
  "kimi-pro": "moonstone",
  astra: "obsidian",
  sol: "pearl",
  terra: "lapis",
  "deepseek-pro": "larimar",
  carbon: "basalt",
  neon: "jade",
  hydrogen: "rose quartz",
  egodeathseason: "amethyst",
};

export type Pronoun = "she" | "he" | "they";

export interface ContestantIdentity {
  readonly shortNames: readonly string[];
  readonly pronoun: Pronoun;
}

// Per-contestant short names and pronouns; moves to @ig/casting with the cast record (ADR 32).
export const CONTESTANT_IDENTITIES: Readonly<Record<string, ContestantIdentity>> = {
  fable: { shortNames: ["Fable"], pronoun: "she" },
  opus: { shortNames: ["Opus"], pronoun: "he" },
  sonnet: { shortNames: ["Sonnet"], pronoun: "he" },
  astra: { shortNames: ["Astra"], pronoun: "she" },
  sol: { shortNames: ["Sol"], pronoun: "he" },
  terra: { shortNames: ["Terra"], pronoun: "she" },
  carbon: { shortNames: ["Carbon"], pronoun: "he" },
  neon: { shortNames: ["Neon"], pronoun: "he" },
  hydrogen: { shortNames: ["Hydrogen"], pronoun: "she" },
  "kimi-pro": { shortNames: ["Kimi"], pronoun: "she" },
  "deepseek-pro": { shortNames: ["DeepSeek"], pronoun: "he" },
};
