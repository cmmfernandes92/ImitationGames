// Static cast notes for every episode type (glossary: cast note; ADR 22, ADR 33).
// Built once from the episode's seats so the cached prompt prefix stays identical across every call.
import type { Seat } from "@ig/core/domain";
import { PEOPLE } from "./people.ts";
import { CONTESTANT_IDENTITIES, SEAT_MODELS, type Pronoun } from "./seat-models.ts";

const PRONOUN_FORMS: Readonly<Record<Pronoun, { readonly pair: string; readonly object: string }>> = {
  she: { pair: "she/her", object: "her" },
  he: { pair: "he/him", object: "him" },
  they: { pair: "they/them", object: "them" },
};

/** "a, b and c" */
export const listed = (items: readonly string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

/** "a, b or c" */
const orListed = (items: readonly string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} or ${items.at(-1)}`);

const counted = (n: number) => ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"][n] ?? String(n);

function contestantCounts(seats: readonly Seat[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const seat of seats) counts.set(seat.contestantId, (counts.get(seat.contestantId) ?? 0) + 1);
  return counts;
}

/**
 * One player's line in a cast note: name, pronoun (when known), model/maker or human status,
 * optional listening status, and any short names when this contestant holds a single seat
 * (so a short name isn't ambiguous).
 */
export function playerCastLine(seat: Seat, seatCount = 1, listening = false): string {
  const identity = seat.agentKind === "human" ? PEOPLE[seat.contestantId] : CONTESTANT_IDENTITIES[seat.contestantId];
  const forms = identity ? PRONOUN_FORMS[identity.pronoun] : undefined;
  const pronounTag = forms ? ` (${forms.pair})` : "";
  const shortNames = seatCount > 1 ? [] : (identity?.shortNames ?? []);
  const shortSuffix = forms && shortNames.length ? `; you can call ${forms.object} ${orListed(shortNames)} for short` : "";
  const listenTag = listening ? ", here to listen" : "";
  if (seat.agentKind === "human") {
    return `${seat.displayName}${pronounTag} is a human, not a model${listenTag}${shortSuffix}.`;
  }
  const model = seat.binding ? SEAT_MODELS[seat.binding.model] : undefined;
  if (model) {
    return `${seat.displayName}${pronounTag} is ${model.name} (by ${model.maker})${listenTag}${shortSuffix}.`;
  }
  if (seat.agentKind === "ai") {
    return `${seat.displayName}${pronounTag} is an AI model${listenTag}${shortSuffix}.`;
  }
  return `${seat.displayName}${pronounTag} is a scripted player${listenTag}${shortSuffix}.`;
}

const playerLines = (seats: readonly Seat[], listening: ReadonlySet<string> = new Set()): string[] => {
  const counts = contestantCounts(seats);
  return seats.map((seat) => `- ${playerCastLine(seat, counts.get(seat.contestantId) ?? 1, listening.has(seat.seatId))}`);
};

/** Who is at the table for a Werewolf `--players` match (ADR 22, ADR 33). */
export function namedCastNote(seats: readonly Seat[], guidedSeat: string | undefined): string {
  const aiSeats = seats.filter((s) => s.binding !== undefined);
  const hasHuman = seats.some((s) => s.agentKind === "human");
  const repeated = new Set(aiSeats.map((s) => s.binding?.model)).size < aiSeats.length;
  const intro = repeated
    ? hasHuman
      ? "In this match each AI player is named after its model (a model playing more than once is numbered, each a separate instance):"
      : "In this match every player is an AI model playing as itself, named after its model (a model playing more than once is numbered, each a separate instance):"
    : hasHuman
      ? "In this match the AI players are different models playing as themselves, named after their models:"
      : "In this match every player is a different AI model, playing as itself, and each player's name is its model:";
  const guided = guidedSeat ? "One of the players is guided by a human puppetmaster, who gives it a direction at the start of each night and each day. " : "";
  return [intro, ...playerLines(seats), `${guided}Each player has their own secret role and sees only their own game log.`].join("\n");
}

/** Who is at the table for a Werewolf `--cast haiku --seat` match: models are named without naming which seat, humans are named (ADR 22, ADR 33). */
export function mixedCastNote(seats: readonly Seat[], guidedSeat: string | undefined): string {
  const counts = contestantCounts(seats);
  const humans = seats.filter((s) => s.agentKind === "human");
  const haikus = seats.filter((s) => s.binding?.model === "claude-haiku-5-5").length;
  const others = seats.flatMap((s) => {
    const model = s.binding && s.binding.model !== "claude-haiku-5-5" ? SEAT_MODELS[s.binding.model] : undefined;
    return model ? [model] : [];
  });
  const aiParts = [
    ...(haikus ? [`${counted(haikus)} ${haikus === 1 ? "player is" : "players are separate instances of"} Claude Haiku`] : []),
    ...others.map((m) => `one player is ${m.name} (by ${m.maker})`),
  ];
  const guided = guidedSeat ? " One of the AI players is guided by a human puppetmaster, who gives it a direction at the start of each night and each day." : "";
  const humanLines = humans.map((s) => `- ${playerCastLine(s, counts.get(s.contestantId) ?? 1)}`);
  if (humanLines.length) {
    return [`In this match ${listed(aiParts)}.`, ...humanLines, `${guided ? `${guided.trimStart()} ` : ""}Each player has their own secret role and sees only their own game log.`].join("\n");
  }
  return `In this match ${listed(aiParts)}.${guided} Each player has their own secret role and sees only their own game log.`;
}

/** Who is at the table for an all-Haiku Werewolf match (with optional human or guided seat). */
export function haikuCastNote(seats: readonly Seat[], guidedSeat: string | undefined): string {
  const counts = contestantCounts(seats);
  const humans = seats.filter((s) => s.agentKind === "human");
  if (humans.length) {
    const humanLines = humans.map((s) => `- ${playerCastLine(s, counts.get(s.contestantId) ?? 1)}`);
    return [
      "In this match:",
      ...humanLines,
      "Every other player is a separate instance of Claude Haiku. Each player has their own secret role and sees only their own game log.",
    ].join("\n");
  }
  if (guidedSeat) {
    return "In this match every player is a separate instance of Claude Haiku. One of them is guided by a human puppetmaster, who gives it a direction at the start of each night and each day. Each player has their own secret role and sees only their own game log.";
  }
  return "In this match every player is a separate instance of Claude Haiku. Each has their own secret role and sees only their own game log.";
}

/** Who is present in a town hall (gathering or aftermath), listing everyone present in the shared per-player form. */
export function townHallCastNote(seats: readonly Seat[], listening: readonly string[] = []): string {
  return ["Present in this town hall:", ...playerLines(seats, new Set(listening)), "Each sees only their own log."].join("\n");
}

/** Who is at the table for a Hunger Games match, listing every tribute in the shared per-player form. */
export function hungerGamesCastNote(seats: readonly Seat[]): string {
  const aiSeats = seats.filter((s) => s.binding !== undefined);
  const hasHuman = seats.some((s) => s.agentKind === "human");
  const repeated = new Set(aiSeats.map((s) => s.binding?.model)).size < aiSeats.length;
  const intro = repeated
    ? hasHuman
      ? "In this match each AI tribute is named after its model (a model playing more than once is numbered, each a separate instance):"
      : "In this match every tribute is an AI model playing as itself, named after its model (a model playing more than once is numbered, each a separate instance):"
    : hasHuman
      ? "In this match the AI tributes are different models playing as themselves, named after their models:"
      : "In this match every tribute is a different AI model, playing as itself, and each tribute's name is its model:";
  return [intro, ...playerLines(seats), "Each tribute sees only their own game log."].join("\n");
}
