import type {
  Ending,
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
  act(view: SeatView, request: Request): Promise<unknown>;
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

export interface Telemetry {
  recordRequest(entry: RequestTelemetry): void;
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
