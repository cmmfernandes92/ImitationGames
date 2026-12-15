import type { SeatId } from "@ig/core/domain";
import type { DeathCause, PodKind, SectorId } from "@ig/hunger-games/contract";
import type { Line } from "../../director/beat.ts";
import { SECTOR_NAMES, isDirection } from "./board.ts";
import { nameOf, type HungerGamesScreen, type ShownOf } from "./state.ts";

/** What the narration calls the things a pod holds. */
export const A: Readonly<Record<PodKind, string>> = { food: "food", medicine: "medicine", knife: "a knife", spear: "a spear", bow: "a bow", armour: "armour", trap: "a trap", spyglass: "a spyglass" };
export const THE: Readonly<Record<PodKind, string>> = { food: "the food", medicine: "the medicine", knife: "the knife", spear: "the spear", bow: "the bow", armour: "the armour", trap: "the trap", spyglass: "the spyglass" };

export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const possessive = (name: string): string => `${name}${name.endsWith("s") ? "'" : "'s"}`;

/** Several names as they are read out: "A, B and C". */
export const together = (names: readonly string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
export const names = (state: HungerGamesScreen, seats: readonly SeatId[]): string => together(seats.map((id) => nameOf(state, id)));

export const narration = (text: string): Line => ({ kind: "narration", text });

/** A tribute's orders in a few words, for the audience: "North · Attack Opus · Eat". */
export function ordersText(e: ShownOf<"orders_submitted">, state: HungerGamesScreen): string {
  const parts: string[] = [];
  if (isDirection(e.move)) parts.push(capital(e.move));
  else if (e.move === "stay") parts.push("Stay");
  else if (e.move === "rush") parts.push("To the Cornucopia");
  else if (e.move.startsWith("sprint:")) parts.push("Sprint");
  else parts.push(capital(e.move));
  const [verb = "", target] = e.action.split(":");
  parts.push(verb === "attack" && target ? `Attack ${nameOf(state, target)}` : capital(verb));
  for (const use of e.itemUses) {
    const kind = use.split(":")[0] ?? "";
    parts.push(kind === "eat" || kind === "food" ? "Eat" : kind === "trap" ? "Set the trap" : `Use ${THE[kind as PodKind] ?? kind}`);
  }
  return parts.join(" · ");
}

/** How a ring's closing is said: 3 is the outer ring, 2 the middle, 1 the hex by the Cornucopia. */
export function closingText(sector: SectorId, ring: number): string {
  const it = SECTOR_NAMES[sector];
  if (ring === 3) return `The Gamemakers close ${possessive(it)} outer ring.`;
  if (ring === 2) return `The closure spreads to ${possessive(it)} middle hexes.`;
  return `The last of ${it} closes.`;
}

/** How a death is said: of hunger, or only that it is dead (the strike or the fog has been seen). */
export const deathLine = (state: HungerGamesScreen, seat: SeatId, cause: DeathCause | null): Line =>
  narration(cause === "hunger" ? `${nameOf(state, seat)} dies of hunger.` : `${nameOf(state, seat)} is dead.`);
