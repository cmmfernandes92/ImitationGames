import type {
  Ending,
  ModelEffort,
  EpisodeId,
  EventEnvelope,
  Request,
  RequestId,
  Seat,
  SeatId,
  SeatView,
  Viewer,
} from "../domain/index.ts";

/** Whatever answers requests for a seat. It sees only its seat's view. The runner validates the answer. */
export interface Agent {
  /** `signal` aborts when the episode is aborted, so slow answers (model calls) can stop early. */
  act(view: SeatView, request: Request, options?: { readonly signal?: AbortSignal }): Promise<unknown>;
}

export interface EpisodeRecord {
  readonly episodeId: EpisodeId;
  readonly moduleId: string;
  readonly rulesetVersion: string;
  readonly seed: string;
  readonly config: unknown;
  readonly seats: readonly Seat[];
  readonly createdAt: string;
  readonly status: "running" | "ended";
  readonly ending?: Ending;
  readonly endedAt?: string;
}

export type NewEpisode = Omit<EpisodeRecord, "status" | "ending" | "endedAt">;

/** The append-only event log (ADR 3). Appends must keep `seq` contiguous from 1. */
export interface EventStore {
  createEpisode(episode: NewEpisode): void;
  append(envelope: EventEnvelope): void;
  finishEpisode(episodeId: EpisodeId, ending: Ending, endedAt: string): void;
  getEpisode(episodeId: EpisodeId): EpisodeRecord | undefined;
  listEpisodes(): readonly EpisodeRecord[];
  readEvents(episodeId: EpisodeId): readonly EventEnvelope[];
}

/** Time comes only through this port; the engine never reads the system clock (principle 5). */
export interface Clock {
  now(): string;
}

/** How one request was answered. Telemetry is its own stream and never enters the event log (ADR 5). */
export interface RequestTelemetry {
  readonly episodeId: EpisodeId;
  readonly requestId: RequestId;
  readonly seat: SeatId;
  readonly kind: string;
  readonly attempts: number;
  readonly validFirstTry: boolean;
  readonly fallback: boolean;
  readonly errors: readonly string[];
}

/** One call to a model, linked to its request by `requestId` (domain model: ModelCall). */
// TODO(ADR 25): record the effort each call ran at, including the lower effort of a retry after
// running out of room. ADR 25 says effort is on every model call; this record and the model_calls
// table have no field for it.
export interface ModelCallTelemetry {
  readonly episodeId: EpisodeId;
  readonly requestId: RequestId;
  readonly seat: SeatId;
  readonly contestantId: string;
  /** 1 for the first answer, 2 for the repair attempt (ADR 8). */
  readonly attempt: number;
  readonly kind: string;
  readonly provider: string;
  readonly model: string;
  /** The rendered prompt exactly as sent, blocks joined. */
  readonly prompt: string;
  /** The output schema sent with the prompt, as JSON. */
  readonly outputSchema: string;
  /** The raw reply text, before validation. Empty when the call failed. */
  readonly reply: string;
  readonly stopReason: string;
  /**
   * The model's own thinking as its provider returned it (a summary, or raw text on DeepSeek).
   * Kept for developers and analysts only: it never becomes an event, so no seat, projection or
   * screen can show it (ADR 23).
   */
  readonly thinking?: string;
  readonly usage: ModelUsage;
  readonly costUsd: number;
  readonly latencyMs: number;
  /** Set when the call failed or its reply wasn't JSON. */
  readonly error?: string;
}

export interface Telemetry {
  recordRequest(entry: RequestTelemetry): void;
  recordModelCall(entry: ModelCallTelemetry): void;
}

/**
 * One block of a rendered prompt. `cache` marks a point the adapter may cache up to (ADR 6):
 * everything before it must be byte-identical between calls for the cache to hit.
 */
export interface PromptBlock {
  readonly text: string;
  readonly cache?: boolean;
}

/** A provider-neutral request to a model. Each provider adapter translates it to its own API (ADR 8). */
export interface ModelRequest {
  readonly model: string;
  /** Stable instructions: identity, rules, pinned memory. */
  readonly system: readonly PromptBlock[];
  /** The seat's view, then the request. */
  readonly user: readonly PromptBlock[];
  /** The answer's JSON schema, enforced by the provider's structured output where it has one. */
  readonly output: { readonly name: string; readonly schema: Readonly<Record<string, unknown>> };
  readonly maxOutputTokens: number;
  /** Thinking effort; absent means the model's default. */
  readonly effort?: ModelEffort;
  /** Cancels the call, for example when the episode is aborted. */
  readonly signal?: AbortSignal;
}

export interface ModelUsage {
  /** Input tokens billed at the full rate. */
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
  /** Output tokens spent on the model's own thinking, when the provider reports them. */
  readonly thinking?: number;
}

export interface ModelReply {
  /** The model ID that answered, as the provider reports it. */
  readonly model: string;
  readonly text: string;
  readonly stopReason: string;
  /** The provider's readable summary of the model's own thinking, when it thought (ADR 23). */
  readonly thinkingSummary?: string;
  readonly usage: ModelUsage;
  readonly costUsd: number;
  readonly latencyMs: number;
}

/** Thrown by provider adapters. `fatal` means retrying the episode's other requests is pointless (bad key, bad request). */
export class ModelCallError extends Error {
  readonly fatal: boolean;
  readonly status: number | undefined;
  /** What the call had already used and cost before it failed (an attempt that was billed, then a retry that failed). */
  readonly spent: { readonly usage: ModelUsage; readonly costUsd: number } | undefined;
  constructor(message: string, options: { fatal: boolean; status?: number; spent?: { usage: ModelUsage; costUsd: number } }) {
    super(message);
    this.name = "ModelCallError";
    this.fatal = options.fatal;
    this.status = options.status;
    this.spent = options.spent;
  }
}

/** Calls to model providers (the Model Gateway context). Retries, rate limits and caching live in the adapter. */
export interface ModelProvider {
  readonly name: string;
  complete(request: ModelRequest): Promise<ModelReply>;
}

/** What a live viewer receives. Shared by the transport and the client. */
export type FeedMessage =
  | { readonly type: "hello"; readonly viewer: Viewer }
  | { readonly type: "episode"; readonly episodeId: EpisodeId }
  | { readonly type: "event"; readonly envelope: EventEnvelope }
  | { readonly type: "error"; readonly message: string };

/** The live episode, projected for each viewer. Offered by the application, used by the transport. */
export interface EpisodeFeed {
  /** Sends the current episode's backlog for this viewer, then every new event it may see. Returns an unsubscribe. */
  subscribe(viewer: Viewer, send: (message: FeedMessage) => void): () => void;
}
