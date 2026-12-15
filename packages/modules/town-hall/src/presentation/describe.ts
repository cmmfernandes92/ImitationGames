import type { EventDescriber } from "@ig/core/application";
import type { CoreEvent, EpisodeEvent, FloorEvent } from "@ig/core/domain";
import type { TownHallEvent } from "../domain/events.ts";

/** How town hall events read in the txt log. Core events fall back to the core's wording. */
export const describeTownHallEvent: EventDescriber = (envelope, names) => {
  const event = envelope.event as EpisodeEvent<TownHallEvent> | CoreEvent | FloorEvent;
  const n = (seat: string) => names.name(seat);
  switch (event.type) {
    case "town_hall_opened":
      return `${event.kind === "aftermath" ? "An" : "A"} ${event.kind} opens, hosted by ${event.hostName}: floor ${event.floor}${event.then ? `, then ${event.then}` : ""}; budget ${event.budget}; words asked ${event.words.asked}, cut above ${event.words.cut}${event.match ? `; after ${event.match.game} match ${event.match.episodeId}` : ""}. Present: ${event.order.map(n).join(", ")}${event.listening?.length ? ` (listening: ${event.listening.map(n).join(", ")})` : ""}`;
    case "linked_record":
      return `[${n(event.seat)}] given their record of ${event.matchId} (${event.text.length} characters)`;
    case "host_spoke":
      return `${event.shown ? `[shows ${event.shown.file}: ${event.shown.description}] ` : ""}HOST: ${event.text}`;
    case "cue":
      return `[cue] ${event.text}`;
    case "floor_granted":
      return `→ ${n(event.seat)} (${event.policy})`;
    case "floor_policy_changed":
      return `The floor is now ${event.to} (by the ${event.by})`;
    case "utterance":
      if (event.failed) return `${n(event.seat)}: (answer didn't come through)`;
      if (event.silent) return `${n(event.seat)}: (says nothing)`;
      return `${n(event.seat)}: ${event.text}${event.cut ? ` [cut from ${event.cut.words} words]` : ""}`;
    case "town_hall_closed":
      return `Closed (${event.by})`;
    default:
      return undefined;
  }
};
