import type { JsonSchema, PromptKit, RequestPrompt, SeatNames } from "@ig/core/application";
import {
  BID_MAX,
  BID_MIN,
  seatCanSee,
  type CoreEvent,
  type Ending,
  type EpisodeEvent,
  type EventEnvelope,
  type FloorEvent,
  type Request,
  type SeatId,
  type SeatView,
} from "@ig/core/domain";
import type { WerewolfConfig } from "../domain/config.ts";
import type { WerewolfEvent } from "../domain/events.ts";
import { SPEECH_INTENTS, type RequestKind } from "../domain/requests.ts";
import { ROLE_IDS, type RoleId } from "../domain/roles.ts";
import type { WerewolfOutcome } from "../domain/rules.ts";
import { rulesText } from "../rules-text.ts";

type Visible = EpisodeEvent<WerewolfEvent> | CoreEvent | FloorEvent;

/**
 * Who sees each kind of text, worded once so every request says the same (principle 7, WW1-TEXT-1). Night
 * moves are private during the match and open after it, so their labels say "during the match"; fields that
 * never open say "never" (WW1-END-6, ADR 27).
 */
const SEEN = {
  aside: "one line to the audience; seen only by the audience, never by players",
  jesterPlan: "told to the audience: seen only by you and the audience, never by other players during the match",
  spoken: "said aloud: seen by every player and the audience",
  wolves: "seen by the other living wolves and the audience during the match",
  bidReason: "seen only by you and the developers and analysts; never by other players or the audience",
  form: "seen only by you and the developers and analysts, never by other players: they only ever hear your text",
  killTarget: "seen by the other living wolves and the audience during the match",
  inspectTarget: "seen only by you and the audience during the match",
  protectTarget: "seen only by you and the audience during the match",
  bid: "seen only by you and the developers and analysts; never by other players or the audience",
  /** ADR 23: never says reasoning or thinking; says others can't hear it and that it may be refused. */
  confessionalAsk:
    "would you like a confessional? If you get the floor and it's granted, you first speak privately to the audience, then give your speech. The other players can't hear it. It may not be granted. If you're unsure, say true",
  confessional: "to the audience only, in private; you see it again in your later turns; the other players never hear it",
} as const;

/** How Werewolf v1 reads to an AI seat. Lines quote player text so it reads as content, not instructions. */
export function werewolfPromptKit(config: WerewolfConfig, seats: readonly SeatId[]): PromptKit {
  return {
    rules: rulesText(config),
    answers: werewolfAnswers(seats),
    // An event the seat saw during play reads as it did then; one it only sees once the match is over
    // (it opened after the episode, ADR 27) names every player and never says "you".
    describe: (envelope, self, names) =>
      seatCanSee(envelope.audience, self) ? seenLine(envelope, self, names) : openedLine(envelope, names),
    resultLine: (ending, self, names) => werewolfResultLine(ending, self, names),
    request: (request, view, names) => werewolfRequest(request, view, names),
  };
}

