import { everyone, type SeatId } from "@ig/core/domain";
import { tieRule } from "../domain/gamemaker.ts";
import { alive } from "../domain/state.ts";
import type { HungerGamesContext } from "./types.ts";

/** How a match ends, and the night sky that comes before every ending. */

/** HG1-NIGHT-8: the faces of everyone who died today, once a day. */
export function showSky(ctx: HungerGamesContext): void {
  const s = ctx.state();
  if (s.sky.some((n) => n.day === s.day)) return;
  ctx.emit({ type: "night_sky", faces: ctx.rng.shuffle(s.diedToday) }, everyone);
}

/** HG1-END-2: the tie rule among these tributes, its last resort drawn from the seeded RNG. */
export function tieRulePick(ctx: HungerGamesContext, candidates: readonly SeatId[]): { winner: SeatId; why: string } {
  return tieRule(ctx.state(), candidates, (pool) => ctx.rng.pick(pool));
}

/**
 * HG1-END-1, HG1-END-2: run after each step that can kill. The match ends as soon as one tribute is
 * left; if everyone left died in the same step, the tie rule picks the victor among them. Ending
 * stops the phase where it is (the runner throws once `game_over` is recorded).
 */
export function checkVictory(ctx: HungerGamesContext, stepDeaths: readonly SeatId[]): void {
  const living = alive(ctx.state());
  const last = living[0];
  if (living.length === 1 && last) finish(ctx, "last alive", last.id, `${last.name} is the last tribute alive`);
  if (living.length === 0) {
    const { winner, why } = tieRulePick(ctx, stepDeaths);
    ctx.emit({ type: "revived", tribute: winner, heartsAfter: 1, reason: why }, everyone);
    const name = ctx.state().tributes[winner]?.name ?? winner;
    finish(ctx, "tie rule", winner, `Tie: everyone left died at the same time. The Capitol chooses ${name} (${why}).`);
  }
}

function finish(ctx: HungerGamesContext, ending: "last alive" | "tie rule", winner: SeatId, reason: string): void {
  showSky(ctx);
  ctx.emit({ type: "game_over", ending, winner, reason }, everyone);
}
