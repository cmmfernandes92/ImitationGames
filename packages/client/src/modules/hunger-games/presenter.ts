import type { EventEnvelope, RequestId } from "@ig/core/domain";
import type { HungerGamesBeat, HungerGamesShot } from "./beats.ts";
import { CORNUCOPIA, isDirection, neighbour } from "./board.ts";
import { closing, gone, morningAfter, stir, sting } from "./night.ts";
import { death, declined, drew, pile, strike, taken, trapped, used } from "./resolution.ts";
import { alive, holding, nameOf, readied, settled, type HeldAside, type HungerGamesScreen, type Shown, type ShownOf } from "./state.ts";
import { names, narration, ordersText } from "./words.ts";

/**
 * The Hunger Games' presenter (ADR 24): each event as beats, given everything presented before it. Pure.
 *
 * A day: the morning shows the arena as the night left it; talk is in morning light, orders in day light (each
 * tribute in turn, to the audience alone), the resolution at dusk; the night cuts to the Gamemakers' room and comes
 * back to the arena with everything it did (night.ts). Moves are held and shown together by the next event.
 */

/** The light of each phase. */
const LIGHT: Readonly<Record<string, string>> = { morning: "morning", talk: "morning", orders: "day", resolution: "dusk", night: "night" };

const arena = (beat: HungerGamesBeat): HungerGamesBeat => ({ place: "arena", ...beat });

/** One held aside as its beat: the tribute turns to the camera, and the rest goes. */
function asideBeat(a: HeldAside): HungerGamesBeat {
  return arena({ shot: { name: "aside", seat: a.seat }, effects: [{ type: "speak", seat: null }, { type: "look", seat: a.seat, at: "camera" }], line: { kind: "aside", seat: a.seat, text: a.text }, focus: { seats: [a.seat], blur: 1 } });
}

/** The moves held so far, shown together from above. */
function scatter(state: HungerGamesScreen): HungerGamesBeat[] {
  if (!state.moves.length) return [];
  return [arena({ shot: { name: "ring", seats: state.moves.map((m) => m.seat) }, effects: [{ type: "speak", seat: null }, { type: "travel", moves: state.moves }], seconds: 1 })];
}

function phase(e: ShownOf<"phase_started">, state: HungerGamesScreen): HungerGamesBeat[] {
  const light = LIGHT[e.phase];
  if (!light) return [];
  const opening = [{ type: "clock", day: e.round, phase: e.phase } as const, { type: "light", name: light } as const, { type: "speak", seat: null } as const];
  if (e.phase === "night") {
    const away = Object.fromEntries(alive(state).map((id) => [id, []]));
    return [arena({ shot: { name: "arena" }, effects: [...opening, { type: "ready", seats: away }], seconds: 4.5, cinematic: true })];
  }
  if (e.phase === "morning") return [arena({ ...(state.night.room ? { cut: true } : {}), shot: { name: "arena" }, effects: opening, seconds: 5, cinematic: true })];
  // the Cornucopia, if that is where they are; otherwise everyone, from above
  const home = alive(state).some((id) => state.tributes[id]?.hex === CORNUCOPIA);
  return [arena({ shot: { name: e.phase === "resolution" || !home ? "ring" : "horn", seats: alive(state) }, effects: opening, seconds: 3, cinematic: true })];
}

function conversation(e: ShownOf<"conversation">, state: HungerGamesScreen): HungerGamesBeat[] {
  const [a, b] = e.members;
  const shot: HungerGamesShot = e.members.every((id) => state.tributes[id]?.hex === CORNUCOPIA)
    ? { name: "horn", seats: e.members }
    : e.members.length === 2 && a && b ? { name: "two", a, b } : { name: "ring", seats: e.members };
  return [arena({ shot, effects: [{ type: "speak", seat: null }], seconds: 2.2 })];
}

function speech(e: ShownOf<"speech">, state: HungerGamesScreen): HungerGamesBeat[] {
  const seat = e.speaker;
  // those beside it, on its own hex, are wanted in the picture with it
  const near = e.listeners.filter((id) => state.tributes[id]?.hex === state.tributes[seat]?.hex);
  return [arena({ shot: { name: "talk", speaker: seat, listeners: e.listeners, near }, effects: [{ type: "speak", seat, to: e.listeners }], line: { kind: "said", seat, text: e.text } })];
}

function whisper(e: ShownOf<"whisper">): HungerGamesBeat[] {
  const { speaker: seat, to } = e;
  return [arena({ shot: { name: "whisper", from: seat, to }, effects: [{ type: "whisper", seat, to }], line: { kind: "whisper", seat, to, text: e.text }, focus: { seats: [seat, to], blur: 0 } })];
}

