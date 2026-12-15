import { everyone, spectatorOnly } from "@ig/core/domain";
import { hasFreeSlot } from "../domain/arena.ts";
import { makeItems } from "../domain/random.ts";
import { alive } from "../domain/state.ts";
import { seenBy } from "./audience.ts";
import { live } from "./live.ts";
import { sighting } from "./sighting.ts";
import type { HungerGamesPhase } from "./types.ts";

/** HG1-MORNING-1..3: the feast's restock, the sponsor parachute, then every tribute's morning sighting. */
export const morning: HungerGamesPhase = async (ctx) => {
  const now = live(ctx);
  const config = ctx.config;

  // HG1-MORNING-1: a feast announced last night restocks the Cornucopia current.
  if (now.state().feastRestockDay === ctx.round) {
    const items = makeItems(ctx.rng, config.feastStock, now.state().nextItemId);
    ctx.emit({ type: "cornucopia_restocked", items }, spectatorOnly);
    ctx.emit({ type: "feast_held", pods: items.length }, everyone);
  }

  // HG1-MORNING-2: one food pod to yesterday's first killer, else to a random one of yesterday's attackers.
  if (config.sponsorFood && ctx.round > 1) {
    const s = now.state();
    const living = (ids: readonly string[]) => ids.filter((id) => s.tributes[id]?.alive);
    const killers = living(s.killers);
    const attackers = living(s.attackers);
    const why = killers.length ? "kill" : "attack";
    const id = killers[0] ?? (attackers.length ? ctx.rng.pick(attackers) : undefined);
    if (!id) {
      ctx.emit({ type: "gamemaker_note", text: `Morning ${ctx.round}: nobody attacked yesterday → no parachute.` }, spectatorOnly);
    } else {
      const t = now.t(id);
      const [item] = makeItems(ctx.rng, { food: 1 }, s.nextItemId);
      if (!item) throw new Error("no parachute food");
      const disposition = t.food < config.maxFood ? "used" : hasFreeSlot(s, t) ? "kept" : "lost";
      const foodAfter = disposition === "used" ? Math.min(config.maxFood, t.food + config.foodPodFood) : t.food;
      // Everyone learns who got it and why; only its tribute learns what it did for them.
      ctx.emit({ type: "sponsor_food", tribute: id, why }, everyone);
      ctx.emit({ type: "parachute_opened", tribute: id, item, why, disposition, foodAfter }, seenBy([id]));
      const reason = why === "kill" ? "first kill yesterday" : `attacked yesterday; picked from ${attackers.map((x) => now.t(x).name).join(", ")}`;
      ctx.emit({ type: "gamemaker_note", text: `Morning ${ctx.round}: sponsors parachute food to ${t.name} (${reason}).` }, spectatorOnly);
    }
  }

  // HG1-MORNING-3.
  for (const t of alive(now.state())) sighting(ctx, t.id, false, "morning");
};
