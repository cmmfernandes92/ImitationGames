import { everyone, onlySeats, privateTo, spectatorOnly } from "@ig/core/domain";
import { decideBidFloor } from "@ig/mechanics";
import { bidRequest, speechRequest } from "../domain/requests.ts";
import { RULE_SWITCHES } from "../domain/ruleset.ts";
import { livingSeats } from "../domain/state.ts";
import type { WerewolfPhase } from "./types.ts";

/** WW1-DAY-1..4: bidding rounds; each round the single highest bidder speaks once. */
export const dayDiscussion: WerewolfPhase = async (ctx) => {
  const conversationId = `r${ctx.round}:day-discussion`;
  const rounds = ctx.config.caps.discussionRounds;

  for (let index = 1; index <= rounds; index++) {
    const cap = { label: "bidding round", index, of: rounds };
    const living = livingSeats(ctx.state());
    const bids = await Promise.all(living.map((seat) => ctx.ask(seat, bidRequest(cap))));
    for (const { seat, form } of bids) {
      ctx.emit(
        { type: "bid_placed", conversationId, seat, bid: form.bid, reason: form.reason, policy: "bid" },
        onlySeats([seat], { spectator: true }),
      );
    }

    const decision = decideBidFloor(
      bids.map(({ seat, form }) => ({ seat, bid: form.bid })),
      RULE_SWITCHES.priorityModifiers,
      { utterances: ctx.state().discussion },
      ctx.rng,
    );
    ctx.emit(
      {
        type: "floor_granted",
        conversationId,
        seat: decision.seat,
        policy: "bid",
        breakdown: decision.breakdown,
        tieBreak: decision.tieBreak,
      },
      spectatorOnly,
    );

    const speaker = decision.seat;
    const speech = await ctx.ask(
      speaker,
      speechRequest(
        ctx.state().seatOrder,
        living.filter((seat) => seat !== speaker),
        cap,
      ),
    );
    const { reasoning, intent, accusing, mentions, claimedRole, text } = speech.form;
    ctx.reasoning(speech, reasoning);
    ctx.emit(
      {
        type: "speech_form",
        seat: speaker,
        requestId: speech.requestId,
        conversationId,
        intent,
        mentions,
        ...(accusing ? { accusing } : {}),
        ...(claimedRole ? { claimedRole } : {}),
      },
      privateTo(speaker),
    );
    ctx.emit({ type: "utterance", seat: speaker, requestId: speech.requestId, conversationId, text }, everyone);
  }
};
