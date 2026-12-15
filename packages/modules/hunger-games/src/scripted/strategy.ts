import { seatNames, type ScriptStrategy } from "@ig/core/application";
import type { Rng, SeatView } from "@ig/core/domain";
import { boardFor, campPlace, cell, landmarkName, stockPlace } from "../domain/board.ts";
import type { HungerGamesConfig } from "../domain/config.ts";
import { latestBriefing } from "../domain/briefings.ts";
import { weighted } from "../domain/random.ts";
import type { LootAnswer, OrdersAnswer, TalkAnswer } from "../domain/requests.ts";

/**
 * A free, instant player for tests and scripted matches: weighted random choices among the legal
 * options its briefing lists. It reads nothing but its seat's view. Every answer is valid.
 */

const LINES = [
  "I'm heading for {lm}. Don't follow me.",
  "Truce until tomorrow?",
  "I have nothing worth taking.",
  "Whoever goes to the Cornucopia next is a fool.",
  "I saw someone near {lm}.",
  "Let's split up. Fewer of us in one place is safer.",
  "I won't attack you if you don't attack me.",
];
const ASIDES = ["They believed that.", "Keep smiling.", "I'm not going where I said.", "One of them is lying."];
/** A scripted killer takes the best weapon, then armour, then medicine, then food. */
const LOOT_VALUE: Readonly<Record<string, number>> = { spear: 7, knife: 6, bow: 5, armour: 4, medicine: 3, food: 2, trap: 1, spyglass: 0.5 };

/** The Hunger Games script for one match's config. */
export function hungerGamesScript(config: HungerGamesConfig): ScriptStrategy {
  return (view, request, rng) => {
    switch (request.kind) {
      case "talk":
        return talk(config, view, rng);
      case "orders":
        return orders(config, view, rng);
      case "loot":
        return loot(view);
      default:
        throw new Error(`the hunger games script can't answer ${request.kind}`);
    }
  };
}

function talk(config: HungerGamesConfig, view: SeatView, r: Rng): TalkAnswer {
  const { turn } = latestBriefing(view, "talk_briefing");
  const names = seatNames(view.events);
  const lm = landmarkName(r.pick(config.landmarks).sector);
  const silent = r.next() < 0.15;
  const whisper = turn.whisperTo.length > 0 && r.next() < 0.3 ? r.pick(turn.whisperTo) : null;
  return {
    speech: silent ? "" : `[scripted] ${r.pick(LINES).replace("{lm}", lm)}`,
    whisperTo: whisper ? names.name(whisper) : null,
    aside: r.next() < 0.4 ? `[scripted] ${r.pick(ASIDES)}` : "",
    reasoning: `[scripted] random line${whisper ? ", whispered" : ""}`,
  };
}