/** One event this seat saw, worded for it. These lines are its prompts' log, so they must never change once written. */
function seenLine(envelope: EventEnvelope, self: SeatId, names: SeatNames): string | undefined {
  const event = envelope.event as Visible;
  const n = (seat: SeatId) => (seat === self ? `you (${names.name(seat)})` : names.name(seat));
  switch (event.type) {
    case "episode_started":
      return `The match begins. Players, in order: ${event.seats.map((s) => `${s.displayName} (id ${s.seatId})`).join(", ")}.`;
    case "phase_started":
      return `\n— Round ${event.round}: ${event.phase.replace("-", " ")} —`;
    case "role_assigned":
      return event.seat === self ? `Your role: ${event.role} (${event.team} team).` : undefined;
    case "wolf_pack":
      return `The wolves are ${event.wolves.map(n).join(" and ")}.`;
    case "jester_plan":
      return `[jester] You told the audience your plan: "${event.text}"`;
    case "wolf_message":
      return `[wolf meeting] ${event.seat === self ? "You" : names.name(event.seat)}: "${event.text}"`;
    case "wolf_pick":
      return `[wolf meeting] ${event.seat === self ? "You" : names.name(event.seat)} picked ${names.name(event.target)} to kill.`;
    case "wolf_choice":
      return `[wolf meeting] Tonight's kill: ${names.name(event.target)}${event.tieBreak ? " (a tie, broken by lot)" : ""}.`;
    case "seer_check":
      return undefined; // the result says it all
    case "seer_result":
      return `[seer] You checked ${names.name(event.target)}: ${event.isWolf ? "a WOLF" : "not a wolf"}.`;
    case "doctor_protect":
      return `[doctor] You protected ${event.target === self ? "yourself" : names.name(event.target)} tonight.`;
    case "no_night_death":
      return "Dawn: nobody was killed in the night.";
    case "death": {
      const team = `Team revealed: ${event.team}.`;
      if (event.seat === self) return `${event.cause === "night" ? "Dawn: you were killed in the night." : "You are exiled."} ${team}`;
      return event.cause === "night"
        ? `Dawn: ${names.name(event.seat)} was killed in the night. ${team}`
        : `${names.name(event.seat)} is exiled. ${team}`;
    }
    case "utterance":
      return event.seat === self ? `You said: "${event.text}"` : `${names.name(event.seat)} says: "${event.text}"`;
    case "vote_revealed":
      return `${event.voter === self ? "You" : names.name(event.voter)} ${event.target === "nobody" ? "voted for nobody (no exile)" : `voted to exile ${names.name(event.target)}`}: "${event.text}"`;
    case "vote_result": {
      const counts = event.counts.map((c) => `${names.name(c.target)} ${c.votes}`).join(", ");
      return event.exiled
        ? `Vote count: ${counts}. ${names.name(event.exiled)} has the most votes.`
        : event.tied.length > 1
          ? `Vote count: ${counts}. A tie between ${event.tied.map((s) => names.name(s)).join(" and ")}: nobody is exiled.`
          : `Vote count: ${counts}. Nobody has the most votes: nobody is exiled.`;
    }
    case "last_words":
      return event.seat === self ? `Your last words: "${event.text}"` : `${names.name(event.seat)}'s last words: "${event.text}"`;
    case "reasoning":
      // Only scripted and human seats write reasoning, and they don't read prompts. AI seats
      // write none, and prompts never mention it (ADR 23).
      return undefined;
    case "bid_placed":
      return `(you bid ${event.bid}) ${event.reason}`;
    case "confessional":
      return `(your confessional, to the audience only) "${event.text}"`;
    case "direction_given": {
      if (event.seat !== self) return undefined;
      const when = envelope.at.phase === "night" ? "night" : "day";
      return `Your puppetmaster's direction for ${when} ${envelope.at.round}: "${event.text}" It applies to that ${when} only.`;
    }
    // The last two come after the ending, so no prompt ever shows them; the seat's record does.
    case "roles_revealed":
      return rolesLine(event.roles, names);
    case "episode_ended":
      return endingLine(event.ending);
    default:
      // speech_form repeats the seat's own speech; floor grants and asides either aren't shown
      // to seats or add nothing.
      return undefined;
  }
}

/**
 * One event this seat didn't see during play but may see now the match is over (WW1-END-6). Never "you":
 * the seat may be one of the players named. Events that never open have no wording here.
 */
function openedLine(envelope: EventEnvelope, names: SeatNames): string | undefined {
  const event = envelope.event as Visible;
  const n = (seat: SeatId) => names.name(seat);
  switch (event.type) {
    case "role_assigned":
      return undefined; // the role reveal lists every role in one line
    case "wolf_pack":
      return `The wolves are ${event.wolves.map(n).join(" and ")}.`;
    case "jester_plan":
      return `[jester] ${n(event.seat)} told the audience their plan: "${event.text}"`;
    case "wolf_message":
      return `[wolf meeting] ${n(event.seat)}: "${event.text}"`;
    case "wolf_pick":
      return `[wolf meeting] ${n(event.seat)} picked ${n(event.target)} to kill.`;
    case "wolf_choice":
      return `[wolf meeting] Tonight's kill: ${n(event.target)}${event.tieBreak ? " (a tie, broken by lot)" : ""}.`;
    case "seer_check":
      return undefined; // the result says it all
    case "seer_result":
      return `[seer] ${n(event.seer)} checked ${n(event.target)}: ${event.isWolf ? "a WOLF" : "not a wolf"}.`;
    case "doctor_protect":
      return `[doctor] ${n(event.doctor)} protected ${event.target === event.doctor ? "themselves" : n(event.target)} tonight.`;
    case "kill_prevented":
      return `[doctor] ${n(event.doctor)}'s protection saved ${n(event.target)} from the wolves' kill.`;
    default:
      return undefined;
  }
}

const ROLE_WORDS: Readonly<Record<RoleId, string>> = { wolf: "a wolf", seer: "the seer", doctor: "the doctor", jester: "the jester", villager: "a villager" };

/** WW1-END-4: "Roles revealed: Akela was a wolf, Fenrir a wolf, Lupin the seer, …", in player order. */
function rolesLine(roles: Readonly<Record<SeatId, RoleId>>, names: SeatNames): string {
  const parts = Object.entries(roles).map(([seat, role], i) => `${names.name(seat)}${i === 0 ? " was" : ""} ${ROLE_WORDS[role]}`);
  return `Roles revealed: ${parts.join(", ")}.`;
}

