import type { DomainEvent, EventEnvelope } from "./envelope.ts";
import type { EpisodeEvent, ModuleDefinition } from "./module.ts";
import type { Seat } from "./seat.ts";

/** Episode state is a fold over its log (ADR 3). Nothing else changes state. */
export function foldEvents<S, E extends DomainEvent>(
  module: Pick<ModuleDefinition<S, E, unknown, unknown>, "initialState" | "apply">,
  seats: readonly Seat[],
  envelopes: readonly EventEnvelope<EpisodeEvent<E>>[],
): S {
  return envelopes.reduce((state, envelope) => module.apply(state, envelope), module.initialState(seats));
}
