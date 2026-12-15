import type { EventDescriber } from "@ig/core/application";
import type { EpisodeEvent } from "@ig/core/domain";
import { SECTOR_NAMES, boardFor, capital, hexLabel } from "../domain/board.ts";
import type { HungerGamesConfig } from "../domain/config.ts";
import type { HungerGamesEvent } from "../domain/events.ts";

/** How Hunger Games events read in the txt match log, for one match's config. Core events fall back to the core's wording. */
export function hungerGamesDescriber(config: HungerGamesConfig): EventDescriber {
  const board = boardFor(config);
  return (envelope, names) => {
    const e = envelope.event as EpisodeEvent<HungerGamesEvent>;
    const n = (id: string) => names.name(id);
    const where = (hex: string) => hexLabel(board, hex);
    const items = (list: readonly { kind: string }[]) => list.map((i) => i.kind).join(", ") || "empty";
    switch (e.type) {
      case "arena_opened":
        return `The arena opens: ${config.landmarks.length} landmarks, ${config.maxDays}-day cap`;
      case "placed":
        return `${n(e.tribute)} starts at ${where(e.hex)} (slot ${e.slot})`;
      case "stock_seeded":
        return `Stock at ${e.place === "Cornucopia" ? "the Cornucopia" : where(e.place)}: ${items(e.items)}`;
      case "pile_added":
        return `${e.reason} at ${where(e.hex)}: ${items(e.items)}`;
      case "cornucopia_restocked":
        return `The Cornucopia is restocked: ${items(e.items)}`;
      case "feast_held":
        return `Feast: the Cornucopia is restocked (${e.pods} pods)`;
      case "sponsor_food":
        return `Sponsors parachute food to ${n(e.tribute)} (${e.why === "kill" ? "first kill yesterday" : "attacked yesterday"})`;
      case "parachute_opened":
        return `${n(e.tribute)}'s parachute: ${e.item.kind} ${e.disposition}${e.disposition === "used" ? ` → food ${e.foodAfter}` : ""}`;
      case "sighting":
        return `${n(e.tribute)} sees (${e.note}, range ${e.range}): ${e.seen.length ? e.seen.map((s) => n(s.tribute)).join(", ") : "nobody"}`;
      case "no_conversations":
        return "Nobody is in sight of anyone: no conversations today";
      case "conversation":
        return `Conversation: ${e.members.map(n).join(", ")}`;
      case "revealed":
        return `${n(e.tribute)} speaks from hiding: revealed to ${e.to.map(n).join(", ")}`;
      case "speech":
        return `${n(e.speaker)}: "${e.text}" (heard by ${e.listeners.map(n).join(", ") || "nobody"})`;
      case "whisper":
        return `${n(e.speaker)} whispers to ${n(e.to)}: "${e.text}"`;
      case "talk_briefing":
      case "orders_briefing":
      case "loot_briefing":
        return undefined; // a tribute's own copy of what it knows: in the log, not worth a line
      case "orders_submitted":
        return `${n(e.tribute)} orders: ${e.summary}`;
      case "item_used":
        return `${n(e.tribute)} uses ${e.item.kind} → food ${e.foodAfter}, ${e.heartsAfter}♥`;
      case "trap_set":
        return `${n(e.tribute)} sets a trap at ${where(e.hex)}`;
      case "spyglass_used":
        return `${n(e.tribute)} uses a spyglass`;
      case "item_given":
        return `${n(e.from)} gives ${e.item.kind} to ${n(e.to)}`;
      case "gift_failed":
        return `${n(e.from)}'s gift of ${e.item.kind} to ${n(e.to)} fails: ${e.reason}`;
      case "item_dropped":
        return `${n(e.tribute)} drops ${e.item.kind} at ${where(e.hex)}`;
      case "moved":
        return `${n(e.tribute)} moves to ${where(e.to)} (slot ${e.slot})`;
      case "trap_sprung":
        return `${n(e.victim)} springs ${n(e.setter)}'s trap at ${where(e.hex)}`;
      case "trap_triggered":
        return `${n(e.victim)}: −${e.damage} → ${e.heartsAfter}♥, attack fails`;
      case "strike":
        return `Strike #${e.order} [${e.weapon}] ${strikeNote(e, n)} (${e.outcome})`;
      case "struck":
        return `${n(e.tribute)} → ${e.heartsAfter}♥${e.armour ? " (armour −1)" : ""}`;
      case "died":
        return `${n(e.tribute)} dies at ${where(e.hex)}`;
      case "death_cause":
        return `Cause: ${e.causeText}`;
      case "pod_taken":
        return `${n(e.killer)} takes ${n(e.victim)}'s ${e.item.kind} (${e.disposition})${e.dropped ? `, dropping ${e.dropped.kind} into the pile` : ""}`;
      case "pod_used":
        return `${n(e.tribute)} uses it at once → food ${e.foodAfter}, ${e.heartsAfter}♥`;
      case "pod_declined":
        return `${n(e.killer)} takes nothing from ${n(e.victim)}`;
      case "items_dropped":
        return `${n(e.tribute)}'s items fall: ${items(e.items)}`;
      case "pile_fell":
        return undefined; // the same pile, as witnesses count it: items_dropped already says what is in it
      case "drew":
        return `${n(e.tribute)} scavenges ${e.source === "pile" ? "a pile" : e.place === "Cornucopia" ? "the Cornucopia" : `the stock at ${where(e.hex)}`} → ${e.item.kind} (${e.disposition})`;
      case "scavenged_nothing":
        return `${n(e.tribute)} scavenges ${e.place === "Cornucopia" ? "the Cornucopia" : where(e.hex)} → nothing`;
      case "healed":
        return e.starving ? `${n(e.tribute)} rests at 0 food → heals nothing (${e.heartsAfter}♥)` : `${n(e.tribute)} rests → ${e.heartsAfter}♥`;
      case "camp_count":
        return `${n(e.tribute)} camping: ${e.count} day(s) at ${e.place.replace(/^hex:/, "hex ")}`;
      case "hunger":
        return `${n(e.tribute)} hunger → food ${e.foodAfter}${e.foodAfter === 0 ? `, ${e.heartsAfter}♥` : ""}`;
      case "damaged":
        return `${n(e.tribute)}: ${e.note} −${e.amount} → ${e.heartsAfter}♥`;
      case "hexes_closed":
        return `${capital(SECTOR_NAMES[e.sector])}: ${e.ring === 3 ? "starts CLOSING, its outer ring closed" : e.ring === 2 ? "closure spreads, middle hexes closed" : "closure reaches the hex by the Cornucopia"}`;
      case "sector_closed":
        return `${capital(SECTOR_NAMES[e.sector])} CLOSED`;
      case "feast_announced":
        return `Feast announced: the Cornucopia restocks on day ${e.restockDay}`;
      case "muttations_stir":
        return `"Muttations stir at ${e.label}."`;
      case "muttations_attack":
        return `Muttations strike at ${e.label}: ${e.damage} damage to everyone there`;
      case "muttations_leave":
        return `The muttations leave ${e.label}`;
      case "gamemaker_note":
        return `(Gamemaker) ${e.text}`;
      case "night_sky":
        return `The sky: ${e.faces.length ? e.faces.map(n).join(" · ") : "empty"}`;
      case "revived":
        return `The Capitol revives ${n(e.tribute)} on ${e.heartsAfter}♥ (${e.reason})`;
      case "game_over":
        return e.ending === "day cap" ? `Aborted: ${e.reason}` : `Game over: ${e.winner ? `${n(e.winner)} wins` : "no winner"} (${e.ending}). ${e.reason}`;
      default:
        return undefined;
    }
  };
}

/** One attack in words. */
function strikeNote(e: Extract<HungerGamesEvent, { type: "strike" }>, n: (id: string) => string): string {
  switch (e.outcome) {
    case "hit":
      return `${n(e.attacker)} hits ${n(e.target)} with ${e.weapon} for ${e.damage}`;
    case "missed":
      return `${n(e.attacker)} attacks ${n(e.target)} with ${e.weapon} but finds no one there`;
    case "hiding":
      return `${n(e.target)} is hiding: no damage`;
    case "attacker dead":
      return `${n(e.attacker)} died before its turn and deals no damage`;
    case "trapped":
      return `${n(e.attacker)} was caught in a trap; its attack fails`;
    case "target dead":
      return `${n(e.target)} is already dead`;
  }
}
