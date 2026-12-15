import { everyone, onlySeats, privateTo, spectatorOnly } from "@ig/core/domain";
import { decideBidFloor } from "@ig/mechanics";
import { decideConfessional } from "../domain/confessional-rules.ts";
import { bidRequest, confessionalRequest, speechRequest } from "../domain/requests.ts";
import { RULE_SWITCHES } from "../domain/ruleset.ts";
import { livingSeats } from "../domain/state.ts";
import type { WerewolfPhase } from "./types.ts";

/**
 * WW1-DAY-1..4: bidding rounds; each round the single highest bidder speaks once, never twice in a row.
 * Bids, speech forms and confessionals never open to other seats, even after the match (WW1-END-6).
 */
export const dayDiscussion: WerewolfPhase = async (ctx) => {
  const conversationId = `r${ctx.round}:day-discussion`;
  const rounds = ctx.config.caps.discussionRounds;
  let lastSpeaker: string | null = null;

  for (let index = 1; index <= rounds; index++) {
    const cap = { label: "bidding round", index, of: rounds };
    const living = livingSeats(ctx.state());
    // WW1-DAY-2: whoever just spoke sits this bidding round out, so nobody speaks twice in a row.
    const bidders = living.filter((seat) => seat !== lastSpeaker);
    const bids = await Promise.all(bidders.map((seat) => ctx.ask(seat, bidRequest(cap))));
    for (const { seat, form } of bids) {
      ctx.emit(
        { type: "bid_placed", conversationId, seat, bid: form.bid, reason: form.reason, policy: "bid" },
        privateTo(seat),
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
        // Bids are private to each bidder (bid_placed); the spectator learns only who got the floor.
        breakdown: [],
        tieBreak: decision.tieBreak,
      },
      spectatorOnly,
    );

    const speaker = decision.seat;
    lastSpeaker = speaker;

    // WW1-DAY-5 (ADR 23): a confessional, if the speaker asked with its bid and the rules grant it,
    // comes right before the speech. A refused request goes straight to the speech.
    const askedFor = bids.find((b) => b.seat === speaker)?.form.confessional === true;
    const grant = askedFor ? decideConfessional(ctx.state(), speaker) : undefined;
    if (grant?.granted) {
      const confessional = await ctx.ask(speaker, confessionalRequest());
      if (!confessional.fallback) {
        ctx.emit(
          { type: "confessional", seat: speaker, requestId: confessional.requestId, text: confessional.form.text, reason: grant.reason },
          onlySeats([speaker], { spectator: true }),
        );
      }
    }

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
