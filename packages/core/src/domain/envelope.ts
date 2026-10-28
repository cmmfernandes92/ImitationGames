import type { Audience } from "./audience.ts";
import type { EpisodeId } from "./ids.ts";

/** Every event names its type; each module exports a union of its own events. */
export interface DomainEvent {
  readonly type: string;
}

export interface EventPosition {
  readonly round: number;
  readonly phase: string;
}

/** The core only ever sees this envelope around a module's event. */
export interface EventEnvelope<E extends DomainEvent = DomainEvent> {
  readonly id: string;
  readonly episodeId: EpisodeId;
  /** Contiguous from 1 within an episode. */
  readonly seq: number;
  readonly at: EventPosition;
  readonly audience: Audience;
  readonly event: E;
}

/** An event a module or phase wants appended, before the runner gives it an envelope. */
export interface Emission<E extends DomainEvent = DomainEvent> {
  readonly event: E;
  readonly audience: Audience;
}
