import type { Ending } from "./ending.ts";
import type { RequestId, SeatId } from "./ids.ts";
import type { Seat } from "./seat.ts";

/** Events the engine emits for every module. Modules add their own events alongside these. */
export type CoreEvent =
  | {
      readonly type: "episode_started";
      readonly moduleId: string;
      readonly rulesetVersion: string;
      readonly seed: string;
      readonly seats: readonly Seat[];
    }
  | { readonly type: "phase_started"; readonly round: number; readonly phase: string }
  /** A seat's private reasoning for one action: that seat only (ADR 7). AI seats write none (ADR 23). */
  | { readonly type: "reasoning"; readonly seat: SeatId; readonly requestId: RequestId; readonly text: string }
  /** A seat's one-line aside to the audience: the spectator only (ADR 8). */
  | { readonly type: "aside"; readonly seat: SeatId; readonly requestId: RequestId; readonly text: string }
  /** A puppetmaster's direction to a guided seat: that seat and the spectator only; never opens (ADR 33). */
  | { readonly type: "direction_given"; readonly seat: SeatId; readonly text: string }
  | { readonly type: "episode_ended"; readonly ending: Ending };
