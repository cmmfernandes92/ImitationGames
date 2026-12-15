import { everyone, opensAfterEpisode, spectatorOnly } from "@ig/core/domain";
import { teamOf } from "../domain/roles.ts";
import type { WerewolfPhase } from "./types.ts";

/**
 * WW1-NIGHT-5, WW1-NIGHT-6, WW1-DAWN-1: the night's kill takes effect unless the doctor protected its target.
 * Only the audience learns of a save during the match; it opens after it (WW1-END-6).
 */
export const dawn: WerewolfPhase = async (ctx) => {
  const state = ctx.state();
  const victim = state.pendingKill;
  if (!victim) return;
  if (state.protection?.target === victim) {
    ctx.emit({ type: "kill_prevented", target: victim, doctor: state.protection.doctor }, opensAfterEpisode(spectatorOnly));
    ctx.emit({ type: "no_night_death" }, everyone);
    return;
  }
  const role = state.roles[victim];
  if (!role) throw new Error(`${victim} has no role`);
  ctx.emit({ type: "death", seat: victim, cause: "night", team: teamOf(role) }, everyone);
};
