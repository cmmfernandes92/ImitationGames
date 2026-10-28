import type { EventDescriber } from "@ig/core/application";
import type { CoreEvent, EpisodeEvent } from "@ig/core/domain";
import type { WerewolfEvent } from "../domain/events.ts";
import type { WerewolfOutcome } from "../domain/rules.ts";

/** How Werewolf events read in the txt match log. Core events fall back to the core's wording. */
export const describeWerewolfEvent: EventDescriber = (envelope, names) => {
  const event = envelope.event as EpisodeEvent<WerewolfEvent> | CoreEvent;
  const n = (seat: string) => names.name(seat);
  switch (event.type) {
    case "role_assigned":
      return `${n(event.seat)} is a ${event.role} (${event.team})`;
    case "wolf_pack":
      return `The wolves are ${event.wolves.map(n).join(" and ")}`;
    case "wolf_message":
      return `[wolves] ${n(event.seat)}: ${event.text}`;
    case "wolf_pick":
      return `[wolves] ${n(event.seat)} picks ${n(event.target)}`;
    case "wolf_choice":
      return `[wolves] The wolves choose ${n(event.target)}${event.tieBreak ? " (tie broken by lot)" : ""}`;
    case "seer_check":
      return `[seer] ${n(event.seer)} checks ${n(event.target)}`;
    case "seer_result":
      return `[seer] ${n(event.seer)} learns ${n(event.target)} is ${event.isWolf ? "a wolf" : "not a wolf"}`;
    case "death":
      return event.cause === "night" ? `${n(event.seat)} was killed in the night.` : `${n(event.seat)} is exiled.`;
    case "speech_form":
      return `(${n(event.seat)}'s form) intent ${event.intent}${event.accusing ? `, accusing ${n(event.accusing)}` : ""}${event.claimedRole ? `, claims ${event.claimedRole}` : ""}`;
    case "utterance":
      return `${n(event.seat)}: "${event.text}"`;
    case "vote_revealed":
      return `${n(event.voter)} votes ${n(event.target)}: "${event.text}"`;
    case "vote_result":
      return event.exiled
        ? `Vote: ${event.counts.map((c) => `${n(c.target)} ${c.votes}`).join(", ")}. ${n(event.exiled)} has the most votes.`
        : `Vote: ${event.counts.map((c) => `${n(c.target)} ${c.votes}`).join(", ")}. Tie between ${event.tied.map(n).join(" and ")}: nobody is exiled.`;
    case "last_words":
      return `${n(event.seat)}'s last words: "${event.text}"`;
    case "roles_revealed":
      return `Roles: ${Object.entries(event.roles)
        .map(([seat, role]) => `${n(seat)} ${role}`)
        .join(", ")}`;
    case "episode_ended": {
      if (event.ending.kind !== "outcome") return undefined;
      const outcome = event.ending.outcome as WerewolfOutcome;
      return `\n== The ${outcome.winningTeam} win: ${outcome.reason}. Winners: ${outcome.winningSeats.map(n).join(", ")}.`;
    }
    default:
      return undefined;
  }
};
