import type { SeatId } from "./ids.ts";

/** How the floor is given in a conversation (ADR 12). Implementations live in the mechanics package. */
export type FloorPolicyName = "bid" | "round-robin" | "moderated" | "open";

/** What a module permits for one kind of conversation (ADR 12). */
export interface FloorRule {
  readonly allowed: readonly FloorPolicyName[];
  readonly default: FloorPolicyName;
  readonly switchable: boolean;
}

/** The shared bid scale, 0–7 (ADR 14). Each module describes every level in its own words. */
export const BID_MIN = 0;
export const BID_MAX = 7;

export interface ModifierContribution {
  readonly name: string;
  readonly delta: number;
}

/** One seat's bid as the floor decision saw it (ADR 13). */
export interface BidBreakdown {
  readonly seat: SeatId;
  readonly raw: number;
  readonly modifiers: readonly ModifierContribution[];
  readonly total: number;
}

/** Shared floor events: every policy emits these, whatever the module (ADR 12). */
export type FloorEvent =
  | {
      readonly type: "bid_placed";
      readonly conversationId: string;
      readonly seat: SeatId;
      readonly bid: number;
      readonly reason: string;
      readonly policy: FloorPolicyName;
    }
  | {
      readonly type: "floor_granted";
      readonly conversationId: string;
      readonly seat: SeatId;
      readonly policy: FloorPolicyName;
      /** Empty for policies without bids. */
      readonly breakdown: readonly BidBreakdown[];
      readonly tieBreak: boolean;
    }
  /**
   * The floor policy changed (ADR 12): the host switched it, or the module's rules did (for example once
   * everyone has spoken in turn). It takes effect at the next floor decision.
   */
  | {
      readonly type: "floor_policy_changed";
      readonly conversationId: string;
      readonly from: FloorPolicyName;
      readonly to: FloorPolicyName;
      readonly by: "host" | "rules";
    };
