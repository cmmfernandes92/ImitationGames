import type { RequestPrompt, SeatNames } from "@ig/core/application";
import type { EventEnvelope, Request, SeatView } from "@ig/core/domain";
import type { Board } from "../domain/board.ts";
import type { LegalLoot, LegalOrders } from "../domain/briefing.ts";
import { latestBriefing } from "../domain/briefings.ts";
import type { HungerGamesConfig } from "../domain/config.ts";
import type { HungerGamesEvent } from "../domain/events.ts";
import type { RequestKind } from "../domain/requests.ts";
import { statusText } from "./status.ts";
import { SEEN } from "./words.ts";

/** What each request asks: the tribute's status, then the task and its options, all read from the latest briefing. */

export function hungerGamesRequest(request: Request, view: SeatView, names: SeatNames, b: Board, c: HungerGamesConfig): RequestPrompt {
  switch (request.kind as RequestKind) {
    case "talk": {
      const briefing = latestBriefing(view, "talk_briefing");
      const { turn } = briefing;
      const others = turn.members.filter((m) => m !== view.seat).map((m) => names.name(m));
      const whisper = turn.whisperTo.length ? `You may instead whisper to one tribute in your hex: ${request.options.join(", ")}.` : "Nobody is in your hex, so you cannot whisper.";
      const transcript = conversationSoFar(view, names);
      return {
        instructions: `${statusText(briefing.view, b, c)}

TALK: you are in a conversation with ${others.join(", ")}.
Said so far today in this conversation:
${transcript.length ? transcript.map((l) => `  ${l}`).join("\n") : "  (nothing yet)"}

Speak out loud to everyone in the conversation (whisperTo null), or whisper. ${whisper} An empty "speech" means you stay silent. Keep it to a few sentences, and name places, not compass points.`,
      };
    }
    case "orders": {
      const briefing = latestBriefing(view, "orders_briefing");
      return {
        instructions: `${statusText(briefing.view, b, c)}

ORDERS for day ${briefing.view.day} (${SEEN.orders}). Choose exactly one move id, one action id that is allowed with that move, and any item-use ids (each item at most once; an empty list is fine).
${optionsText(briefing.legal, request.options)}`,
      };
    }
    case "loot": {
      const briefing = latestBriefing(view, "loot_briefing");
      const legal: LegalLoot = briefing.legal;
      const victim = names.name(legal.victim);
      const labels = new Map(legal.options.map((o) => [o.id, o.label]));
      return {
        instructions: `${statusText(briefing.view, b, c)}

YOU JUST KILLED ${victim.toUpperCase()}. Take one item of your choice from ${victim}'s items (${legal.victimItems.map((i) => i.kind).join(", ")}); the rest falls in a pile. Your choice is ${SEEN.choice}.
OPTIONS
${request.options.map((id) => `- "${id}": ${labels.get(id) ?? id}`).join("\n")}`,
      };
    }
    default:
      throw new Error(`no prompt for request kind ${request.kind}`);
  }
}

/** What has been said in the tribute's conversation today, as it heard it. */
function conversationSoFar(view: SeatView, names: SeatNames): string[] {
  let start = -1;
  for (let i = view.events.length - 1; i >= 0; i--) {
    if (((view.events[i] as EventEnvelope).event as HungerGamesEvent).type === "conversation") {
      start = i;
      break;
    }
  }
  if (start < 0) return [];
  return view.events.slice(start + 1).flatMap((envelope) => {
    const e = envelope.event as HungerGamesEvent;
    if (e.type === "speech") return [`${names.name(e.speaker)}: "${e.text}"`];
    if (e.type === "whisper") return [`${names.name(e.speaker)} whispers to ${names.name(e.to)}: "${e.text}"`];
    return [];
  });
}

/** Options in the request's own order, shuffled per seat and request (ADR 8); any the request doesn't list come last. */
function ordered<T extends { readonly id: string }>(options: readonly T[], order: readonly string[]): T[] {
  const rank = (id: string) => {
    const i = order.indexOf(id);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  return [...options].sort((a, b) => rank(a.id) - rank(b.id));
}

/** The day's options: moves, actions and item uses, each list in the request's order. */
function optionsText(legal: LegalOrders, order: readonly string[]): string {
  const allActions = legal.actions.map((a) => a.id);
  const moves = ordered(legal.moves, order)
    .map((m) => {
      const missing = allActions.filter((a) => !m.actions.includes(a));
      const note = legal.day1 ? `actions: ${m.actions.length > 4 ? "scavenge or any attack" : m.actions.join(", ")}` : missing.length ? `not allowed: ${missing.join(", ")}` : "all actions allowed";
      return `- "${m.id}": ${m.label} [${note}]`;
    })
    .join("\n");
  const actions = ordered(legal.actions, order).map((a) => `- "${a.id}": ${a.label}`).join("\n");
  const items = legal.itemUses.length ? ordered(legal.itemUses, order).map((u) => `- "${u.id}": ${u.label}`).join("\n") : "- (none: you have no usable items)";
  return `MOVES
${moves}

ACTIONS
${actions}

ITEM USES (free, optional)
${items}`;
}
