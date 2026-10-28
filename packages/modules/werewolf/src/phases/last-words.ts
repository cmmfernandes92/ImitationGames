import { everyone } from "@ig/core/domain";
import { lastWordsRequest } from "../domain/requests.ts";
import type { WerewolfPhase } from "./types.ts";

/** WW1-LAST-1: the exiled seat speaks once more. Night victims never get here. */
export const lastWords: WerewolfPhase = async (ctx) => {
  const seat = ctx.state().exiledThisRound;
  if (!seat) return;
  const words = await ctx.ask(seat, lastWordsRequest());
  ctx.reasoning(words, words.form.reasoning);
  ctx.emit({ type: "last_words", seat, requestId: words.requestId, text: words.form.text }, everyone);
};
