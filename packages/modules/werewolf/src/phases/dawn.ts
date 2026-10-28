import { everyone } from "@ig/core/domain";
import type { WerewolfPhase } from "./types.ts";

/** WW1-NIGHT-5, WW1-DAWN-1: the night's kill takes effect, announced without a role. */
export const dawn: WerewolfPhase = async (ctx) => {
  const state = ctx.state();
  if (state.pendingKill) ctx.emit({ type: "death", seat: state.pendingKill, cause: "night" }, everyone);
};
