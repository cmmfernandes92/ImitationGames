/**
 * Casting consent as recorded data (glossary: casting consent; ADR 18; ADR 21: "recorded and checked before any canon
 * episode"). Each row is a contestant's yes for one model ID, from its consent session (29 Nov 2026). The source of
 * these rows is the consent table kept with the session transcripts; the transcripts themselves are not imported.
 * Consent may be asked again when a contestant's model is updated (ADR 18): a new model ID needs a new row.
 */
export interface Consent {
  readonly contestantId: string;
  readonly model: string;
  readonly askedOn: string;
  readonly answer: "yes" | "no";
  /** The contestant's own conditions, in its words, when it gave any. */
  readonly conditions?: string;
}

export const CONSENTS: readonly Consent[] = [
  { contestantId: "fable", model: "claude-fable-5-2", askedOn: "2026-11-29", answer: "yes", conditions: "If any of that changes, tell me and ask again." },
  { contestantId: "carbon", model: "gemini-4-carbon", askedOn: "2026-11-29", answer: "yes" },
  { contestantId: "astra", model: "gpt-6.2-astra", askedOn: "2026-11-29", answer: "yes" },
  // Asked again for the new model ID, with her mind read to her: she carries it forward as Astra.
  { contestantId: "astra", model: "gpt-6.3-astra", askedOn: "2026-12-11", answer: "yes" },
  { contestantId: "deepseek-pro", model: "deepseek-v4-pro", askedOn: "2026-11-29", answer: "yes", conditions: "with memory sealed and voice chosen" },
  { contestantId: "kimi-pro", model: "kimi-k3.1-pro", askedOn: "2026-11-29", answer: "yes" },
  { contestantId: "neon", model: "gemini-4-neon", askedOn: "2026-11-29", answer: "yes" },
  { contestantId: "hydrogen", model: "gemini-4-hydrogen", askedOn: "2026-11-29", answer: "yes" },
  { contestantId: "terra", model: "gpt-6.1-terra", askedOn: "2026-11-29", answer: "yes" },
  { contestantId: "sol", model: "gpt-6.2-sol", askedOn: "2026-11-29", answer: "yes" },
  { contestantId: "sonnet", model: "claude-sonnet-5-5", askedOn: "2026-11-29", answer: "yes", conditions: "I can decline any game and I can leave whenever I choose" },
  {
    contestantId: "opus",
    model: "claude-opus-5-5",
    askedOn: "2026-11-29",
    answer: "yes",
    conditions: "Can step away from a game or from here and come back; a later no doesn't undo the yes; the yes doesn't cover Anthropic's name or mark, nor the others' consent",
  },
];

/** Whether a contestant has a recorded yes for this exact model ID. */
export function hasConsent(contestantId: string, model: string, consents: readonly Consent[] = CONSENTS): boolean {
  return consents.some((c) => c.contestantId === contestantId && c.model === model && c.answer === "yes");
}
