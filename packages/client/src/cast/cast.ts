import type { ContestantId, Seat } from "@ig/core/domain";
import type { CastSeat } from "../stage/place.ts";
import { LOOKS, LOOK_IDS, type LookId } from "./looks.ts";

/**
 * The cast record (glossary; ADR 24): which Look each contestant's orb has, as each chose it at consent. Kept
 * in the client until the Casting context exists. A contestant without one gets a Look by seat.
 */
export const CAST: Readonly<Partial<Record<ContestantId, LookId>>> = {
  fable: "jasper",
  opus: "orange",
  sonnet: "sandquartz",
  "kimi-pro": "moonstone",
  astra: "obsidian",
  sol: "pearl",
  terra: "lapis",
  "deepseek-pro": "larimar",
  carbon: "basalt",
  neon: "jade",
  hydrogen: "rose",
  egodeathseason: "amethyst",
};

/**
 * Each seat with its Look. A contestant keeps its own Look, unless it has none or sits in more than
 * one seat of this episode: then the seats take Looks in seat order, so every orb can be told apart.
 */
export function castSeats(seats: readonly Seat[]): CastSeat[] {
  const times = new Map<ContestantId, number>();
  for (const seat of seats) times.set(seat.contestantId, (times.get(seat.contestantId) ?? 0) + 1);
  const taken = new Set<LookId>();
  const own = seats.map((seat) => {
    const id = times.get(seat.contestantId) === 1 ? CAST[seat.contestantId] : undefined;
    if (id) taken.add(id);
    return id;
  });
  const spare = LOOK_IDS.filter((id) => !taken.has(id));
  let next = 0;
  return seats.map((seat, i) => {
    const id = own[i] ?? (spare.length ? spare[next++ % spare.length] : LOOK_IDS[i % LOOK_IDS.length]) ?? (LOOK_IDS[0] as LookId);
    return { seat, look: LOOKS[id] };
  });
}
