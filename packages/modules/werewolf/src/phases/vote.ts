import { everyone } from "@ig/core/domain";
import { tallyPlurality } from "@ig/mechanics";
import { NOBODY, voteRequest } from "../domain/requests.ts";
import { teamOf } from "../domain/roles.ts";
import { livingSeats } from "../domain/state.ts";
import type { WerewolfPhase } from "./types.ts";

/** WW1-VOTE-1..4: a secret ballot with a vote for nobody, a public reveal, then plurality; nobody or a tie means no exile. */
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
  // "Nobody" counts like a candidate: if it has the most votes, or shares the top, nobody is exiled (WW1-VOTE-4).
  const exiled = tally.chosen === NOBODY ? null : tally.chosen;
  ctx.emit(
    {
      type: "vote_result",
      counts: tally.counts,
      exiled,
      tied: tally.chosen ? [] : tally.leaders,
    },
    everyone,
  );
  if (exiled) {
    const role = ctx.state().roles[exiled];
    if (!role) throw new Error(`${exiled} has no role`);
    ctx.emit({ type: "death", seat: exiled, cause: "exile", team: teamOf(role) }, everyone);
  }
};
