import type { Action, Phase, SeatId } from "@ig/core/domain";
import { inTurnOnce } from "@ig/mechanics";
import type { TownHallConfig } from "../domain/config.ts";
import { CONVERSATION, type TownHallEvent } from "../domain/events.ts";
import { nextRequest, parseCommand, speakRequest, type SpeakAnswer } from "../domain/requests.ts";
import { PUBLIC } from "../domain/rules.ts";
import type { TownHallState } from "../domain/state.ts";
import { countWords, cutAtSentence } from "../domain/words.ts";

export type TownHallPhase = Phase<TownHallState, TownHallEvent, TownHallConfig>;

/**
 * The town hall's one phase. Before every floor decision it takes any host command (TH-FLOOR-3). Moderated,
 * it asks the host what comes next (TH-FLOOR-1); in turn, it gives each seat the floor once, in order
 * (TH-FLOOR-2). It ends by closing (TH-END-1): the budget, the host, or everyone having spoken.
 */
export const hall: TownHallPhase = async (ctx) => {
  if (ctx.config.opening && ctx.state().utterances === 0) ctx.emit({ type: "host_spoke", text: ctx.config.opening }, PUBLIC);
  for (;;) {
    const command = parseCommand(ctx.hostCommand());
    if (command?.do === "close") return close("host");
    if (command?.do === "switch" && ctx.state().policy !== "moderated") switchToModerated("host");

    const state = ctx.state();
    if (state.policy === "round-robin") {
      const seat = inTurnOnce(state.order, state.spoken);
      if (seat === null) {
        if (state.then === "moderated") switchToModerated("rules");
        else return close("turns");
        continue;
      }
      await speak(seat, "round-robin");
    } else {
      const speaking = state.seats.filter((s) => !state.listening.has(s));
      const next = await ctx.host(nextRequest(speaking));
      if (next.do === "close") return close("host");
      if (next.do === "say") {
        ctx.emit({ type: "host_spoke", text: next.text }, PUBLIC);
        continue;
      }
      await speak(next.seat, "moderated");
    }
    const after = ctx.state();
    if (after.utterances >= after.budget) {
      // In turn with nothing after, the last turn spends the budget too: that is everyone having spoken.
      const everyoneSpoke = after.policy === "round-robin" && !after.then && inTurnOnce(after.order, after.spoken) === null;
      return close(everyoneSpoke ? "turns" : "budget");
    }
  }

  function close(by: "host" | "budget" | "turns"): void {
    ctx.emit({ type: "town_hall_closed", by }, PUBLIC);
  }

  function switchToModerated(by: "host" | "rules"): void {
    ctx.emit({ type: "floor_policy_changed", conversationId: CONVERSATION, from: ctx.state().policy, to: "moderated", by }, PUBLIC);
  }

  async function speak(seat: SeatId, policy: "moderated" | "round-robin"): Promise<void> {
    if (ctx.state().listening.has(seat)) throw new Error(`${seat} is a listening seat and cannot speak`);
    ctx.emit({ type: "floor_granted", conversationId: CONVERSATION, seat, policy, breakdown: [], tieBreak: false }, PUBLIC);
    const action = await ctx.ask(seat, speakRequest());
    ctx.emit(utterance(action, ctx.state().seats, ctx.config.words.cut), PUBLIC);
  }
};

/** An answer as the utterance everyone hears: silent, failed, cut, or as said (TH-SPEAK-2, TH-WORDS-1). */
export function utterance(action: Action<SpeakAnswer>, seats: readonly SeatId[], cut: number): Extract<TownHallEvent, { type: "utterance" }> {
  const base = { type: "utterance" as const, seat: action.seat, requestId: action.requestId };
  if (action.fallback) return { ...base, text: "", mentions: [], failed: true };
  const said = action.form.text.trim();
  const mentions = [...new Set(action.form.mentions.filter((m) => seats.includes(m)))];
  if (!said) return { ...base, text: "", mentions, silent: true };
  const words = countWords(said);
  return words > cut ? { ...base, text: cutAtSentence(said, cut), mentions, cut: { words } } : { ...base, text: said, mentions };
}
