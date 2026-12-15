import { everyone, privateTo, type SeatId } from "@ig/core/domain";
import { nextInTurn } from "@ig/mechanics";
import { canSee, sightRange, talkGroups } from "../domain/arena.ts";
import { distance } from "../domain/board.ts";
import { speakingOrders } from "../domain/random.ts";
import { talkRequest } from "../domain/requests.ts";
import { tributeView } from "../domain/view.ts";
import { seenBy } from "./audience.ts";
import { live, type Live } from "./live.ts";
import type { HungerGamesContext, HungerGamesPhase } from "./types.ts";

/**
 * HG1-TALK-1..4: every group of tributes in sight of one another holds one conversation. Each round of
 * a conversation gives every member one message, in an order drawn at random that nobody opens straight
 * after speaking last; all the orders are drawn before anyone speaks, so conversations can run side by side and stay reproducible.
 */
export const talk: HungerGamesPhase = async (ctx) => {
  const now = live(ctx);
  const groups = talkGroups(now.state(), now.board);
  const plans = groups.map((members, i) => ({
    id: `day-${ctx.round}/conversation-${i + 1}`,
    members,
    rounds: speakingOrders(ctx.rng, members, ctx.config.talkMessages),
  }));
  if (plans.length === 0) ctx.emit({ type: "no_conversations" }, everyone);
  await Promise.all(plans.map((plan) => conversation(ctx, now, plan)));
};

async function conversation(ctx: HungerGamesContext, now: Live, plan: { id: string; members: SeatId[]; rounds: SeatId[][] }): Promise<void> {
  const { id: conversationId, members, rounds } = plan;
  const audience = seenBy(members);
  ctx.emit({ type: "conversation", conversationId, members }, audience);
  for (const [r, order] of rounds.entries()) {
    for (const [turn] of order.entries()) {
      // The round-robin floor (ADR 12), in this round's drawn order.
      const speaker = nextInTurn(order, turn);
      const me = now.t(speaker);
      if (!me.alive) continue;
      const whisperTo = members.filter((m) => m !== speaker && now.t(m).hex === me.hex);
      ctx.emit({ type: "floor_granted", conversationId, seat: speaker, policy: "round-robin", breakdown: [], tieBreak: false }, audience);
      ctx.emit(
        { type: "talk_briefing", tribute: speaker, view: tributeView(now.state(), now.board, speaker), turn: { members, round: r + 1, rounds: rounds.length, whisperTo } },
        privateTo(speaker),
      );
      const action = await ctx.ask(
        speaker,
        talkRequest(
          whisperTo.map((m) => now.t(m).name),
          { label: "message", index: r + 1, of: rounds.length },
        ),
      );
      const answer = action.form;
      ctx.reasoning(action, answer.reasoning);
      ctx.aside(action, answer.aside);
      const text = answer.speech.trim();
      if (!text) continue; // HG1-TALK-4: an empty message is silence.
      const to = answer.whisperTo ? whisperTo.find((m) => now.t(m).name === answer.whisperTo) : undefined;
      if (to) {
        // HG1-TALK-2: nobody else learns a whisper happened.
        ctx.emit({ type: "whisper", conversationId, requestId: action.requestId, speaker, to, text }, seenBy([speaker, to]));
        continue;
      }
      const listeners = members.filter((m) => m !== speaker && now.t(m).alive);
      // HG1-TALK-3: only concealment is broken by speaking: a listener in range who couldn't see the speaker current
      // can. Listeners out of range hear the voice but don't learn where it comes from.
      const s = now.state();
      const speaking = now.t(speaker);
      const unseen = listeners.filter((m) => {
        const l = now.t(m);
        return !canSee(s, now.board, l, speaking) && distance(l.hex, speaking.hex) <= sightRange(s, now.board, l);
      });
      if (unseen.length) ctx.emit({ type: "revealed", tribute: speaker, to: unseen }, seenBy([speaker, ...unseen]));
      ctx.emit({ type: "speech", conversationId, requestId: action.requestId, speaker, text, listeners }, seenBy([speaker, ...listeners]));
    }
  }
}
