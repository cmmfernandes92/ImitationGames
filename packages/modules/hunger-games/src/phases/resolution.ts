import { opensAfterEpisode, spectatorOnly, type SeatId } from "@ig/core/domain";
import { bestWeapon, canSee, hasArmour, hasFreeSlot, watchersOf, weaponDamage } from "../domain/arena.ts";
import { distance, stockPlace } from "../domain/board.ts";
import { defaultOrders, moveTarget } from "../domain/legal.ts";
import { placeArrivals } from "../domain/slots.ts";
import { alive, type TributeState } from "../domain/state.ts";
import type { OrdersDecision, Weapon } from "../domain/types.ts";
import { seenBy } from "./audience.ts";
import { live, type Live } from "./live.ts";
import { sighting } from "./sighting.ts";
import { die, killed } from "./deaths.ts";
import { checkVictory } from "./ending.ts";
import type { HungerGamesContext, HungerGamesPhase } from "./types.ts";

/**
 * HG1-RES-1: the day's orders carried out in a fixed order: item uses, all moves at once, traps,
 * attacks one at a time, scavenging, resting, and the dusk spyglass. A step that ends the match
 * stops the phase there.
 */
export const resolution: HungerGamesPhase = async (ctx) => {
  const now = live(ctx);
  const orderOf = (id: SeatId): OrdersDecision => now.state().orders[id] ?? defaultOrders(now.state(), now.board, now.t(id));
  itemUses(ctx, now, orderOf);
  moves(ctx, now, orderOf);
  traps(ctx, now);
  await attacks(ctx, now, orderOf);
  scavenge(ctx, now, orderOf);
  rest(ctx, now, orderOf);
  // HG1-RES-10: a spyglass used today shows more at dusk.
  for (const t of alive(now.state())) if (now.state().flags.spyglass[t.id]) sighting(ctx, t.id, true, "dusk, through the spyglass");
};

type OrderOf = (id: SeatId) => OrdersDecision;

/** HG1-RES-2: free item uses first, then gifts, all checked against the items held at the start of the day. */
function itemUses(ctx: HungerGamesContext, now: Live, orderOf: OrderOf): void {
  const config = ctx.config;
  const gifts: { from: SeatId; itemId: string; to: SeatId }[] = [];
  for (const { id } of alive(now.state())) {
    for (const use of orderOf(id).itemUses) {
      const [kind, itemId, to] = use.split(":");
      const t = now.t(id);
      const item = t.items.find((i) => i.id === itemId);
      if (!item || !itemId) continue;
      if (kind === "give" && to) {
        gifts.push({ from: id, itemId, to });
        continue;
      }
      if (kind === "eat") ctx.emit({ type: "item_used", tribute: id, item, foodAfter: Math.min(config.maxFood, t.food + config.foodPodFood), heartsAfter: t.hearts }, seenBy([id]));
      if (kind === "medicine") ctx.emit({ type: "item_used", tribute: id, item, foodAfter: t.food, heartsAfter: Math.min(config.maxHearts, t.hearts + config.medicineHearts) }, seenBy([id]));
      if (kind === "trap") ctx.emit({ type: "trap_set", tribute: id, item, hex: t.hex }, seenBy([id]));
      if (kind === "spyglass") ctx.emit({ type: "spyglass_used", tribute: id, item }, seenBy([id]));
      // Dropping is free, and happens on the hex where the day starts, before moving; whoever sees the tribute sees it.
      if (kind === "drop") ctx.emit({ type: "item_dropped", tribute: id, item, hex: t.hex }, seenBy(watchersOf(now.state(), now.board, t)));
    }
  }
  for (const g of gifts) {
    const from = now.t(g.from);
    const to = now.t(g.to);
    const item = from.items.find((i) => i.id === g.itemId);
    if (!item) continue;
    // A gift fails to the dead, to another hex, or to a full inventory.
    const reason = !to.alive ? "they are dead" : to.hex !== from.hex ? "they are not in your hex" : !hasFreeSlot(now.state(), to) ? "their slots are full" : null;
    if (reason) ctx.emit({ type: "gift_failed", from: g.from, to: g.to, item, reason }, seenBy([g.from]));
    else ctx.emit({ type: "item_given", from: g.from, to: g.to, item }, seenBy([g.from, g.to]));
  }
}