/** Each tribute's orders, close and to the audience alone: it turns the way it will go and takes out what it will use. */
function orders(e: ShownOf<"orders_submitted">, state: HungerGamesScreen): HungerGamesBeat[] {
  const seat = e.tribute;
  const here = state.tributes[seat]?.hex ?? CORNUCOPIA;
  const way = isDirection(e.move) ? e.move : null;
  const there = way ? neighbour(here, way) : here;
  // what the camera turns to beyond it: whom it will attack, if that one stands where it is going; else that hex
  const victim = e.action.startsWith("attack:") ? e.action.slice("attack:".length) : null;
  const target = victim && state.tributes[victim]?.alive && (!way || state.tributes[victim]?.hex === there) ? victim : null;
  const toward = target ?? (way ? { hex: there } : null);
  return [arena({
    shot: toward ? { name: "orders", seat, toward } : { name: "aside", seat },
    effects: [
      { type: "speak", seat: null },
      way ? { type: "turn", seat, toward: way } : { type: "look", seat, at: target ?? "camera" },
      { type: "ready", seats: { [seat]: readied(e, state) } },
      ...(way ? [{ type: "mark", seat, hex: there, seconds: 5.8 } as const] : []),
    ],
    line: { kind: "choice", seat, text: ordersText(e, state) },
    focus: { seats: target ? [seat, target] : [seat], at: !target && way ? [there] : [], blur: 0.3 },
    seconds: 5,
  })];
}