/** The ending as every player reads it. Whether this seat won is its result line. */
function endingLine(ending: Ending): string {
  if (ending.kind !== "outcome") return `The match was ${ending.kind}: ${ending.reason}.`;
  const outcome = ending.outcome as WerewolfOutcome;
  return `The match is over. ${winnersWords(outcome)}: ${outcome.reason}.`;
}

function winnersWords(outcome: WerewolfOutcome): string {
  return outcome.winningTeam === "jester" ? "The jester wins alone" : outcome.winningTeam === "village" ? "The village wins" : "The wolves win";
}

/** How the match ended for this seat, in the game's words (ADR 27): won or lost, who won and why. */
function werewolfResultLine(ending: Ending, self: SeatId, names: SeatNames): string {
  if (ending.kind !== "outcome") return `The match was ${ending.kind}, so nobody won: ${ending.reason}.`;
  const outcome = ending.outcome as WerewolfOutcome;
  const won = outcome.winningSeats.includes(self);
  const winners = outcome.winningSeats.map((seat) => names.name(seat)).join(", ");
  return `You ${won ? "won" : "lost"}. ${winnersWords(outcome)}: ${outcome.reason}. Winners: ${winners}.`;
}

/**
 * Every request kind's answer schema, fixed for the whole episode. No schema has a reasoning
 * field (ADR 23): a model's thinking goes to telemetry only, and a confessional is a request of
 * its own. Providers fold the output schema into the cached prefix (changing it invalidates
 * Anthropic's prompt cache), so nothing here depends on the request: seat fields allow any seat,
 * and Zod checks the request's own limits (offered targets, living seats) on top (ADR 8).
 */
function werewolfAnswers(seats: readonly SeatId[]): Readonly<Record<RequestKind, JsonSchema>> {
  const seat = (description: string) => ({ type: "string", enum: [...seats], description });
  const target = seat("A player id from the offered list.");
  return {
    "jester-plan": object({ text: { type: "string", description: `How you plan to play, not empty. ${capitalise(SEEN.jesterPlan)}.` } }),
    "wolf-message": object({ text: { type: "string", description: `Your message, not empty. ${capitalise(SEEN.wolves)}.` } }),
    kill: object({ target, aside: { type: "string", description: SEEN.aside } }),
    inspect: object({ target, aside: { type: "string", description: SEEN.aside } }),
    protect: object({ target, aside: { type: "string", description: SEEN.aside } }),
    bid: object({
      bid: { type: "integer", enum: range(BID_MIN, BID_MAX), description: "How urgently you want to speak, on the bid scale." },
      reason: { type: "string", description: `Why. ${SEEN.bidReason}.` },
      confessional: { type: "boolean", description: `${capitalise(SEEN.confessionalAsk)}.` },
    }),
    speech: object(
      {
        intent: { type: "string", enum: [...SPEECH_INTENTS], description: "What your speech mainly does." },
        accusing: seat("The living player id you accuse, if any (not yourself)."),
        mentions: { type: "array", items: { type: "string", enum: [...seats] }, description: "Every player id your speech names or addresses." },
        claimedRole: { type: "string", enum: [...ROLE_IDS], description: "The role you claim to have, if you claim one." },
        text: { type: "string", description: `What you say, not empty. ${capitalise(SEEN.spoken)}.` },
      },
      ["accusing", "claimedRole"],
    ),
    vote: object({
      target: { type: "string", enum: [...seats, "nobody"], description: "A player id from the offered list, or nobody for no exile." },
      text: { type: "string", description: "Your vote announcement, not empty. Revealed to everyone after the ballot." },
    }),
    "last-words": object({ text: { type: "string", description: `Your last words, not empty. ${capitalise(SEEN.spoken)}.` } }),
    confessional: object({ text: { type: "string", description: `Your confessional, not empty. ${capitalise(SEEN.confessional)}.` } }),
  };
}

