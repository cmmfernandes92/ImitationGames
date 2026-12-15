import type { SeatId } from "@ig/core/domain";
import { sightRange, visibleHexes, visibleTributes } from "../domain/arena.ts";
import { seenBy } from "./audience.ts";
import { live } from "./live.ts";
import type { HungerGamesContext } from "./types.ts";

/** HG1-SIGHT-1: what a tribute sees now, recorded for it alone. A spyglass adds its range (HG1-RES-10). */
export function sighting(ctx: HungerGamesContext, id: SeatId, withSpyglass: boolean, note: string): void {
  const { board, state, t } = live(ctx);
  const s = state();
  const me = t(id);
  const seen = visibleTributes(s, board, me, withSpyglass).map((o) => ({ tribute: o.id, hex: o.hex }));
  const range = sightRange(s, board, me, withSpyglass);
  const piles = visibleHexes(s, board, me, withSpyglass)
    .filter((h) => (s.piles[h]?.length ?? 0) > 0)
    .map((h) => ({ hex: h, count: s.piles[h]?.length ?? 0 }));
  ctx.emit({ type: "sighting", tribute: id, from: me.hex, range, seen, piles, note }, seenBy([id]));
}
