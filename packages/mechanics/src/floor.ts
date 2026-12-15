import { BID_MAX, BID_MIN, type BidBreakdown, type Rng, type SeatId } from "@ig/core/domain";

export interface Bid {
  readonly seat: SeatId;
  readonly bid: number;
}

/** Generic conversation data a modifier may read: who spoke when, and whom each utterance mentioned. */
export interface ConversationData {
  readonly utterances: readonly { readonly speaker: SeatId; readonly mentions: readonly SeatId[] }[];
}

/** Adjusts a bid before the floor is given (ADR 13). Modifiers run in order, after the bid, before the tie-break. */
export interface PriorityModifier {
  readonly name: string;
  delta(seat: SeatId, conversation: ConversationData): number;
}

export interface BidFloorDecision {
  readonly seat: SeatId;
  readonly breakdown: readonly BidBreakdown[];
  readonly tieBreak: boolean;
}

export function isValidBid(value: number): boolean {
  return Number.isInteger(value) && value >= BID_MIN && value <= BID_MAX;
}

/**
 * The bid floor policy: bid → priority modifiers, in order → tie-break by the seeded RNG (ADR 13).
 * Bids must be given in a stable order (seat order) so the tie-break is reproducible.
 */
export function decideBidFloor(
  bids: readonly Bid[],
  modifiers: readonly PriorityModifier[],
  conversation: ConversationData,
  rng: Rng,
): BidFloorDecision {
  if (bids.length === 0) throw new Error("cannot give the floor without bids");
  const breakdown = bids.map(({ seat, bid }) => {
    if (!isValidBid(bid)) throw new RangeError(`bid ${bid} from ${seat} is outside ${BID_MIN}–${BID_MAX}`);
    const contributions = modifiers.map((m) => ({ name: m.name, delta: m.delta(seat, conversation) }));
    const total = contributions.reduce((sum, c) => sum + c.delta, bid);
    return { seat, raw: bid, modifiers: contributions, total };
  });
  const best = Math.max(...breakdown.map((b) => b.total));
  const leaders = breakdown.filter((b) => b.total === best).map((b) => b.seat);
  const seat = leaders.length === 1 ? (leaders[0] as SeatId) : rng.pick(leaders);
  return { seat, breakdown, tieBreak: leaders.length > 1 };
}

/** The round-robin floor policy: the next seat in a fixed order. */
export function nextInTurn(order: readonly SeatId[], turn: number): SeatId {
  if (order.length === 0) throw new Error("round-robin needs at least one seat");
  return order[turn % order.length] as SeatId;
}

/**
 * Round-robin run once ("in turn", ADR 28): the first seat in the order that hasn't spoken yet, or null when
 * everyone has.
 */
export function inTurnOnce(order: readonly SeatId[], spoken: ReadonlySet<SeatId>): SeatId | null {
  return order.find((seat) => !spoken.has(seat)) ?? null;
}
