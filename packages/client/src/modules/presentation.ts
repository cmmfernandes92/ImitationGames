import type { EventEnvelope, Seat } from "@ig/core/domain";
import type { Beat } from "../director/beat.ts";
import type { PlaceFactory } from "../stage/place.ts";

/**
 * What a module hands the client (ADR 24): how its events fold into what has been presented,
 * how each event becomes beats, and the places those beats play in. The shared client code sees
 * a module only through this.
 */
export interface ModulePresentation<S = unknown> {
  readonly moduleId: string;
  /** The presented state before any event. */
  initialState(): S;
  /** Folds one presented event into the state. Pure. */
  apply(state: S, envelope: EventEnvelope): S;
  /** One event as beats, given everything presented before it. Pure: no clock, no renderer. */
  present(envelope: EventEnvelope, state: S): readonly Beat[];
  /** The module's places, by id. Each is built the first time a beat names it. */
  readonly places: Readonly<Record<string, PlaceFactory>>;
  /** The place shown before the episode is started on screen, if the module has an opening. */
  readonly opening?: string;
  /** The seats, once the presented state knows them: the stage casts their orbs from this. */
  seats(state: S): readonly Seat[];
}
