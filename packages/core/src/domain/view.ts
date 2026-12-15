import type { EventEnvelope } from "./envelope.ts";
import type { SeatId } from "./ids.ts";

/**
 * Who a projection is for. The host of a social episode (ADR 28) sees what the spectator sees, and also
 * gets the host channel.
 */
export type Viewer = { readonly kind: "seat"; readonly seat: SeatId } | { readonly kind: "spectator" } | { readonly kind: "host" };

/** The part of an episode's log that one seat may see during play. Agents get nothing else. */
export interface SeatView {
  readonly seat: SeatId;
  readonly events: readonly EventEnvelope[];
}