function own(e: Shown, state: HungerGamesScreen): HungerGamesBeat[] {
  switch (e.type) {
    case "phase_started": return phase(e, state);
    case "parachute_opened": {
      if (e.disposition === "lost") return [];
      const seat = e.tribute;
      return [
        arena({ shot: { name: "drop", seat }, effects: [{ type: "drop", seat, kind: e.item.kind }], line: narration(`The sponsors send ${nameOf(state, seat)} food.`), cinematic: true }),
        arena({ shot: { name: "draw", seat }, effects: [{ type: "open", seat, kind: e.item.kind, used: e.disposition === "used", food: e.foodAfter }], seconds: 1, cinematic: true }),
      ];
    }
    case "cornucopia_restocked":
      return [arena({ shot: { name: "horn", seats: [] }, effects: [{ type: "pods", hex: CORNUCOPIA, count: (state.pods[CORNUCOPIA] ?? 0) + e.items.length }], line: narration(`A feast: ${e.items.length} new pods at the Cornucopia.`), seconds: 4 })];
    case "feast_announced":
      return [{ line: narration(`The Gamemakers announce a feast at the Cornucopia on day ${e.restockDay}.`), seconds: 3 }];
    case "no_conversations":
      return [{ line: narration("Nobody is in sight of anyone: no talk today."), seconds: 3 }];
    case "conversation": return conversation(e, state);
    case "speech": return speech(e, state);
    case "whisper": return whisper(e);
    case "orders_submitted": return orders(e, state);
    case "spyglass_used":
      return [arena({ shot: { name: "seat", seat: e.tribute, near: true }, effects: [{ type: "use", seat: e.tribute, kind: e.item.kind }], line: narration(`${nameOf(state, e.tribute)} looks through the spyglass.`), seconds: 3.2 })];
    case "item_used": return used(e, state);
    case "trap_set":
      return [arena({ shot: { name: "seat", seat: e.tribute, near: true }, effects: [{ type: "use", seat: e.tribute, kind: "trap", bring: true }], line: narration(`${nameOf(state, e.tribute)} sets a trap.`), seconds: 3 })];
    case "item_given":
      return [arena({ shot: { name: "two", a: e.from, b: e.to }, line: narration(`${nameOf(state, e.from)} gives ${nameOf(state, e.to)} ${e.item.kind === "armour" ? "armour" : `a ${e.item.kind}`}.`), seconds: 3 })];
    case "gift_failed":
      return [{ line: narration(`${nameOf(state, e.from)}'s gift never reaches ${nameOf(state, e.to)}.`), seconds: 3 }];
    case "item_dropped":
      return [arena({ shot: { name: "seat", seat: e.tribute, near: true }, effects: [{ type: "pods", hex: e.hex, count: (state.pods[e.hex] ?? 0) + 1 }], line: narration(`${nameOf(state, e.tribute)} drops ${e.item.kind === "armour" ? "its armour" : `a ${e.item.kind}`}.`), seconds: 3 })];
    case "trap_triggered": return trapped(e, state);
    case "strike": return strike(e, state);
    case "death_cause": return state.phase === "night" ? [] : death(e, state); // at night: held, shown on coming back
    case "pod_taken": return taken(e, state);
    case "pod_declined": return declined(e, state);
    case "pod_used": return [{ effects: [{ type: "card", seat: e.tribute, numbers: { food: e.foodAfter, hearts: e.heartsAfter } }] }];
    case "items_dropped": return state.phase === "night" ? [] : pile(e.tribute, e.hex, e.items.length, state);
    case "drew": return drew(e, state);
    case "scavenged_nothing":
      return [arena({ shot: { name: "seat", seat: e.tribute, off: true }, effects: [{ type: "search", seat: e.tribute }], line: narration(`${nameOf(state, e.tribute)} searches, and finds nothing.`), seconds: 3.6 })];
    case "healed":
      return [arena({ shot: { name: "seat", seat: e.tribute, near: true }, effects: [{ type: "rest", seat: e.tribute, hearts: e.heartsAfter }], line: narration(`${nameOf(state, e.tribute)} rests, and has a heart back.`), seconds: 3.4 })];
    case "hexes_closed": return closing(e, state);
    case "sector_closed": return gone(e);
    case "muttations_stir": return stir(e, state);
    case "muttations_attack": return sting(e, state);
    case "night_sky": return morningAfter(state);
    case "revived":
      return [...(holding(state) ? morningAfter(state) : []), arena({ ...(state.night.room ? { cut: true } : {}), shot: { name: "seat", seat: e.tribute }, effects: [{ type: "card", seat: e.tribute, numbers: { hearts: e.heartsAfter } }], line: narration(`${nameOf(state, e.tribute)} is brought back.`), seconds: 3.6, cinematic: true })];
    case "game_over":
      return [...(holding(state) ? morningAfter(state) : []), arena({ ...(state.night.room ? { cut: true } : {}), shot: { name: "arena" }, line: narration(e.winner ? `${names(state, [e.winner])} wins the Hunger Games.` : "Nobody wins the Hunger Games."), seconds: 5, cinematic: true })];
    // shown as their other half: sponsor_food (parachute_opened), trap_sprung (trap_triggered), died (death_cause),
    // struck (strike), pile_fell (items_dropped)
    case "sponsor_food": case "trap_sprung": case "died": case "struck": case "pile_fell":
    // known to the screen through the state only
    case "episode_started": case "arena_opened": case "placed": case "stock_seeded": case "pile_added":
    case "feast_held": case "revealed": case "aside": case "moved": case "hunger": case "damaged": case "muttations_leave":
    // not shown: what a tribute is told when asked, the Gamemaker's reasons, the engine's bookkeeping
    case "talk_briefing": case "orders_briefing": case "loot_briefing": case "sighting": case "camp_count": case "gamemaker_note":
    case "reasoning": case "direction_given": case "floor_granted": case "bid_placed": case "floor_policy_changed": case "episode_ended":
      return [];
  }
}

/** The request id of an event that answers a tribute's ask (and may carry an aside of its own). */
function requestIdOf(e: Shown): RequestId | undefined {
  switch (e.type) {
    case "speech":
    case "whisper":
    case "orders_submitted":
    case "pod_taken":
    case "pod_declined":
      return e.requestId;
    default:
      return undefined;
  }
}

/** Held asides that air before `envelope` in `state`, in recording order. Pure. */
export function airedAsides(envelope: EventEnvelope, state: HungerGamesScreen): readonly HeldAside[] {
  if (!state.asides.length) return [];
  const e = envelope.event as Shown;
  if (e.type === "moved") return [];
  const s = settled(state);
  if (!own(e, s).length) return [];
  const reqId = requestIdOf(e);
  if (reqId !== undefined) {
    const index = s.asides.findIndex((a) => a.requestId === reqId);
    if (index >= 0) return s.asides.slice(0, index + 1);
  }
  return s.asides;
}

/** One event as beats (ADR 24): held moves first, then any held asides before the event's own beats, seeing the tributes where the moves put them. */
export function presentHungerGames(envelope: EventEnvelope, state: HungerGamesScreen): readonly HungerGamesBeat[] {
  const e = envelope.event as Shown;
  if (e.type === "moved") return [];
  const s = settled(state);
  return [...scatter(state), ...airedAsides(envelope, state).map(asideBeat), ...own(e, s)];
}
