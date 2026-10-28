import type { Rng, SeatId } from "@ig/core/domain";

export interface Ballot {
  readonly voter: SeatId;
  readonly target: SeatId;
}

/** What happens when the top count is shared: nobody is chosen, or one is drawn by lot. */
export type TieRule = "none" | "random";

export interface TallyResult {
  /** Votes per target, in first-vote order. */
  readonly counts: readonly { readonly target: SeatId; readonly votes: number }[];
  /** Every target with the top count. */
  readonly leaders: readonly SeatId[];
  /** The plurality pick, or null on a tie under the "none" rule or with no ballots. */
  readonly chosen: SeatId | null;
  readonly tieBreak: boolean;
}

/** A plurality tally: the most votes is chosen, no majority needed. */
export function tallyPlurality(ballots: readonly Ballot[], tieRule: TieRule, rng?: Rng): TallyResult {
  const counts = new Map<SeatId, number>();
  for (const { target } of ballots) counts.set(target, (counts.get(target) ?? 0) + 1);
  const list = [...counts].map(([target, votes]) => ({ target, votes }));
  if (list.length === 0) return { counts: [], leaders: [], chosen: null, tieBreak: false };

  const top = Math.max(...list.map((c) => c.votes));
  const leaders = list.filter((c) => c.votes === top).map((c) => c.target);
  if (leaders.length === 1) return { counts: list, leaders, chosen: leaders[0] as SeatId, tieBreak: false };
  if (tieRule === "none") return { counts: list, leaders, chosen: null, tieBreak: false };
  if (!rng) throw new Error("a random tie-break needs an RNG");
  return { counts: list, leaders, chosen: rng.pick(leaders), tieBreak: true };
}