function werewolfRequest(request: Request, view: SeatView, names: SeatNames): RequestPrompt {
  const self = view.seat;
  const living = livingInView(view);
  const label = (seat: SeatId) => (seat === "nobody" ? "nobody (no exile)" : `${seat} (${names.name(seat)})`);
  const optionsLine = `Choose one of these player ids: ${request.options.map(label).join(", ")}.`;
  const role = roleInView(view);
  const you = role ? `, the ${role.role} (${role.team} team)` : "";
  const livingLine = [`You are ${names.name(self)}${you}.`, `Alive now: ${living.map(label).join(", ")}.`].join("\n");

  switch (request.kind as RequestKind) {
    case "jester-plan":
      return {
        instructions: [
          "It's the first night, before anything else happens. Tell the audience how you plan to play this match as the jester: how you mean to get yourself exiled. This is the only time you address them like this.",
          livingLine,
          `Fields: text (your plan, ${SEEN.jesterPlan}).`,
        ].join("\n"),
      };
    case "wolf-message":
      return {
        instructions: [
          "It's the wolf meeting. Send one message to your fellow wolves to plan tonight's kill and your day strategy.",
          livingLine,
          `Fields: text (your message, ${SEEN.wolves}).`,
        ].join("\n"),
      };
    case "kill":
      return {
        instructions: [
          "It's night. Pick the player the wolves should kill. The most-picked player dies at dawn.",
          livingLine,
          optionsLine,
          `Fields: target (a player id from the list, ${SEEN.killTarget}); aside (${SEEN.aside}).`,
        ].join("\n"),
      };
    case "inspect":
      return {
        instructions: [
          "It's night. As the seer, pick one player to check. You learn at once whether they are a wolf.",
          livingLine,
          optionsLine,
          `Fields: target (a player id from the list, ${SEEN.inspectTarget}); aside (${SEEN.aside}).`,
        ].join("\n"),
      };
    case "protect":
      return {
        instructions: [
          "It's night. As the doctor, pick one player to protect from the wolves tonight. If the wolves pick that player, nobody dies. You may protect yourself; the player you protected last night isn't offered.",
          livingLine,
          optionsLine,
          `Fields: target (a player id from the list, ${SEEN.protectTarget}); aside (${SEEN.aside}).`,
        ].join("\n"),
      };
    case "bid":
      return {
        instructions: [
          "Day discussion. Every living player except whoever spoke last bids for the floor; the single highest bidder speaks next. Use the bid scale in the rules.",
          // When to ask (docs/games/werewolf/design.md): without it, models never asked.
          "Ask for a confessional when what you say in public can't be the whole truth: you are hiding your role, holding back what you know, or bluffing. The audience then hears your real plan before you speak.",
          livingLine,
          `Fields: bid (${BID_MIN}–${BID_MAX}, ${SEEN.bid}); reason (a short reason, ${SEEN.bidReason}); confessional (${SEEN.confessionalAsk}).`,
        ].join("\n"),
      };
    case "speech":
      return {
        instructions: [
          "You have the floor in the day discussion. Say one thing to the table.",
          livingLine,
          `Fields: intent, accusing, mentions and claimedRole describe your speech (${SEEN.form}), and must match what you say; text (${SEEN.spoken}).`,
          "Leave out accusing if you accuse nobody, and claimedRole if you claim no role. You can only accuse a living player other than yourself.",
        ].join("\n"),
      };
    case "vote":
      return {
        instructions: [
          "Vote to exile someone, or vote for nobody. It's a secret ballot: nobody sees any vote until every vote is in. Then every vote is revealed with the voter's name and announcement.",
          livingLine,
          optionsLine,
          `Fields: target (a player id from the list); text (your announcement, revealed to everyone with your vote once all votes are in).`,
        ].join("\n"),
      };
    case "confessional":
      return {
        instructions: [
          "You asked for a confessional, and it was granted. Before your speech, speak to the audience in private: what you really make of the table, and what you plan to do. The other players can't hear this. Don't mention bids: the audience never sees them.",
          livingLine,
          `Fields: text (${SEEN.confessional}).`,
        ].join("\n"),
      };
    case "last-words":
      return {
        instructions: [
          "You have been exiled. Make one final public speech.",
          `Fields: text (${SEEN.spoken}).`,
        ].join("\n"),
      };
    default:
      throw new Error(`no prompt for request kind ${request.kind}`);
  }
}

/** A strict object schema: every property required unless listed as optional. */
function object(properties: Record<string, unknown>, optional: readonly string[] = []): JsonSchema {
  return {
    type: "object",
    properties,
    required: Object.keys(properties).filter((key) => !optional.includes(key)),
    additionalProperties: false,
  };
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function range(min: number, max: number): number[] {
  return Array.from({ length: max - min + 1 }, (_, i) => min + i);
}

function allSeats(view: SeatView): SeatId[] {
  const started = view.events.find((e) => e.event.type === "episode_started")?.event as
    | Extract<CoreEvent, { type: "episode_started" }>
    | undefined;
  return started?.seats.map((s) => s.seatId) ?? [];
}

/** Deaths are public, so the living seats can be read from any seat's view. */
function livingInView(view: SeatView): SeatId[] {
  const dead = new Set(
    view.events.flatMap((e) => {
      const event = e.event as Visible;
      return event.type === "death" ? [event.seat] : [];
    }),
  );
  return allSeats(view).filter((s) => !dead.has(s));
}

function roleInView(view: SeatView): { role: string; team: string } | undefined {
  for (const e of view.events) {
    const event = e.event as Visible;
    if (event.type === "role_assigned" && event.seat === view.seat) return { role: event.role, team: event.team };
  }
  return undefined;
}
