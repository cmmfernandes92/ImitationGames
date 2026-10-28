import type { RequestId, SeatId } from "./ids.ts";

/**
 * The validation contract for an answer (ADR 8). Zod schemas satisfy it, so the core
 * doesn't depend on Zod.
 */
export interface Schema<A> {
  safeParse(input: unknown): { success: true; data: A } | { success: false; error: unknown };
}

/** Where a seat is within a cap, stated in its request ("round 2 of 3"). */
export interface CapPosition {
  readonly label: string;
  readonly index: number;
  readonly of: number;
}

/** What a phase asks for. The runner turns it into a Request for one seat. */
export interface RequestSpec<A> {
  readonly kind: string;
  readonly schema: Schema<A>;
  /** Choices, such as target seats. The runner shuffles them per seat and per request. */
  readonly options?: readonly string[];
  readonly cap?: CapPosition;
  /** Used when an answer is still invalid after one repair attempt. Receives the shuffled options. */
  fallback(options: readonly string[]): A;
}

export interface Request<A = unknown> {
  readonly requestId: RequestId;
  readonly seat: SeatId;
  readonly kind: string;
  readonly schema: Schema<A>;
  readonly options: readonly string[];
  readonly cap?: CapPosition;
  /** Set on the repair attempt: why the first answer was rejected. */
  readonly repair?: string;
}

/** A seat's validated answer to a request; its fields are the form (glossary: Action, Form). */
export interface Action<A> {
  readonly seat: SeatId;
  readonly requestId: RequestId;
  readonly form: A;
  /** True when the form is the request's fallback, not the agent's. */
  readonly fallback: boolean;
}
