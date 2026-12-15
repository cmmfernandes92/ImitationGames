import type { ContestantId, SeatId } from "./ids.ts";

export type AgentKind = "ai" | "human" | "scripted" | "recorded";

/** Which provider and model answered for an AI seat (glossary: model binding; ADR 17). */
export interface ModelBinding {
  readonly provider: string;
  readonly model: string;
  /** Thinking effort sent with every call; absent means the model's own default. */
  readonly effort?: ModelEffort;
}

/** Effort levels shared by Anthropic and OpenAI reasoning models. */
export type ModelEffort = "low" | "medium" | "high" | "xhigh" | "max";

/**
 * A contestant's place in one episode. Team, abilities and being alive are not stored here:
 * they are state folded from events.
 */
export interface Seat {
  readonly seatId: SeatId;
  readonly contestantId: ContestantId;
  readonly displayName: string;
  readonly agentKind: AgentKind;
  /** Snapshotted at episode start for AI seats (ADR 17). */
  readonly binding?: ModelBinding;
  /** The revision of the contestant's notebook whose mind was loaded, for AI seats with a notebook (ADR 17). */
  readonly notebookRevision?: number;
  /** Person id of the human puppetmaster guiding this seat, when it is a guided seat (ADR 33). */
  readonly puppetmaster?: ContestantId;
}
