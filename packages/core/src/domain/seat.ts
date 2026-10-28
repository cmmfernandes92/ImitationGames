import type { ContestantId, SeatId } from "./ids.ts";

export type AgentKind = "ai" | "human" | "scripted" | "recorded";

/**
 * A contestant's place in one episode. Team, abilities and being alive are not stored here:
 * they are state folded from events.
 */
export interface Seat {
  readonly seatId: SeatId;
  readonly contestantId: ContestantId;
  readonly displayName: string;
  readonly agentKind: AgentKind;
}
