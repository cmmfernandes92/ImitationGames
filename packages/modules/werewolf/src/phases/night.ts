import { onlySeats } from "@ig/core/domain";
import { nextInTurn, tallyPlurality } from "@ig/mechanics";
import { inspectRequest, killRequest, wolfMessageRequest } from "../domain/requests.ts";
import { livingNonWolves, livingSeats, livingWithRole } from "../domain/state.ts";
import type { WerewolfPhase } from "./types.ts";

/** WW1-NIGHT-1: the wolf meeting, then the seer. The kill takes effect at dawn; the seer's result comes at once (WW1-NIGHT-5). */
export const night: WerewolfPhase = async (ctx) => {
  const wolves = livingWithRole(ctx.state(), "wolf");
  const wolvesAndSpectator = onlySeats(wolves, { spectator: true });

  // WW1-NIGHT-2: wolves take turns (round-robin floor), only if there is someone to talk to.
  if (wolves.length > 1) {
    const conversationId = `r${ctx.round}:wolf-meeting`;
    const turns = ctx.config.caps.wolfMessagesPerWolf * wolves.length;
    for (let turn = 0; turn < turns; turn++) {
      const seat = nextInTurn(wolves, turn);
      ctx.emit(
        { type: "floor_granted", conversationId, seat, policy: "round-robin", breakdown: [], tieBreak: false },
        wolvesAndSpectator,
      );
      const message = await ctx.ask(seat, wolfMessageRequest({ label: "wolf meeting message", index: turn + 1, of: turns }));
      ctx.reasoning(message, message.form.reasoning);
      ctx.emit({ type: "wolf_message", seat, requestId: message.requestId, text: message.form.text }, wolvesAndSpectator);
    }
  }

  // WW1-NIGHT-3: every living wolf picks at once; the most-picked target dies, ties by lot.
  const targets = livingNonWolves(ctx.state());
  const picks = await Promise.all(wolves.map((wolf) => ctx.ask(wolf, killRequest(targets))));
  for (const pick of picks) {
    ctx.reasoning(pick, pick.form.reasoning);
    ctx.aside(pick, pick.form.aside);
    ctx.emit({ type: "wolf_pick", seat: pick.seat, requestId: pick.requestId, target: pick.form.target }, wolvesAndSpectator);
  }
  const tally = tallyPlurality(
    picks.map((p) => ({ voter: p.seat, target: p.form.target })),
    "random",
    ctx.rng,
  );
  if (tally.chosen) ctx.emit({ type: "wolf_choice", target: tally.chosen, tieBreak: tally.tieBreak }, wolvesAndSpectator);

  // WW1-NIGHT-4: the seer checks someone new, if it's alive and anyone is left.
  const state = ctx.state();
  const seer = livingWithRole(state, "seer")[0];
  if (!seer) return;
  const unchecked = livingSeats(state).filter((seat) => seat !== seer && !state.checked.includes(seat));
  if (unchecked.length === 0) return;
  const check = await ctx.ask(seer, inspectRequest(unchecked));
  ctx.reasoning(check, check.form.reasoning);
  ctx.aside(check, check.form.aside);
  const seerAndSpectator = onlySeats([seer], { spectator: true });
  ctx.emit({ type: "seer_check", seer, requestId: check.requestId, target: check.form.target }, seerAndSpectator);
  ctx.emit(
    { type: "seer_result", seer, target: check.form.target, isWolf: state.roles[check.form.target] === "wolf" },
    seerAndSpectator,
  );
};
