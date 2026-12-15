import { onlySeats } from "@ig/core/domain";
import { nextInTurn, tallyPlurality } from "@ig/mechanics";
import { inspectRequest, jesterPlanRequest, killRequest, protectRequest, wolfMessageRequest } from "../domain/requests.ts";
import { livingNonWolves, livingSeats, livingWithRole } from "../domain/state.ts";
import type { WerewolfPhase } from "./types.ts";

/**
 * WW1-NIGHT-1: on the first night the jester's plan, then every night the wolf meeting, the seer, the doctor.
 * The kill takes effect at dawn; the seer's result comes at once (WW1-NIGHT-5). Every night move is private
 * during the match and opens after it (WW1-END-6, ADR 27); asides and reasoning never do.
 */
export const night: WerewolfPhase = async (ctx) => {
  if (ctx.round === 1) await jesterMoment(ctx);

  const wolves = livingWithRole(ctx.state(), "wolf");
  const wolvesAndSpectator = onlySeats(wolves, { spectator: true, opensAfterEpisode: true });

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

  await seerMoment(ctx);
  await doctorMoment(ctx);
};

/** WW1-JESTER-2: on the first night only, the jester tells the audience how it plans to play. No player hears it. */
const jesterMoment: WerewolfPhase = async (ctx) => {
  const jester = livingWithRole(ctx.state(), "jester")[0];
  if (!jester) return;
  const plan = await ctx.ask(jester, jesterPlanRequest());
  ctx.reasoning(plan, plan.form.reasoning);
  ctx.emit(
    { type: "jester_plan", seat: jester, requestId: plan.requestId, text: plan.form.text },
    onlySeats([jester], { spectator: true, opensAfterEpisode: true }),
  );
};

/** WW1-NIGHT-4: the seer checks someone new, if it's alive and anyone is left. */
const seerMoment: WerewolfPhase = async (ctx) => {
  const state = ctx.state();
  const seer = livingWithRole(state, "seer")[0];
  if (!seer) return;
  const unchecked = livingSeats(state).filter((seat) => seat !== seer && !state.checked.includes(seat));
  if (unchecked.length === 0) return;
  const check = await ctx.ask(seer, inspectRequest(unchecked));
  ctx.reasoning(check, check.form.reasoning);
  ctx.aside(check, check.form.aside);
  const seerAndSpectator = onlySeats([seer], { spectator: true, opensAfterEpisode: true });
  ctx.emit({ type: "seer_check", seer, requestId: check.requestId, target: check.form.target }, seerAndSpectator);
  ctx.emit(
    { type: "seer_result", seer, target: check.form.target, isWolf: state.roles[check.form.target] === "wolf" },
    seerAndSpectator,
  );
};

/** WW1-NIGHT-6: the doctor protects any living player, themselves included, but not last night's choice. */
const doctorMoment: WerewolfPhase = async (ctx) => {
  const state = ctx.state();
  const doctor = livingWithRole(state, "doctor")[0];
  if (!doctor) return;
  const last = state.lastProtected;
  const barred = last && last.round === ctx.round - 1 ? last.target : null;
  const options = livingSeats(state).filter((seat) => seat !== barred);
  if (options.length === 0) return;
  const protect = await ctx.ask(doctor, protectRequest(options));
  ctx.reasoning(protect, protect.form.reasoning);
  ctx.aside(protect, protect.form.aside);
  ctx.emit(
    { type: "doctor_protect", doctor, requestId: protect.requestId, target: protect.form.target },
    onlySeats([doctor], { spectator: true, opensAfterEpisode: true }),
  );
};
