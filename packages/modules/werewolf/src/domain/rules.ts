import {
  everyone,
  onlySeats,
  type Emission,
  type Ending,
  type EventPosition,
  type Rng,
  type Seat,
  type SeatId,
} from "@ig/core/domain";
import type { WerewolfConfig } from "./config.ts";
import { NOBODY } from "./requests.ts";
import type { WerewolfEvent } from "./events.ts";
import { ROLE_IDS, teamOf, type RoleId, type Team } from "./roles.ts";
import {
  allRolesDealt,
  livingNonWolves,
  livingWithRole,
  type PhaseId,
  type WerewolfState,
} from "./state.ts";

/** A match's outcome. The core treats it as opaque (principle 1). */
export interface WerewolfOutcome {
  readonly winningTeam: Team;
  readonly winningSeats: readonly SeatId[];
  readonly reason: string;
}

/**
 * WW1-SETUP-1..3: deal roles from the seed, honouring pins, and tell each seat (and the wolves) privately.
 * Both open after the match (WW1-END-6, ADR 27).
 */
export function setup(config: WerewolfConfig, seats: readonly Seat[], rng: Rng): Emission<WerewolfEvent>[] {
  if (seats.some((s) => s.seatId === NOBODY)) throw new Error(`"${NOBODY}" is reserved for the vote for nobody and can't be a seat id`);
  const mix = config.roleMix;
  const total = ROLE_IDS.reduce((sum, role) => sum + mix[role], 0);
  if (total !== seats.length) {
    throw new Error(`the role mix has ${total} roles but there are ${seats.length} seats`);
  }

  const remaining: Record<RoleId, number> = { ...mix };
  const roles = new Map<SeatId, RoleId>();
  const pin = (seat: Seat, role: RoleId, what: string) => {
    if (roles.has(seat.seatId)) throw new Error(`pin ${what}: seat ${seat.seatId} is already pinned`);
    if (remaining[role] === 0) throw new Error(`pin ${what}: ${role} doesn't fit the role mix`);
    remaining[role]--;
    roles.set(seat.seatId, role);
  };
  for (const [seatId, role] of Object.entries(config.seatPins)) {
    const seat = seats.find((s) => s.seatId === seatId);
    if (!seat) throw new Error(`pinned seat ${seatId} doesn't exist`);
    pin(seat, role, seatId);
  }
  for (const [contestant, role] of Object.entries(config.pins)) {
    const seat = seats.find((s) => s.contestantId === contestant);
    if (!seat) throw new Error(`pinned contestant ${contestant} has no seat`);
    pin(seat, role, contestant);
  }
  const pool = rng.shuffle(ROLE_IDS.flatMap((role) => Array.from({ length: remaining[role] }, () => role)));
  for (const seat of seats) {
    if (!roles.has(seat.seatId)) roles.set(seat.seatId, pool.pop() as RoleId);
  }

  const emissions: Emission<WerewolfEvent>[] = seats.map((seat) => {
    const role = roles.get(seat.seatId) as RoleId;
    return {
      event: { type: "role_assigned", seat: seat.seatId, role, team: teamOf(role) },
      audience: onlySeats([seat.seatId], { spectator: true, opensAfterEpisode: true }),
    };
  });
  const wolves = seats.filter((s) => roles.get(s.seatId) === "wolf").map((s) => s.seatId);
  emissions.push({ event: { type: "wolf_pack", wolves }, audience: onlySeats(wolves, { spectator: true, opensAfterEpisode: true }) });
  return emissions;
}

/** WW1-JESTER-1, WW1-END-1, WW1-END-2. Checked after every event, so after every death (WW1-END-3). */
export function checkEnd(state: WerewolfState): Ending<WerewolfOutcome> | null {
  if (!allRolesDealt(state)) return null;
  if (state.jesterExiled) return outcome(state, "jester", "the jester was exiled");
  const wolves = livingWithRole(state, "wolf").length;
  const others = livingNonWolves(state).length;
  if (wolves === 0) return outcome(state, "village", "no wolves are alive");
  if (wolves >= others) return outcome(state, "wolves", "living wolves equal or outnumber the rest");
  return null;
}

function outcome(state: WerewolfState, team: Team, reason: string): Ending<WerewolfOutcome> {
  const winningSeats = state.seatOrder.filter((seat) => {
    const role = state.roles[seat];
    return role !== undefined && teamOf(role) === team;
  });
  return { kind: "outcome", outcome: { winningTeam: team, winningSeats, reason } };
}

/** WW1-END-4: every role is revealed once the match is over. */
export function closing(state: WerewolfState): Emission<WerewolfEvent>[] {
  if (!allRolesDealt(state)) return [];
  return [{ event: { type: "roles_revealed", roles: { ...state.roles } }, audience: everyone }];
}

/** WW1-FLOW-1: night, dawn, day discussion, vote, then last words only after an exile. */
export function nextPhase(state: WerewolfState): EventPosition | null {
  const at = state.position;
  if (!at) return { round: 1, phase: "night" };
  const next = (phase: PhaseId, round = at.round): EventPosition => ({ round, phase });
  switch (at.phase as PhaseId) {
    case "night":
      return next("dawn");
    case "dawn":
      return next("day-discussion");
    case "day-discussion":
      return next("vote");
    case "vote":
      return state.exiledThisRound ? next("last-words") : next("night", at.round + 1);
    case "last-words":
      return next("night", at.round + 1);
    default:
      return null;
  }
}

/** The dead never act, except the exiled seat's last words (WW1-LAST-1). */
export function isActive(state: WerewolfState, seat: SeatId): boolean {
  if (state.alive[seat]) return true;
  return state.position?.phase === "last-words" && state.exiledThisRound === seat;
}
