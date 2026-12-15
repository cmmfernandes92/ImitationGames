import type {
  Ending,
  ModelEffort,
  EpisodeId,
  EventEnvelope,
  HostRequest,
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
  /** Whether the episode counts for memory (ADR 11). Absent means not canon. */
  readonly canon?: boolean;
  /** The memory session that locked the canon flag by reading the episode, or the first session of the run that reflected on it (ADR 11). */
  readonly canonLockedBy?: string;
  /** Setup facts the canon checks need later: a guided seat or a minds override makes an episode unfit for canon. */
  readonly setup?: EpisodeSetup;
  /** For a linked episode (an aftermath): the match it belongs to (ADR 28). Its canon flag is its match's (ADR 11). */
  readonly linkedTo?: EpisodeId;
}

export interface EpisodeSetup {
  readonly guidedSeats?: readonly SeatId[];
  /** Minds loaded from files instead of the Memory DB (a playtest override). */
  readonly mindsOverride?: boolean;
}

export type NewEpisode = Omit<EpisodeRecord, "status" | "ending" | "endedAt" | "canonLockedBy">;

/** The append-only event log (ADR 3). Appends must keep `seq` contiguous from 1. */
export interface EventStore {
  createEpisode(episode: NewEpisode): void;
  append(envelope: EventEnvelope): void;
  finishEpisode(episodeId: EpisodeId, ending: Ending, endedAt: string): void;
  getEpisode(episodeId: EpisodeId): EpisodeRecord | undefined;
  listEpisodes(): readonly EpisodeRecord[];
  readEvents(episodeId: EpisodeId): readonly EventEnvelope[];
  /** Sets the canon flag. Throws once a reflection has locked it (ADR 11). The caller runs the canon checks first. */
  setCanon(episodeId: EpisodeId, canon: boolean): void;
  /**
   * Locks the canon flag of a canon episode, naming the memory session that read it; locking twice keeps the first.
   * Returns false, locking nothing, when the episode is unknown or not canon.
   */
  lockCanon(episodeId: EpisodeId, sessionId: string): boolean;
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

/** A picture sent with a request, such as a screenshot of an outside game's window (ADR 30, Proposed). */
export interface ImageBlock {
  readonly mediaType: "image/jpeg" | "image/png";
  /** The picture's bytes, base64-encoded. */
  readonly data: string;
}

/** `long`: for episodes where a seat's turns can be many minutes apart, so a short-lived cache would expire between them. */
export type CacheLifetime = "long";

/** A provider-neutral request to a model. Each provider adapter translates it to its own API (ADR 8). */
export interface ModelRequest {
  readonly model: string;
  /** Stable instructions: identity, rules, the contestant's mind. */
  readonly system: readonly PromptBlock[];
  /** The seat's view, then the request. */
  readonly user: readonly PromptBlock[];
  /**
   * Pictures sent after the user blocks, never cached (ADR 30, Proposed). Supported by the Anthropic,
   * OpenAI, Gemini and Kimi adapters; adapters that can't send pictures (DeepSeek) refuse a request
   * that has any, so no seat plays blind without anyone knowing.
   */
  readonly images?: readonly ImageBlock[];
  /** The answer's JSON schema, enforced by the provider's structured output where it has one. */
  readonly output: { readonly name: string; readonly schema: Readonly<Record<string, unknown>> };
  readonly maxOutputTokens: number;
  /** Thinking effort; absent means the model's default. */
  readonly effort?: ModelEffort;
  /** How long the cached prefix should last; absent means the provider's default. An adapter that can't choose ignores it. */
  readonly cacheLifetime?: CacheLifetime;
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

/** Reads each contestant's mind for episodes, over a read-only connection (ADR 16). Episodes never write memory. */
export interface NotebookReader {
  /** The contestant's `mind.md` and the notebook revision it was read at; undefined when there is no mind. */
  mind(contestantId: string): { readonly text: string; readonly revision: number } | undefined;
}

/** A tool as every provider sees it before adapter formatting (ADR 26, principle 4). */
export interface ToolDefinition {
  readonly name: string;
  readonly description: string;
  /** A JSON Schema object for the tool's arguments. */
  readonly parameters: Readonly<Record<string, unknown>>;
}

export interface ToolCall {
  /** The provider's id for the call, echoed back with its result. */
  readonly id: string;
  readonly name: string;
  readonly args: Readonly<Record<string, unknown>>;
}

export interface ToolSessionStart {
  readonly model: string;
  readonly system: string;
  readonly firstMessage: string;
  readonly tools: readonly ToolDefinition[];
  readonly maxOutputTokens: number;
  readonly effort?: ModelEffort;
  readonly signal?: AbortSignal;
}

/** What goes back to the model: the results of its last calls, or a plain message (for example the finish guard after a clean stop). */
export type ToolSessionInput =
  | { readonly kind: "results"; readonly results: readonly { readonly callId: string; readonly output: string }[] }
  | { readonly kind: "message"; readonly text: string };

export interface ToolTurn {
  readonly model: string;
  readonly calls: readonly ToolCall[];
  /** Plain text the model wrote this turn, if any. */
  readonly text: string;
  /** The provider's readable summary of the model's own thinking, for telemetry only (ADR 23). */
  readonly thinkingSummary?: string;
  /** The shared stop vocabulary of ADR 25: `end_turn`, `tool_use`, `max_tokens`, `refusal`, or the provider's own prefixed. */
  readonly stopReason: string;
  readonly usage: ModelUsage;
  readonly costUsd: number;
  readonly latencyMs: number;
}

/** One multi-turn exchange with native tool calls. Each turn sends the whole session so far (ADR 26). */
export interface ToolSession {
  /** The first call takes no input; later calls carry the results of the last turn's calls, or a message. */
  next(input?: ToolSessionInput): Promise<ToolTurn>;
}

/** Native tool sessions for memory sessions (ADR 26). Each provider adapter implements its own; adapters share no code. */
export interface ToolSessionProvider {
  readonly name: string;
  startToolSession(start: ToolSessionStart): ToolSession;
}

/** One turn of a memory session, for telemetry: memory sessions have no episode, request or seat. */
export interface SessionCallTelemetry {
  readonly sessionId: string;
  readonly contestantId: string;
  readonly turn: number;
  readonly provider: string;
  readonly model: string;
  /** Each call by name, with its argument and output sizes; full arguments only for calls that failed. */
  readonly calls: readonly { readonly name: string; readonly argsChars: number; readonly outputChars: number; readonly error: boolean; readonly args?: string }[];
  readonly text: string;
  readonly thinking?: string;
  readonly stopReason: string;
  readonly usage: ModelUsage;
  readonly costUsd: number;
  readonly latencyMs: number;
  readonly error?: string;
}

export interface SessionTelemetry {
  recordSessionCall(entry: SessionCallTelemetry): void;
}

/** What a live viewer receives. Shared by the transport and the client. */
export type FeedMessage =
  | { readonly type: "hello"; readonly viewer: Viewer }
  /** Sent before an episode starts (while waiting for the host's START), so the client can build its places and orbs first. */
  | { readonly type: "staged"; readonly episodeId: EpisodeId; readonly moduleId: string; readonly seats: readonly Seat[] }
  | { readonly type: "episode"; readonly episodeId: EpisodeId }
  | { readonly type: "event"; readonly envelope: EventEnvelope }
  /** Sent after a subscriber's backlog: everything before it happened before the viewer connected. */
  | { readonly type: "caught_up" }
  | { readonly type: "error"; readonly message: string }
  /** Host channel (ADR 28): the phase is waiting for the host to answer this request. */
  | { readonly type: "host_waiting"; readonly requestId: string; readonly kind: string; readonly options: readonly string[] }
  /** Host channel: nothing is waiting on the host. */
  | { readonly type: "host_idle" }
  /** Host channel: the host's last answer or command was refused, and why. */
  | { readonly type: "host_error"; readonly message: string };

/** What the host's page sends over the host channel (ADR 28). */
export type HostMessage =
  | { readonly type: "host_ready" }
  | { readonly type: "host_answer"; readonly requestId: string; readonly answer: unknown; readonly picture?: ImageBlock }
  | { readonly type: "host_command"; readonly command: unknown };

/**
 * The operator as host of a social episode (ADR 12, ADR 28). The phase asks it only while no seat is being
 * asked; its answers come back already checked against the request's schema.
 */
export interface Host {
  /** What comes next. Resolves with a valid answer, or rejects when the signal aborts. */
  decide(request: HostRequest, options?: { readonly signal?: AbortSignal }): Promise<unknown>;
  /** A command sent unprompted since the last call (close, switch the floor policy), taken once; undefined if none. */
  takeCommand(): unknown;
}

/** One problem that stops an episode from being prepared: which check failed, whom it concerns, and why. */
export interface PreparationProblem {
  readonly check: "keys" | "cast" | "consent" | "canon" | "match" | "minds" | "config";
  /** The contestant, seat, episode or key the problem is about, when there is one. */
  readonly who?: string;
  readonly message: string;
}

/**
 * An episode set up by the CLI for the Game Server to run (ADR 28): everything that needs the cast, consent,
 * canon checks, minds or another episode's record, done where that knowledge lives. Printed as JSON.
 */
export type PreparedEpisode =
  | {
      readonly ok: true;
      readonly moduleId: string;
      readonly config: unknown;
      readonly seats: readonly Seat[];
      /** Each AI seat's mind and the notebook revision it was read at, by seat id. */
      readonly minds: Readonly<Record<SeatId, { readonly text: string; readonly revision: number }>>;
      /** The name each AI seat is told it is ("Claude Haiku 5.5"), by seat id. */
      readonly contestantNames: Readonly<Record<SeatId, string>>;
      /** How the cast is introduced in prompts, if it needs saying. */
      readonly castNote?: string;
      readonly canon: boolean;
      readonly setup?: EpisodeSetup;
      readonly linkedTo?: EpisodeId;
    }
  | { readonly ok: false; readonly problems: readonly PreparationProblem[] };

/** The live episode, projected for each viewer. Offered by the application, used by the transport. */
export interface EpisodeFeed {
  /** Sends the current episode's backlog for this viewer, then every new event it may see. Returns an unsubscribe. */
  subscribe(viewer: Viewer, send: (message: FeedMessage) => void): () => void;
}
