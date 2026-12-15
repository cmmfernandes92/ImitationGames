import type { EventEnvelope, SeatView } from "@ig/core/domain";
import type { HungerGamesEvent } from "./events.ts";

export type BriefingType = "talk_briefing" | "orders_briefing" | "loot_briefing";
export type Briefing<T extends BriefingType> = Extract<HungerGamesEvent, { type: T }>;

/** A seat's latest briefing of a kind: what it is being asked about now. Every request follows one (see the phases). */
export function latestBriefing<T extends BriefingType>(view: SeatView, type: T): Briefing<T> {
  for (let i = view.events.length - 1; i >= 0; i--) {
    const event = (view.events[i] as EventEnvelope).event as HungerGamesEvent;
    if (event.type === type) return event as Briefing<T>;
  }
  throw new Error(`${view.seat} has no ${type} for this request`);
}
