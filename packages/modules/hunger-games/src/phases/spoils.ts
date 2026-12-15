import { privateTo, type SeatId } from "@ig/core/domain";
import { needsSlot } from "../domain/arena.ts";
import { legalLoot } from "../domain/legal.ts";
import { lootRequest } from "../domain/requests.ts";
import { tributeView } from "../domain/view.ts";
import { seenBy } from "./audience.ts";
import { live } from "./live.ts";
import type { HungerGamesContext } from "./types.ts";

/** HG1-SPOILS-1: the killer is briefed and chooses one pod from its victim, taken in front of the death's audience. */
export async function takeSpoils(ctx: HungerGamesContext, killer: SeatId, victim: SeatId, audience: readonly SeatId[]): Promise<void> {
  const { board, state, t } = live(ctx);
  const s = state();
  const legal = legalLoot(s, t(killer), t(victim));
  ctx.emit({ type: "loot_briefing", tribute: killer, view: tributeView(s, board, killer), legal }, privateTo(killer));
  const action = await ctx.ask(killer, lootRequest(legal));
  ctx.reasoning(action, action.form.reasoning);
  ctx.aside(action, action.form.aside);
  const choice = action.form.choice;
  if (choice === "decline") {
    ctx.emit({ type: "pod_declined", requestId: action.requestId, killer, victim, fallback: action.fallback }, seenBy(audience));
    return;
  }
  const [, itemId, , dropId] = choice.split(":");
  const K = t(killer);
  const V = t(victim);
  const item = V.items.find((i) => i.id === itemId);
  if (!item) throw new Error(`${victim} holds no item ${itemId}`);
  const dropped = dropId ? (K.items.find((i) => i.id === dropId) ?? null) : null;
  const config = ctx.config;
  let foodAfter = K.food;
  let heartsAfter = K.hearts;
  let disposition: "used" | "kept" = "kept";
  // Food or medicine that helps is used at once, and needs no slot.
  if (!needsSlot(s, K, item.kind)) {
    disposition = "used";
    if (item.kind === "food") foodAfter = Math.min(config.maxFood, K.food + config.foodPodFood);
    else heartsAfter = Math.min(config.maxHearts, K.hearts + config.medicineHearts);
  }
  ctx.emit({ type: "pod_taken", requestId: action.requestId, killer, victim, item, dropped, hex: V.hex, disposition }, seenBy(audience));
  // What it did for the killer is the killer's own business.
  if (disposition === "used") ctx.emit({ type: "pod_used", tribute: killer, item, foodAfter, heartsAfter }, seenBy([killer]));
}
