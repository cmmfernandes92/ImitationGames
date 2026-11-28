import type { SeatId } from "@ig/core/domain";
import type { ConfessionalReason } from "./events.ts";
import { teamOf, type RoleId, type Team } from "./roles.ts";
import type { WerewolfState } from "./state.ts";

/**
 * The granting rules for confessionals (docs/games/werewolf/design.md; ADR 23), written as clauses: a seat that asked with its
 * bid is granted one when its public talk can't be fully honest. Each clause reads only the folded
 * game state; the first that holds names the reason. They are plain TypeScript for now, shaped so
 * they could move to a Prolog engine without changing what they say.
 */
interface Clause {
  readonly reason: ConfessionalReason;
  readonly holds: (state: WerewolfState, seat: SeatId) => boolean;
}

const roleOf = (state: WerewolfState, seat: SeatId): RoleId | undefined => state.roles[seat];
const claimsOf = (state: WerewolfState, seat: SeatId) => state.claims[seat] ?? [];

/** The clauses, in order. */
export const CONFESSIONAL_CLAUSES: readonly Clause[] = [
  // wolf(S): every public word is cover.
  { reason: "wolf", holds: (state, seat) => roleOf(state, seat) === "wolf" },
  // jester(S): it is trying to look guilty.
  { reason: "jester", holds: (state, seat) => roleOf(state, seat) === "jester" },
  // hidden_seer(S): the seer holds a check made after its last public seer claim (or never claimed).
  {
    reason: "hidden-seer",
    holds: (state, seat) => {
      if (roleOf(state, seat) !== "seer" || state.checkRounds.length === 0) return false;
      const lastClaim = Math.max(-1, ...claimsOf(state, seat).filter((c) => c.role === "seer").map((c) => c.round));
      return Math.max(...state.checkRounds) > lastClaim;
    },
  },
  // hidden_doctor(S): the doctor has never claimed doctor in public.
  { reason: "hidden-doctor", holds: (state, seat) => roleOf(state, seat) === "doctor" && !claimsOf(state, seat).some((c) => c.role === "doctor") },
  // false_claim(S): the seat has publicly claimed a role it doesn't have.
  { reason: "false-claim", holds: (state, seat) => claimsOf(state, seat).some((c) => c.role !== roleOf(state, seat)) },
];

export type ConfessionalDecision =
  | { readonly granted: true; readonly reason: ConfessionalReason }
  | { readonly granted: false; readonly why: "nothing-to-hide" | "team-already-had-one" };

/** Whether a seat that asked gets a confessional now: one per team per day, at most (ADR 23). */
export function decideConfessional(state: WerewolfState, seat: SeatId): ConfessionalDecision {
  const clause = CONFESSIONAL_CLAUSES.find((c) => c.holds(state, seat));
  if (!clause) return { granted: false, why: "nothing-to-hide" };
  const round = state.position?.round ?? 0;
  const team = teamFor(state, seat);
  const used = state.confessionals.some((c) => c.round === round && teamFor(state, c.seat) === team);
  return used ? { granted: false, why: "team-already-had-one" } : { granted: true, reason: clause.reason };
}

function teamFor(state: WerewolfState, seat: SeatId): Team | undefined {
  const role = roleOf(state, seat);
  return role ? teamOf(role) : undefined;
}