/**
 * HG1-RES-3, HG1-SLOT-1: every move at once; tributes who swap hexes pass each other. Whoever stays keeps
 * its slot; whoever moves frees its slot and is given one on its new hex, arrivals in seat order.
 */
function moves(ctx: HungerGamesContext, now: Live, orderOf: OrderOf): void {
  const targets = alive(now.state()).map((t) => ({ t, to: moveTarget(now.board, t.hex, orderOf(t.id).move) }));
  const movers = targets.filter(({ t, to }) => to !== t.hex);
  const standing: Record<string, number[]> = {};
  for (const { t, to } of targets) if (to === t.hex) (standing[t.hex] ??= []).push(t.slot);
  const slots = placeArrivals(standing, movers.map(({ t, to }) => ({ id: t.id, to, from: t.hex })));
  for (const { t, to } of movers) ctx.emit({ type: "moved", tribute: t.id, from: t.hex, to, slot: slots[t.id] ?? 0 }, seenBy([t.id]));
}

/**
 * HG1-RES-4: a trap springs on a tribute who moved into its hex this day (its setter too). Several traps
 * on one hex take different entrants, at random. Armour doesn't help.
 */
function traps(ctx: HungerGamesContext, now: Live): void {
  const damage = ctx.config.trapDamage;
  const deaths: SeatId[] = [];
  for (const hex of [...new Set(now.state().traps.map((x) => x.hex))]) {
    const s = now.state();
    const entrants = ctx.rng.shuffle(alive(s).filter((t) => t.hex === hex && s.flags.moved[t.id]).map((t) => t.id));
    s.traps
      .filter((x) => x.hex === hex)
      .forEach((trap, i) => {
        const victim = entrants[i];
        if (!victim) return;
        const heartsAfter = Math.max(0, now.t(victim).hearts - damage);
        // Whose trap it was: nobody learns it during the match; it opens after, with the trap it closes the loop on (HG1-END-4).
        ctx.emit({ type: "trap_sprung", trapId: trap.id, setter: trap.setter, victim, hex }, opensAfterEpisode(spectatorOnly));
        ctx.emit({ type: "trap_triggered", victim, hex, damage, heartsAfter }, seenBy([victim]));
        if (heartsAfter === 0) {
          die(ctx, victim, "trap", { setter: trap.setter });
          deaths.push(victim);
        }
      });
  }
  checkVictory(ctx, deaths);
}

/**
 * HG1-RES-5..7: every attack, one at a time, in strike order: bows first, then higher damage, then whoever
 * held its ground, then more hearts at the start of the day, then at random. Every attack keeps its place
 * in the order; one that can't land does nothing.
 */
async function attacks(ctx: HungerGamesContext, now: Live, orderOf: OrderOf): Promise<void> {
  const config = ctx.config;
  const s = now.state();
  const planned = ctx.rng
    .shuffle(
      alive(s)
        .map((t) => ({ t, action: orderOf(t.id).action }))
        .filter((x) => x.action.startsWith("attack:"))
        .map((x) => ({ attacker: x.t.id, target: x.action.slice(7) })),
    )
    .map((x, tiebreak) => {
      const A = now.t(x.attacker);
      const T = s.tributes[x.target];
      const adjacent = T?.alive ? distance(A.hex, T.hex) === 1 : false;
      const weapon: Weapon = bestWeapon(s, A.items, adjacent);
      return { ...x, weapon, tiebreak, held: !s.flags.moved[x.attacker], startHearts: s.flags.startHearts[x.attacker] ?? 0 };
    });
  planned.sort(
    (x, y) =>
      (x.weapon === "bow" ? 0 : 1) - (y.weapon === "bow" ? 0 : 1) ||
      weaponDamage(s, y.weapon) - weaponDamage(s, x.weapon) ||
      (x.held ? 0 : 1) - (y.held ? 0 : 1) ||
      y.startHearts - x.startHearts ||
      x.tiebreak - y.tiebreak,
  );
  let order = 0;
  for (const p of planned) {
    order += 1;
    const current = now.state();
    const A = now.t(p.attacker);
    const T = now.t(p.target);
    const hiding = orderOf(p.target).action === "hide";
    const reach = A.hex === T.hex || (p.weapon === "bow" && distance(A.hex, T.hex) === 1);
    let outcome: "hit" | "missed" | "hiding" | "attacker dead" | "trapped" | "target dead";
    let damage = 0;
    let heartsAfter: number | null = null;
    if (!A.alive) outcome = "attacker dead";
    else if (current.flags.trapped[A.id]) outcome = "trapped";
    else if (!T.alive) outcome = "target dead";
    else if (!reach) outcome = "missed";
    else if (hiding) outcome = "hiding";
    else {
      outcome = "hit";
      const raw = weaponDamage(current, p.weapon);
      // Armour takes the same off every hit; a second armour adds nothing. Damage dealt is the hearts actually removed.
      const reduced = hasArmour(T) ? Math.max(0, raw - config.armourReduction) : raw;
      damage = Math.min(reduced, T.hearts);
      heartsAfter = T.hearts - damage;
    }
    // HG1-WITNESS-1: attacker and target know; so does anyone who can see the target. A strike that finds nobody only its attacker knows.
    const witnesses = alive(current)
      .filter((w) => w.id !== A.id && w.id !== T.id && T.alive && canSee(current, now.board, w, T))
      .map((w) => w.id);
    const audience = outcome === "missed" || outcome === "attacker dead" || outcome === "target dead" ? [A.id] : [A.id, T.id, ...witnesses];
    ctx.emit({ type: "strike", order, attacker: A.id, target: T.id, weapon: p.weapon, outcome, damage }, seenBy(audience));
    if (heartsAfter !== null) ctx.emit({ type: "struck", tribute: T.id, attacker: A.id, weapon: p.weapon, damage, heartsAfter, armour: hasArmour(T) }, seenBy([T.id]));
    if (outcome === "hit" && heartsAfter === 0) {
      await killed(ctx, T.id, A.id, p.weapon);
      checkVictory(ctx, [T.id]);
    }
  }
}

