import type { SeatNames } from "@ig/core/application";
import { seatCanSee, type CoreEvent, type EventEnvelope, type FloorEvent, type SeatId } from "@ig/core/domain";
import { SECTOR_NAMES, hexLabel, type Board } from "../domain/board.ts";
import type { HungerGamesConfig } from "../domain/config.ts";
import type { HungerGamesEvent } from "../domain/events.ts";
import { moveWords } from "../domain/legal.ts";
import { article, away } from "./words.ts";

/**
 * A tribute's log: every event it saw, one line each, worded from its point of view. Once the match is over its
 * record adds what other tributes saw, said and did (HG1-END-4, ADR 27), worded by name, never as "you".
 */

type Visible = HungerGamesEvent | CoreEvent | FloorEvent;
type EventOf<T extends HungerGamesEvent["type"]> = Extract<HungerGamesEvent, { type: T }>;
type Line = { text: string; heading?: true } | undefined;

/**
 * One remembered event; a heading opens a day. Undefined leaves it out. In a record after the episode, an opened event
 * a witness's own wording leaves silent gets the line everyone else reads, so witnesses don't know less than others.
 */
export function logLine(envelope: EventEnvelope, me: SeatId, names: SeatNames, b: Board, config: HungerGamesConfig, afterEpisode = false): Line {
  if (!seatCanSee(envelope.audience, me)) return openedLine(envelope, names, b);
  const seen = seenLine(envelope, me, names, b, config);
  return seen === undefined && afterEpisode && envelope.audience.opensAfterEpisode ? openedLine(envelope, names, b) : seen;
}

