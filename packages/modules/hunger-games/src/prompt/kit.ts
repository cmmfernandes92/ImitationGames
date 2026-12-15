import type { PromptKit, SeatNames } from "@ig/core/application";
import type { Ending, SeatId } from "@ig/core/domain";
import { boardFor } from "../domain/board.ts";
import type { HungerGamesConfig } from "../domain/config.ts";
import type { HungerGamesOutcome } from "../domain/rules.ts";
import { rulesText } from "../rules-text.ts";
import { ANSWERS } from "./answers.ts";
import { logLine } from "./log.ts";
import { hungerGamesRequest } from "./requests.ts";

/**
 * How Hunger Games v1 reads to an AI seat. The rules are the briefing; each event the tribute saw is one
 * line of its log, worded from its point of view; each request adds its status and options, read from
 * the briefing the engine recorded for it. Places are named, never compass points.
 */
export function hungerGamesPromptKit(config: HungerGamesConfig): PromptKit {
  const board = boardFor(config);
  return {
    rules: rulesText(config),
    answers: ANSWERS,
    describe: (envelope, self, names, context) => {
      const line = logLine(envelope, self, names, board, config, context?.afterEpisode === true);
      if (line === undefined) return undefined;
      return line.heading ? line.text : `- ${line.text}`;
    },
    resultLine: (ending, self, names) => hungerGamesResultLine(ending, self, names),
    request: (request, view, names) => hungerGamesRequest(request, view, names, board, config),
  };
}

/** How the match ended for this tribute, in the game's words (ADR 27): only the victor wins. */
function hungerGamesResultLine(ending: Ending, self: SeatId, names: SeatNames): string {
  if (ending.kind !== "outcome") return `The match was ${ending.kind}, so nobody won: ${ending.reason}.`;
  const { ending: how, winner } = ending.outcome as HungerGamesOutcome;
  const tie = "everyone left died at the same time, and the tie rule made";
  if (winner === self) return how === "tie rule" ? `You won: ${tie} you the victor.` : "You won: you were the last tribute alive, the victor.";
  return how === "tie rule" ? `You lost: ${tie} ${names.name(winner)} the victor.` : `You lost: ${names.name(winner)} was the last tribute alive, the victor.`;
}
