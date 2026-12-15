import type { DescribeContext, JsonSchema, PromptKit, RequestPrompt, SeatNames } from "@ig/core/application";
import type { CoreEvent, EpisodeEvent, EventEnvelope, FloorEvent, Request, SeatId, SeatView } from "@ig/core/domain";
import type { TownHallConfig } from "../domain/config.ts";
import type { TownHallEvent } from "../domain/events.ts";
import type { RequestKind } from "../domain/requests.ts";
import { kindWord, rulesText } from "./rules-text.ts";

type Visible = EpisodeEvent<TownHallEvent> | CoreEvent | FloorEvent;

/** Who hears a speech, worded once so every request says the same (principle 7). */
const HEARD = "heard by everyone present and the audience";

/** Note sent once to a seat whose model can see a picture the host just showed. */
export const pictureNote = (host: string): string =>
  `[${host} showed everyone a picture. Here it is. You see it only this once, so say what matters about it now if you want to.]`;

/** Note sent once to a seat whose model can't see pictures (for example DeepSeek), when the host showed one. */
export const blindPictureNote = (host: string): string =>
  `[${host} showed everyone a picture. You can't see pictures; ask the others what it shows.]`;

/** How a town hall reads to an AI seat. Participants' words are quoted, so they read as content, not instructions. */
export function townHallPromptKit(config: TownHallConfig, seats: readonly SeatId[]): PromptKit {
  const host = config.hostName;
  return {
    rules: rulesText(config, seats.length),
    answers: townHallAnswers(seats),
    describe: (envelope, self, names, context) => describeLine(envelope, self, names, host, config, context),
    request: (request, view, names) => townHallRequest(request, view, names, config),
    // The whole request is to speak, so words sent without the form are the speech.
    plainAnswer: (kind, words) => (kind === "speak" ? { text: words } : undefined),
  };
}

/** The answer schemas, mirroring ../domain/requests.ts. */
function townHallAnswers(seats: readonly SeatId[]): Readonly<Record<RequestKind, JsonSchema>> {
  return {
    speak: {
      type: "object",
      properties: {
        text: { type: "string", description: `What you say aloud, ${HEARD}. Empty to say nothing.` },
        mentions: { type: "array", items: { type: "string", enum: [...seats] }, description: "The id of everyone your words name or address." },
      },
      required: ["text", "mentions"],
      additionalProperties: false,
    },
  };
}

/** One event as this seat reads it. Every event of a town hall is public, so a line never needs rewording after it. */
function describeLine(envelope: EventEnvelope, self: SeatId, names: SeatNames, host: string, config: TownHallConfig, context?: DescribeContext): string | undefined {
  const event = envelope.event as Visible;
  const who = (seat: SeatId) => (seat === self ? `${names.name(seat)} (you)` : names.name(seat));
  const what = kindWord(config.kind);
  switch (event.type) {
    case "town_hall_opened": {
      const listening = new Set(event.listening ?? []);
      const entry = (s: SeatId) => {
        const base = event.bodies[s] ? `${who(s)}, in an orb of ${event.bodies[s]}` : who(s);
        return listening.has(s) ? `${base} (listening, won't speak)` : base;
      };
      const present = event.order.map(entry).join("; ");
      const speaking = event.order.filter((s) => !listening.has(s));
      const order = event.floor === "in-turn" ? ` The order of speaking: ${speaking.map((s) => names.name(s)).join(", ")}.` : "";
      return `Present, with ${event.hostName}: ${present}.${order}`;
    }
    case "linked_record":
      // In the contestant's later record (ADR 27) the copy is one line: the match itself is read beside it.
      return context?.afterEpisode
        ? `You were given your record of match ${event.matchId} here.`
        : `Your record of the ${config.match?.game ?? "previous"} match (${event.matchId}), as you saw it, with everything that opened once it ended:\n\n${event.text}\n\n(End of your record. The ${what} begins.)`;
    case "host_spoke": {
      const shown = event.shown ? `[${host} shows everyone an image. Described for anyone who can't see it: ${event.shown.description}]\n` : "";
      return event.text ? `${shown}${host}: "${event.text}"` : shown.trimEnd();
    }
    case "cue":
      return event.text;
    case "floor_granted":
      return event.policy === "moderated" ? `${host} turns to ${event.seat === self ? "you" : names.name(event.seat)}.` : `${event.seat === self ? "Your" : `${names.name(event.seat)}'s`} turn to speak.`;
    case "floor_policy_changed":
      return `${host} gives the floor from now on.`;
    case "utterance":
      if (event.failed) return event.seat === self ? "Your answer didn't come through." : `${who(event.seat)}: their answer didn't come through.`;
      if (event.silent) return `${who(event.seat)} says nothing.`;
      return `${who(event.seat)}: "${event.text}"${event.cut ? ` [cut off: it ran to ${event.cut.words} words]` : ""}`;
    case "town_hall_closed":
      return event.by === "host"
        ? `${host} ends the ${what}.`
        : event.by === "budget"
          ? `The ${what} has run out of turns, and ends.`
          : `${config.listening.length ? "Everyone speaking" : "Everyone"} has spoken. The ${what} ends.`;
    default:
      return undefined;
  }
}

function townHallRequest(request: Request, view: SeatView, names: SeatNames, config: TownHallConfig): RequestPrompt {
  const ids = [...new Set(view.events.flatMap((e) => ((e.event as Visible).type === "town_hall_opened" ? (e.event as Extract<TownHallEvent, { type: "town_hall_opened" }>).order : [])))];
  switch (request.kind as RequestKind) {
    case "speak":
      return {
        instructions: [
          `It's your turn to speak, ${names.name(view.seat)}.`,
          `Say at most ${config.words.asked} words. Answers far longer than that are cut off.`,
          "Only spoken words: no stage directions, brackets, asterisks or narration. Don't put your own name in front of what you say.",
          `Fields: text (what you say aloud, ${HEARD}; empty to say nothing), mentions (the id of everyone your words name or address).`,
          `Ids: ${ids.map((s) => `${s} (${names.name(s)})`).join(", ")}.`,
        ].join("\n"),
      };
  }
}