/** One event this tribute saw, from its point of view. These lines are its prompts' log, so they must never change once written. */
function seenLine(envelope: EventEnvelope, me: SeatId, names: SeatNames, b: Board, config: HungerGamesConfig): Line {
  const e = envelope.event as Visible;
  const name = (id: SeatId) => names.name(id);
  const n = (id: SeatId) => (id === me ? "you" : name(id));
  const where = (hex: string) => hexLabel(b, hex, true);
  const say = (text: string) => ({ text });
  switch (e.type) {
    case "episode_started":
      return { text: "Before day 1:", heading: true };
    case "phase_started":
      return e.phase === "morning" ? { text: `Day ${e.round}:`, heading: true } : undefined;
    case "placed":
      return say(`You started at ${where(e.hex)}.`);
    case "sighting": {
      const rel = (hex: string) => (hex === e.from ? "in your hex" : `${away(e.from, hex)}, ${where(hex)}`);
      const seen = e.seen.length ? e.seen.map((s) => `${n(s.tribute)} ${rel(s.hex)}`).join("; ") : "nobody";
      const piles = e.piles.length ? ` Piles on the ground: ${e.piles.map((p) => `${p.count} pod(s) ${rel(p.hex)}`).join("; ")}.` : "";
      return say(`${e.note === "morning" ? "In the morning" : `At ${e.note}`}, from ${where(e.from)}, you saw: ${seen}.${piles}`);
    }
    case "feast_held":
      return say(`Feast: the Cornucopia is restocked (${e.pods} pods).`);
    case "no_conversations":
      return say("Nobody is in sight of anyone: no conversations today.");
    case "conversation":
      return say(`Conversation with ${e.members.filter((m) => m !== me).map(n).join(", ")}:`);
    case "speech":
      return say(`  ${e.speaker === me ? "You" : name(e.speaker)}: "${e.text}"`);
    case "whisper":
      return say(e.speaker === me ? `  You whispered to ${n(e.to)}: "${e.text}"` : `  ${n(e.speaker)} whispered to you: "${e.text}"`);
    case "revealed":
      return e.tribute === me ? undefined : say(`  (${n(e.tribute)} spoke from the forest: you can now see them)`);
    case "orders_submitted":
      return say(`Your orders: ${e.summary}.`);
    case "item_used":
      return say(`You used ${e.item.kind}: food ${e.foodAfter}, hearts ${e.heartsAfter}.`);
    case "trap_set":
      return say(`You set a trap at ${where(e.hex)}.`);
    case "spyglass_used":
      return say("You used your spyglass.");
    case "item_given":
      return say(e.from === me ? `You gave your ${e.item.kind} to ${n(e.to)}.` : `${n(e.from)} gave you ${article(e.item.kind)}.`);
    case "gift_failed":
      return say(`Your gift of ${e.item.kind} to ${n(e.to)} failed: ${e.reason}.`);
    case "moved":
      return say(`You moved ${moveWords(b, e.from, e.to)} [hex ${e.to}].`);
    case "trap_triggered":
      return e.victim === me ? say(`You stepped into a trap at ${where(e.hex)}: −${e.damage} heart (${e.heartsAfter} left); your attack failed.`) : undefined;
    case "strike":
      return strikeLine(e, me, n);
    case "died":
      return e.tribute === me ? undefined : say(`You saw ${n(e.tribute)} die at ${where(e.hex)}${e.killer ? `, killed by ${n(e.killer)}` : ""}.`);
    case "pile_fell":
      return e.tribute === me ? undefined : say(`${n(e.tribute)}'s items fell in a pile at ${where(e.hex)} (${e.pods} pods).`);
    case "struck":
      return e.tribute === me ? say(`${n(e.attacker)} hit you with ${e.weapon} for ${e.damage} (${e.heartsAfter} hearts left).`) : undefined;
    case "drew": {
      const from = e.source === "pile" ? "a pile" : e.place === "Cornucopia" ? "the Cornucopia" : "the stock on your hex";
      const what = e.disposition === "used" ? "used at once" : e.disposition === "kept" ? "kept" : "no free slot: left on the ground";
      return say(`You scavenged ${from} and drew ${e.item.kind} (${what}).`);
    }
    case "scavenged_nothing":
      return say(`You scavenged ${e.place === "Cornucopia" ? "the Cornucopia" : e.place ? "your hex" : "the plains"} and found nothing.`);
    case "healed":
      return say(e.starving ? `You rested, but at 0 food it healed nothing (${e.heartsAfter} hearts).` : `You rested: ${e.heartsAfter} hearts.`);
    case "hunger":
      return say(`Night: food ${e.foodAfter}${e.foodAfter === 0 && e.heartsAfter >= 0 ? `, hearts ${e.heartsAfter}` : ""}.`);
    case "damaged":
      return say(`${e.note}: −${e.amount} heart (${e.heartsAfter} left).`);
    case "hexes_closed":
      return say(
        e.ring === config.boardRadius
          ? `Gamemaker: ${SECTOR_NAMES[e.sector]} has started CLOSING: its outer ring closed tonight, and the closure will spread one ring a night towards the Cornucopia.`
          : `Gamemaker: the closure of ${SECTOR_NAMES[e.sector]} spread inward: ${e.ring === 1 ? "its hex by the Cornucopia" : "its middle hexes"} closed tonight.`,
      );
    case "sector_closed":
      return say(`Gamemaker: ${SECTOR_NAMES[e.sector]} is now fully CLOSED.`);
    case "feast_announced":
      return say(`Gamemaker: a FEAST: the Cornucopia restocks on the morning of day ${e.restockDay}.`);
    case "muttations_stir":
      return say(`Gamemaker: "Muttations stir at ${e.label}."`);
    case "muttations_leave":
      return say(`Gamemaker: the muttations have left ${e.label}.`);
    case "item_dropped":
      return say(e.tribute === me ? `You dropped your ${e.item.kind} at ${where(e.hex)}.` : `You saw ${n(e.tribute)} drop ${article(e.item.kind)} at ${where(e.hex)}.`);
    case "pod_taken":
      return say(
        e.killer === me
          ? `You took ${n(e.victim)}'s ${e.item.kind} (${e.disposition === "used" ? "used at once" : "kept"})${e.dropped ? `, dropping your ${e.dropped.kind}` : ""}.`
          : `You saw ${n(e.killer)} take ${n(e.victim)}'s ${e.item.kind}.`,
      );
    case "pod_declined":
      return e.killer === me ? say(`You took nothing from ${n(e.victim)}.`) : undefined;
    case "sponsor_food":
      // Its own tribute reads the parachute_opened line instead, which says what the pod did.
      return e.tribute === me ? undefined : say(`Morning: the sponsors parachuted a food pod to ${n(e.tribute)}, for ${e.why === "kill" ? "the first kill yesterday" : "attacking yesterday"}.`);
    case "parachute_opened": {
      if (e.tribute !== me) return undefined;
      const what = e.disposition === "used" ? `eaten: food ${e.foodAfter}` : e.disposition === "kept" ? "kept" : "no free slot: lost";
      return say(`Morning: the sponsors parachuted you a food pod for ${e.why === "kill" ? "your kill yesterday" : "attacking yesterday"} (${what}).`);
    }
    case "night_sky":
      return say(`The sky: ${e.faces.length ? e.faces.map(name).join(", ") : "empty, nobody died"}.`);
    case "revived":
      return say(`${e.tribute === me ? "You survive" : `${name(e.tribute)} survives`} on ${e.heartsAfter} heart: ${e.reason}.`);
    case "game_over":
      // The last event of a match, so no prompt shows it; the record ends with it. Some reasons end in a full stop.
      return say(`The game is over: ${e.reason.replace(/\.$/, "")}.`);
    default:
      return undefined; // briefings (read by the request), floor and core events, and anything this tribute never sees
  }
}