/**
 * HG1-RES-8: surviving scavengers draw, in random order, one pod each from their hex's pile and stock
 * as one pool. Attackers (and killers) scavenge too when the config says so. Food or medicine that
 * helps is used at once; anything else is kept if a slot is free, or left on the pile.
 */
function scavenge(ctx: HungerGamesContext, now: Live, orderOf: OrderOf): void {
  const config = ctx.config;
  const s0 = now.state();
  const scavenges = (t: TributeState) => {
    const action = orderOf(t.id).action;
    return action === "scavenge" || (config.attackScavenges && action.startsWith("attack:")) || (config.killScavenges && s0.killers.includes(t.id));
  };
  for (const { id } of ctx.rng.shuffle(alive(s0).filter(scavenges))) {
    const s = now.state();
    const t = now.t(id);
    const pile = s.piles[t.hex] ?? [];
    const place = stockPlace(now.board, t.hex);
    const stock = place ? (s.stocks[place] ?? []) : [];
    const total = pile.length + stock.length;
    if (!total) {
      ctx.emit({ type: "scavenged_nothing", tribute: id, hex: t.hex, place }, seenBy([id]));
      continue;
    }
    const pick = ctx.rng.int(total);
    const source = pick < pile.length ? "pile" : "stock";
    const item = source === "pile" ? pile[pick] : stock[pick - pile.length];
    if (!item) throw new Error(`no pod ${pick} on hex ${t.hex}`);
    let disposition: "used" | "kept" | "left";
    let foodAfter = t.food;
    let heartsAfter = t.hearts;
    if (item.kind === "food" && t.food < config.maxFood) {
      disposition = "used";
      foodAfter = Math.min(config.maxFood, t.food + config.foodPodFood);
    } else if (item.kind === "medicine" && t.hearts < config.maxHearts) {
      disposition = "used";
      heartsAfter = Math.min(config.maxHearts, t.hearts + config.medicineHearts);
    } else disposition = hasFreeSlot(s, t) ? "kept" : "left";
    ctx.emit({ type: "drew", tribute: id, source, place: place ?? "", hex: t.hex, item, disposition, foodAfter, heartsAfter }, seenBy([id]));
  }
}

/** HG1-RES-9: resting heals, unless the tribute is at 0 food after the day's eating and drawing. */
function rest(ctx: HungerGamesContext, now: Live, orderOf: OrderOf): void {
  for (const { id } of alive(now.state())) {
    if (orderOf(id).action !== "rest") continue;
    const t = now.t(id);
    const starving = t.food === 0;
    ctx.emit({ type: "healed", tribute: id, heartsAfter: starving ? t.hearts : Math.min(ctx.config.maxHearts, t.hearts + ctx.config.restHeal), starving }, seenBy([id]));
  }
}