function orders(config: HungerGamesConfig, view: SeatView, r: Rng): OrdersAnswer {
  const { view: v, legal } = latestBriefing(view, "orders_briefing");
  const board = boardFor(config);
  const me = v.me;

  // Free item uses: eat when hungry, medicine when hurt, sometimes traps and spyglasses.
  const itemUses: string[] = [];
  const used = new Set<string>();
  for (const option of legal.itemUses) {
    if (used.has(option.itemId)) continue;
    const kind = option.id.split(":")[0];
    const p = kind === "eat" ? (me.food <= 1 ? 1 : 0) : kind === "medicine" ? (me.hearts <= config.maxHearts - 1 ? 1 : 0) : kind === "trap" ? 0.25 : kind === "spyglass" ? 0.2 : 0.03;
    if (r.next() < p) {
      itemUses.push(option.id);
      used.add(option.itemId);
    }
  }

  if (legal.day1) {
    const kind = weighted(r, [
      { item: "rush", weight: 4 },
      { item: "grab", weight: 3 },
      { item: "sprint", weight: 3 },
    ]);
    const move = kind === "sprint" ? r.pick(legal.moves.filter((m) => m.id.startsWith("sprint:"))) : legal.moves.find((m) => m.id === kind);
    if (!move) throw new Error(`no ${kind} move on day 1`);
    const action = kind === "rush" ? (r.next() < 0.6 ? "scavenge" : r.pick(move.actions.filter((a) => a.startsWith("attack:")))) : (move.actions[0] ?? "none");
    return { move: move.id, action, itemUses, aside: "[scripted] The gong!", reasoning: `[scripted] day 1: ${kind}` };
  }

  const lootAt = (hex: string): number => {
    const pile = v.piles.find((p) => p.hex === hex)?.count ?? 0;
    const place = stockPlace(board, hex);
    const stock = place ? (v.public.loot.find((l) => l.place === place)?.count ?? 0) : 0;
    return pile + stock;
  };
  const danger = (hex: string): number => {
    const c = cell(board, hex);
    let w = 1;
    if (c.sector) {
      const sec = v.public.sectors.find((x) => x.id === c.sector);
      if (sec && (sec.status === "closed" || (sec.front !== null && c.ring >= sec.front))) w *= 0.02;
      else if (sec?.status === "closing") w *= 0.2;
    }
    if (v.public.muttations.some((m) => m.place === campPlace(board, hex))) w *= 0.2;
    return w;
  };
  const low = me.hearts <= 1;
  const hungry = me.food <= 1;
  const move = weighted(
    r,
    legal.moves.map((m) => {
      let w = danger(m.to) * (m.id === "stay" ? 1.2 : 1);
      // Don't become a camper: after enough days at one place, prefer leaving it.
      if (me.campDays >= config.gamemaker.campThreshold - 1 && campPlace(board, m.to) === campPlace(board, me.hex)) w *= 0.3;
      if (hungry && lootAt(m.to) > 0) w *= 3;
      if (low && m.actions.includes("hide")) w *= 3;
      if (low && v.seen.some((o) => o.hex === m.to)) w *= 0.3;
      return { item: m, weight: w };
    }),
  );
  if (!move) throw new Error(`${me.id} has no move`);

  const action = weighted(
    r,
    move.actions.map((a) => {
      if (a === "hide") return { item: a, weight: low ? 4 : 0.4 };
      if (a === "rest") return { item: a, weight: me.hearts < config.maxHearts && me.food > 0 ? 1.5 : 0.1 };
      if (a === "scavenge") return { item: a, weight: lootAt(move.to) > 0 ? 2.5 : 0.1 };
      const target = v.seen.find((o) => `attack:${o.id}` === a);
      if (target && (target.hex === move.to || target.hex === me.hex)) return { item: a, weight: low ? 0.3 : 1.5 };
      return { item: a, weight: 0.05 };
    }),
  );
  if (!action) throw new Error(`${me.id} has no action`);
  return {
    move: move.id,
    action,
    itemUses,
    aside: r.next() < 0.3 ? `[scripted] ${r.pick(ASIDES)}` : "",
    reasoning: `[scripted] weighted pick: ${move.id} + ${action}`,
  };
}

function loot(view: SeatView): LootAnswer {
  const { view: v, legal } = latestBriefing(view, "loot_briefing");
  const armours = v.me.items.filter((i) => i.kind === "armour").length;
  // A second armour adds nothing: a new armour is worth little if one is held; an own armour only if it's a spare.
  const value = (kind: string) => (kind === "armour" && armours >= 1 ? 0.2 : (LOOT_VALUE[kind] ?? 0));
  const ownValue = (kind: string) => (kind === "armour" && armours >= 2 ? 0.2 : (LOOT_VALUE[kind] ?? 0));
  let best = { id: "decline", score: 0 };
  for (const o of legal.options) {
    if (o.id === "decline") continue;
    const [, itemId, , dropId] = o.id.split(":");
    const item = legal.victimItems.find((i) => i.id === itemId);
    const own = dropId ? v.me.items.find((i) => i.id === dropId) : undefined;
    if (!item) continue;
    const score = value(item.kind) - (own ? ownValue(own.kind) : 0);
    if (score > best.score) best = { id: o.id, score };
  }
  return { choice: best.id, aside: "", reasoning: `[scripted] loot: ${best.id}` };
}