/**
 * One event this tribute didn't see during play but may read now the match is over (HG1-END-4). Never "you": the
 * tribute may be one of those named. Events that never open have no wording here.
 */
function openedLine(envelope: EventEnvelope, names: SeatNames, b: Board): Line {
  const e = envelope.event as Visible;
  const n = (id: SeatId) => names.name(id);
  const where = (hex: string) => hexLabel(b, hex, true);
  const say = (text: string) => ({ text });
  switch (e.type) {
    case "placed":
      return say(`${n(e.tribute)} started at ${where(e.hex)}.`);
    case "sighting": {
      // Who it saw; the piles it saw are left out, so a record of six tributes' days stays readable.
      const rel = (hex: string) => (hex === e.from ? "in their hex" : `${away(e.from, hex)}, ${where(hex)}`);
      const seen = e.seen.length ? e.seen.map((s) => `${n(s.tribute)} ${rel(s.hex)}`).join("; ") : "nobody";
      return say(`${e.note === "morning" ? "In the morning" : `At ${e.note}`}, from ${where(e.from)}, ${n(e.tribute)} saw: ${seen}.`);
    }
    // Conversations run side by side, so another conversation's lines carry its number.
    case "conversation":
      return say(`Conversation ${conversationNumber(e.conversationId)}, between ${e.members.map(n).join(", ")}:`);
    case "speech":
      return say(`  (conversation ${conversationNumber(e.conversationId)}) ${n(e.speaker)}: "${e.text}"`);
    case "whisper":
      return say(`  (conversation ${conversationNumber(e.conversationId)}) ${n(e.speaker)} whispered to ${n(e.to)}: "${e.text}"`);
    case "revealed":
      return say(`  (${n(e.tribute)} spoke from the forest: ${e.to.map(n).join(", ")} could now see them)`);
    case "orders_submitted":
      return say(`${n(e.tribute)}'s orders: ${ordersWords(e, n)}.`);
    case "item_used":
      return say(`${n(e.tribute)} used ${e.item.kind}: food ${e.foodAfter}, hearts ${e.heartsAfter}.`);
    case "trap_set":
      return say(`${n(e.tribute)} set a trap at ${where(e.hex)}.`);
    case "spyglass_used":
      return say(`${n(e.tribute)} used a spyglass.`);
    case "item_given":
      return say(`${n(e.from)} gave ${article(e.item.kind)} to ${n(e.to)}.`);
    case "gift_failed":
      return say(`${n(e.from)}'s gift of ${e.item.kind} to ${n(e.to)} failed: ${GIFT_FAILED[e.reason] ?? "it couldn't be given"}.`);
    case "item_dropped":
      return say(`${n(e.tribute)} dropped ${article(e.item.kind)} at ${where(e.hex)}.`);
    case "moved":
      return say(`${n(e.tribute)} moved ${moveWords(b, e.from, e.to)} [hex ${e.to}].`);
    case "trap_sprung":
      return say(`${n(e.victim)} was caught by ${e.setter === e.victim ? "their own trap" : `${n(e.setter)}'s trap`} at ${where(e.hex)}.`);
    case "trap_triggered":
      return say(`${n(e.victim)} stepped into a trap at ${where(e.hex)}: −${e.damage} heart (${e.heartsAfter} left); their attack failed.`);
    case "strike":
      return say(strikeWords(e, n));
    case "struck":
      return say(`${n(e.tribute)} had ${e.heartsAfter} hearts left after ${n(e.attacker)}'s hit${e.armour ? " (armour on)" : ""}.`);
    case "died":
      return say(`${n(e.tribute)} died at ${where(e.hex)}${e.killer ? `, killed by ${n(e.killer)}` : ""}.`);
    case "pile_fell":
      return say(`${n(e.tribute)}'s items fell in a pile at ${where(e.hex)} (${e.pods} pods).`);
    case "pod_taken":
      return say(`${n(e.killer)} took ${n(e.victim)}'s ${e.item.kind} (${e.disposition === "used" ? "used at once" : "kept"})${e.dropped ? `, dropping their ${e.dropped.kind}` : ""}.`);
    case "pod_declined":
      return say(`${n(e.killer)} took nothing from ${n(e.victim)}.`);
    case "drew": {
      const from = e.source === "pile" ? "a pile" : e.place === "Cornucopia" ? "the Cornucopia" : "the stock on their hex";
      const what = e.disposition === "used" ? "used at once" : e.disposition === "kept" ? "kept" : "no free slot: left on the ground";
      return say(`${n(e.tribute)} scavenged ${from} and drew ${e.item.kind} (${what}).`);
    }
    case "scavenged_nothing":
      return say(`${n(e.tribute)} scavenged ${e.place === "Cornucopia" ? "the Cornucopia" : e.place ? "their hex" : "the plains"} and found nothing.`);
    case "healed":
      return say(e.starving ? `${n(e.tribute)} rested, but at 0 food it healed nothing (${e.heartsAfter} hearts).` : `${n(e.tribute)} rested: ${e.heartsAfter} hearts.`);
    case "hunger":
      return say(`Night: ${n(e.tribute)}'s food ${e.foodAfter}${e.foodAfter === 0 && e.heartsAfter >= 0 ? `, hearts ${e.heartsAfter}` : ""}.`);
    case "damaged":
      return say(`${n(e.tribute)}: ${e.note}: −${e.amount} heart (${e.heartsAfter} left).`);
    case "parachute_opened": {
      const what = e.disposition === "used" ? `eaten: food ${e.foodAfter}` : e.disposition === "kept" ? "kept" : "lost: no free slot";
      return say(`${n(e.tribute)}'s parachuted food pod was ${what}.`);
    }
    default:
      // pod_used repeats pod_taken; floor grants add nothing; everything else never opens.
      return undefined;
  }
}

/** The engine's reasons a gift fails, as a bystander says them. */
const GIFT_FAILED: Readonly<Record<string, string>> = {
  "they are dead": "they were dead",
  "they are not in your hex": "they were on another hex",
  "their slots are full": "their slots were full",
};

/** "day-2/conversation-3" → "3". */
function conversationNumber(id: string): string {
  return /conversation-(\d+)$/.exec(id)?.[1] ?? id;
}

/**
 * Another tribute's orders, from the event's own fields: its summary is worded for the tribute itself ("your"),
 * and names moves by compass id. Where it went is its `moved` line.
 */
function ordersWords(e: EventOf<"orders_submitted">, n: (id: SeatId) => string): string {
  const move = e.move === "stay" ? "stay" : e.move === "grab" ? "grab and stay" : e.move === "rush" ? "rush into the Cornucopia" : e.move.startsWith("sprint:") ? "sprint" : "move";
  const action = e.action.startsWith("attack:") ? `attack ${n(e.action.slice(7))}` : e.action === "none" ? "no action" : e.action;
  const use = (id: string): string => {
    const [kind, , to] = id.split(":");
    if (kind === "eat") return "eat food";
    if (kind === "medicine") return "take medicine";
    if (kind === "trap") return "set a trap";
    if (kind === "spyglass") return "use the spyglass";
    if (kind === "drop") return "drop an item";
    if (kind === "give" && to) return `give an item to ${n(to)}`;
    return id;
  };
  const items = e.itemUses.length ? `; items: ${e.itemUses.map(use).join(", ")}` : "";
  return `${move}; ${action}${items}${e.fallback ? " (the safe default: no valid answer came through)" : ""}`;
}

/** Any strike, as a bystander tells it. */
function strikeWords(e: EventOf<"strike">, n: (id: SeatId) => string): string {
  const [a, t] = [n(e.attacker), n(e.target)];
  switch (e.outcome) {
    case "hit":
      return `${a} hit ${t} with ${e.weapon} for ${e.damage}.`;
    case "missed":
      return `${a} attacked ${t}, but they weren't there.`;
    case "hiding":
      return `${a} attacked ${t}, who was hiding.`;
    case "trapped":
      return `${a}'s attack on ${t} failed: ${a} was trapped.`;
    case "target dead":
      return `${a} attacked ${t}, but they were already dead.`;
    case "attacker dead":
      return `${a} died before their attack on ${t}.`;
  }
}

function strikeLine(e: EventOf<"strike">, me: SeatId, n: (id: SeatId) => string): { text: string } | undefined {
  const say = (text: string) => ({ text });
  if (e.attacker === me) {
    if (e.outcome === "hit") return say(`You hit ${n(e.target)} with ${e.weapon} for ${e.damage}.`);
    if (e.outcome === "missed") return say(`You attacked ${n(e.target)}, but they weren't there.`);
    if (e.outcome === "hiding") return say(`You attacked ${n(e.target)}, but they were hiding.`);
    if (e.outcome === "trapped") return say(`Your attack on ${n(e.target)} failed: you were trapped.`);
    if (e.outcome === "target dead") return say(`You attacked ${n(e.target)}, but they were already dead.`);
    return undefined;
  }
  if (e.target === me) {
    if (e.outcome === "hit") return undefined; // the struck line says it, with the hearts left
    if (e.outcome === "hiding") return say(`${n(e.attacker)} attacked you, but you were hiding.`);
    if (e.outcome === "trapped") return say(`${n(e.attacker)} tried to attack you but was caught in a trap.`);
    return undefined;
  }
  if (e.outcome === "hit") return say(`You saw ${n(e.attacker)} hit ${n(e.target)} with ${e.weapon}.`);
  if (e.outcome === "hiding") return say(`You saw ${n(e.attacker)} attack ${n(e.target)}, who was hiding.`);
  return undefined;
}
