import type { TownHallConfig } from "../domain/config.ts";
import { budgetFor } from "../domain/rules.ts";

/** What this kind of town hall is called in the words participants read. */
export const kindWord = (kind: TownHallConfig["kind"]): string => (kind === "aftermath" ? "aftermath" : "gathering");

/**
 * The rules as participants read them (TH-…), built from the config: the same for every seat and request, so
 * it is cached. It says what is true of this episode only: its floor, its word limit, its budget (ADR 9).
 */
export function rulesText(config: TownHallConfig, seats = 0): string {
  const host = config.hostName;
  const what = kindWord(config.kind);
  const lines: string[] = [];
  lines.push(
    config.kind === "aftermath" && config.match
      ? `This is the aftermath of the ${config.match.game} match you all just played. It is not a game: there is nothing to win. Your record of that match, as you saw it, with everything that opened once it ended, is at the start of the log.`
      : `This is a gathering, not a game: there is nothing to win.`,
  );
  lines.push(`You are in ${config.place}. ${host} hosts it.`);
  lines.push("Everyone present hears everything that is said here, and so does the audience. What the others say reaches you in the log as their name and their words.");
  const hasListening = config.listening.length > 0;
  const listeningClause = hasListening ? " Anyone listed as listening is present and hears everything, but does not speak and is never given the floor." : "";
  if (config.floor === "in-turn") {
    const who = hasListening ? "Everyone who is speaking" : "Everyone";
    lines.push(`${who} speaks once, in turn, in the order given in the log.${config.then ? ` After that, ${host} gives the floor: you speak when ${host} turns to you.` : ` After that, the ${what} ends.`}${listeningClause}`);
  } else {
    lines.push(`${host} gives the floor: you speak when ${host} turns to you. ${host} may also speak, or say nothing.${listeningClause}`);
  }
  const speaking = Math.max(0, seats - new Set(config.listening).size);
  const budget = budgetFor(config, speaking);
  lines.push(`The ${what} has room for ${budget} ${budget === 1 ? "turn" : "turns"} of speech in all; then it ends. ${host} may also end it sooner.`);
  lines.push(`Say at most ${config.words.asked} words each time you speak. Answers far longer than that are cut off.`);
  lines.push("Only spoken words carry here: no stage directions, brackets, asterisks or narration of what you do. You may also say nothing.");
  return lines.join("\n\n");
}
