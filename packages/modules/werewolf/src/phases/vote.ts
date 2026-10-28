import { everyone } from "@ig/core/domain";
import { tallyPlurality } from "@ig/mechanics";
import { voteRequest } from "../domain/requests.ts";
import { livingSeats } from "../domain/state.ts";
import type { WerewolfPhase } from "./types.ts";

/** WW1-VOTE-1..4: a secret ballot, a public reveal, then plurality with no exile on a tie. */
export const vote: WerewolfPhase = async (ctx) => {
  const living = livingSeats(ctx.state());
  // Asked all at once: nobody sees another vote before casting their own (WW1-VOTE-2).
  const ballots = await Promise.all(
    living.map((seat) => ctx.ask(seat, voteRequest(living.filter((other) => other !== seat)))),
  );
  for (const ballot of ballots) ctx.reasoning(ballot, ballot.form.reasoning);
  for (const { seat, requestId, form } of ballots) {
    ctx.emit({ type: "vote_revealed", voter: seat, requestId, target: form.target, text: form.text }, everyone);
  }

  const tally = tallyPlurality(
    ballots.map(({ seat, form }) => ({ voter: seat, target: form.target })),
    "none",
  );
  ctx.emit(
    {
      type: "vote_result",
      counts: tally.counts,
      exiled: tally.chosen,
      tied: tally.chosen ? [] : tally.leaders,
    },
    everyone,
  );
  if (tally.chosen) ctx.emit({ type: "death", seat: tally.chosen, cause: "exile" }, everyone);
};
