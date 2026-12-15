import type { SeatId } from "@ig/core/domain";
import type { HungerGamesBeat } from "./beats.ts";
import { drawnFrom, nameOf, type HungerGamesScreen, type ShownOf } from "./state.ts";
import { A, THE, deathLine, narration } from "./words.ts";

/**
 * The resolution's beats: items used, strikes in their order, deaths where they happen, the killer's choice of
 * the dead's things, what is left closing into pods, and each pod opened.
 */

const arena = (beat: HungerGamesBeat): HungerGamesBeat => ({ place: "arena", ...beat });

export function used(e: ShownOf<"item_used">, state: HungerGamesScreen): HungerGamesBeat[] {
  const who = nameOf(state, e.tribute);
  const kind = e.item.kind;
  return [arena({
    shot: { name: "seat", seat: e.tribute, near: true },
    effects: [{ type: "use", seat: e.tribute, kind, bring: true, food: e.foodAfter, hearts: e.heartsAfter }],
    line: narration(kind === "food" ? `${who} eats.` : `${who} uses ${THE[kind]}.`),
    seconds: 3,
  })];
}

export function strike(e: ShownOf<"strike">, state: HungerGamesScreen): HungerGamesBeat[] {
  const { attacker, target, weapon, outcome } = e;
  const who = nameOf(state, attacker);
  const whom = nameOf(state, target);
  if (outcome === "attacker dead" || outcome === "target dead") return [];
  // caught in a trap on the way: there is no dash, only that it never came to it
  if (outcome === "trapped") {
    return [arena({ shot: { name: "seat", seat: attacker }, effects: [{ type: "ready", seats: { [attacker]: [] } }], line: narration(`Caught, ${who} never reaches ${whom}.`), seconds: 3 })];
  }
  const hit = outcome === "hit";
  // the damage is the hearts the hit removed (HG1-RES-6); the target's own count arrives later, as `struck`
  const hearts = hit ? Math.max(0, (state.tributes[target]?.hearts ?? 0) - e.damage) : null;
  const effect = { type: "strike", seat: attacker, at: target, weapon, hit, hearts } as const;
  if (weapon === "bow") {
    const text = hit ? `${who}'s arrow finds ${whom}.` : outcome === "hiding" ? `${who}'s arrow cannot find ${whom}.` : `${who}'s arrow misses ${whom}.`;
    return [
      arena({ shot: { name: "aim", seat: attacker, at: target }, effects: [{ type: "aim", seat: attacker, at: target }], seconds: 2.4, cinematic: true }),
      arena({ shot: { name: "incoming", seat: target, from: attacker }, effects: [effect], line: narration(text), seconds: 3.4, cinematic: true }),
    ];
  }
  // nobody of that name on its hex: it strikes at the air where it stands
  if (!hit && state.tributes[attacker]?.hex !== state.tributes[target]?.hex) {
    return [arena({ shot: { name: "seat", seat: attacker, off: true }, effects: [{ type: "swing", seat: attacker, at: target, weapon }], line: narration(`${who} goes for ${whom}, who is not there.`), seconds: 3.4, cinematic: true })];
  }
  const how = weapon === "hands" ? "with bare hands" : `with ${THE[weapon]}`;
  const text = hit ? `${who} strikes ${whom} ${how}.` : outcome === "hiding" ? `${who} cannot find ${whom}.` : `${who} goes for ${whom}, who is not there.`;
  return [arena({ shot: { name: "duel", seats: [attacker, target] }, effects: [effect], line: narration(text), seconds: 3.6, cinematic: true })];
}

/** A death by day, shown once its cause is known: the orb breaks where it stands, and its things fall out of it. */
export function death(e: ShownOf<"death_cause">, state: HungerGamesScreen): HungerGamesBeat[] {
  const seat = e.tribute;
  const killer = e.killer;
  const kinds = (state.tributes[seat]?.items ?? []).map((i) => i.kind);
  const side = killer !== null && state.tributes[killer]?.hex === state.tributes[seat]?.hex;
  return [arena({
    shot: side ? { name: "duel", seats: [killer, seat] } : { name: "seat", seat },
    effects: [...(kinds.length ? [{ type: "fall", seat, kinds } as const] : []), { type: "out", seat }],
    line: deathLine(state, seat, e.cause),
    seconds: 3.6,
    cinematic: true,
  })];
}

export function trapped(e: ShownOf<"trap_triggered">, state: HungerGamesScreen): HungerGamesBeat[] {
  const seat = e.victim;
  const setter = state.split.sprung?.setter;
  const text = setter === seat ? `${nameOf(state, seat)} walks into a trap of its own.` : setter ? `${nameOf(state, seat)} walks into ${nameOf(state, setter)}'s trap.` : `${nameOf(state, seat)} walks into a trap.`;
  return [arena({ shot: { name: "seat", seat, off: true }, effects: [{ type: "trap", seat, hearts: e.heartsAfter }], line: narration(text), seconds: 4.2, cinematic: true })];
}

/** The killer's choice: the thing it chose rises, is seen, and is its. */
export function taken(e: ShownOf<"pod_taken">, state: HungerGamesScreen): HungerGamesBeat[] {
  const who = nameOf(state, e.killer);
  const whose = nameOf(state, e.victim);
  const kind = e.item.kind;
  const text = e.disposition === "used"
    ? (kind === "food" ? `${who} takes ${whose}'s food, and eats.` : `${who} takes ${whose}'s ${kind}, and uses it.`)
    : `${who} takes ${whose}'s ${kind}.`;
  return [arena({ shot: { name: "draw", seat: e.killer }, effects: [{ type: "take", seat: e.killer, from: e.victim, kind, dropped: e.dropped?.kind ?? null }], line: narration(text), seconds: 1, cinematic: true })];
}

export function declined(e: ShownOf<"pod_declined">, state: HungerGamesScreen): HungerGamesBeat[] {
  return [arena({ shot: { name: "seat", seat: e.killer }, effects: [{ type: "turn", seat: e.killer, toward: null }], line: narration(`${nameOf(state, e.killer)} leaves ${nameOf(state, e.victim)}'s things where they lie.`), seconds: 3 })];
}

/** What is left of a dead tribute's things closes into pods where it lies. */
export function pile(seat: SeatId, hex: string, count: number, state: HungerGamesScreen): HungerGamesBeat[] {
  if (!count) return [];
  return [{ effects: [{ type: "pile", seat, hex, slot: state.tributes[seat]?.slot ?? 0, count }], seconds: 1 }];
}

export function drew(e: ShownOf<"drew">, state: HungerGamesScreen): HungerGamesBeat[] {
  const who = nameOf(state, e.tribute);
  const kind = e.item.kind;
  const text = e.disposition === "used" ? (kind === "food" ? `${who} finds food, and eats.` : `${who} finds ${A[kind]}, and uses it.`)
    : e.disposition === "left" ? `${who} finds ${A[kind]}, and leaves it.` : `${who} finds ${A[kind]}.`;
  const hex = drawnFrom(e);
  return [arena({
    shot: { name: "draw", seat: e.tribute, hex },
    effects: [{ type: "draw", seat: e.tribute, hex, kind, disposition: e.disposition, food: e.foodAfter, hearts: e.heartsAfter }],
    line: narration(text),
    seconds: 1,
  })];
}
