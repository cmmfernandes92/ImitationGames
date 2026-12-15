import { spectatorOnly, type SeatId } from "@ig/core/domain";
import { canSee } from "../domain/arena.ts";
import { alive } from "../domain/state.ts";
import type { DeathCause } from "../domain/types.ts";
import { seenBy } from "./audience.ts";
import { live } from "./live.ts";
import { takeSpoils } from "./spoils.ts";
import type { HungerGamesContext } from "./types.ts";

/** How tributes die: by attack (with spoils), by a trap, and by everything else that takes hearts. */

/** A tribute dies of something other than an attack; its items fall where it stood. */
export function die(ctx: HungerGamesContext, id: SeatId, cause: DeathCause, extra: { setter?: SeatId } = {}): void {
  dropAll(ctx, id, recordDeath(ctx, id, cause, null, extra));
}

/** HG1-SPOILS-1: a kill by attack: the killer takes one pod, the rest falls as a pile. */
export async function killed(ctx: HungerGamesContext, victim: SeatId, killer: SeatId, weapon: string): Promise<void> {
  const { state, t } = live(ctx);
  const audience = recordDeath(ctx, victim, "attack", killer, { weapon });
  // If that kill ends the match there is no pod to choose.
  if (t(victim).items.length && alive(state()).length > 1) await takeSpoils(ctx, killer, victim, audience);
  dropAll(ctx, victim, audience);
}

/** Hearts lost to anything but an attack, a trap or hunger: the Gamemaker's. A death joins `deaths`. */
export function hurt(ctx: HungerGamesContext, id: SeatId, amount: number, cause: DeathCause, note: string, deaths: SeatId[]): void {
  const victim = live(ctx).t(id);
  if (!victim.alive) return;
  const heartsAfter = Math.max(0, victim.hearts - amount);
  ctx.emit({ type: "damaged", tribute: id, amount, cause, heartsAfter, note }, seenBy([id]));
  if (heartsAfter === 0) {
    die(ctx, id, cause);
    deaths.push(id);
  }
}

/** HG1-WITNESS-1: records a death in front of whoever sees it fall; returns that audience. */
function recordDeath(ctx: HungerGamesContext, id: SeatId, cause: DeathCause, killer: SeatId | null, extra: { weapon?: string; setter?: SeatId }): SeatId[] {
  const { board, state, t } = live(ctx);
  const s = state();
  const victim = t(id);
  const witnesses = alive(s)
    .filter((w) => w.id !== id && w.id !== killer && canSee(s, board, w, victim))
    .map((w) => w.id);
  const audience = [id, ...(killer ? [killer] : []), ...witnesses];
  const weapon = extra.weapon ?? null;
  const setter = extra.setter ?? null;
  const name = (seat: SeatId | null) => (seat ? (s.tributes[seat]?.name ?? seat) : "?");
  ctx.emit({ type: "died", tribute: id, hex: victim.hex, killer }, seenBy(audience));
  ctx.emit({ type: "death_cause", tribute: id, cause, killer, weapon, setter, causeText: causeText(cause, name(killer), weapon, name(setter)) }, spectatorOnly);
  return audience;
}

/** A dead tribute's items fall as a pile, in front of the death's audience. */
function dropAll(ctx: HungerGamesContext, id: SeatId, audience: readonly SeatId[]): void {
  const dead = live(ctx).t(id);
  if (!dead.items.length) return;
  // Witnesses see a pile of closed pods; only the spectator sees what is in them.
  ctx.emit({ type: "items_dropped", tribute: id, hex: dead.hex, items: [...dead.items] }, spectatorOnly);
  ctx.emit({ type: "pile_fell", tribute: id, hex: dead.hex, pods: dead.items.length }, seenBy(audience));
}

/** The cause of a death in words, for the audience and the logs. */
function causeText(cause: DeathCause, killer: string, weapon: string | null, setter: string): string {
  switch (cause) {
    case "attack":
      return `killed by ${killer} (${weapon ?? "hands"})`;
    case "hunger":
      return "starvation";
    case "closed sector":
      return "sector closure";
    case "muttation":
      return "muttations";
    case "trap":
      return `trap (set by ${setter})`;
    case "sudden death":
      return "sudden death";
  }
}
